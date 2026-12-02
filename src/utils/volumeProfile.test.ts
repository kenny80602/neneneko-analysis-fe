import { DailyQuote } from '../api/types';
import { computeVolumeProfile } from './volumeProfile';

const q = (date: string, low: number, high: number, volume: number, value: number): DailyQuote =>
  ({ date, low, high, close: high, volume, trade_value: value, traded: true } as DailyQuote);

describe('computeVolumeProfile', () => {
  it('量依價格區間按比例攤開，總量守恆', () => {
    const p = computeVolumeProfile([q('2026-01-02', 10, 20, 1000, 15000)], 20, 10);
    expect(p).not.toBeNull();
    const total = (p?.bins ?? []).reduce((a, b) => a + b.volume, 0);
    expect(Math.round(total)).toBe(1000);
    expect(p?.vwap).toBe(15);
  });

  it('較新的日子優先納入，沒成交的日子跳過', () => {
    const p = computeVolumeProfile(
      [
        q('2026-01-03', 20, 20, 500, 10000),
        q('2026-01-02', 10, 10, 500, 5000),
        { ...q('2026-01-01', 1, 2, 9, 9), traded: false },
      ],
      1
    );
    expect(p?.days).toBe(1);
    expect(p?.min).toBe(20);
  });

  it('沒有成交資料回 null', () => {
    expect(computeVolumeProfile([], 20)).toBeNull();
  });
});
