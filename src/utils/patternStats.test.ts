import { ChartPattern } from '../api/types';
import { summarizePatterns } from './patternStats';

const make = (over: Partial<ChartPattern>, a5: number | null, a20: number | null): ChartPattern =>
  ({
    kind: 'double_bottom',
    status: 'confirmed',
    direction: 'up',
    primary: true,
    failed: false,
    target: 100,
    outcome: { after_5_pct: a5, after_20_pct: a20, target_hit: false, target_hit_at: '', elapsed: 20 },
    ...over,
  } as ChartPattern);

describe('summarizePatterns', () => {
  it('失敗的型態留著、同段走勢的重複名字濾掉', () => {
    const stats = summarizePatterns([
      make({}, 2, 5),
      make({ failed: true, primary: false }, -3, -4),
      make({ primary: false }, 9, 9), // 重複名字，不算
      make({ status: 'forming', outcome: null }, 0, 0), // 形成中，不算
    ]);
    expect(stats).toHaveLength(1);
    expect(stats[0].count).toBe(2);
    expect(stats[0].failed).toBe(1);
    expect(stats[0].win5).toBe(50);
    expect(stats[0].avg5).toBe(-0.5);
  });

  it('還沒走到的日子不算分母，平盤不算贏，看跌要收跌才贏', () => {
    const stats = summarizePatterns([
      make({}, 0, null),
      make({ direction: 'down', kind: 'double_top' }, -2, null),
    ]);
    const up = stats.find((s) => s.kind === 'double_bottom');
    const down = stats.find((s) => s.kind === 'double_top');
    expect(up?.win5).toBe(0);
    expect(up?.win20).toBeNull();
    expect(up?.n20).toBe(0);
    expect(down?.win5).toBe(100);
  });
});
