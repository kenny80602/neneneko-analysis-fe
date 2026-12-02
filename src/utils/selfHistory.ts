import { DailyQuote, InstitutionalTrading, MarginBalance } from '../api/types';

/** 一個軸：目前的原始讀數，以及它在「這一檔自己的歷史」裡排在哪（0～100）。 */
export interface SelfHistoryAxis {
  /** 原始讀數（動能、波動、趨勢是 %，法人是占成交量 %，籌碼是融資餘額張數）。null＝資料不足，不是 0。 */
  value: number | null;
  /** 目前讀數在自己歷史分布裡的百分位。null＝歷史樣本不足。 */
  percentile: number | null;
  /** 歷史樣本數，給畫面標出來。 */
  samples: number;
}

export interface SelfHistoryMetrics {
  institutional: SelfHistoryAxis;
  momentum: SelfHistoryAxis;
  volatility: SelfHistoryAxis;
  /** 趨勢：收盤相對 60 日均線的乖離（%）。 */
  trend: SelfHistoryAxis;
  /** 籌碼：融資餘額（張）。融資只有登記個股才收、而且從開始收集才有，歷史常常不夠。 */
  chip: SelfHistoryAxis;
}

/** 滾動視窗長度（交易日）。20 日＝約一個月，跟畫面上其他「近 20 日」一致。 */
export const HISTORY_WINDOW = 20;
/** 歷史樣本少於這個數字就不給百分位：樣本太少的百分位只是雜訊。 */
export const HISTORY_MIN_SAMPLES = 40;

/** 趨勢軸的均線天數：季線（60 日）。 */
export const TREND_MA = 60;

const EMPTY: SelfHistoryAxis = { value: null, percentile: null, samples: 0 };

/** 目前值在歷史分布裡的百分位：歷史值中小於等於它的比例。 */
export function percentileRank(history: number[], latest: number): number | null {
  if (history.length < HISTORY_MIN_SAMPLES) return null;
  const below = history.filter((v) => v <= latest).length;
  return (below / history.length) * 100;
}

function axisFrom(series: number[]): SelfHistoryAxis {
  if (series.length === 0) return EMPTY;
  const latest = series[series.length - 1];
  return { value: latest, percentile: percentileRank(series, latest), samples: series.length };
}

const std = (values: number[]): number => {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length);
};

/**
 * 動能與波動來自收盤價，法人來自三大法人買賣超占成交量。
 *
 * 三個軸都是「現在相對自己過去」的位置，不是好壞：動能高＝近 20 日漲得比這檔自己平常多，
 * 波動高＝近來比自己平常更晃，兩者都不代表該買或該賣。也因此**不合成分數、不畫面積**——
 * 波動高不是好事，把它跟動能圍成同一塊面積比大小沒有意義。
 *
 * 除權息日的漲跌不是真的漲跌（change 為 0、價格被調整），那一天的日報酬跳過，
 * 20 日報酬則照收盤算（未還原權值，區間內有配息會被當成一次下跌）。
 */
export function computeSelfHistory(
  quotes: DailyQuote[],
  institutional: InstitutionalTrading[],
  margin: MarginBalance[] = []
): SelfHistoryMetrics {
  const bars = quotes
    .filter((q) => q.traded && q.close > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  // 動能：20 日報酬（%）。
  const momentum: number[] = [];
  for (let i = HISTORY_WINDOW; i < bars.length; i++) {
    momentum.push((bars[i].close / bars[i - HISTORY_WINDOW].close - 1) * 100);
  }

  // 波動：20 個日報酬的標準差（%）。
  const daily: (number | null)[] = bars.map((q, i) =>
    i === 0 || q.ex_dividend ? null : (q.close / bars[i - 1].close - 1) * 100
  );
  const volatility: number[] = [];
  for (let i = HISTORY_WINDOW; i < daily.length; i++) {
    const win = daily.slice(i - HISTORY_WINDOW + 1, i + 1);
    if (win.some((v) => v === null)) continue;
    volatility.push(std(win as number[]));
  }

  // 法人：近 20 日買賣超合計 ÷ 同期成交量（%）。只取兩邊都有資料的日子。
  const instByDate = new Map(institutional.map((r) => [r.date, r.total_net]));
  const aligned = bars
    .filter((q) => instByDate.has(q.date) && q.volume > 0)
    .map((q) => ({ net: instByDate.get(q.date) as number, volume: q.volume }));
  const inst: number[] = [];
  for (let i = HISTORY_WINDOW - 1; i < aligned.length; i++) {
    const win = aligned.slice(i - HISTORY_WINDOW + 1, i + 1);
    const volume = win.reduce((a, b) => a + b.volume, 0);
    inst.push((win.reduce((a, b) => a + b.net, 0) / volume) * 100);
  }

  // 趨勢：收盤相對 60 日均線的乖離（%）。
  const trend: number[] = [];
  for (let i = TREND_MA - 1; i < bars.length; i++) {
    let sum = 0;
    for (let j = i - TREND_MA + 1; j <= i; j++) sum += bars[j].close;
    trend.push((bars[i].close / (sum / TREND_MA) - 1) * 100);
  }

  // 籌碼：融資餘額（張）在自己歷史裡的位置，跟價格軸一樣是「相對自己」。
  // 融資餘額高代表槓桿多、散戶加碼，不代表好或壞。
  const chip = [...margin]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((row) => row.margin_balance)
    .filter((v) => Number.isFinite(v));

  return {
    institutional: axisFrom(inst),
    momentum: axisFrom(momentum),
    volatility: axisFrom(volatility),
    trend: axisFrom(trend),
    chip: axisFrom(chip),
  };
}

export interface ChipRadarMetrics {
  /** 外資、投信、自營商：近 20 日買賣超 ÷ 同期成交量（%）。 */
  foreign: SelfHistoryAxis;
  trust: SelfHistoryAxis;
  dealers: SelfHistoryAxis;
  /** 融資餘額、融券餘額（張）在自己歷史裡的位置。 */
  margin: SelfHistoryAxis;
  short: SelfHistoryAxis;
}

/**
 * 籌碼雷達：三大法人各自一軸，加上融資與融券餘額。每一軸都是「現在在這一檔自己歷史裡的百分位」。
 *
 * 法人的讀數是買賣超占成交量，不是買賣超股數：股數大的股票永遠比較大，
 * 跟自己歷史比的時候兩者其實一樣，但占比才跟別的軸同一種單位（%），看起來才不會像另一個世界。
 * 買賣超正負都有意義（賣超也有位置），所以位置高＝買超得比自己平常多，位置低＝賣超得比平常多。
 * 融資、融券用餘額的水準，不是增減：增減的歷史分布太尖，餘額才看得出「現在槓桿多還是少」。
 * 借券賣出沒有放進來：後端目前沒有把借券餘額開給前端。
 */
export function computeChipRadar(
  quotes: DailyQuote[],
  institutional: InstitutionalTrading[],
  margin: MarginBalance[] = []
): ChipRadarMetrics {
  const bars = quotes.filter((q) => q.traded && q.close > 0).sort((a, b) => a.date.localeCompare(b.date));
  const flow = (pick: (row: InstitutionalTrading) => number): SelfHistoryAxis => {
    const byDate = new Map(institutional.map((r) => [r.date, pick(r)]));
    const aligned = bars
      .filter((q) => byDate.has(q.date) && q.volume > 0)
      .map((q) => ({ net: byDate.get(q.date) as number, volume: q.volume }));
    const series: number[] = [];
    for (let i = HISTORY_WINDOW - 1; i < aligned.length; i++) {
      const win = aligned.slice(i - HISTORY_WINDOW + 1, i + 1);
      const volume = win.reduce((a, b) => a + b.volume, 0);
      series.push((win.reduce((a, b) => a + b.net, 0) / volume) * 100);
    }
    return axisFrom(series);
  };
  const level = (pick: (row: MarginBalance) => number): SelfHistoryAxis =>
    axisFrom(
      [...margin]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map(pick)
        .filter((v) => Number.isFinite(v))
    );
  return {
    foreign: flow((r) => r.foreign_excluding_dealers.net),
    trust: flow((r) => r.investment_trust.net),
    dealers: flow((r) => r.dealers_net),
    margin: level((r) => r.margin_balance),
    short: level((r) => r.short_balance),
  };
}
