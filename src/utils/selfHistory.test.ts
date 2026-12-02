import { DailyQuote, InstitutionalTrading } from '../api/types';
import { computeSelfHistory, percentileRank } from './selfHistory';

const quote = (i: number, close: number): DailyQuote =>
  ({ date: `2026-${String(Math.floor(i / 28) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`, close, traded: true, ex_dividend: false, volume: 1000 } as DailyQuote);

describe('percentileRank', () => {
  it('樣本不足不給百分位', () => {
    expect(percentileRank([1, 2, 3], 2)).toBeNull();
  });
  it('最大值是 100，最小值接近 0', () => {
    const h = Array.from({ length: 50 }, (_, i) => i);
    expect(percentileRank(h, 49)).toBe(100);
    expect(percentileRank(h, 0)).toBe(2);
  });
});

describe('computeSelfHistory', () => {
  it('資料太短時三軸都沒有百分位，原始讀數不是 0', () => {
    const quotes = Array.from({ length: 10 }, (_, i) => quote(i, 100 + i));
    const r = computeSelfHistory(quotes, []);
    expect(r.momentum.percentile).toBeNull();
    expect(r.momentum.value).toBeNull();
    expect(r.institutional.value).toBeNull();
  });

  it('一路上漲時動能在歷史高檔', () => {
    const quotes = Array.from({ length: 90 }, (_, i) => quote(i, 100 * 1.01 ** i));
    const r = computeSelfHistory(quotes, []);
    expect(r.momentum.value).toBeGreaterThan(0);
    expect(r.momentum.percentile).not.toBeNull();
  });

  it('法人只取兩邊都有資料的日子', () => {
    const quotes = Array.from({ length: 90 }, (_, i) => quote(i, 100));
    const inst = quotes.slice(0, 80).map((q) => ({ date: q.date, total_net: 100 } as InstitutionalTrading));
    const r = computeSelfHistory(quotes, inst);
    expect(r.institutional.samples).toBe(61);
    expect(r.institutional.value).toBeCloseTo(10, 5);
  });
});
