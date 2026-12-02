import { DailyQuote, InstitutionalTrading, MarginBalance } from '../api/types';
import { computeSelfHistory, percentileRank, computeChipRadar } from './selfHistory';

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

describe('趨勢與籌碼軸', () => {
  it('價格一路上漲時趨勢讀數為正，樣本夠就有百分位', () => {
    const quotes = Array.from({ length: 140 }, (_, i) => quote(i, 100 * 1.005 ** i));
    const r = computeSelfHistory(quotes, []);
    expect(r.trend.value).toBeGreaterThan(0);
    expect(r.trend.percentile).not.toBeNull();
    expect(r.trend.samples).toBe(140 - 60 + 1);
  });

  it('籌碼用融資餘額的歷史排名；沒有融資資料不是 0', () => {
    const quotes = Array.from({ length: 10 }, (_, i) => quote(i, 100));
    const margin = Array.from({ length: 60 }, (_, i) => ({ date: `2026-01-${String(i + 1).padStart(2, '0')}`, margin_balance: 1000 + i }) as MarginBalance);
    const r = computeSelfHistory(quotes, [], margin);
    expect(r.chip.value).toBe(1059);
    expect(r.chip.percentile).toBe(100);
    expect(computeSelfHistory(quotes, []).chip.value).toBeNull();
  });
});

describe('computeChipRadar', () => {
  const day = (i: number) => `2026-${String(Math.floor(i / 28) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`;
  const bars = Array.from({ length: 90 }, (_, i) => ({ date: day(i), close: 100, traded: true, ex_dividend: false, volume: 1000 }) as DailyQuote);
  const inst = (net: (i: number) => number) =>
    bars.map((q, i) => ({
      date: q.date,
      foreign_excluding_dealers: { net: net(i) },
      investment_trust: { net: 10 },
      dealers_net: -5,
      total_net: 0,
    }) as unknown as InstitutionalTrading);

  it('三大法人各自一軸，讀數是占成交量的比例', () => {
    const r = computeChipRadar(bars, inst(() => 100));
    expect(r.foreign.value).toBeCloseTo(10, 6);
    expect(r.trust.value).toBeCloseTo(1, 6);
    expect(r.dealers.value).toBeCloseTo(-0.5, 6);
    expect(r.foreign.percentile).not.toBeNull();
  });

  it('融資與融券用餘額的水準排名；沒有資料不是 0', () => {
    const margin = Array.from({ length: 60 }, (_, i) => ({ date: day(i), margin_balance: 1000 + i, short_balance: 500 - i }) as MarginBalance);
    const r = computeChipRadar(bars, [], margin);
    expect(r.margin.value).toBe(1059);
    expect(r.margin.percentile).toBe(100);
    expect(r.short.value).toBe(441);
    // 融券餘額一路下降，現在是歷史最低：位置接近 0（只有自己那一筆不高於自己）。
    expect(r.short.percentile).toBeCloseTo(100 / 60, 5);
    expect(computeChipRadar(bars, []).margin.value).toBeNull();
    expect(computeChipRadar(bars, []).foreign.value).toBeNull();
  });
});
