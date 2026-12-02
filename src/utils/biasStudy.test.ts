import { BIAS_STUDY, biasBucketLabel, computeBias, pickBiasBucket } from './biasStudy';

describe('computeBias', () => {
  it('收盤高於均線時為正', () => {
    // 前四天 100、最後一天 110：5 日均線 102，乖離 = 110/102 - 1。
    expect(computeBias([100, 100, 100, 100, 110], 5)).toBeCloseTo((110 / 102 - 1) * 100, 6);
  });
  it('資料不足回 null 不是 0', () => {
    expect(computeBias([100, 101], 5)).toBeNull();
  });
});

describe('pickBiasBucket', () => {
  it('落在對應區間，上緣不含', () => {
    expect(pickBiasBucket(BIAS_STUDY.b20, 12)?.lo).toBe(10);
    expect(pickBiasBucket(BIAS_STUDY.b20, 15)?.lo).toBe(15);
    expect(pickBiasBucket(BIAS_STUDY.b20, 99)?.hi).toBeNull();
  });
  it('在均線之下或沒有值不給區間', () => {
    expect(pickBiasBucket(BIAS_STUDY.b20, -3)).toBeNull();
    expect(pickBiasBucket(BIAS_STUDY.b20, null)).toBeNull();
  });
  it('區間標籤', () => {
    expect(biasBucketLabel(BIAS_STUDY.b20[1])).toBe('5～10%');
    expect(biasBucketLabel(BIAS_STUDY.b20[BIAS_STUDY.b20.length - 1])).toBe('30% 以上');
  });
});
