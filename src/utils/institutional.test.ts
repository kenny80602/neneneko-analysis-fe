import { InstitutionalTrading } from '../api/types';
import { cumulative, lastNSum, toFlowSeries } from './institutional';

const row = (date: string, f: number, t: number, d: number): InstitutionalTrading =>
  ({
    date,
    foreign_excluding_dealers: { net: f },
    investment_trust: { net: t },
    dealers_net: d,
    total_net: f + t + d,
  } as InstitutionalTrading);

describe('institutional utils', () => {
  it('由新到舊轉成由舊到新並換算成張', () => {
    const s = toFlowSeries([row('2026-01-02', 2000, 0, 0), row('2026-01-01', 1000, 3000, -1000)]);
    expect(s.dates).toEqual(['2026-01-01', '2026-01-02']);
    expect(s.foreign).toEqual([1, 2]);
    expect(s.total).toEqual([3, 2]);
  });
  it('累計與近 N 日，資料不足回 null', () => {
    expect(cumulative([1, -2, 3])).toEqual([1, -1, 2]);
    expect(lastNSum([1, 2, 3], 2)).toBe(5);
    expect(lastNSum([1, 2], 5)).toBeNull();
  });
});
