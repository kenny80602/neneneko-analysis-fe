import { DailyQuote } from '../api/types';

export interface ProfileBin {
  low: number;
  high: number;
  /** 落在這個價格帶的成交量，單位股。 */
  volume: number;
}

export interface VolumeProfile {
  bins: ProfileBin[];
  /** 成交量最大的價格帶索引（成交密集區）。 */
  pocIndex: number;
  /** 區間成交均價＝成交金額合計 ÷ 成交股數合計。 */
  vwap: number | null;
  /** 納入統計的交易日數；可能少於要求的天數（收集不滿）。 */
  days: number;
  from: string;
  to: string;
  min: number;
  max: number;
}

/**
 * 成交價格分布（Volume Profile）。
 *
 * 手上只有日 K、沒有逐筆，所以每天的量只能「平均攤在當天最低到最高價之間」，
 * 不是真的哪個價位成交了多少。這是近似：一天震盪越大，攤得越開、越不準；
 * 但跨幾十天累積起來，哪一區成交最密的大輪廓是可以讀的。
 *
 * 只取有成交的日子。收盤價未還原權值，區間內有除權息時舊價位會偏高。
 * VWAP 直接用成交金額除以成交股數，不用 (高+低+收)/3 估，那個是典型價，不是成交均價。
 */
export function computeVolumeProfile(
  quotes: DailyQuote[],
  days: number,
  binCount = 24
): VolumeProfile | null {
  const rows = quotes
    .filter((q) => q.traded && q.volume > 0 && q.high >= q.low && q.low > 0)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, days);
  if (rows.length === 0) return null;

  const min = Math.min(...rows.map((q) => q.low));
  const max = Math.max(...rows.map((q) => q.high));
  const step = (max - min) / binCount;
  // 整段區間價格完全沒動（例如一直漲停鎖死）時只有一個價位，全部放進一格。
  const bins: ProfileBin[] =
    step > 0
      ? Array.from({ length: binCount }, (_, i) => ({
          low: min + step * i,
          high: min + step * (i + 1),
          volume: 0,
        }))
      : [{ low: min, high: max, volume: 0 }];

  for (const q of rows) {
    if (step <= 0) {
      bins[0].volume += q.volume;
      continue;
    }
    if (q.high === q.low) {
      // 一字（開高低收同價）的量全放在那一格。
      const i = Math.min(binCount - 1, Math.floor((q.low - min) / step));
      bins[i].volume += q.volume;
      continue;
    }
    const span = q.high - q.low;
    for (const bin of bins) {
      const overlap = Math.min(bin.high, q.high) - Math.max(bin.low, q.low);
      if (overlap > 0) bin.volume += q.volume * (overlap / span);
    }
  }

  const totalVolume = rows.reduce((acc, q) => acc + q.volume, 0);
  const totalValue = rows.reduce((acc, q) => acc + q.trade_value, 0);
  let pocIndex = 0;
  bins.forEach((bin, i) => {
    if (bin.volume > bins[pocIndex].volume) pocIndex = i;
  });

  return {
    bins,
    pocIndex,
    vwap: totalVolume > 0 && totalValue > 0 ? totalValue / totalVolume : null,
    days: rows.length,
    from: rows[rows.length - 1].date,
    to: rows[0].date,
    min,
    max,
  };
}
