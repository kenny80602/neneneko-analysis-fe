import { useMemo, useState } from 'react';
import PageHeader from '../components/PageHeader';
import PageState from '../components/PageState';
import TrendChart from '../components/TrendChart';
import RangeFilter from '../components/RangeFilter';
import SymbolSearch from '../components/SymbolSearch';
import { getInstitutionalHistory } from '../api/institutional';
import { HistoryParams } from '../api/types';
import { useSymbol } from '../context/SymbolContext';
import { useAsyncData } from '../hooks/useAsyncData';
import { formatNumber, formatShareToLot, formatSigned, quoteColor } from '../utils/format';
import { cumulative, lastNSum, toFlowSeries } from '../utils/institutional';

export default function Institutional() {
  const { symbol } = useSymbol();
  const [params, setParams] = useState<HistoryParams>({ limit: 60 });

  const { data, loading, error, reload } = useAsyncData(
    () => getInstitutionalHistory(symbol, params),
    [symbol, params.from, params.to, params.limit],
    { enabled: !!symbol }
  );

  const items = useMemo(() => data?.items ?? [], [data]);
  const flow = useMemo(() => toFlowSeries(items), [items]);
  const cum = useMemo(
    () => ({
      foreign: cumulative(flow.foreign),
      trust: cumulative(flow.trust),
      dealers: cumulative(flow.dealers),
      total: cumulative(flow.total),
    }),
    [flow]
  );
  const summary = useMemo(
    () =>
      [
        { label: '外資', values: flow.foreign },
        { label: '投信', values: flow.trust },
        { label: '自營商', values: flow.dealers },
        { label: '三大法人合計', values: flow.total },
      ].map((row) => ({
        label: row.label,
        d5: lastNSum(row.values, 5),
        d20: lastNSum(row.values, 20),
      })),
    [flow]
  );

  return (
    <>
      <PageHeader
        title="三大法人"
        icon="groups"
        subtitle={symbol ? `${symbol} · ${data?.count ?? 0} 筆` : undefined}
        right={
          <>
            <RangeFilter value={params} onChange={setParams} />
            <SymbolSearch />
          </>
        }
      />

      <div className="flex flex-col gap-stack-lg">
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          數量單位為張（上游給的是股，此頁已換算）。目前只會有上市的資料——
          上櫃三大法人的上游沒有日期參數，收不了歷史。
        </p>

        {!symbol && <PageState kind="idle" hint="在右上角輸入股票代號，或從左側自選股清單挑一檔。" />}
        {symbol && loading && <PageState kind="loading" />}
        {symbol && error && <PageState kind="error" message={error} onRetry={reload} />}
        {symbol && !loading && !error && items.length === 0 && (
          <PageState
            kind="empty"
            message="沒有法人資料"
            hint="這檔可能不在自選股清單、區間內都是非交易日，或那幾天還沒收集。"
          />
        )}

        {items.length > 0 && (
          <section className="flex flex-col gap-stack-md rounded-xl border border-outline-variant bg-surface-container-lowest shadow-sm p-4">
            <h2 className="font-headline-md text-headline-md text-primary">三大法人買賣超走勢</h2>
            {/* 上游單位是股，畫圖與表格一律換算成張，兩邊才對得起來。 */}
            <TrendChart
              mode="bar"
              unit="張"
              series={[
                {
                  label: '三大法人合計買賣超',
                  points: [...items].reverse().map((row) => ({
                    date: row.date,
                    value: row.total_net / 1000,
                  })),
                },
              ]}
              footnote="紅柱是法人買超、綠柱是賣超（台股慣例漲紅跌綠）。合計是後端算好的，不含外資自營商（已計入自營商），所以三家分項相加不等於這根柱子。"
            />
          </section>
        )}

        {items.length > 0 && (
          <section className="flex flex-col gap-stack-md rounded-xl border border-outline-variant bg-surface-container-lowest shadow-sm p-4">
            <h2 className="font-headline-md text-headline-md text-primary">各法人累計買賣超</h2>
            <div className="overflow-x-auto rounded-lg border border-outline-variant">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-container-low border-b border-outline-variant">
                  <tr>
                    <th className="p-2 pl-4 font-label-caps text-label-caps text-on-surface-variant uppercase">法人</th>
                    <th className="p-2 text-right font-label-caps text-label-caps text-on-surface-variant uppercase">近 5 日（張）</th>
                    <th className="p-2 text-right font-label-caps text-label-caps text-on-surface-variant uppercase">近 20 日（張）</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/50">
                  {summary.map((row) => (
                    <tr key={row.label}>
                      <td className="p-2 pl-4 py-3 font-body-md text-body-md text-on-surface">{row.label}</td>
                      <td className={`p-2 py-3 text-right font-data-md text-data-md ${quoteColor(row.d5)}`}>
                        {row.d5 == null ? '—' : formatSigned(row.d5, 0)}
                      </td>
                      <td className={`p-2 py-3 text-right font-data-md text-data-md ${quoteColor(row.d20)}`}>
                        {row.d20 == null ? '—' : formatSigned(row.d20, 0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <TrendChart
              unit="張"
              series={[
                {
                  label: '外資',
                  points: flow.dates.map((date, i) => ({ date, value: cum.foreign[i] })),
                  className: 'stroke-primary',
                },
                {
                  label: '投信',
                  points: flow.dates.map((date, i) => ({ date, value: cum.trust[i] })),
                  className: 'stroke-secondary',
                },
                {
                  label: '自營商',
                  points: flow.dates.map((date, i) => ({ date, value: cum.dealers[i] })),
                  className: 'stroke-outline',
                },
                {
                  label: '三大法人合計',
                  points: flow.dates.map((date, i) => ({ date, value: cum.total[i] })),
                  className: 'stroke-on-primary-container',
                  dash: '8 5',
                },
              ]}
              references={[{ value: 0, label: '0' }]}
              footnote={`累計是從所選區間第一天起逐日加總，起點是 0，不是歷來的累計庫存——換一個區間，整條線會跟著平移。拉得上去代表區間內持續買超，不代表持股比例。目前顯示 ${formatNumber(flow.dates.length)} 個交易日。`}
            />
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              近 5 日、近 20 日是已落地資料裡最後的 5、20 個交易日；區間內不足那麼多天時顯示破折號，不拿較短的天數湊。
              這是描述買賣超的方向，不是預測：2026-11-13 的籌碼事件研究在現有資料上沒有找到穩定的預警能力。
            </p>
          </section>
        )}

        {items.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-outline-variant bg-surface-container-lowest shadow-sm">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface-container-low border-b border-outline-variant">
                <tr>
                  <th className="p-2 pl-4 text-left font-label-caps text-label-caps text-on-surface-variant uppercase whitespace-nowrap">日期</th>
                  <th className="p-2 text-right font-label-caps text-label-caps text-on-surface-variant uppercase whitespace-nowrap">外資</th>
                  <th className="p-2 text-right font-label-caps text-label-caps text-on-surface-variant uppercase whitespace-nowrap">投信</th>
                  <th className="p-2 text-right font-label-caps text-label-caps text-on-surface-variant uppercase whitespace-nowrap">自營商</th>
                  <th className="p-2 text-right font-label-caps text-label-caps text-on-surface-variant uppercase whitespace-nowrap">自營（自行）</th>
                  <th className="p-2 text-right font-label-caps text-label-caps text-on-surface-variant uppercase whitespace-nowrap">自營（避險）</th>
                  <th className="p-2 text-right font-label-caps text-label-caps text-on-surface-variant uppercase whitespace-nowrap">三大法人合計</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/50">
                {items.map((row) => (
                  <tr
                    key={row.date}
                    className="hover:bg-surface-container-low/50 transition-colors"
                  >
                    <td className="p-2 pl-4 py-3 whitespace-nowrap font-data-md text-data-md text-on-surface">{row.date}</td>
                    <td
                      className={`p-2 py-3 text-right font-data-md text-data-md ${quoteColor(
                        row.foreign_excluding_dealers.net
                      )}`}
                    >
                      {formatShareToLot(row.foreign_excluding_dealers.net)}
                    </td>
                    <td className={`p-2 py-3 text-right font-data-md text-data-md ${quoteColor(row.investment_trust.net)}`}>
                      {formatShareToLot(row.investment_trust.net)}
                    </td>
                    <td className={`p-2 py-3 text-right font-data-md text-data-md ${quoteColor(row.dealers_net)}`}>
                      {formatShareToLot(row.dealers_net)}
                    </td>
                    <td
                      className={`p-2 py-3 text-right font-data-md text-data-md ${quoteColor(
                        row.dealers_proprietary.net
                      )}`}
                    >
                      {formatShareToLot(row.dealers_proprietary.net)}
                    </td>
                    <td className={`p-2 py-3 text-right font-data-md text-data-md ${quoteColor(row.dealers_hedge.net)}`}>
                      {formatShareToLot(row.dealers_hedge.net)}
                    </td>
                    <td
                      className={`p-2 py-3 text-right font-data-md text-data-md font-bold ${quoteColor(row.total_net)}`}
                    >
                      {formatShareToLot(row.total_net)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {items.length > 0 && (
          <p className="font-body-sm text-body-sm text-on-surface-variant">
            「三大法人合計」不含外資自營商（已計入自營商），前幾欄相加不等於這一欄。
          </p>
        )}
      </div>
    </>
  );
}
