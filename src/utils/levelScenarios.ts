import { ChartPatterns, PriceLevel, TrendBreak } from '../api/types';

export interface LevelStep {
  /** 要越過的這個價位。 */
  level: PriceLevel;
  /** 越過之後，同一方向的下一個已知價位；沒有就是 null（不是「沒有風險」）。 */
  next: PriceLevel | null;
  /** 下一個價位離「這個價位」多遠（%）。 */
  gapPct: number | null;
}

export interface LevelScenarios {
  close: number;
  /** 上方壓力，離現價近的在前。 */
  resistances: PriceLevel[];
  /** 下方支撐，離現價近的在前。 */
  supports: PriceLevel[];
  /** 收盤站上最近的壓力之後，上面還有什麼。 */
  breakUp: LevelStep | null;
  /** 收盤跌破最近的支撐之後，下面還有什麼。 */
  breakDown: LevelStep | null;
  /** 最近一次收盤跌破前低；超過 recentDays 天前的不算「最近」。 */
  recentBreak: TrendBreak | null;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * 把後端給的壓力與支撐整理成「跌破（站上）之後會到哪」的情境。
 *
 * 全部來自後端 `levels`：它已經只留離現價最近的上下各兩個，所以「下一個」最多只有第二個，
 * 再下去就是「沒有碰過兩次以上的價位」，不是「沒有風險」——這點呼叫端要講清楚。
 * 這裡只描述價位的相對位置，不推測跌破後的走勢：那個沒有檢定過。
 */
export function levelScenarios(patterns: ChartPatterns, recentDays = 20): LevelScenarios {
  // 後端已經近的在前，這裡不信任順序，自己依離現價的距離排。
  const byDistance = (a: PriceLevel, b: PriceLevel) => Math.abs(a.distance_pct) - Math.abs(b.distance_pct);
  const resistances = patterns.levels.filter((l) => l.kind === 'resistance').sort(byDistance);
  const supports = patterns.levels.filter((l) => l.kind === 'support').sort(byDistance);

  const step = (levels: PriceLevel[]): LevelStep | null => {
    const level = levels[0];
    if (!level) return null;
    const next = levels[1] ?? null;
    return { level, next, gapPct: next ? (next.price / level.price - 1) * 100 : null };
  };

  const end = Date.parse(patterns.to);
  const recent = [...(patterns.trend_breaks ?? [])]
    .sort((a, b) => b.date.localeCompare(a.date))
    .find((item) => !Number.isNaN(end) && end - Date.parse(item.date) <= recentDays * MS_PER_DAY);

  return {
    close: patterns.last_close,
    resistances,
    supports,
    breakUp: step(resistances),
    breakDown: step(supports),
    recentBreak: recent ?? null,
  };
}
