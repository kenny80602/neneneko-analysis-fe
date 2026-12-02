import { getDailyQuoteHistory } from '../api/dailyQuote';
import { getInstitutionalHistory } from '../api/institutional';
import { getMarginHistory } from '../api/margin';
import { getRevenueHistory } from '../api/revenue';
import { getValuationHistory } from '../api/valuation';
import { useAsyncData } from './useAsyncData';

/** 一檔的對比所需：收盤要拉長一點畫走勢，其餘只要最新幾筆。 */
export const SNAPSHOT_QUOTE_LIMIT = 250;
/** 法人 20 日累計用的天數。 */
export const INSTITUTIONAL_DAYS = 20;
/** 雷達圖的法人軸要跟自己的歷史比，所以多抓一些；落地多久就有多久，不足時那一軸顯示資料不足。 */
export const INSTITUTIONAL_HISTORY = 250;

/**
 * 並排比較用的單檔資料。五支端點各自載入、各自失敗：
 * 法人只有上市、融資券與估值不是每檔都有，其中一支掛了不該讓整欄消失，
 * 呼叫端依各自的 error 在那一格顯示破折號。
 */
export function useSymbolSnapshot(symbol: string) {
  const enabled = !!symbol;
  const quotes = useAsyncData(
    () => getDailyQuoteHistory(symbol, { limit: SNAPSHOT_QUOTE_LIMIT }),
    [symbol],
    { enabled }
  );
  const institutional = useAsyncData(
    () => getInstitutionalHistory(symbol, { limit: INSTITUTIONAL_HISTORY }),
    [symbol],
    { enabled }
  );
  const valuation = useAsyncData(() => getValuationHistory(symbol, { limit: 1 }), [symbol], {
    enabled,
  });
  const revenue = useAsyncData(() => getRevenueHistory(symbol, { limit: 1 }), [symbol], {
    enabled,
  });
  // 籌碼軸要跟自己的歷史比，所以也多抓一些；對照表只取最新那一筆（後端由新到舊）。
  const margin = useAsyncData(() => getMarginHistory(symbol, { limit: INSTITUTIONAL_HISTORY }), [symbol], {
    enabled,
  });

  return { quotes, institutional, valuation, revenue, margin };
}
