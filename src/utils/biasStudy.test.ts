import { BIAS_STUDY, INDEX_BIAS_STUDY, biasBucketLabel, computeBias, pickBiasBucket } from './biasStudy';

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

describe('兩份統計的結構', () => {
  it('每個區間的下緣遞增、最後一個沒有上限，對照組有樣本', () => {
    for (const study of [BIAS_STUDY, INDEX_BIAS_STUDY]) {
      for (const buckets of [study.b5, study.b20]) {
        const los = buckets.map((b) => b.lo);
        expect([...los].sort((a, b) => a - b)).toEqual(los);
        expect(buckets[buckets.length - 1].hi).toBeNull();
      }
      expect(study.base.n).toBeGreaterThan(1000);
    }
  });
  it('指數的回檔門檻比個股小，而且會標樣本少', () => {
    expect(INDEX_BIAS_STUDY.dropA).toBeLessThan(BIAS_STUDY.dropA);
    expect(INDEX_BIAS_STUDY.minSamples).toBeGreaterThan(0);
  });
});
