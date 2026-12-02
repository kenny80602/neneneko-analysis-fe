import { DASH, formatNumber, formatPercent, formatSignedPercent } from './format';
import { ChipRadarMetrics, HISTORY_WINDOW, SelfHistoryAxis, SelfHistoryMetrics, TREND_MA } from './selfHistory';

export interface SelfHistoryAxisSpec<K extends string = keyof SelfHistoryMetrics> {
  key: K;
  label: string;
  /** 這一軸在量什麼，放在標籤旁。 */
  hint: string;
  /** 原始讀數怎麼顯示。null＝資料不足，一律破折號，不是 0。 */
  format: (value: number | null) => string;
}

/**
 * 五個軸的順序、說明與讀數格式，雷達圖與點狀圖共用同一份（順序是雷達圖順時針：法人、動能、波動、趨勢、籌碼）。
 * 每一軸都是「現在的讀數在這一檔自己歷史裡的百分位」，不是跟別檔比、也不是好壞。
 */
export const SELF_HISTORY_AXES: SelfHistoryAxisSpec[] = [
  { key: 'institutional', label: '法人', hint: `近 ${HISTORY_WINDOW} 日三大法人買賣超 ÷ 同期成交量`, format: (v) => (v == null ? DASH : formatSignedPercent(v)) },
  { key: 'momentum', label: '動能', hint: `近 ${HISTORY_WINDOW} 日報酬`, format: (v) => (v == null ? DASH : formatSignedPercent(v)) },
  { key: 'volatility', label: '波動', hint: `近 ${HISTORY_WINDOW} 日日報酬標準差`, format: (v) => (v == null ? DASH : formatPercent(v)) },
  { key: 'trend', label: '趨勢', hint: `收盤相對 ${TREND_MA} 日均線的乖離`, format: (v) => (v == null ? DASH : formatSignedPercent(v)) },
  { key: 'chip', label: '籌碼', hint: '融資餘額（張）', format: (v) => (v == null ? DASH : `${formatNumber(v)} 張`) },
];

/** 五個軸的位置（0～100）依雷達圖順序排成陣列；沒有資料的軸是 null。 */
export function axisPositions(metrics: SelfHistoryMetrics): (number | null)[] {
  return SELF_HISTORY_AXES.map((spec) => (metrics[spec.key] as SelfHistoryAxis).percentile);
}

/** 籌碼雷達的五個軸：三大法人各一軸，加融資與融券餘額。 */
export const CHIP_RADAR_AXES: SelfHistoryAxisSpec<keyof ChipRadarMetrics>[] = [
  { key: 'foreign', label: '外資', hint: `近 ${HISTORY_WINDOW} 日買賣超 ÷ 同期成交量`, format: (v) => (v == null ? DASH : formatSignedPercent(v)) },
  { key: 'trust', label: '投信', hint: `近 ${HISTORY_WINDOW} 日買賣超 ÷ 同期成交量`, format: (v) => (v == null ? DASH : formatSignedPercent(v)) },
  { key: 'dealers', label: '自營商', hint: `近 ${HISTORY_WINDOW} 日買賣超 ÷ 同期成交量`, format: (v) => (v == null ? DASH : formatSignedPercent(v)) },
  { key: 'margin', label: '融資', hint: '融資餘額（張）', format: (v) => (v == null ? DASH : `${formatNumber(v)} 張`) },
  { key: 'short', label: '融券', hint: '融券餘額（張）', format: (v) => (v == null ? DASH : `${formatNumber(v)} 張`) },
];

export function chipAxisPositions(metrics: ChipRadarMetrics): (number | null)[] {
  return CHIP_RADAR_AXES.map((spec) => metrics[spec.key].percentile);
}
