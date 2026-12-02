import { ReactNode, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import PageHeader from '../components/PageHeader';
import BrokerTargetCell from '../components/BrokerTargetCell';
import PageState from '../components/PageState';
import ScoreBadges from '../components/ScoreBadges';
import {
  FALLBACK_SYMBOLS,
  MACRO_DIGITS,
  MACRO_META,
  macroDirection,
} from '../components/MacroIndicatorCard';
import StatCard from '../components/StatCard';
import CreditChart, { CreditSeries, NEAR_PEAK_PCT, peakStat } from '../components/CreditChart';
import { getMacroIndicators } from '../api/macroIndicators';
import { getWorldIndices } from '../api/worldIndex';
import { getMarketCredit, getMarketIndexKD, getMarketIndexPatterns, getMarketMarginSummaries } from '../api/margin';
import PriceChart from '../components/PriceChart';
import { KD_HIGH, KD_NEAR, kdLevel } from '../utils/kd';
import {
  getTPExAmountRanks,
  getTPExMarketHighlight,
  getTPExPriceAdvanced,
  getTPExPriceDeclined,
} from '../api/tpex';
import {
  getLatestTWSEInstitutionalSummaries,
  getTWSEAdvanceDeclineSummaries,
  getTWSEMarketTradings,
  getTWSETradeValueRanks,
  getTWSEVolumeRanks,
} from '../api/twse';
import { IndexKDDay, Market as MarketCode, MarketMarginSummary, TWSEVolumeRank } from '../api/types';
import { bollinger, Candle, percentB } from '../utils/chart';
import BiasPullbackCard from '../components/BiasPullbackCard';
import IndexOutlookCard from '../components/IndexOutlookCard';
import LevelScenarioCard from '../components/LevelScenarioCard';
import { INDEX_BIAS_STUDY } from '../utils/biasStudy';
import { useSymbol } from '../context/SymbolContext';
import { useAsyncData } from '../hooks/useAsyncData';
import { useStockScores } from '../hooks/useStockScores';
import {
  DASH,
  daysAgo,
  formatAmount,
  formatNumber,
  formatPercent,
  formatPrice,
  formatShareToLot,
  formatSigned,
  formatSignedPercent,
  formatThousandTWD,
  marketLabel,
  quoteColor,
} from '../utils/format';

// 大盤總覽。這一整頁都是「即時打交易所 OpenAPI」、不落地且受上游限流，
// 所以一律不輪詢，要更新請按右上角重新整理。

type TwseSort = 'volume' | 'value' | 'gain' | 'loss';
type TpexSide = 'advanced' | 'declined' | 'amount';

// 上櫃排行顯示幾檔。跟上市那張（上游固定給二十名）對齊，兩邊長度才不會差一大截。
const TOP_N = 20;

/**
 * 成交量排行沒給漲跌幅，用漲跌點數回推：昨收 = 收盤 − 漲跌。
 *
 * 昨收算出來不是正數就回 null（新上市首日、當日無成交）。
 * ⚠️ 上游這支沒有除權息旗標，除權息當天的漲跌跟前一日沒有可比性，這個百分比會失真。
 */
function toChangePercent(row: TWSEVolumeRank): number | null {
  const previousClose = row.close - row.change;
  if (previousClose <= 0) return null;
  return (row.change / previousClose) * 100;
}

const cardClass = 'bg-surface-container-lowest border border-outline-variant rounded-xl shadow-sm';
const thClass =
  'p-2 font-label-caps text-label-caps text-on-surface-variant uppercase whitespace-nowrap';
const tabClass = (active: boolean) =>
  active
    ? 'px-3 py-1 rounded font-body-sm text-body-sm bg-primary text-on-primary transition-colors'
    : 'px-3 py-1 rounded font-body-sm text-body-sm text-on-surface-variant hover:text-primary hover:bg-surface-container transition-colors';

export default function Market() {
  const navigate = useNavigate();
  const { setSymbol } = useSymbol();

  const twse = useAsyncData(() => getTWSEMarketTradings(), []);
  const advanceDecline = useAsyncData(() => getTWSEAdvanceDeclineSummaries(), []);
  // 這一支會自己往回找最近一個有資料的交易日，所以假日進來也看得到上一個交易日的數字。
  // 同一頁其他區塊的上游端點都不吃日期，做不到同樣的事，休市時仍然是空的。
  const institutional = useAsyncData(() => getLatestTWSEInstitutionalSummaries(), []);
  const tpex = useAsyncData(() => getTPExMarketHighlight(), []);
  const [twseSort, setTwseSort] = useState<TwseSort>('volume');

  // 成交量榜與成交金額榜是兩支端點（金額榜要抓整包收盤行情，比較慢）。兩份都載入：
  // 「成交量與成交金額都在前 20 名」要拿兩份榜單對照才標得出來，只載入目前看的那一份做不到。
  // 漲幅／跌幅是把成交量那 20 檔重排，不需要另外的資料來源。
  const volumeRanks = useAsyncData(() => getTWSEVolumeRanks(), []);
  const tradeValueRanks = useAsyncData(() => getTWSETradeValueRanks(), []);
  // 大盤融資融券。這一支跟同頁其他區塊不同，讀的是後端落地的資料而不是即時打上游，
  // 所以假日與盤中一樣看得到最近一個交易日，不必像三大法人那樣自己往回找。
  const margin = useAsyncData(() => getMarketMarginSummaries(), []);

  const [tpexSide, setTpexSide] = useState<TpexSide>('advanced');

  // 漲幅榜與跌幅榜是兩支端點，只抓目前這一頁要看的那支——
  // 兩支都先抓等於每次進首頁都多打一次上游，而使用者多半只看其中一邊。
  const movers = useAsyncData(
    () => (tpexSide === 'advanced' ? getTPExPriceAdvanced() : getTPExPriceDeclined()),
    [tpexSide],
    { enabled: tpexSide !== 'amount' }
  );
  // 成交值榜同理，切到那一頁才發請求。
  const amountRanks = useAsyncData(() => getTPExAmountRanks(), [tpexSide], {
    enabled: tpexSide === 'amount',
  });

  // 上游那兩支雖然叫「排行」，回來卻是照代號排的（實測 3066 +9.95% 排在 3441 +9.96% 前面），
  // 所以名次要自己排。漲幅榜由大到小、跌幅榜由小到大（跌幅是負數，跌最多的排前面）。
  //
  // 也只留前 TOP_N 檔：上游是把整個榜單一次回來（動輒好幾十檔），全列出來會蓋掉旁邊那張表，
  // 而且看排行的人只在意前幾名。截掉幾檔有在註腳講明。
  const rankedMovers = useMemo(() => {
    const rows = [...(movers.data ?? [])];
    rows.sort((a, b) =>
      tpexSide === 'advanced'
        ? b.change_percent - a.change_percent
        : a.change_percent - b.change_percent
    );
    return rows.slice(0, TOP_N);
  }, [movers.data, tpexSide]);

  // 名次自己依成交值重排，不信上游的 rank 欄位順序（同漲跌幅榜實測過不照榜單順序回）。
  // 只留最新那一天：這組上游標明是「歷史」排行，同一份裡混到不同日期的話，
  // 把兩天的成交值排在同一張榜上沒有意義。
  const rankedAmounts = useMemo(() => {
    const rows = amountRanks.data ?? [];
    const latest = rows.reduce((max, row) => (row.date > max ? row.date : max), '');
    return rows
      .filter((row) => row.date === latest)
      .sort((a, b) => b.trading_amount - a.trading_amount)
      .slice(0, TOP_N);
  }, [amountRanks.data]);

  // 融資融券只顯示最新一個交易日，一個市場一列。
  //
  // 後端回的是最近 90 天、日期由新到舊，這裡取「最新那一天」的那幾列而不是前兩筆：
  // 上櫃那份是後來才接的，早期只有上市，寫死兩筆會在那種日子把前一天的上市也算進來。
  const latestMargin = useMemo(() => {
    const items = margin.data?.items ?? [];
    if (items.length === 0) return [] as MarketMarginSummary[];
    return items.filter((row) => row.date === items[0].date);
  }, [margin.data]);

  // 上游回的是陣列且日期由舊到新不一定固定，取最後一筆當「最新」不保險，
  // 直接依日期字串（YYYY-MM-DD 可字典序比較）挑最大的那筆。
  const latestTwse = twse.data?.reduce(
    (latest, row) => (!latest || row.date > latest.date ? row : latest),
    undefined as (typeof twse.data)[number] | undefined
  );

  // 漲跌家數分「整體市場」與「股票」等統計範圍，兩者不可相加；這裡只取股票那列。
  const stockAdvanceDecline = advanceDecline.data?.find((row) => row.category.includes('股票'));

  // 加權指數的漲跌幅上游只給點數，百分比同樣用昨日指數回推。
  const taiexPercent = latestTwse
    ? (() => {
        const previous = latestTwse.taiex - latestTwse.index_change;
        return previous > 0 ? (latestTwse.index_change / previous) * 100 : null;
      })()
    : null;

  const rankedTwse = useMemo(() => {
    if (twseSort === 'value') {
      // 上游已排好。除權息當天的漲跌沒有可比性（Change 是 0），百分比留空不要顯示 0%。
      return (tradeValueRanks.data ?? []).map((row) => {
        const previousClose = row.close - row.change;
        return {
          symbol: row.symbol,
          name: row.name,
          close: row.close,
          changePercent:
            row.ex_dividend || previousClose <= 0 ? null : (row.change / previousClose) * 100,
          metric: formatAmount(row.trade_value),
        };
      });
    }
    const rows = (volumeRanks.data ?? []).map((row) => ({
      symbol: row.symbol,
      name: row.name,
      close: row.close,
      changePercent: toChangePercent(row),
      metric: formatShareToLot(row.trade_volume),
    }));
    // 上游本來就是依成交量排好的，這個選項不重排。
    if (twseSort === 'volume') return rows;
    return [...rows].sort((a, b) => {
      // 算不出漲跌幅的一律排最後，不要因為排序方向跑到最前面擋住有資料的列。
      if (a.changePercent == null && b.changePercent == null) return 0;
      if (a.changePercent == null) return 1;
      if (b.changePercent == null) return -1;
      return twseSort === 'gain'
        ? b.changePercent - a.changePercent
        : a.changePercent - b.changePercent;
    });
  }, [volumeRanks.data, tradeValueRanks.data, twseSort]);

  const twseSource = twseSort === 'value' ? tradeValueRanks : volumeRanks;

  // 三面向評分。上市與上櫃各發一次（各自最多 20 檔），而不是每列各問一次。
  // 評分失敗不擋榜單：那一欄退成破折號，榜單照常可讀。
  const twseScores = useStockScores(rankedTwse.map((row) => row.symbol));
  const tpexScores = useStockScores(
    (tpexSide === 'amount' ? rankedAmounts : rankedMovers).map((row) => row.symbol)
  );

  // 同時在成交量前 20 與成交金額前 20 的代號。兩份榜單都載入成功才算：只有一份有資料時，
  // 「交集是空的」跟「還不知道」不一樣，不能讓使用者以為今天沒有這種股票。
  const bothTop = useMemo(() => {
    const volume = volumeRanks.data ?? [];
    const value = tradeValueRanks.data ?? [];
    if (volume.length === 0 || value.length === 0) return new Set<string>();
    const inValue = new Set(value.map((row) => row.symbol));
    return new Set(volume.filter((row) => inValue.has(row.symbol)).map((row) => row.symbol));
  }, [volumeRanks.data, tradeValueRanks.data]);
  const bothTopReady =
    (volumeRanks.data?.length ?? 0) > 0 &&
    (tradeValueRanks.data?.length ?? 0) > 0 &&
    !volumeRanks.error &&
    !tradeValueRanks.error;

  const loading = twse.loading || advanceDecline.loading || institutional.loading || tpex.loading;
  const error = twse.error || advanceDecline.error || institutional.error || tpex.error;

  const reloadAll = () => {
    twse.reload();
    advanceDecline.reload();
    institutional.reload();
    tpex.reload();
    volumeRanks.reload();
    tradeValueRanks.reload();
    // reload 不看 enabled，兩支都叫的話沒在看的那一支也會打上游。
    if (tpexSide === 'amount') amountRanks.reload();
    else movers.reload();
    margin.reload();
  };

  // 點任何一列就把代號設成目前選取的檔並跳到個股總覽。
  const openSymbol = (symbol: string) => {
    setSymbol(symbol);
    navigate('/dashboard');
  };

  return (
    <>
      <PageHeader
        title="市場概況"
        icon="donut_large"
        subtitle={latestTwse?.date ? `資料日期 ${latestTwse.date}` : undefined}
        right={
          <button
            type="button"
            onClick={reloadAll}
            className="flex items-center justify-center gap-2 px-4 py-2 bg-surface border border-outline-variant rounded text-primary font-body-md text-body-md hover:bg-surface-container-low transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">refresh</span>
            重新整理
          </button>
        }
      />

      <div className="flex flex-col gap-stack-lg">
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          這一頁多數區塊是即時打交易所與櫃買中心的資料，不落地也不輪詢——上游有限流，要更新請按重新整理。
          假日與收盤資料還沒出來的時段那些區塊會是空的，那不是壞掉；三大法人那一區的上游吃日期，
          會自動退回最近一個有資料的交易日；融資融券則是讀已經收集下來的資料，任何時候都看得到最近一天。
        </p>

        {/* 國際區塊擺在台股前面：台股開盤前先看的是昨晚美股怎麼收、油價與 VIX
            動到哪裡，那才是決定今天怎麼開的東西。而且這兩區各自打不同的上游、
            自己失敗，不會被下面台股那幾區的載入狀態擋住。 */}
        <PremarketSection />

        {loading && !latestTwse && <PageState kind="loading" />}
        {error && !loading && <PageState kind="error" message={error} onRetry={reloadAll} />}

        {latestTwse && (
          <section className="flex flex-col gap-stack-md">
            <h2 className="font-headline-md text-headline-md text-primary">集中市場（上市）</h2>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter">
              <StatCard
                label="加權指數"
                icon="show_chart"
                value={formatNumber(latestTwse.taiex, 2)}
                valueClassName={quoteColor(latestTwse.index_change)}
                hint={`${formatSigned(latestTwse.index_change)}（${formatSignedPercent(
                  taiexPercent
                )}）`}
              />
              <StatCard
                label="成交金額"
                icon="payments"
                value={formatAmount(latestTwse.trade_value)}
                hint="元"
              />
              <StatCard
                label="成交股數"
                icon="bar_chart"
                value={formatAmount(latestTwse.trade_volume)}
                hint="股"
              />
              <StatCard
                label="成交筆數"
                icon="receipt"
                value={formatNumber(latestTwse.transaction_count)}
              />
            </div>

            {stockAdvanceDecline && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter">
                <StatCard
                  label="上漲"
                  icon="trending_up"
                  value={formatNumber(stockAdvanceDecline.rise_count)}
                  valueClassName="text-quote-up"
                  hint={`漲停 ${formatNumber(stockAdvanceDecline.limit_up_count)}`}
                />
                <StatCard
                  label="下跌"
                  icon="trending_down"
                  value={formatNumber(stockAdvanceDecline.decline_count)}
                  valueClassName="text-quote-down"
                  hint={`跌停 ${formatNumber(stockAdvanceDecline.limit_down_count)}`}
                />
                <StatCard
                  label="平盤"
                  icon="trending_flat"
                  value={formatNumber(stockAdvanceDecline.flat_count)}
                />
                <StatCard
                  label="未成交"
                  icon="do_not_disturb_on"
                  value={formatNumber(stockAdvanceDecline.unmatched_count)}
                  hint={stockAdvanceDecline.category}
                />
              </div>
            )}
          </section>
        )}

        {tpex.data && (
          <section className="flex flex-col gap-stack-md">
            <h2 className="font-headline-md text-headline-md text-primary">上櫃市場</h2>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter">
              <StatCard
                label="櫃買指數"
                icon="show_chart"
                value={formatNumber(tpex.data.close_index, 2)}
                valueClassName={quoteColor(tpex.data.index_change)}
                hint={formatSigned(tpex.data.index_change)}
              />
              <StatCard
                label="成交金額"
                icon="payments"
                value={`${formatNumber(tpex.data.daily_trading_value, 0)} 百萬`}
                hint="元"
              />
              <StatCard
                label="上漲 / 下跌"
                icon="swap_vert"
                value={`${formatNumber(tpex.data.rise_count)} / ${formatNumber(
                  tpex.data.decline_count
                )}`}
                hint={`平盤 ${formatNumber(tpex.data.flat_count)}`}
              />
              <StatCard
                label="總市值"
                icon="account_balance"
                value={`${formatNumber(tpex.data.market_capitalization, 0)} 百萬`}
                hint={`上櫃家數 ${formatNumber(tpex.data.listed_company_numbers)}`}
              />
            </div>
          </section>
        )}

        {/*
          這一塊即使空的也要留著。買賣金額要收盤後約一小時才出得來，而往回找也有找不到的時候
          （上游更新延遲、超長連假）——整塊消失會讓人以為畫面壞了或自己看漏，不如明講。
        */}
        <section className="flex flex-col gap-stack-md">
          <div className="flex flex-wrap justify-between items-end gap-stack-sm">
            <h2 className="font-headline-md text-headline-md text-primary">
              三大法人買賣超（上市
              {institutional.data?.date ? ` · ${institutional.data.date}` : ''}）
            </h2>
            <span className="font-body-sm text-body-sm text-on-surface-variant">
              金額單位元，億以上自動縮寫
            </span>
          </div>

          {institutional.loading && <PageState kind="loading" />}
          {institutional.error && (
            <PageState kind="error" message={institutional.error} onRetry={institutional.reload} />
          )}
          {!institutional.loading && !institutional.error && !institutional.data?.items.length && (
            <PageState
              kind="empty"
              message="最近幾個交易日都還沒有三大法人買賣金額"
              hint="已經從今天往回找過最近幾個交易日了。今天盤中或剛收盤（上游約收盤後一小時才更新）拿到空的很正常，晚點按重新整理即可。"
            />
          )}

          {!!institutional.data?.items.length && (
            <div className={`${cardClass} overflow-x-auto`}>
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-container-low border-b border-outline-variant">
                  <tr>
                    <th className={`${thClass} pl-4 text-left`}>單位別</th>
                    <th className={`${thClass} text-right`}>買進金額</th>
                    <th className={`${thClass} text-right`}>賣出金額</th>
                    <th className={`${thClass} pr-4 text-right`}>買賣超</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/50">
                  {institutional.data.items.map((row) => (
                    <tr
                      key={row.investor}
                      className={`hover:bg-surface-container-low/50 transition-colors ${
                        row.total ? 'bg-surface-container-low font-medium' : ''
                      }`}
                    >
                      <td className="p-2 pl-4 py-3 font-body-md text-body-md text-on-surface whitespace-nowrap">
                        {row.investor}
                      </td>
                      <td className="p-2 py-3 text-right font-data-md text-data-md text-on-surface-variant">
                        {formatAmount(row.purchase_amount)}
                      </td>
                      <td className="p-2 py-3 text-right font-data-md text-data-md text-on-surface-variant">
                        {formatAmount(row.sale_amount)}
                      </td>
                      <td
                        className={`p-2 pr-4 py-3 text-right font-data-md text-data-md font-bold ${quoteColor(
                          row.net
                        )}`}
                      >
                        {formatAmount(row.net)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {!!institutional.data?.items.length && (
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              合計那一列是上游算好的，前幾列相加不等於它——外資自營商已計入自營商，上游不重複計算。
              假日、連假或當天資料還沒出來時，這張表顯示的是最近一個有資料的交易日，日期請看標題。
            </p>
          )}
        </section>

        {/*
          融資融券跟三大法人並列：兩者都是「大盤層級的籌碼」，一個看法人一個看散戶槓桿，
          放在一起才看得出當天是誰在買。
        */}
        <section className="flex flex-col gap-stack-md">
          <div className="flex flex-wrap justify-between items-end gap-stack-sm">
            <h2 className="font-headline-md text-headline-md text-primary">
              融資融券（大盤
              {latestMargin[0]?.date ? ` · ${latestMargin[0].date}` : ''}）
            </h2>
            <span className="font-body-sm text-body-sm text-on-surface-variant">
              餘額單位張，融資金額單位元
            </span>
          </div>

          {margin.loading && <PageState kind="loading" />}
          {margin.error && (
            <PageState kind="error" message={margin.error} onRetry={margin.reload} />
          )}
          {!margin.loading && !margin.error && latestMargin.length === 0 && (
            <PageState
              kind="empty"
              message="還沒有大盤融資融券資料"
              hint="這份由每天晚間的排程收集（交易所當日晚間才公布），跟同頁其他區塊的即時查詢不同。排程還沒跑過就會是空的。"
            />
          )}

          {latestMargin.length > 0 && (
            <div className={`${cardClass} overflow-x-auto`}>
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-container-low border-b border-outline-variant">
                  <tr>
                    <th className={`${thClass} pl-4 text-left`}>市場</th>
                    <th className={`${thClass} text-right`}>融資餘額</th>
                    <th className={`${thClass} text-right`}>融資增減</th>
                    <th className={`${thClass} text-right`}>融資金額</th>
                    <th className={`${thClass} text-right`}>融券餘額</th>
                    <th className={`${thClass} pr-4 text-right`}>融券增減</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/50">
                  {latestMargin.map((row) => (
                    <tr
                      key={row.market}
                      className="hover:bg-surface-container-low/50 transition-colors"
                    >
                      <td className="p-2 pl-4 py-3 font-body-md text-body-md text-on-surface whitespace-nowrap">
                        {marketLabel(row.market)}
                      </td>
                      <td className="p-2 py-3 text-right font-data-md text-data-md text-on-surface">
                        {formatNumber(row.margin_lots)}
                      </td>
                      <td
                        className={`p-2 py-3 text-right font-data-md text-data-md ${quoteColor(
                          row.margin_lots_change
                        )}`}
                      >
                        {formatSigned(row.margin_lots_change, 0)}
                      </td>
                      <td className="p-2 py-3 text-right font-data-md text-data-md text-on-surface-variant">
                        {formatAmount(row.margin_amount)}
                      </td>
                      <td className="p-2 py-3 text-right font-data-md text-data-md text-on-surface">
                        {formatNumber(row.short_lots)}
                      </td>
                      <td
                        className={`p-2 pr-4 py-3 text-right font-data-md text-data-md ${quoteColor(
                          row.short_lots_change
                        )}`}
                      >
                        {formatSigned(row.short_lots_change, 0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {latestMargin.length > 0 && (
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              融資增加代表散戶用槓桿加碼、融券增加代表看空的部位變多，兩者都是籌碼面而不是價格
              ——這裡的紅綠只標增減方向，跟當天大盤漲跌沒有關係。
              融券只有張數：兩個市場的上游都沒有公布融券金額。
            </p>
          )}
        </section>

        <CreditSection />

        <section className="flex flex-col gap-stack-md">
          <h2 className="font-headline-md text-headline-md text-primary">個股排行</h2>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter items-start">
            <div className={`${cardClass} flex flex-col overflow-hidden`}>
              <div className="p-4 border-b border-outline-variant bg-surface-container-low flex flex-wrap justify-between items-center gap-stack-sm">
                <div>
                  <h3 className="font-body-md text-body-md text-on-surface font-semibold">
                    {twseSort === 'value' ? '上市成交金額前 20 名' : '上市成交量前 20 名'}
                  </h3>
                  <p className="font-body-sm text-body-sm text-on-surface-variant">
                    {twseSource.data?.[0]?.date ?? DASH}
                  </p>
                </div>
                <div className="flex gap-1">
                  {(
                    [
                      { key: 'volume', label: '成交量' },
                      { key: 'value', label: '成交金額' },
                      { key: 'gain', label: '漲幅' },
                      { key: 'loss', label: '跌幅' },
                    ] as { key: TwseSort; label: string }[]
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setTwseSort(tab.key)}
                      aria-pressed={twseSort === tab.key}
                      className={tabClass(twseSort === tab.key)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {twseSource.loading && <PageState kind="loading" />}
              {twseSource.error && (
                <PageState kind="error" message={twseSource.error} onRetry={twseSource.reload} />
              )}
              {!twseSource.loading && !twseSource.error && rankedTwse.length === 0 && (
                <PageState
                  kind="empty"
                  message={twseSort === 'value' ? '今天還沒有成交金額排行' : '今天還沒有成交量排行'}
                  hint="上游只給最近一個交易日的榜單，收盤資料出來之前（或剛開盤）會是空的。"
                />
              )}

              {rankedTwse.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-surface-container-lowest border-b border-outline-variant">
                      <tr>
                        <th className={`${thClass} pl-4 text-left`}>名次</th>
                        <th className={`${thClass} text-left`}>代號 / 名稱</th>
                        <th className={`${thClass} text-right`} title="基本面、籌碼面、技術面各自偏多、中性或偏空；破折號是沒有資料可評，不是中性。滑鼠移到徽章上看判斷依據">三面向</th>
                        <th className={`${thClass} text-right`} title="各家券商目標價的中位數與家數，網路公開資訊整理、未驗證，點一下看每家與出處">券商目標</th>
                        <th className={`${thClass} text-right`}>收盤</th>
                        <th className={`${thClass} text-right`}>漲跌幅</th>
                        <th className={`${thClass} pr-4 text-right`}>
                          {twseSort === 'value' ? '成交金額' : '成交量'}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/50">
                      {rankedTwse.map((row, index) => (
                        <tr
                          key={row.symbol}
                          onClick={() => openSymbol(row.symbol)}
                          title={
                            bothTop.has(row.symbol)
                              ? '成交量與成交金額都在前 20 名，點擊查看個股總覽'
                              : '點擊查看個股總覽'
                          }
                          className={`transition-colors cursor-pointer ${
                            bothTop.has(row.symbol)
                              ? 'bg-primary/10 hover:bg-primary/15'
                              : 'hover:bg-surface-container-low/50'
                          }`}
                        >
                          <td className="p-2 pl-4 py-3 font-data-md text-data-md text-on-surface-variant">
                            {index + 1}
                          </td>
                          <td className="p-2 py-3">
                            <span className="block font-data-md text-data-md text-primary font-bold">
                              {row.symbol}
                              {bothTop.has(row.symbol) && (
                                <span className="ml-2 rounded px-1 py-0.5 bg-primary/15 font-body-sm text-[11px] font-bold">
                                  量額雙榜
                                </span>
                              )}
                            </span>
                            <span className="block font-body-sm text-body-sm text-on-surface-variant">
                              {row.name}
                            </span>
                          </td>
                          <td className="p-2 py-3 text-right">
                            <ScoreBadges
                              score={twseScores.bySymbol.get(row.symbol)}
                              title={twseScores.failed ? '評分載入失敗，榜單不受影響' : undefined}
                            />
                          </td>
                          <td className="p-2 py-3 text-right">
                            <BrokerTargetCell symbol={row.symbol} />
                          </td>
                          <td className="p-2 py-3 text-right font-data-md text-data-md text-on-surface">
                            {formatPrice(row.close)}
                          </td>
                          <td
                            className={`p-2 py-3 text-right font-data-md text-data-md ${quoteColor(
                              row.changePercent
                            )}`}
                          >
                            {formatSignedPercent(row.changePercent)}
                          </td>
                          <td className="p-2 pr-4 py-3 text-right font-data-md text-data-md text-on-surface-variant">
                            {row.metric}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <p className="px-4 pt-4 font-body-sm text-body-sm text-on-surface-variant border-t border-outline-variant">
                {bothTopReady
                  ? `標色的是成交量與成交金額都在前 20 名的股票（今天 ${bothTop.size} 檔），表示量大、金額也大，不是漲跌訊號。`
                  : '成交量或成交金額其中一份榜單還沒載入成功，所以暫時無法標出「兩個榜都在前 20 名」的股票（這不代表今天沒有）。'}
                上櫃沒有成交量榜，所以上櫃那一欄不標。「三面向」是依規則算的現況描述，不是買賣建議：基本面看月營收年增率與本益比，籌碼面看三大法人近 5 日買賣超與融資餘額的變化（要配同期股價才有方向，兩邊同向才給方向），技術面看月線、季線的排列與斜率；收盤行情、法人與融資融券都只收自選股，榜上其他檔的籌碼面、技術面會是破折號，那是「沒有資料可評」，不是中性。「券商目標」是各家券商目標價的中位數與家數，點一下列出每一家與出處；資料是網路公開資訊整理、未驗證，而且只涵蓋查得到的少數檔，破折號是沒查到，不是券商沒給。
              </p>
              <p className="p-4 pt-2 font-body-sm text-body-sm text-on-surface-variant">
                {twseSort === 'value'
                  ? '成交金額單位元，換算成億／萬。證交所沒有這個榜單，是後端把全市場收盤行情依成交金額排出來的，不排除 ETF。'
                  : '成交量單位張。切換「漲幅」「跌幅」是把這 20 檔重新排序，不是全市場的漲跌幅排行——集中市場沒有對應的排行端點。'}
              </p>
            </div>

            <div className={`${cardClass} flex flex-col overflow-hidden`}>
              <div className="p-4 border-b border-outline-variant bg-surface-container-low flex flex-wrap justify-between items-center gap-stack-sm">
                <div>
                  <h3 className="font-body-md text-body-md text-on-surface font-semibold">
                    {tpexSide === 'amount'
                      ? '上櫃成交值排行'
                      : `上櫃盤中${tpexSide === 'advanced' ? '漲幅' : '跌幅'}排行`}
                  </h3>
                  <p className="font-body-sm text-body-sm text-on-surface-variant">
                    {(tpexSide === 'amount' ? rankedAmounts[0]?.date : rankedMovers[0]?.date) ??
                      DASH}
                  </p>
                </div>
                <div className="flex gap-1">
                  {(
                    [
                      { key: 'advanced', label: '漲幅' },
                      { key: 'declined', label: '跌幅' },
                      { key: 'amount', label: '成交值' },
                    ] as { key: TpexSide; label: string }[]
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setTpexSide(tab.key)}
                      aria-pressed={tpexSide === tab.key}
                      className={tabClass(tpexSide === tab.key)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {tpexSide !== 'amount' && movers.loading && <PageState kind="loading" />}
              {tpexSide !== 'amount' && movers.error && (
                <PageState kind="error" message={movers.error} onRetry={movers.reload} />
              )}
              {tpexSide !== 'amount' &&
                !movers.loading &&
                !movers.error &&
                rankedMovers.length === 0 && (
                  <PageState
                    kind="empty"
                    message="目前沒有排行資料"
                    hint="這支是盤中的即時榜單，假日與開盤前都是空的。"
                  />
                )}

              {tpexSide !== 'amount' && rankedMovers.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-surface-container-lowest border-b border-outline-variant">
                      <tr>
                        <th className={`${thClass} pl-4 text-left`}>名次</th>
                        <th className={`${thClass} text-left`}>代號 / 名稱</th>
                        <th className={`${thClass} text-right`} title="基本面、籌碼面、技術面各自偏多、中性或偏空；破折號是沒有資料可評，不是中性。滑鼠移到徽章上看判斷依據">三面向</th>
                        <th className={`${thClass} text-right`} title="各家券商目標價的中位數與家數，網路公開資訊整理、未驗證，點一下看每家與出處">券商目標</th>
                        <th className={`${thClass} text-right`}>成交價</th>
                        <th className={`${thClass} text-right`}>漲跌</th>
                        <th className={`${thClass} pr-4 text-right`}>漲跌幅</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/50">
                      {rankedMovers.map((row, index) => (
                        <tr
                          key={row.symbol}
                          onClick={() => openSymbol(row.symbol)}
                          title="點擊查看個股總覽"
                          className="hover:bg-surface-container-low/50 transition-colors cursor-pointer"
                        >
                          <td className="p-2 pl-4 py-3 font-data-md text-data-md text-on-surface-variant">
                            {index + 1}
                          </td>
                          <td className="p-2 py-3">
                            <span className="block font-data-md text-data-md text-primary font-bold">
                              {row.symbol}
                            </span>
                            <span className="block font-body-sm text-body-sm text-on-surface-variant">
                              {row.name}
                            </span>
                          </td>
                          <td className="p-2 py-3 text-right">
                            <ScoreBadges
                              score={tpexScores.bySymbol.get(row.symbol)}
                              title={tpexScores.failed ? '評分載入失敗，榜單不受影響' : undefined}
                            />
                          </td>
                          <td className="p-2 py-3 text-right">
                            <BrokerTargetCell symbol={row.symbol} />
                          </td>
                          <td className="p-2 py-3 text-right font-data-md text-data-md text-on-surface">
                            {formatPrice(row.close_price)}
                          </td>
                          <td
                            className={`p-2 py-3 text-right font-data-md text-data-md ${quoteColor(
                              row.change
                            )}`}
                          >
                            {formatSigned(row.change)}
                          </td>
                          <td
                            className={`p-2 pr-4 py-3 text-right font-data-md text-data-md ${quoteColor(
                              row.change_percent
                            )}`}
                          >
                            {formatSignedPercent(row.change_percent)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {tpexSide === 'amount' && amountRanks.loading && <PageState kind="loading" />}
              {tpexSide === 'amount' && amountRanks.error && (
                <PageState kind="error" message={amountRanks.error} onRetry={amountRanks.reload} />
              )}
              {tpexSide === 'amount' &&
                !amountRanks.loading &&
                !amountRanks.error &&
                rankedAmounts.length === 0 && (
                  <PageState
                    kind="empty"
                    message="目前沒有成交值排行"
                    hint="上游還沒公布當天的榜單，或這段時間休市；盤前與假日都可能是空的。"
                  />
                )}

              {tpexSide === 'amount' && rankedAmounts.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-surface-container-lowest border-b border-outline-variant">
                      <tr>
                        <th className={`${thClass} pl-4 text-left`}>名次</th>
                        <th className={`${thClass} text-left`}>代號 / 名稱</th>
                        <th className={`${thClass} text-right`} title="基本面、籌碼面、技術面各自偏多、中性或偏空；破折號是沒有資料可評，不是中性。滑鼠移到徽章上看判斷依據">三面向</th>
                        <th className={`${thClass} text-right`} title="各家券商目標價的中位數與家數，網路公開資訊整理、未驗證，點一下看每家與出處">券商目標</th>
                        <th className={`${thClass} pr-4 text-right`}>成交值</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/50">
                      {rankedAmounts.map((row, index) => (
                        <tr
                          key={row.symbol}
                          onClick={() => openSymbol(row.symbol)}
                          title="點擊查看個股總覽"
                          className="hover:bg-surface-container-low/50 transition-colors cursor-pointer"
                        >
                          <td className="p-2 pl-4 py-3 font-data-md text-data-md text-on-surface-variant">
                            {index + 1}
                          </td>
                          <td className="p-2 py-3">
                            <span className="block font-data-md text-data-md text-primary font-bold">
                              {row.symbol}
                            </span>
                            <span className="block font-body-sm text-body-sm text-on-surface-variant">
                              {row.name}
                            </span>
                          </td>
                          <td className="p-2 py-3 text-right">
                            <ScoreBadges
                              score={tpexScores.bySymbol.get(row.symbol)}
                              title={tpexScores.failed ? '評分載入失敗，榜單不受影響' : undefined}
                            />
                          </td>
                          <td className="p-2 py-3 text-right">
                            <BrokerTargetCell symbol={row.symbol} />
                          </td>
                          <td className="p-2 pr-4 py-3 text-right font-data-md text-data-md text-on-surface">
                            {formatThousandTWD(row.trading_amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <p className="p-4 font-body-sm text-body-sm text-on-surface-variant border-t border-outline-variant">
                {tpexSide === 'amount' ? (
                  <>
                    榜單日期以標題下方那一行為準。成交值上游單位是千元，這裡換算成億／萬元；
                    這一組沒有成交價與漲跌，要看價格請點進個股。
                  </>
                ) : (
                  <>
                    盤中即時榜單，收盤後不再變動。這一組只有上櫃有，上游沒有給成交量。
                    上游是把整個榜單一次回來（共 {movers.data?.length ?? 0} 檔），這裡只顯示前{' '}
                    {TOP_N} 名。
                    「三面向」的規則與破折號的意思見上市那張榜的註腳；上櫃沒有逐檔法人歷史，籌碼面只剩融資那一項。
                  </>
                )}
              </p>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}

type CreditRange = 'm3' | 'm6' | 'y1';

const CREDIT_RANGES: { key: CreditRange; label: string; days: number }[] = [
  { key: 'm3', label: '3 個月', days: 92 },
  { key: 'm6', label: '6 個月', days: 183 },
  { key: 'y1', label: '1 年', days: 366 },
];

const YI = 100_000_000;

/**
 * 指數 KD(9,3,3)：K、D 兩條線，80 與 20 畫參考線，K 接近或超過 80 時給提示。
 *
 * 自己抓資料、自己處理失敗：日期軸是指數自己的交易日（不是融資融券的日子），
 * 上櫃的融資融券只有約半年、指數日 K 更長，KD 是遞迴算的不能被切斷。
 *
 * ⚠️ 提示不是預測。2026-11-13 對加權指數的事件研究顯示 K≥80 之後 20 日的下跌機率
 * （33%）比全部交易日（36%）還低，多頭時 KD 會停在 80 以上（高檔鈍化）。
 * 使用者要的是「接近 80 就提醒我評估減碼」，所以提示照做，但說明裡必須帶著這組數字，
 * 不讓提示被讀成「即將下跌」。數字是帶日期的快照，抄自後端 analysis/taiex_kd_study.py，
 * 不會自己更新——重跑後要回來改這一段與更版歷程。
 */
function KdPanel({ market, from, indexName }: { market: MarketCode; from: string; indexName: string }) {
  const kd = useAsyncData(() => getMarketIndexKD({ market, from }), [market, from]);
  const items = useMemo(() => kd.data?.items ?? [], [kd.data]);
  const dates = useMemo(() => items.map((d) => d.date), [items]);
  const series = useMemo<CreditSeries[]>(
    () => [
      {
        label: 'K',
        values: items.map((d) => d.k),
        axis: 'left',
        className: 'stroke-primary',
        swatchClassName: 'bg-primary',
        format: (v) => formatNumber(v, 2),
      },
      {
        label: 'D',
        values: items.map((d) => d.d),
        axis: 'left',
        className: 'stroke-outline',
        swatchClassName: 'bg-outline',
        format: (v) => formatNumber(v, 2),
        dash: '6 4',
      },
    ],
    [items]
  );
  const latest = items[items.length - 1];
  const level = kdLevel(latest?.k);
  const syntheticDays = items.filter((d) => d.synthetic).length;

  return (
    <>
    <div className={`${cardClass} p-4 flex flex-col gap-stack-sm`}>
      <div className="flex flex-wrap items-center gap-stack-md">
        <h3 className="font-body-md text-body-md text-on-surface font-semibold">
          {indexName} KD(9,3,3)
        </h3>
        {series.map((s) => (
          <span key={s.label} className="flex items-center gap-1.5">
            <span className={`inline-block h-2 w-2 rounded-sm ${s.swatchClassName}`} />
            <span className="font-body-sm text-body-sm text-on-surface-variant">{s.label}</span>
          </span>
        ))}
        {latest && (
          <span className="ml-auto font-data-md text-data-md text-on-surface">
            K {formatNumber(latest.k, 2)}　D {formatNumber(latest.d, 2)}
            <span className="ml-2 font-body-sm text-body-sm text-on-surface-variant">{latest.date}</span>
          </span>
        )}
      </div>

      {level !== 'none' && latest && (
        <div
          role="status"
          className={`flex items-start gap-2 rounded border px-3 py-2 font-body-md text-body-md ${
            level === 'high'
              ? 'border-error bg-error-container text-on-error-container'
              : 'border-outline-variant bg-surface-container-low text-on-surface'
          }`}
        >
          <span className="material-symbols-outlined">warning</span>
          <span>
            {level === 'high'
              ? `K ${formatNumber(latest.k, 2)}、D ${formatNumber(latest.d, 2)}：KD 已進入高檔區（≥${KD_HIGH}），短線偏熱，可以評估是否分批減碼。`
              : `K ${formatNumber(latest.k, 2)}：KD 接近 ${KD_HIGH}（≥${KD_NEAR}），留意短線過熱，可以先評估是否分批減碼。`}
          </span>
        </div>
      )}

      {kd.loading && items.length === 0 && <PageState kind="loading" />}
      {kd.error && <PageState kind="error" message={kd.error} onRetry={kd.reload} />}
      {!kd.loading && !kd.error && items.length === 0 && (
        <PageState
          kind="empty"
          message="這段期間還沒有指數日 K"
          hint="KD 讀的是後端已經收集下來的指數日 K，不是即時查詢。還沒回補過就會是空的（後端 cmd/notify 的 -backfill-market-index）。"
        />
      )}

      {items.length >= 2 && (
        <CreditChart
          dates={dates}
          series={series}
          leftRange={{ min: 0, max: 100 }}
          axisFormat={{ left: (v) => formatNumber(v) }}
          refLines={[
            { value: KD_HIGH, label: `${KD_HIGH}`, className: 'stroke-error', textClassName: 'fill-error' },
            { value: 20, label: '20', className: 'stroke-outline', textClassName: 'fill-outline' },
          ]}
        />
      )}

      {items.length > 0 && (
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          <span className="text-on-surface font-semibold">KD 高檔不等於即將下跌。</span>
          加權指數 2016-10～2026-11（2,453 個交易日，2026-11-13 的檢定快照）：K≥80 的日子之後 20 日下跌機率 33%，
          全部交易日是 36%，沒有比較高；K≥80 佔 29% 的交易日，多頭時 KD 會連續停在 80 以上（高檔鈍化），
          所以大約每三天就有一天提示。K 在 70～80 之間時下跌機率 43%，是唯一偏高的一格，但相鄰區間沒有規律。
          較弱的情況集中在空頭年（2018、2022 年 K≥80 之後 20 日報酬比基準更差）。
          提示只是提醒你評估部位，減碼與否是你的風險管理決定，不是預測。
          {market === 'TPEx' &&
            '　上櫃指數只有約 450 個交易日，歷史檢定只針對加權指數；上櫃方向相同，但訊號事件只有 9～13 次，樣本太少不能單獨下結論。'}
          {syntheticDays > 0 &&
            `　上櫃 2026-08 以前沒有最高最低價，其中 ${syntheticDays} 天的 KD 用「近 9 日收盤的高低」代替，跟看盤軟體畫的不是同一條線，數值會有落差。`}
          　KD 起算點是 50，區間最前面約二十根會受起算點影響（後端已多撈前置期，通常不會出現在畫面上）。
        </p>
      )}
    </div>
    <BandPanel items={items} indexName={indexName} />
    </>
  );
}

/**
 * 指數的價格走勢與技術型態：K 線、均線、布林、W 底與 M 頭等型態、跳空缺口、壓力支撐、跌破前低。
 *
 * 後端偵測跟個股總覽是同一組規則（見 /stocks/margin/credit/patterns），畫面也是同一個 PriceChart，
 * 所以個股上看得懂的標示在這裡意思一樣：實線已確認、虛線形成中，確認後收盤回到頸線另一側算失敗。
 *
 * 自己抓資料、自己處理失敗，跟 KD 區塊互不拖累。成交量是全市場股數（不是個股的張數口徑）。
 *
 * ⚠️ 現況描述，不是買賣訊號。2026-11-24 對加權指數看過：同一段走勢常被偵測成好幾個重疊的型態，
 * 看跌型態在大反彈當天就被判失敗（頭肩頂、擴張型態），本站對各種技術位置的檢定信賴區間也都跨 0。
 * 上櫃 2025-01 以前沒有開高低（用收盤頂替，synthetic_bars 會標出根數），那段的型態只是近似。
 */
function IndexPatternPanel({ market, indexName }: { market: MarketCode; indexName: string }) {
  const result = useAsyncData(() => getMarketIndexPatterns({ market, limit: 500 }), [market]);
  const quotes = useMemo(() => result.data?.quotes ?? [], [result.data]);

  return (
    <div className={`${cardClass} p-4 flex flex-col gap-stack-sm`}>
      <div className="flex flex-wrap items-center gap-stack-md">
        <h3 className="font-body-md text-body-md text-on-surface font-semibold">{indexName} 走勢與技術型態</h3>
        {quotes.length > 0 && (
          <span className="ml-auto font-body-sm text-body-sm text-on-surface-variant">
            {quotes[quotes.length - 1].date} ～ {quotes[0].date}，{quotes.length} 個交易日
          </span>
        )}
      </div>
      {result.loading && quotes.length === 0 && <PageState kind="loading" />}
      {result.error && <PageState kind="error" message={result.error} onRetry={result.reload} />}
      {!result.loading && !result.error && quotes.length === 0 && (
        <PageState
          kind="empty"
          message="這段期間還沒有指數日 K"
          hint="這裡讀的是後端已經收集下來的指數日 K，不是即時查詢。還沒回補過就會是空的（後端 cmd/notify 的 -backfill-market-index）。"
        />
      )}
      {quotes.length > 0 && <PriceChart quotes={quotes} patterns={result.data?.patterns} patternsError={null} showHitRate={false} />}
      {(result.data?.synthetic_bars ?? 0) > 0 && (
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          其中 {result.data?.synthetic_bars} 個交易日沒有開高低價（用收盤價頂替，K 棒沒有影線），那段的型態與缺口只是近似。
        </p>
      )}
      {quotes.length > 0 && (
        <IndexOutlookCard patterns={result.data?.patterns} indexName={indexName} />
      )}
      {quotes.length > 0 && (
        <LevelScenarioCard
          patterns={result.data?.patterns}
          title={`${indexName}壓力與支撐`}
          digits={0}
          unit=" 點"
        />
      )}
      {quotes.length > 0 && market === 'TWSE' && (
        <BiasPullbackCard quotes={quotes} study={INDEX_BIAS_STUDY} />
      )}
      {quotes.length > 0 && market !== 'TWSE' && (
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          「乖離與回檔」的歷史統計只做加權指數：櫃買指數沒有足夠的歷史（後端只有 2025-01 起，約 460 個交易日），
          拿來統計樣本太少。
        </p>
      )}
      {quotes.length > 0 && (
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          <span className="text-on-surface font-semibold">型態是現況描述，不是買賣訊號。</span>
          偵測規則跟個股總覽同一組：同一段走勢常被叫成好幾個重疊的型態，確認後收盤回到頸線另一側就算失敗
          （看跌型態在大反彈當天就可能被判失敗）。目標價只是量測的算術，沒有驗證過價格真的會走到。
          成交量是全市場股數，不是個股的張數口徑。籌碼亂的標記指數沒有（沒有集保與法人）。
        </p>
      )}
    </div>
  );
}

/**
 * 指數的布林 %b：收盤在 20 日、2 倍標準差通道裡的位置（算式在 utils/chart.ts 的 percentB）。
 *
 * 共用 KdPanel 抓回來的指數收盤，不另外發請求。區間最前面 19 個交易日沒有 %b（視窗不夠長），
 * 圖在那裡是空的，不是 0。只有收盤價，沒有開高低，布林也只用收盤，所以不受上櫃歷史缺開高低的影響。
 *
 * ⚠️ 只是位置描述，沒有檢定過「%b 極端之後會反轉」，不要寫成買賣提示。
 */
function BandPanel({ items, indexName }: { items: IndexKDDay[]; indexName: string }) {
  const { dates, values, bands } = useMemo(() => {
    const candles: Candle[] = items.map((d) => ({
      date: d.date,
      open: d.close,
      high: d.close,
      low: d.close,
      close: d.close,
      volume: 0,
    }));
    const b = bollinger(candles);
    return { dates: items.map((d) => d.date), values: percentB(candles, b), bands: b };
  }, [items]);

  const series = useMemo<CreditSeries[]>(
    () => [
      {
        label: '%b',
        values,
        axis: 'left',
        className: 'stroke-primary',
        swatchClassName: 'bg-primary',
        format: (v) => formatNumber(v, 2),
      },
    ],
    [values]
  );
  const known = values.filter((v): v is number => v != null);
  if (items.length < 2 || known.length === 0) return null;

  const lastIndex = values.length - 1;
  const latest = values[lastIndex];
  const band = bands[lastIndex];
  const width = band.upper != null && band.lower != null && band.middle ? ((band.upper - band.lower) / band.middle) * 100 : null;
  // 左軸跟著資料走但至少涵蓋 −0.2～1.2，上下軌（0 與 1）的位置才看得出來。
  const range = { min: Math.min(-0.2, Math.min(...known) - 0.1), max: Math.max(1.2, Math.max(...known) + 0.1) };

  return (
    <div className={`${cardClass} p-4 flex flex-col gap-stack-sm`}>
      <div className="flex flex-wrap items-center gap-stack-md">
        <h3 className="font-body-md text-body-md text-on-surface font-semibold">{indexName} 布林 %b（20 日、2 倍標準差）</h3>
        <span className="ml-auto font-data-md text-data-md text-on-surface">
          %b {formatNumber(latest, 2)}　頻寬 {width == null ? DASH : `${formatNumber(width, 1)}%`}
          <span className="ml-2 font-body-sm text-body-sm text-on-surface-variant">{dates[lastIndex]}</span>
        </span>
      </div>
      <CreditChart
        dates={dates}
        series={series}
        leftRange={range}
        axisFormat={{ left: (v) => formatNumber(v, 1) }}
        refLines={[
          { value: 1, label: '上軌 1', className: 'stroke-outline', textClassName: 'fill-outline' },
          { value: 0.5, label: '中軌 0.5', className: 'stroke-outline', textClassName: 'fill-outline' },
          { value: 0, label: '下軌 0', className: 'stroke-outline', textClassName: 'fill-outline' },
        ]}
      />
      <p className="font-body-sm text-body-sm text-on-surface-variant">
        <span className="text-on-surface font-semibold">%b ＝ （收盤 − 下軌）÷（上軌 − 下軌）</span>：0 在下軌、0.5 在中軌、1 在上軌，
        可以小於 0 或大於 1（收在軌道之外）；在 20 日、2 倍標準差的設定下，數學上界約在 −0.59 到 1.59 之間。
        頻寬是（上軌 − 下軌）÷ 中軌，收窄代表波動縮小。區間最前面 19 個交易日視窗不夠長，沒有 %b（圖上是空的，不是 0）。
        這是位置的描述，沒有檢定過「%b 極端之後會反轉」；下跌趨勢中指數可以沿著下軌走很久，不要直接讀成超跌或過熱。
      </p>
    </div>
  );
}

/**
 * 大盤信用交易：加權指數、融資餘額與融券餘額（雙軸）、當日沖銷三張圖。
 *
 * 只有上市：當日沖銷是後端從上市逐檔明細的「資券互抵」加總出來的，上櫃的合計列沒有這一欄。
 * 三張圖共用同一條日期軸，是後端把指數與融資融券併好才回的，前端不自己對日期。
 *
 * 自己抓資料、自己處理失敗：這一區讀的是後端落地的歷史，跟上面那幾區即時打上游的來源不同，
 * 一邊掛掉不該拖垮另一邊。
 */
function CreditSection() {
  const [range, setRange] = useState<CreditRange>('y1');
  const [market, setMarket] = useState<MarketCode>('TWSE');
  const indexName = market === 'TWSE' ? '加權指數' : '櫃買指數';
  const days = CREDIT_RANGES.find((r) => r.key === range)?.days ?? 366;
  const from = daysAgo(days);

  const credit = useAsyncData(() => getMarketCredit({ market, from }), [market, from]);
  const items = useMemo(() => credit.data?.items ?? [], [credit.data]);

  const dates = useMemo(() => items.map((d) => d.date), [items]);
  const taiex = useMemo<CreditSeries[]>(
    () => [
      {
        label: indexName,
        values: items.map((d) => d.taiex_close),
        axis: 'left',
        className: 'stroke-primary',
        swatchClassName: 'bg-primary',
        format: (v) => formatNumber(v, 2),
        showPeak: true,
        showEpisode: true,
      },
    ],
    [items, indexName]
  );
  // 融資紅、融券綠：沿用看盤軟體的習慣（融資＝看多加碼、融券＝看空），
  // 但它們不是漲跌，單純借用同一組色票，所以圖例一定要寫出名稱與單位。
  const balances = useMemo<CreditSeries[]>(
    () => [
      {
        label: '融資餘額(億元)',
        values: items.map((d) => d.margin_amount / YI),
        axis: 'left',
        className: 'stroke-quote-up',
        swatchClassName: 'bg-quote-up',
        format: (v) => `${formatNumber(v, 2)} 億元`,
        showPeak: true,
        showEpisode: true,
        warnNearPeak: true,
      },
      {
        label: '融券餘額(張)',
        values: items.map((d) => d.short_lots),
        axis: 'right',
        className: 'stroke-quote-down',
        swatchClassName: 'bg-quote-down',
        format: (v) => `${formatNumber(v)} 張`,
        showPeak: true,
        warnNearPeak: true,
      },
    ],
    [items]
  );
  // 融資畫虛線：兩條線疊在一起時，實線與虛線一眼分得出誰是誰，不必對照顏色。
  // 指數（左軸）與融資（右軸）疊在同一張：兩者量級不同所以分軸，
  // 這張看的是「指數漲跌時融資怎麼動」，單位與圖例都不能省。
  const indexVsMargin = useMemo<CreditSeries[]>(
    () => [taiex[0], { ...balances[0], axis: 'right', dash: '6 4' }],
    [taiex, balances]
  );
  // 維持率是官方的全市場整戶數字（見 MarketCreditDay.keep_rate），官方只有 2026-08-03 以後，
  // 之前整段是 null、線會從有資料那天才開始畫。指數在左軸、維持率在右軸。
  const indexVsKeepRate = useMemo<CreditSeries[]>(
    () => [
      taiex[0],
      {
        label: '整戶擔保維持率(%)',
        values: items.map((d) => d.keep_rate),
        axis: 'right',
        className: 'stroke-secondary',
        swatchClassName: 'bg-secondary',
        format: (v) => `${formatNumber(v, 2)}%`,
        dash: '6 4',
      },
    ],
    [taiex, items]
  );
  const dayTrade = useMemo<CreditSeries[]>(
    () => [
      {
        label: '當日沖銷',
        values: items.map((d) => d.offset_lots),
        axis: 'left',
        className: 'stroke-outline',
        swatchClassName: 'bg-outline',
        format: (v) => `${formatNumber(v)} 張`,
        showPeak: true,
        warnNearPeak: true,
      },
    ],
    [items]
  );

  const latest = items[items.length - 1];
  const missingDayTrade = items.filter((d) => d.offset_lots == null).length;
  const missingIndex = items.filter((d) => d.taiex_close == null).length;
  const keepRateDays = items.filter((d) => d.keep_rate != null);
  const latestKeep = keepRateDays[keepRateDays.length - 1];

  return (
    <section className="flex flex-col gap-stack-md">
      <div className="flex flex-wrap justify-between items-end gap-stack-sm">
        <h2 className="font-headline-md text-headline-md text-primary">
          大盤信用交易（{market === 'TWSE' ? '上市' : '上櫃'}
          {latest ? ` · ${latest.date}` : ''}）
        </h2>
        <div className="flex flex-wrap gap-stack-sm">
        <div className="flex gap-1">
          {(['TWSE', 'TPEx'] as MarketCode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMarket(m)}
              aria-pressed={market === m}
              className={tabClass(market === m)}
            >
              {m === 'TWSE' ? '上市' : '上櫃'}
            </button>
          ))}
        </div>
        <div className="flex gap-1">
          {CREDIT_RANGES.map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() => setRange(r.key)}
              aria-pressed={range === r.key}
              className={tabClass(range === r.key)}
            >
              {r.label}
            </button>
          ))}
        </div>
        </div>
      </div>

      <IndexPatternPanel market={market} indexName={indexName} />

      <KdPanel market={market} from={from} indexName={indexName} />

      {credit.loading && items.length === 0 && <PageState kind="loading" />}
      {credit.error && <PageState kind="error" message={credit.error} onRetry={credit.reload} />}
      {!credit.loading && !credit.error && items.length === 0 && (
        <PageState
          kind="empty"
          message="這段期間還沒有大盤信用交易資料"
          hint="這組圖讀的是後端已經收集下來的融資融券與指數日 K，不是即時查詢。排程還沒跑、或還沒回補過歷史就會是空的（後端 cmd/notify 的 -backfill-margin 與 -backfill-market-index）。"
        />
      )}

      {items.length >= 2 && (
        <div className="grid grid-cols-1 gap-gutter">
          {[
            { title: '加權指數', series: taiex },
            { title: `${indexName}與融資餘額`, series: indexVsMargin },
            { title: `${indexName}與整戶擔保維持率`, series: indexVsKeepRate },
            { title: '融資餘額與融券餘額', series: balances },
            // 當日沖銷只有上市有：上櫃整排是 null，畫出來只會是一張空圖。
            ...(market === 'TWSE' ? [{ title: '當日沖銷', series: dayTrade }] : []),
          ].map((panel) => (
            <div key={panel.title} className={`${cardClass} p-4 flex flex-col gap-stack-sm`}>
              <div className="flex flex-wrap items-center gap-stack-md">
                <h3 className="font-body-md text-body-md text-on-surface font-semibold">
                  {panel.title}
                </h3>
                {panel.series.map((s) => (
                  <span key={s.label} className="flex items-center gap-1.5">
                    <span className={`inline-block h-2 w-2 rounded-sm ${s.swatchClassName}`} />
                    <span className="font-body-sm text-body-sm text-on-surface-variant">
                      {s.label}
                    </span>
                  </span>
                ))}
              </div>
              <PeakSummary dates={dates} series={panel.series} />
              <CreditChart
                dates={dates}
                series={panel.series}
                axisFormat={
                  panel.series.length === 2
                    ? { left: (v) => formatNumber(v), right: (v) => formatNumber(v) }
                    : undefined
                }
              />
            </div>
          ))}
        </div>
      )}

      {items.length > 0 && (
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          游標移到圖上看每一天的數字。融資餘額單位億元（左軸）、融券餘額單位張（右軸），兩條線量級不同所以分左右軸，
          <span className="text-on-surface font-semibold">交叉的位置沒有意義</span>。
          {market === 'TWSE'
            ? '當日沖銷是上市普通股「資券互抵」的張數加總（不含 ETF 與權證），只代表信用帳戶的資券當沖，不等於全市場的現股當沖。'
            : '上櫃沒有當日沖銷：櫃買公布的融資融券合計列沒有資券互抵，所以這一頁不畫那張圖。'}
          {market === 'TWSE' && missingDayTrade > 0 &&
            `　有 ${missingDayTrade} 天沒有當日沖銷（還沒回補或上游沒給），線會在那裡斷開，不是 0 張。`}
          {missingIndex > 0 &&
            `　有 ${missingIndex} 天沒有指數收盤，同樣斷線不補值。`}
          <span className="text-on-surface font-semibold">整戶擔保維持率</span>
          是證交所臺股儀表板的官方數字：全市場（上市＋上櫃）融資融券合併計算，所以不分上市上櫃、兩邊的圖是同一條線；
          低於 130% 的戶會被追繳。它跟民間平台估的「融資股票市值÷融資餘額」口徑不同，同一天差約三十個百分點，不能互相比較。
          官方只提供 2026-08-03 以後，更早的（例如 7 月大跌）補不回來，線從有資料那天才開始。
          {latestKeep &&
            `　最新 ${formatNumber(latestKeep.keep_rate, 2)}%（${latestKeep.date}），低於 130% 的戶數 ${formatNumber(latestKeep.call_accounts)} 戶。`}
          {keepRateDays.length === 0 &&
            '　這段期間還沒有維持率資料（後端 cmd/notify 的 -backfill-keep-rate）。'}
          這一區讀已落地的資料，上市融資融券要等當日晚間才公布，所以最新一天通常是前一個交易日。
        </p>
      )}
    </section>
  );
}

/**
 * 每條線的「區間最高、現在、離高點多少」。
 *
 * 範圍是目前選的區間（預設 1 年），所以叫區間最高而不是歷史高點。
 * 融資、融券、當日沖銷離高點 5% 以內標警示：那代表部位堆到接近上限，回落時賣壓較重；
 * 這是警示不是預測。加權指數只列數字不警示，指數創高本身不是風險訊號。
 */
function PeakSummary({ dates, series }: { dates: string[]; series: CreditSeries[] }) {
  const rows = series
    .filter((s) => s.showPeak)
    .map((s) => ({ s, stat: peakStat(s.values) }))
    .filter((row) => row.stat != null);
  if (rows.length === 0) return null;

  return (
    <div className="flex flex-col gap-1">
      {rows.map(({ s, stat }) => {
        const near = !!s.warnNearPeak && stat!.pct >= -NEAR_PEAK_PCT;
        return (
          <p
            key={s.label}
            className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-body-sm text-body-sm text-on-surface-variant"
          >
            <span className="flex items-center gap-1.5">
              <span className={`inline-block h-2 w-2 rounded-sm ${s.swatchClassName}`} />
              {s.label}
            </span>
            <span>
              區間最高{' '}
              <span className="font-data-md text-data-md text-on-surface">
                {s.format(stat!.peak)}
              </span>
              （{dates[stat!.peakIndex].slice(5).replace('-', '/')}）
            </span>
            <span>
              現在{' '}
              <span className="font-data-md text-data-md text-on-surface">
                {s.format(stat!.current)}
              </span>
            </span>
            <span className={near ? 'font-bold text-quote-up' : undefined}>
              {stat!.pct === 0 ? '創高' : `離高點 ${formatSignedPercent(stat!.pct, 1)}`}
              {near && ' ⚠️ 接近高點，留意回落風險'}
            </span>
          </p>
        );
      })}
    </div>
  );
}

/** 市場別的中文與顯示順序。對不到的照原碼顯示，不要因為沒翻譯就藏起來。 */
/** 各市場的一句話說明，展開卡片時顯示。對不到的市場照樣顯示，只是沒有說明。 */
const WORLD_MARKET_NOTES: Record<string, string> = {
  US: '台股開盤前最先看的一組。美股收盤時台灣是清晨，所以這裡永遠是昨晚的收盤。',
  JP: '跟台股同一個時區，盤中走勢常常同向。',
  KR: '半導體權重高，跟台股的產業結構最接近。',
};

/** 市場的顯示順序。沒列到的排在後面，不會消失。 */
const WORLD_MARKET_ORDER = ['US', 'JP', 'KR'];

/**
 * 盤前參考的一張卡。世界指數與總經指標共用同一個結構，但**顏色規則不同**。
 */
interface PremarketCard {
  symbol: string;
  name: string;
  value: number | null;
  change: number | null;
  changePercent: number | null;
  /** 資料日期或報價時刻，已經整理成可直接顯示的字串。 */
  asOf: string;
  /**
   * quote：股價指數，漲跌套台股慣例的漲紅跌綠。
   * neutral：VIX 與油價，**不能**套漲紅跌綠——它們的「上漲」不是好消息，
   * 恐慌升高畫成紅色在台股語彙裡等於說反話。方向改用文字講。
   */
  tone: 'quote' | 'neutral';
  /** neutral 專用的方向文字（恐慌升高、油價上漲）。 */
  direction: string;
  /** 展開時顯示的說明。 */
  note: string;
  /** 展開時顯示的補充行（52 週區間、備援來源警告）。 */
  extra?: ReactNode;
}

/**
 * 盤前參考：世界股市與國際指標合成一排小卡。
 *
 * 為什麼合併：這兩區回答的是同一個問題——「今天台股大概會怎麼開」。分成兩個區塊、
 * 各自帶標題與說明時，光是它們就吃掉整個第一屏，而台股才是這一頁的主角。
 *
 * ⚠️ 合併的是版面不是語意。股價指數漲跌照台股慣例漲紅跌綠，VIX 與油價則走中性色
 * 並用文字講方向——它們的「上漲」都不是好消息。這件事在同一排卡片裡最容易被寫錯，
 * 所以 tone 是每張卡自己帶的，不是看它在第幾張。
 *
 * 兩支端點各自 useAsyncData：打的上游不同（後端的落地日 K vs Yahoo／FRED 即時），
 * 一邊掛掉不該讓另一邊跟著空白。
 */
function PremarketSection() {
  const world = useAsyncData(() => getWorldIndices(), []);
  const macro = useAsyncData(() => getMacroIndicators(), []);
  const [openSymbol, setOpenSymbol] = useState('');

  const cards = useMemo<PremarketCard[]>(() => {
    const indices = [...(world.data?.items ?? [])].sort((a, b) => {
      const rank = (market: string) => {
        const index = WORLD_MARKET_ORDER.indexOf(market);
        return index === -1 ? WORLD_MARKET_ORDER.length : index;
      };
      return rank(a.market) - rank(b.market);
    });

    const indexCards: PremarketCard[] = indices.map((item) => ({
      symbol: item.symbol,
      name: item.name,
      value: item.close,
      change: item.change,
      changePercent: item.change_percent,
      asOf: `${item.date || DASH} 收盤`,
      tone: 'quote',
      direction: '',
      note: WORLD_MARKET_NOTES[item.market] ?? '',
    }));

    const macroCards: PremarketCard[] = (macro.data?.items ?? []).map((item) => ({
      symbol: item.symbol,
      name: item.name,
      value: item.price,
      change: item.change,
      changePercent: item.change_percent,
      // 這兩支是即時報價，時刻比日期有意義（美股收盤時台灣是清晨）。
      asOf: item.as_of ? item.as_of.slice(0, 16).replace('T', ' ') : '沒有時間資訊',
      tone: 'neutral',
      direction: macroDirection(item.symbol, item.change),
      note: MACRO_META[item.symbol]?.note ?? '',
      extra: (
        <>
          {FALLBACK_SYMBOLS[item.symbol] && (
            <p className="font-body-sm text-body-sm text-error">
              ⚠️ {FALLBACK_SYMBOLS[item.symbol]}
            </p>
          )}
          {item.percentile_in_52_week != null &&
            item.week_low_52 != null &&
            item.week_high_52 != null && (
              <p className="font-body-sm text-body-sm text-on-surface-variant">
                52 週 {formatNumber(item.week_low_52, MACRO_DIGITS)} ～{' '}
                {formatNumber(item.week_high_52, MACRO_DIGITS)}，現在落在{' '}
                <span className="text-on-surface font-semibold">
                  {formatPercent(item.percentile_in_52_week, 0)}
                </span>{' '}
                的位置
              </p>
            )}
        </>
      ),
    }));

    return [...indexCards, ...macroCards];
  }, [world.data, macro.data]);

  const opened = cards.find((card) => card.symbol === openSymbol);
  const loading = world.loading || macro.loading;
  // 兩支各自失敗：一邊掛掉另一邊照樣顯示，所以錯誤訊息也各報各的。
  const errors = [world.error, macro.error].filter(Boolean);

  const reloadAll = () => {
    world.reload();
    macro.reload();
  };

  return (
    <section className="flex flex-col gap-stack-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-stack-sm">
        <h2 className="font-headline-md text-headline-md text-primary">盤前參考</h2>
        <button
          type="button"
          onClick={reloadAll}
          className="flex items-center justify-center gap-2 px-3 py-1.5 bg-surface border border-outline-variant rounded text-primary font-body-sm text-body-sm hover:bg-surface-container-low transition-colors"
        >
          <span className="material-symbols-outlined text-[18px]">refresh</span>
          重新整理
        </button>
      </div>

      {loading && cards.length === 0 && <PageState kind="loading" />}

      {errors.length > 0 && cards.length === 0 && (
        <PageState kind="error" message={errors.join('；')} onRetry={reloadAll} />
      )}

      {cards.length > 0 && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-stack-sm">
            {cards.map((card) => (
              <PremarketCardView
                key={card.symbol}
                card={card}
                selected={card.symbol === openSymbol}
                onSelect={() => setOpenSymbol(card.symbol === openSymbol ? '' : card.symbol)}
              />
            ))}
          </div>

          {/* 說明放在整排下面而不是卡片裡：卡片要夠小才排得下一整排，
              而說明長度不一，放進去會讓每張卡高度不同。 */}
          {opened && (
            <div className="rounded-xl border border-outline-variant bg-surface-container-low/40 p-4 flex flex-col gap-1">
              <p className="font-body-md text-body-md text-on-surface font-semibold">
                {opened.name}
                <span className="ml-2 font-data-md text-data-md text-outline">{opened.symbol}</span>
              </p>
              {opened.note && (
                <p className="font-body-sm text-body-sm text-on-surface-variant">{opened.note}</p>
              )}
              {opened.extra}
              <p className="font-body-sm text-body-sm text-outline">{opened.asOf}</p>
            </div>
          )}

          <p className="font-body-sm text-body-sm text-on-surface-variant">
            這一排
            <span className="text-on-surface font-semibold">都不是台股資料</span>
            ，日期本來就不同步——台北週三下午看到的是日韓週三收盤、
            <span className="text-on-surface font-semibold">美股週二收盤</span>
            ，那是正確的不是漏收，點卡片看得到各自的時間。
            <span className="text-on-surface font-semibold">VIX 與油價不套漲紅跌綠</span>
            ：它們的「上漲」不是好消息，所以走中性色、方向用文字講。
            {errors.length > 0 && (
              <span className="text-error">　有一組這次沒取到：{errors.join('；')}</span>
            )}
          </p>
        </>
      )}
    </section>
  );
}

/** 一張小卡。要夠小才排得下一整排，所以只有名稱、數值、漲跌與方向。 */
function PremarketCardView({
  card,
  selected,
  onSelect,
}: {
  card: PremarketCard;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      title={card.note}
      className={`text-left rounded-xl border p-3 shadow-sm transition-colors ${
        selected
          ? 'border-primary bg-primary-container/10'
          : 'border-outline-variant bg-surface-container-lowest hover:bg-surface-container-low/50'
      }`}
    >
      <p className="font-label-caps text-label-caps uppercase text-on-surface-variant truncate">
        {card.name}
      </p>
      <p className="font-data-md text-data-md text-on-surface">
        {formatNumber(card.value, MACRO_DIGITS)}
      </p>
      {/* tone 決定顏色：股價指數漲紅跌綠，VIX 與油價走中性色＋文字方向。 */}
      <p
        className={`font-body-sm text-body-sm ${
          card.tone === 'quote' ? quoteColor(card.changePercent) : 'text-on-surface-variant'
        }`}
      >
        {card.change == null ? DASH : formatSignedPercent(card.changePercent)}
      </p>
      {card.tone === 'neutral' && card.direction && (
        <p className="font-body-sm text-body-sm text-on-surface">{card.direction}</p>
      )}
    </button>
  );
}
