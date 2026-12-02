import { DailyQuote } from '../api/types';

export interface NormalizedPair {
  /** 兩檔都有成交的日子，由舊到新。 */
  dates: string[];
  /** 以第一個共同交易日收盤為 100 的走勢。 */
  a: number[];
  b: number[];
}

/**
 * 兩檔的走勢正規化：起點都設成 100，才看得出誰跑得比較快。
 *
 * 只取「兩檔都有成交」的日子：任何一檔當天沒成交（close 為 0）就整天跳過，
 * 不補值也不拿前一天頂替——補值會讓某一檔憑空多出一段平盤，
 * 把「停牌或沒量」讀成「沒漲沒跌」。起點用第一個共同日，不是各自的第一根，
 * 否則兩條線的起點對應不同日期，比較就沒意義。
 *
 * 收盤價未還原權值，區間內有除權息的那一檔會被當成一次下跌，
 * 畫面說明已寫明，這裡不自己調整。
 */
export function normalizePair(quotesA: DailyQuote[], quotesB: DailyQuote[]): NormalizedPair {
  const closeB = new Map<string, number>();
  for (const q of quotesB) {
    if (q.traded && q.close > 0) closeB.set(q.date, q.close);
  }
  const rows = quotesA
    .filter((q) => q.traded && q.close > 0 && closeB.has(q.date))
    .map((q) => ({ date: q.date, a: q.close, b: closeB.get(q.date) as number }))
    .sort((x, y) => x.date.localeCompare(y.date));

  if (rows.length === 0) return { dates: [], a: [], b: [] };
  const baseA = rows[0].a;
  const baseB = rows[0].b;
  return {
    dates: rows.map((r) => r.date),
    a: rows.map((r) => (r.a / baseA) * 100),
    b: rows.map((r) => (r.b / baseB) * 100),
  };
}

/** 區間報酬（%）：正規化後最後一點相對 100。少於兩個共同日回 null，不是 0。 */
export function rangeReturn(series: number[]): number | null {
  if (series.length < 2) return null;
  return series[series.length - 1] - 100;
}
