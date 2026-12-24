// 量價背離：比「這一波的價」與「前一個高（低）點的量」。定義要跟後端 repo 的
// analysis/divergence_study/analyze.py 一致——畫面上引用的回測數字是照這個定義算的。
import { Candle } from './chart';

/** 前後各幾根都沒有更高（低），才算一個已確認的高（低）點。 */
export const PIVOT_SIDE = 5;
/** 前一個高低點至少要在幾根以前，太近的是同一波。 */
export const PIVOT_GAP = 10;
/** 最遠回看幾根。 */
export const PIVOT_LOOKBACK = 60;
/** 這一波均量低於前高（低）附近均量的幾倍才算量縮；只少一點點是雜訊。 */
export const SHRINK_RATIO = 0.8;

export interface Divergence {
  /** top＝價創高量縮；bottom＝價破底量縮。 */
  kind: 'top' | 'bottom';
  prevDate: string;
  prevPrice: number;
  nowDate: string;
  nowPrice: number;
  /** 近 5 根均量 ÷ 前高（低）附近 5 根均量。 */
  volumeRatio: number;
}

const average = (candles: Candle[]) => candles.reduce((sum, c) => sum + c.volume, 0) / candles.length;

function detect(daily: Candle[], kind: Divergence['kind']): Divergence | null {
  const sign = kind === 'top' ? 1 : -1;
  const price = (c: Candle) => (kind === 'top' ? c.high : c.low);
  const t = daily.length - 1;

  for (let p = t - PIVOT_GAP; p >= Math.max(PIVOT_SIDE, t - PIVOT_LOOKBACK); p -= 1) {
    const around = daily.slice(p - PIVOT_SIDE, p + PIVOT_SIDE + 1);
    if (around.some((c) => price(c) * sign > price(daily[p]) * sign)) continue;

    // 只跟最近一個已確認的高（低）點比，不往更早找一個「剛好成立」的。
    const recent = daily.slice(-5);
    const now = recent.reduce((best, c) => (price(c) * sign > price(best) * sign ? c : best));
    if (price(now) * sign <= price(daily[p]) * sign) return null;
    const base = average(daily.slice(p - 2, p + 3));
    if (!(base > 0)) return null;
    const volumeRatio = average(recent) / base;
    if (volumeRatio >= SHRINK_RATIO) return null;
    return {
      kind,
      prevDate: daily[p].date,
      prevPrice: price(daily[p]),
      nowDate: now.date,
      nowPrice: price(now),
      volumeRatio,
    };
  }
  return null;
}

/**
 * 最新一根日 K 目前符合的量價背離。空陣列＝沒有背離；null＝資料不足，判斷不了（兩者不同）。
 */
export function volumeDivergence(daily: Candle[]): Divergence[] | null {
  if (daily.length <= PIVOT_LOOKBACK) return null;
  return [detect(daily, 'top'), detect(daily, 'bottom')].filter((d): d is Divergence => d !== null);
}
