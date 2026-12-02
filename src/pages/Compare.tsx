import { ReactNode, useMemo, useState } from 'react';
import PageHeader from '../components/PageHeader';
import PageState from '../components/PageState';
import PriceChart from '../components/PriceChart';
import DotPlot from '../components/DotPlot';
import RadarChart from '../components/RadarChart';
import TrendChart from '../components/TrendChart';
import { getTrackedStocks } from '../api/trackedStock';
import { DailyQuote } from '../api/types';
import { useSymbol } from '../context/SymbolContext';
import { useAsyncData } from '../hooks/useAsyncData';
import { INSTITUTIONAL_DAYS, useSymbolSnapshot } from '../hooks/useSymbolSnapshot';
import { normalizePair, rangeReturn } from '../utils/compare';
import { HISTORY_MIN_SAMPLES, HISTORY_WINDOW, TREND_MA, computeSelfHistory } from '../utils/selfHistory';
import {
  DASH,
  changePercent,
  formatNumber,
  formatPe,
  formatPercent,
  formatPrice,
  formatRank,
  formatShareToLot,
  formatSigned,
  formatSignedPercent,
  quoteColor,
} from '../utils/format';

// 第二檔不進 SymbolContext：那個代號是「全站目前看哪一檔」，個股各頁都吃它，
// 這一頁多出來的對照檔不該把別頁也帶著換。所以單獨存。
const COMPARE_KEY = 'stock:compareSymbol';

const cardClass =
  'rounded-xl border border-outline-variant bg-surface-container-lowest shadow-sm';

const th =
  'p-2 font-label-caps text-label-caps text-on-surface-variant uppercase whitespace-nowrap';

/** 最新一筆有成交的收盤。後端由新到舊，但不依賴順序，自己挑日期最大的。 */
function latestTraded(quotes: DailyQuote[]): DailyQuote | undefined {
  return quotes
    .filter((q) => q.traded)
    .reduce<DailyQuote | undefined>((best, q) => (!best || q.date > best.date ? q : best), undefined);
}

interface Cell {
  text: string;
  className?: string;
  /** 這一格的補充，例如資料日期或單位。 */
  hint?: string;
}

const plain = (text: string, hint?: string): Cell => ({ text, hint });
const colored = (text: string, value: number | null | undefined, hint?: string): Cell => ({
  text,
  hint,
  className: quoteColor(value),
});

interface Row {
  label: string;
  a: Cell;
  b: Cell;
}

export default function Compare() {
  const { symbol: symbolA } = useSymbol();
  const [symbolB, setSymbolBState] = useState(() => localStorage.getItem(COMPARE_KEY) ?? '');
  const [draftB, setDraftB] = useState(symbolB);

  const setSymbolB = (next: string) => {
    const trimmed = next.trim();
    setSymbolBState(trimmed);
    if (trimmed) localStorage.setItem(COMPARE_KEY, trimmed);
    else localStorage.removeItem(COMPARE_KEY);
  };

  const tracked = useAsyncData(() => getTrackedStocks(), []);
  const nameOf = (symbol: string) => tracked.data?.find((s) => s.symbol === symbol)?.name ?? '';

  const a = useSymbolSnapshot(symbolA);
  const b = useSymbolSnapshot(symbolB);

  const quotesA = useMemo(() => a.quotes.data?.quotes ?? [], [a.quotes.data]);
  const quotesB = useMemo(() => b.quotes.data?.quotes ?? [], [b.quotes.data]);
  const pair = useMemo(() => normalizePair(quotesA, quotesB), [quotesA, quotesB]);

  const historyA = useMemo(
    () => computeSelfHistory(quotesA, a.institutional.data?.items ?? [], a.margin.data?.balances ?? []),
    [quotesA, a.institutional.data, a.margin.data]
  );
  const historyB = useMemo(
    () => computeSelfHistory(quotesB, b.institutional.data?.items ?? [], b.margin.data?.balances ?? []),
    [quotesB, b.institutional.data, b.margin.data]
  );

  const ready = !!symbolA && !!symbolB;
  const loading = a.quotes.loading || b.quotes.loading;
  const error = a.quotes.error || b.quotes.error;
  const sameSymbol = ready && symbolA === symbolB;

  const column = (
    snap: ReturnType<typeof useSymbolSnapshot>,
    quotes: DailyQuote[],
    series: number[]
  ): Omit<Row, 'label' | 'b'>[] => {
    const q = latestTraded(quotes);
    const pct = q ? changePercent(q) : null;
    const val = snap.valuation.data?.items?.[0];
    const rev = snap.revenue.data?.items?.[0];
    const mar = snap.margin.data?.balances?.[0];
    const inst = [...(snap.institutional.data?.items ?? [])]
      .sort((x, y) => y.date.localeCompare(x.date))
      .slice(0, INSTITUTIONAL_DAYS);
    const sum = (pick: (row: (typeof inst)[number]) => number) =>
      inst.length > 0 ? inst.reduce((acc, row) => acc + pick(row), 0) : null;
    const instTotal = sum((r) => r.total_net);
    const instForeign = sum((r) => r.foreign_excluding_dealers.net);
    const instTrust = sum((r) => r.investment_trust.net);
    const ret = rangeReturn(series);

    return [
      { a: plain(q ? formatPrice(q.close) : DASH, q?.date) },
      { a: colored(formatSignedPercent(pct), pct) },
      { a: colored(formatSignedPercent(ret), ret) },
      { a: plain(q ? formatRank(q.trade_value_rank, q.trade_value_rank_total) : DASH) },
      { a: plain(val ? formatPe(val) : DASH, val?.date) },
      { a: plain(val ? formatPercent(val.dividend_yield) : DASH) },
      { a: plain(val ? formatNumber(val.pb_ratio, 2) : DASH) },
      { a: colored(rev ? formatSignedPercent(rev.yoy) : DASH, rev?.yoy, rev?.month) },
      { a: colored(instTotal == null ? DASH : formatShareToLot(instTotal), instTotal) },
      { a: colored(instForeign == null ? DASH : formatShareToLot(instForeign), instForeign) },
      { a: colored(instTrust == null ? DASH : formatShareToLot(instTrust), instTrust) },
      { a: plain(mar ? formatNumber(mar.margin_balance) : DASH, mar?.date) },
      {
        a: colored(
          mar ? formatSigned(mar.margin_change, 0) : DASH,
          // 融資增加代表散戶加碼，沿用法人的紅漲綠跌配色只是為了一眼看出方向。
          mar?.margin_change
        ),
      },
    ];
  };

  const labels = [
    '最新收盤',
    '當日漲跌幅',
    '區間報酬（共同區間）',
    '成交值名次（同市場）',
    '本益比',
    '殖利率',
    '股價淨值比',
    '最新月營收年增',
    '法人合計 20 日（張）',
    '　外資 20 日（張）',
    '　投信 20 日（張）',
    '融資餘額（張）',
    '融資當日增減（張）',
  ];
  const colA = column(a, quotesA, pair.a);
  const colB = column(b, quotesB, pair.b);
  const rows: Row[] = labels.map((label, i) => ({ label, a: colA[i].a, b: colB[i].a }));

  const renderCell = (cell: Cell): ReactNode => (
    <>
      <span className={cell.className}>{cell.text}</span>
      {cell.hint && cell.text !== DASH && (
        <span className="ml-2 font-body-sm text-body-sm text-outline">{cell.hint}</span>
      )}
    </>
  );

  const titleOf = (symbol: string) => {
    const name = nameOf(symbol);
    return name ? `${symbol} ${name}` : symbol;
  };

  return (
    <>
      <PageHeader
        title="雙股對比"
        icon="compare_arrows"
        subtitle={ready ? `${titleOf(symbolA)} vs ${titleOf(symbolB)}` : undefined}
        right={
          <form
            className="flex items-center gap-stack-sm"
            onSubmit={(event) => {
              event.preventDefault();
              setSymbolB(draftB);
            }}
          >
            <input
              list="compare-symbols"
              value={draftB}
              onChange={(event) => setDraftB(event.target.value)}
              placeholder="對照的代號"
              className="w-36 px-2 py-2 bg-surface-container border border-outline-variant rounded font-body-sm text-body-sm text-on-surface outline-none focus:border-primary focus:ring-1 focus:ring-primary"
            />
            <datalist id="compare-symbols">
              {(tracked.data ?? []).map((s) => (
                <option key={s.symbol} value={s.symbol}>
                  {s.name}
                </option>
              ))}
            </datalist>
            <button
              type="submit"
              className="px-4 py-2 bg-primary rounded text-on-primary font-body-md text-body-md hover:bg-primary-container"
            >
              對比
            </button>
          </form>
        }
      />

      <div className="flex flex-col gap-stack-lg">
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          左邊那檔（A）跟著全站目前選取的代號，在側邊欄或其他個股頁換；右上角輸入的是對照檔（B）。
          破折號是「沒有這個數字」不是 0：虧損的本益比、沒配息的殖利率、上櫃的三大法人（上游沒有歷史）、
          沒有信用交易資格的融資餘額都會是破折號。走勢圖的收盤價未還原權值，區間內有除權息的那一檔會被當成一次下跌。
        </p>

        {!ready && (
          <PageState
            kind="idle"
            hint={
              symbolA
                ? '在右上角輸入對照的股票代號。'
                : '先在側邊欄或個股頁選一檔當 A，再在右上角輸入對照的 B。'
            }
          />
        )}
        {sameSymbol && (
          <PageState kind="empty" message="兩邊是同一檔" hint="換一個不同的代號才比得出差別。" />
        )}
        {ready && !sameSymbol && loading && <PageState kind="loading" />}
        {ready && !sameSymbol && error && (
          <PageState
            kind="error"
            message={error}
            onRetry={() => {
              a.quotes.reload();
              b.quotes.reload();
            }}
          />
        )}

        {ready && !sameSymbol && !loading && !error && (
          <>
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-stack-lg">
              {[
                { symbol: symbolA, quotes: quotesA },
                { symbol: symbolB, quotes: quotesB },
              ].map((side) => (
                <section key={side.symbol} className="flex flex-col gap-stack-sm min-w-0">
                  <h2 className="font-headline-md text-headline-md text-primary">
                    {titleOf(side.symbol)}
                  </h2>
                  {side.quotes.length === 0 ? (
                    <PageState
                      kind="empty"
                      message="沒有收盤資料"
                      hint="這檔可能不在個股清單，到「個股管理」登記後才會收。"
                    />
                  ) : (
                    <PriceChart quotes={side.quotes} />
                  )}
                </section>
              ))}
            </div>

            <section className={`${cardClass} p-4 flex flex-col gap-stack-md`}>
              <h2 className="font-headline-md text-headline-md text-primary">走勢對照（起點 = 100）</h2>
              {pair.dates.length < 2 ? (
                <PageState
                  kind="empty"
                  message="兩檔沒有足夠的共同交易日"
                  hint="可能其中一檔剛登記、歷史還沒補完，或兩邊的收集期間沒有重疊。"
                />
              ) : (
                <TrendChart
                  series={[
                    {
                      label: titleOf(symbolA),
                      points: pair.dates.map((date, i) => ({ date, value: pair.a[i] })),
                      className: 'stroke-primary',
                    },
                    {
                      label: titleOf(symbolB),
                      points: pair.dates.map((date, i) => ({ date, value: pair.b[i] })),
                      className: 'stroke-on-primary-container',
                      dash: '8 5',
                    },
                  ]}
                  references={[{ value: 100, label: '起點' }]}
                  digits={0}
                  footnote="兩條線都以「兩檔都有成交的第一天」收盤為 100，只取兩檔都有成交的日子。看的是相對強弱，不是預測誰會繼續強。"
                />
              )}
            </section>

            <section className={`${cardClass} p-4 flex flex-col gap-stack-md`}>
              <h2 className="font-headline-md text-headline-md text-primary">法人、動能、波動、趨勢、籌碼（相對自己的歷史）</h2>
              <DotPlot
                nameA={titleOf(symbolA)}
                nameB={titleOf(symbolB)}
                rows={[
                  {
                    label: '法人',
                    hint: `近 ${HISTORY_WINDOW} 日三大法人買賣超 ÷ 同期成交量`,
                    a: { position: historyA.institutional.percentile, text: historyA.institutional.value == null ? DASH : formatSignedPercent(historyA.institutional.value) },
                    b: { position: historyB.institutional.percentile, text: historyB.institutional.value == null ? DASH : formatSignedPercent(historyB.institutional.value) },
                  },
                  {
                    label: '動能',
                    hint: `近 ${HISTORY_WINDOW} 日報酬`,
                    a: { position: historyA.momentum.percentile, text: historyA.momentum.value == null ? DASH : formatSignedPercent(historyA.momentum.value) },
                    b: { position: historyB.momentum.percentile, text: historyB.momentum.value == null ? DASH : formatSignedPercent(historyB.momentum.value) },
                  },
                  {
                    label: '波動',
                    hint: `近 ${HISTORY_WINDOW} 日日報酬標準差`,
                    a: { position: historyA.volatility.percentile, text: historyA.volatility.value == null ? DASH : formatPercent(historyA.volatility.value) },
                    b: { position: historyB.volatility.percentile, text: historyB.volatility.value == null ? DASH : formatPercent(historyB.volatility.value) },
                  },
                  {
                    label: '趨勢',
                    hint: `收盤相對 ${TREND_MA} 日均線的乖離`,
                    a: { position: historyA.trend.percentile, text: historyA.trend.value == null ? DASH : formatSignedPercent(historyA.trend.value) },
                    b: { position: historyB.trend.percentile, text: historyB.trend.value == null ? DASH : formatSignedPercent(historyB.trend.value) },
                  },
                  {
                    label: '籌碼',
                    hint: '融資餘額（張）',
                    a: { position: historyA.chip.percentile, text: historyA.chip.value == null ? DASH : `${formatNumber(historyA.chip.value)} 張` },
                    b: { position: historyB.chip.percentile, text: historyB.chip.value == null ? DASH : `${formatNumber(historyB.chip.value)} 張` },
                  },
                ]}
              />

              <div className="flex flex-col gap-stack-sm">
                <h3 className="font-body-md text-body-md text-on-surface font-semibold">五軸雷達</h3>
                <RadarChart
                  axes={['法人', '動能', '波動', '趨勢', '籌碼']}
                  series={[
                    {
                      label: titleOf(symbolA),
                      values: [historyA.institutional, historyA.momentum, historyA.volatility, historyA.trend, historyA.chip].map((x) => x.percentile),
                      className: 'stroke-primary',
                    },
                    {
                      label: titleOf(symbolB),
                      values: [historyB.institutional, historyB.momentum, historyB.volatility, historyB.trend, historyB.chip].map((x) => x.percentile),
                      className: 'stroke-on-primary-container',
                      dash: '6 4',
                    },
                  ]}
                />
                <p className="text-center font-body-sm text-body-sm text-on-surface-variant">
                  實線＝{titleOf(symbolA)}　虛線＝{titleOf(symbolB)}。沒有資料的軸不畫點，輪廓跨過缺口的那段改成細虛線。
                </p>
              </div>
              <p className="font-body-sm text-body-sm text-on-surface-variant">
                點的位置（0～100）是「現在的讀數在這一檔自己過去所有 {HISTORY_WINDOW} 日讀數裡排第幾百分位」：100＝這檔自己的歷史最高，
                不是跟另一檔比，也不是好壞。動能高代表近期漲得比自己平常多，波動高代表近期比自己平常更晃，
                趨勢高代表收盤離季線比自己平常更遠，籌碼高代表融資餘額比自己平常更大；每一軸都不代表該買或該賣，所以不合成總分、雷達圖只畫輪廓不填面積。歷史不足 {HISTORY_MIN_SAMPLES} 個讀數的點不畫（不是畫在 0）；
                法人只有上市有歷史、融資只有登記的個股才收（台積電這類沒登記的整軸是空的），且收集多久就只有多久，所以籌碼與法人軸常常是「歷史不足」。
              </p>
            </section>

            <div className="overflow-x-auto rounded-xl border border-outline-variant bg-surface-container-lowest shadow-sm">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-container-low border-b border-outline-variant">
                  <tr>
                    <th className={`${th} pl-4`}>項目</th>
                    <th className={`${th} text-right`}>{titleOf(symbolA)}</th>
                    <th className={`${th} text-right`}>{titleOf(symbolB)}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/50">
                  {rows.map((row) => (
                    <tr key={row.label} className="hover:bg-surface-container-low/50 transition-colors">
                      <td className="p-2 pl-4 py-3 whitespace-nowrap font-body-md text-body-md text-on-surface-variant">
                        {row.label}
                      </td>
                      <td className="p-2 py-3 text-right font-data-md text-data-md">{renderCell(row.a)}</td>
                      <td className="p-2 py-3 text-right font-data-md text-data-md">{renderCell(row.b)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              對照表只擺數字，不打分數也不下結論：沒有任何一個欄位檢定過能預測漲跌。
              法人 20 日是最近 20 筆已落地的合計，收集不滿 20 天時是實際有的天數。
            </p>
          </>
        )}
      </div>
    </>
  );
}
