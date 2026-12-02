import { ChartPattern } from '../api/types';

export interface PatternStat {
  kind: string;
  /** 納入統計的已確認型態次數（含失敗的）。 */
  count: number;
  /** 其中看漲、看跌各幾次；確認之後 direction 就是實際突破方向。 */
  up: number;
  down: number;
  failed: number;
  /** 確認後第 5、20 個交易日已經走完的次數；null 的日子（還沒走到）不算在分母。 */
  n5: number;
  n20: number;
  /** 往預期方向走的比例（%）。看漲要收漲、看跌要收跌，剛好平盤不算贏。分母為 0 時是 null。 */
  win5: number | null;
  win20: number | null;
  /** 確認後收盤報酬的平均（%），是原始漲跌不是順著方向換算的。 */
  avg5: number | null;
  avg20: number | null;
  /** 有量測目標的型態次數與其中達標的次數。 */
  targetCount: number;
  targetHit: number;
}

const mean = (values: number[]): number | null =>
  values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length;

/**
 * 把這一檔歷史上的已確認型態依種類彙總。
 *
 * - 只算已確認的：形成中的還沒有結果。
 * - 同一段走勢的不同名字只算一次（primary），但失敗的型態一律留著——
 *   後端把失敗的標成非 primary，濾掉的話勝率會只剩成功的那些，系統性偏高。
 * - 方向未定（neutral）的不算勝負，只算次數與平均。
 *
 * 這是這一檔自己的歷史，樣本通常只有個位數，呼叫端要把次數顯示出來，
 * 不能只放勝率。
 */
export function summarizePatterns(patterns: ChartPattern[]): PatternStat[] {
  const groups = new Map<string, ChartPattern[]>();
  for (const p of patterns) {
    if (p.status !== 'confirmed' || !p.outcome) continue;
    if (!p.primary && !p.failed) continue;
    const list = groups.get(p.kind) ?? [];
    list.push(p);
    groups.set(p.kind, list);
  }

  const stats: PatternStat[] = [];
  groups.forEach((list, kind) => {
    const win = (pick: (p: ChartPattern) => number | null) => {
      const rows = list.filter((p) => pick(p) != null && p.direction !== 'neutral');
      if (rows.length === 0) return null;
      const wins = rows.filter((p) => {
        const v = pick(p) as number;
        return p.direction === 'up' ? v > 0 : v < 0;
      }).length;
      return (wins / rows.length) * 100;
    };
    const r5 = list.map((p) => p.outcome?.after_5_pct ?? null).filter((v): v is number => v != null);
    const r20 = list.map((p) => p.outcome?.after_20_pct ?? null).filter((v): v is number => v != null);
    const withTarget = list.filter((p) => p.target != null);

    stats.push({
      kind,
      count: list.length,
      up: list.filter((p) => p.direction === 'up').length,
      down: list.filter((p) => p.direction === 'down').length,
      failed: list.filter((p) => p.failed).length,
      n5: r5.length,
      n20: r20.length,
      win5: win((p) => p.outcome?.after_5_pct ?? null),
      win20: win((p) => p.outcome?.after_20_pct ?? null),
      avg5: mean(r5),
      avg20: mean(r20),
      targetCount: withTarget.length,
      targetHit: withTarget.filter((p) => p.outcome?.target_hit).length,
    });
  });

  return stats.sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind));
}
