// 乖離與回檔的歷史統計快照。數字由後端 repo 的 analysis/bias_study 產生（analyze.py → result.json），
// 這個檔案是照 result.json 轉出來的，不會自己更新：資料變了要重跑再回來改，
// 畫面上寫的日期、樣本與限制不能拿掉。
//
// 做法：成交值前 300 檔（實際可用 296 檔）的 Yahoo 還原日 K，約 10 年（2016-12～2026-12）。
// 乖離 = 收盤 ÷ N 日均線 − 1；事件是「乖離落在某個區間的每一天」，從當天收盤往後看。
//   ddMed  之後 N 日內收盤相對當天收盤的最低點，取中位數（%，負數，越負回檔越深）。用收盤不用盤中低點。
//   ddQ25  回檔最差的四分之一的分界（%）：四次裡有一次比這個更深。
//   p5／p10  N 日內回檔至少 5%／10% 的比例（%）。
//   retMed／win  N 日後收盤報酬的中位數與上漲比例（%）。

export interface BiasHorizon {
  ddMed: number;
  ddQ25: number;
  p5: number;
  p10: number;
  retMed: number;
  win: number;
}

export interface BiasBucket {
  /** 乖離下緣（%，含）。 */
  lo: number;
  /** 乖離上緣（%，不含）；null＝沒有上限。 */
  hi: number | null;
  /** 落在這個區間的股日數（相鄰日重疊，不是獨立事件數）。 */
  n: number;
  h5: BiasHorizon;
  h10: BiasHorizon;
  h20: BiasHorizon;
}

export const BIAS_STUDY = {
  asOf: '2026-12-02',
  stocks: 296,
  /** 對照組：全部交易日，不分乖離。 */
  base: { n: 665421, h5: { ddMed: -1.4, ddQ25: -3.8, p5: 18, p10: 5, retMed: 0.2, win: 51 }, h10: { ddMed: -2.4, ddQ25: -5.8, p5: 29, p10: 11, retMed: 0.4, win: 52 }, h20: { ddMed: -3.7, ddQ25: -8.6, p5: 42, p10: 20, retMed: 0.8, win: 54 } } as Omit<BiasBucket, 'lo' | 'hi'>,
  /** 5 日乖離的區間。 */
  b5: [
  { lo: 0, hi: 2, n: 225849, h5: { ddMed: -1.2, ddQ25: -3.0, p5: 13, p10: 3, retMed: 0.0, win: 49 }, h10: { ddMed: -1.9, ddQ25: -4.7, p5: 23, p10: 7, retMed: 0.3, win: 52 }, h20: { ddMed: -3.0, ddQ25: -7.1, p5: 35, p10: 15, retMed: 0.7, win: 54 } },
  { lo: 2, hi: 4, n: 68452, h5: { ddMed: -2.0, ddQ25: -4.4, p5: 21, p10: 5, retMed: 0.0, win: 49 }, h10: { ddMed: -3.0, ddQ25: -6.4, p5: 34, p10: 12, retMed: 0.5, win: 52 }, h20: { ddMed: -4.5, ddQ25: -9.4, p5: 47, p10: 23, retMed: 1.0, win: 54 } },
  { lo: 4, hi: 6, n: 24873, h5: { ddMed: -2.5, ddQ25: -5.5, p5: 28, p10: 8, retMed: 0.0, win: 49 }, h10: { ddMed: -3.8, ddQ25: -7.8, p5: 41, p10: 17, retMed: 0.7, win: 53 }, h20: { ddMed: -5.6, ddQ25: -11.1, p5: 53, p10: 29, retMed: 1.5, win: 54 } },
  { lo: 6, hi: 8, n: 12162, h5: { ddMed: -2.8, ddQ25: -6.5, p5: 34, p10: 11, retMed: -0.0, win: 49 }, h10: { ddMed: -4.3, ddQ25: -8.9, p5: 46, p10: 20, retMed: 0.7, win: 52 }, h20: { ddMed: -6.3, ddQ25: -12.2, p5: 57, p10: 33, retMed: 1.6, win: 54 } },
  { lo: 8, hi: 10, n: 6833, h5: { ddMed: -3.0, ddQ25: -6.9, p5: 36, p10: 13, retMed: 0.0, win: 49 }, h10: { ddMed: -4.6, ddQ25: -9.5, p5: 48, p10: 23, retMed: 0.8, win: 53 }, h20: { ddMed: -6.6, ddQ25: -13.1, p5: 58, p10: 36, retMed: 2.0, win: 55 } },
  { lo: 10, hi: 15, n: 5889, h5: { ddMed: -3.2, ddQ25: -7.9, p5: 39, p10: 17, retMed: 0.8, win: 53 }, h10: { ddMed: -4.9, ddQ25: -10.5, p5: 50, p10: 27, retMed: 2.1, win: 56 }, h20: { ddMed: -7.4, ddQ25: -14.3, p5: 60, p10: 39, retMed: 3.3, win: 57 } },
  { lo: 15, hi: null, n: 1434, h5: { ddMed: -3.0, ddQ25: -8.6, p5: 41, p10: 20, retMed: 2.3, win: 57 }, h10: { ddMed: -5.5, ddQ25: -12.0, p5: 52, p10: 32, retMed: 3.5, win: 58 }, h20: { ddMed: -8.3, ddQ25: -16.2, p5: 62, p10: 44, retMed: 7.4, win: 61 } },
  ] as BiasBucket[],
  /** 20 日乖離的區間。 */
  b20: [
  { lo: 0, hi: 5, n: 236522, h5: { ddMed: -1.2, ddQ25: -3.0, p5: 12, p10: 3, retMed: 0.0, win: 50 }, h10: { ddMed: -2.0, ddQ25: -4.6, p5: 23, p10: 7, retMed: 0.3, win: 52 }, h20: { ddMed: -3.1, ddQ25: -7.0, p5: 36, p10: 15, retMed: 0.5, win: 53 } },
  { lo: 5, hi: 10, n: 72970, h5: { ddMed: -2.0, ddQ25: -4.4, p5: 21, p10: 5, retMed: 0.0, win: 49 }, h10: { ddMed: -3.1, ddQ25: -6.6, p5: 35, p10: 12, retMed: 0.4, win: 52 }, h20: { ddMed: -4.7, ddQ25: -9.5, p5: 48, p10: 23, retMed: 0.9, win: 53 } },
  { lo: 10, hi: 15, n: 27164, h5: { ddMed: -2.7, ddQ25: -5.7, p5: 30, p10: 8, retMed: 0.0, win: 49 }, h10: { ddMed: -4.1, ddQ25: -8.0, p5: 43, p10: 17, retMed: 0.6, win: 52 }, h20: { ddMed: -5.9, ddQ25: -11.4, p5: 55, p10: 30, retMed: 1.3, win: 54 } },
  { lo: 15, hi: 20, n: 12212, h5: { ddMed: -3.1, ddQ25: -6.7, p5: 36, p10: 11, retMed: 0.1, win: 50 }, h10: { ddMed: -4.7, ddQ25: -9.2, p5: 48, p10: 22, retMed: 0.9, win: 53 }, h20: { ddMed: -6.9, ddQ25: -12.9, p5: 59, p10: 35, retMed: 1.5, win: 53 } },
  { lo: 20, hi: 30, n: 9330, h5: { ddMed: -3.6, ddQ25: -8.1, p5: 41, p10: 17, retMed: 0.4, win: 51 }, h10: { ddMed: -5.5, ddQ25: -10.8, p5: 53, p10: 28, retMed: 1.2, win: 54 }, h20: { ddMed: -7.9, ddQ25: -14.8, p5: 63, p10: 41, retMed: 2.1, win: 55 } },
  { lo: 30, hi: null, n: 3860, h5: { ddMed: -4.1, ddQ25: -9.6, p5: 46, p10: 23, retMed: 1.1, win: 54 }, h10: { ddMed: -6.7, ddQ25: -13.1, p5: 57, p10: 35, retMed: 3.3, win: 58 }, h20: { ddMed: -9.8, ddQ25: -17.6, p5: 67, p10: 49, retMed: 4.6, win: 57 } },
  ] as BiasBucket[],
};

/** 乖離（%）：收盤相對 N 日均線。資料不足 N 根回 null，不是 0。 */
export function computeBias(closes: number[], period: number): number | null {
  // closes 由舊到新。
  if (closes.length < period) return null;
  const window = closes.slice(closes.length - period);
  const ma = window.reduce((a, b) => a + b, 0) / period;
  if (ma <= 0) return null;
  return (closes[closes.length - 1] / ma - 1) * 100;
}

/**
 * 乖離落在哪一個區間。負的乖離（在均線之下）回 null：這份統計只看高於均線的情況，
 * 拿「漲多了會回檔多少」的數字去讀跌深的股票沒有意義。
 */
export function pickBiasBucket(buckets: BiasBucket[], bias: number | null): BiasBucket | null {
  if (bias == null || bias < 0) return null;
  return buckets.find((b) => bias >= b.lo && (b.hi == null || bias < b.hi)) ?? null;
}

export function biasBucketLabel(bucket: BiasBucket): string {
  return bucket.hi == null ? `${bucket.lo}% 以上` : `${bucket.lo}～${bucket.hi}%`;
}
