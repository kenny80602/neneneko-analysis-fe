import { InstitutionalTrading } from '../api/types';

export interface FlowSeries {
  /** 由舊到新的日期。 */
  dates: string[];
  /** 逐日買賣超，單位張（上游是股，這裡已換算）。 */
  foreign: number[];
  trust: number[];
  dealers: number[];
  total: number[];
}

/** 後端由新到舊，圖要由舊到新；順便把股換算成張，畫面一律用張。 */
export function toFlowSeries(items: InstitutionalTrading[]): FlowSeries {
  const rows = [...items].sort((a, b) => a.date.localeCompare(b.date));
  return {
    dates: rows.map((r) => r.date),
    foreign: rows.map((r) => r.foreign_excluding_dealers.net / 1000),
    trust: rows.map((r) => r.investment_trust.net / 1000),
    dealers: rows.map((r) => r.dealers_net / 1000),
    total: rows.map((r) => r.total_net / 1000),
  };
}

/** 累計（從區間第一天起逐日加總）。起點是區間第一天，不是「歷來累計」。 */
export function cumulative(values: number[]): number[] {
  let sum = 0;
  return values.map((v) => (sum += v));
}

/**
 * 最近 n 個交易日的合計。資料不足 n 筆時回 null 而不是拿現有的湊——
 * 「近 20 日」只有 8 天的話，讀的人會以為是 20 天。
 */
export function lastNSum(values: number[], n: number): number | null {
  if (values.length < n) return null;
  return values.slice(values.length - n).reduce((a, b) => a + b, 0);
}
