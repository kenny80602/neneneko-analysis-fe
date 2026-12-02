import { ChartPattern } from '../api/types';
import { isBottomReversal, retiredPatternIds } from './patterns';

const pat = (over: Partial<ChartPattern>): ChartPattern =>
  ({
    kind: 'double_bottom',
    status: 'confirmed',
    failed: false,
    confirmed_at: '2026-01-10',
    pivots: [{ date: '2026-01-02', price: 100 }, { date: '2026-01-08', price: 110 }],
    outcome: { after_5_pct: 0, after_20_pct: 0, target_hit: false, target_hit_at: '', elapsed: 10 },
    ...over,
  } as ChartPattern);

const hit = (date: string) =>
  ({ after_5_pct: 1, after_20_pct: 2, target_hit: true, target_hit_at: date, elapsed: 20 }) as ChartPattern['outcome'];

describe('retiredPatternIds', () => {
  it('目標已達成而且之後有新型態：下架', () => {
    const old = pat({ outcome: hit('2026-02-01') });
    const next = pat({ kind: 'rectangle', confirmed_at: '2026-02-20' });
    expect(Array.from(retiredPatternIds([old, next]))).toEqual([0]);
  });

  it('目標已達成但之後沒有新型態：保留，圖不能空掉', () => {
    const old = pat({ outcome: hit('2026-02-01') });
    expect(retiredPatternIds([old]).size).toBe(0);
  });

  it('新型態在目標達成之前就已經確認：不算接手', () => {
    const old = pat({ outcome: hit('2026-02-01') });
    const earlier = pat({ kind: 'rectangle', confirmed_at: '2026-01-20' });
    expect(retiredPatternIds([old, earlier]).size).toBe(0);
  });

  it('接手的型態如果已經失敗不算數', () => {
    const old = pat({ outcome: hit('2026-02-01') });
    const failed = pat({ kind: 'rectangle', confirmed_at: '2026-02-20', failed: true });
    expect(retiredPatternIds([old, failed]).size).toBe(0);
  });

  it('形成中的型態用最後一個轉折點的日期判斷', () => {
    const old = pat({ outcome: hit('2026-02-01') });
    const forming = pat({
      kind: 'triangle_symmetrical',
      status: 'forming',
      confirmed_at: '',
      pivots: [{ date: '2026-02-03', price: 1 }, { date: '2026-02-15', price: 2 }],
    } as Partial<ChartPattern>);
    expect(Array.from(retiredPatternIds([old, forming]))).toEqual([0]);
  });

  it('還沒達成目標的、失敗的、形成中的都不下架', () => {
    const next = pat({ kind: 'rectangle', confirmed_at: '2026-03-01' });
    expect(retiredPatternIds([pat({}), next]).size).toBe(0);
    expect(retiredPatternIds([pat({ outcome: hit('2026-02-01'), failed: true }), next]).size).toBe(0);
    expect(retiredPatternIds([pat({ status: 'forming', outcome: null }), next]).size).toBe(0);
  });
});

describe('isBottomReversal', () => {
  it('底部型態往上突破才算，頭部型態與中繼整理不算', () => {
    expect(isBottomReversal(pat({ kind: 'double_bottom', direction: 'up' }))).toBe(true);
    expect(isBottomReversal(pat({ kind: 'head_shoulders_bottom', direction: 'up' }))).toBe(true);
    expect(isBottomReversal(pat({ kind: 'double_top', direction: 'down' }))).toBe(false);
    expect(isBottomReversal(pat({ kind: 'rectangle', direction: 'up' }))).toBe(false);
  });
});
