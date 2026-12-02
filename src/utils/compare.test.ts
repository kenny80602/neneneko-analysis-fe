import { DailyQuote } from '../api/types';
import { normalizePair, rangeReturn } from './compare';

const q = (date: string, close: number, traded = true): DailyQuote =>
  ({ date, close, traded } as DailyQuote);

describe('normalizePair', () => {
  it('只留兩檔都有成交的日子並以第一個共同日為 100', () => {
    const a = [q('2026-01-03', 120), q('2026-01-02', 110), q('2026-01-01', 100)];
    const b = [q('2026-01-03', 50), q('2026-01-02', 0, false), q('2026-01-01', 40)];
    const r = normalizePair(a, b);
    expect(r.dates).toEqual(['2026-01-01', '2026-01-03']);
    expect(r.a).toEqual([100, 120]);
    expect(r.b).toEqual([100, 125]);
    expect(rangeReturn(r.a)).toBe(20);
  });

  it('沒有共同日回空，報酬為 null 不是 0', () => {
    const r = normalizePair([q('2026-01-01', 10)], [q('2026-01-02', 10)]);
    expect(r.dates).toEqual([]);
    expect(rangeReturn(r.a)).toBeNull();
  });
});
