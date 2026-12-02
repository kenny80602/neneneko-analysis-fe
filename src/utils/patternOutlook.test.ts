import { ChartPattern, ChartPatterns } from '../api/types';
import { patternOutlook } from './patternOutlook';

const pat = (over: Partial<ChartPattern>): ChartPattern =>
  ({
    kind: 'double_bottom', status: 'confirmed', direction: 'up', failed: false, primary: true,
    confirmed_at: '2026-11-20', neckline: 100, target: 120, lines: [],
    pivots: [{ date: '2026-11-01', price: 90 }, { date: '2026-11-10', price: 100 }],
    outcome: { after_5_pct: 0, after_20_pct: 0, target_hit: false, target_hit_at: '', elapsed: 5 },
    ...over,
  } as ChartPattern);

const wrap = (patterns: ChartPattern[], close = 105): ChartPatterns =>
  ({ patterns, last_close: close, to: '2026-12-01' }) as unknown as ChartPatterns;

describe('patternOutlook', () => {
  it('依方向分成看漲、看跌、方向未定', () => {
    const o = patternOutlook(
      wrap([
        pat({}),
        pat({ kind: 'double_top', direction: 'down', neckline: 110 }),
        pat({ kind: 'rectangle', direction: 'neutral', status: 'forming', confirmed_at: '', target: null,
          lines: [{ label: '壓力', from: { date: 'a', price: 120 }, to: { date: 'b', price: 120 } }, { label: '支撐', from: { date: 'a', price: 95 }, to: { date: 'b', price: 95 } }] } as Partial<ChartPattern>),
      ])
    );
    expect(o.bullish).toHaveLength(1);
    expect(o.bearish).toHaveLength(1);
    expect(o.neutral).toHaveLength(1);
    expect(o.neutral[0].upper).toBe(120);
    expect(o.neutral[0].lower).toBe(95);
  });

  it('失敗、非主要、目標已達成、確認太久的都不留', () => {
    const o = patternOutlook(
      wrap([
        pat({ failed: true }),
        pat({ primary: false }),
        pat({ outcome: { after_5_pct: 1, after_20_pct: 2, target_hit: true, target_hit_at: '2026-11-25', elapsed: 9 } }),
        pat({ confirmed_at: '2026-06-01' }),
      ])
    );
    expect(o.bullish).toHaveLength(0);
  });

  it('確認後現價回到關鍵價另一側要標 wrongSide，但不隱藏', () => {
    const o = patternOutlook(wrap([pat({ neckline: 110 })], 105));
    expect(o.bullish).toHaveLength(1);
    expect(o.bullish[0].wrongSide).toBe(true);
    const ok = patternOutlook(wrap([pat({ neckline: 100 })], 105));
    expect(ok.bullish[0].wrongSide).toBe(false);
  });

  it('形成中的型態不標 wrongSide，也不受確認天數限制', () => {
    const o = patternOutlook(wrap([pat({ status: 'forming', confirmed_at: '', neckline: 110 })], 105));
    expect(o.bullish[0].confirmed).toBe(false);
    expect(o.bullish[0].wrongSide).toBe(false);
  });
});
