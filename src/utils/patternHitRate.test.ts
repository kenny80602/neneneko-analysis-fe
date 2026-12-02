import { patternHitRate } from './patterns';

describe('patternHitRate', () => {
  it('W 底看漲：265／400', () => {
    expect(patternHitRate('double_bottom', 'up')).toMatchObject({ hit: 265, total: 400 });
  });
  it('方向不同是不同的統計，沒列的組合回 null 不拿別的方向頂替', () => {
    expect(patternHitRate('double_bottom', 'down')).toBeNull();
    expect(patternHitRate('rectangle', 'up')).toBeNull();
  });
  it('沒有慣用目標的型態沒有統計', () => {
    expect(patternHitRate('spire_top', 'down')).toBeNull();
    expect(patternHitRate('v_bottom', 'up')).toBeNull();
  });
  it('區間包住點估計', () => {
    for (const [k, d] of [['double_top', 'down'], ['triple_bottom', 'up'], ['rectangle', 'down']]) {
      const r = patternHitRate(k, d)!;
      const p = (r.hit / r.total) * 100;
      expect(p).toBeGreaterThanOrEqual(r.lo);
      expect(p).toBeLessThanOrEqual(r.hi);
    }
  });
});
