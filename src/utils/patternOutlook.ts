import { ChartPattern, ChartPatterns } from '../api/types';
import { retiredPatternIds } from './patterns';

export interface OutlookItem {
  id: number;
  pattern: ChartPattern;
  /** 還沒確認＝條件句（站上／跌破關鍵價才算），已確認＝現況。 */
  confirmed: boolean;
  /** 確認後現價已經回到關鍵價的另一側（看漲的現價低於關鍵價、看跌的高於）：型態可能失效，只標出來不隱藏。 */
  wrongSide: boolean;
  /** 方向未定的整理（箱型、對稱三角、喇叭）的上下緣；其他型態是 null。 */
  upper: number | null;
  lower: number | null;
}

export interface PatternOutlook {
  close: number;
  bullish: OutlookItem[];
  bearish: OutlookItem[];
  /** 方向未定：還沒突破的箱型、對稱三角形、喇叭波。 */
  neutral: OutlookItem[];
}

const DAY = 24 * 60 * 60 * 1000;

/**
 * 把後端偵測的型態整理成「看漲／看跌各自要等什麼、目標在哪」，全部用價位（指數是點）。
 *
 * 只留還有意義的：
 *  - 沒失敗、是主要判讀；
 *  - 目標已經碰到而且有新型態接手的不留（見 retiredPatternIds）；目標碰到了就算完成，也不留；
 *  - 已確認的只留最近 liveDays 天內確認的——更早的早已是歷史，不是「現在的情境」。
 * 形成中的型態不預設立場，所以寫成條件句，由呼叫端決定措辭。
 */
export function patternOutlook(patterns: ChartPatterns, liveDays = 90): PatternOutlook {
  const retired = retiredPatternIds(patterns.patterns);
  const end = Date.parse(patterns.to);
  const close = patterns.last_close;
  const out: PatternOutlook = { close, bullish: [], bearish: [], neutral: [] };

  patterns.patterns.forEach((pattern, id) => {
    if (pattern.failed || !pattern.primary || retired.has(id)) return;
    const confirmed = pattern.status === 'confirmed';
    if (confirmed) {
      if (pattern.outcome?.target_hit) return;
      const at = Date.parse(pattern.confirmed_at);
      if (!Number.isNaN(end) && !Number.isNaN(at) && end - at > liveDays * DAY) return;
    }
    const wrongSide =
      confirmed &&
      pattern.neckline > 0 &&
      ((pattern.direction === 'up' && close < pattern.neckline) ||
        (pattern.direction === 'down' && close > pattern.neckline));

    let upper: number | null = null;
    let lower: number | null = null;
    if (pattern.direction === 'neutral' && pattern.lines.length > 0) {
      const ends = pattern.lines.map((line) => line.to.price);
      upper = Math.max(...ends);
      lower = Math.min(...ends);
    }
    const item: OutlookItem = { id, pattern, confirmed, wrongSide, upper, lower };
    if (pattern.direction === 'up') out.bullish.push(item);
    else if (pattern.direction === 'down') out.bearish.push(item);
    else out.neutral.push(item);
  });
  return out;
}
