import { ChartPatterns, PriceLevel } from '../api/types';
import { levelScenarios } from './levelScenarios';

const lv = (kind: 'resistance' | 'support', price: number, distance: number): PriceLevel => ({
  kind, price, low: price - 1, high: price + 1, touches: 2, first_touch: '2026-01-01', last_touch: '2026-02-01',
  distance_pct: distance, in_zone: false,
});
const base = (levels: PriceLevel[], extra: Partial<ChartPatterns> = {}) =>
  ({ levels, last_close: 100, to: '2026-12-01', trend_breaks: [], ...extra }) as unknown as ChartPatterns;

describe('levelScenarios', () => {
  it('依離現價的距離排序，下一個價位與兩者間距', () => {
    const s = levelScenarios(base([lv('support', 80, -20), lv('support', 95, -5), lv('resistance', 110, 10)]));
    expect(s.supports.map((l) => l.price)).toEqual([95, 80]);
    expect(s.breakDown?.level.price).toBe(95);
    expect(s.breakDown?.next?.price).toBe(80);
    expect(s.breakDown?.gapPct).toBeCloseTo((80 / 95 - 1) * 100, 6);
    expect(s.breakUp?.next).toBeNull();
    expect(s.breakUp?.gapPct).toBeNull();
  });

  it('某一側沒有價位時回 null，不是 0', () => {
    const s = levelScenarios(base([lv('resistance', 110, 10)]));
    expect(s.breakDown).toBeNull();
    expect(s.supports).toEqual([]);
  });

  it('只取最近一段時間內的跌破前低', () => {
    const old = { date: '2026-10-01', close: 1, level: 1, level_date: '2026-09-01', in_downtrend: false };
    const fresh = { date: '2026-11-25', close: 1, level: 1, level_date: '2026-11-01', in_downtrend: true };
    expect(levelScenarios(base([], { trend_breaks: [old] })).recentBreak).toBeNull();
    expect(levelScenarios(base([], { trend_breaks: [old, fresh] })).recentBreak?.date).toBe('2026-11-25');
  });
});
