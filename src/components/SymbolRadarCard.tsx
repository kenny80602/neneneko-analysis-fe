import { ReactNode, useMemo } from 'react';
import RadarChart from './RadarChart';
import { getInstitutionalHistory } from '../api/institutional';
import { getMarginHistory } from '../api/margin';
import { DailyQuote } from '../api/types';
import { useAsyncData } from '../hooks/useAsyncData';
import { INSTITUTIONAL_HISTORY } from '../hooks/useSymbolSnapshot';
import { formatNumber } from '../utils/format';
import { HISTORY_MIN_SAMPLES, SelfHistoryAxis, computeChipRadar, computeSelfHistory } from '../utils/selfHistory';
import {
  CHIP_RADAR_AXES,
  SELF_HISTORY_AXES,
  SelfHistoryAxisSpec,
  axisPositions,
  chipAxisPositions,
} from '../utils/selfHistoryAxes';

interface RadarViewProps {
  title: string;
  icon: string;
  intro: string;
  symbol: string;
  axes: SelfHistoryAxisSpec<string>[];
  positions: (number | null)[];
  axisOf: (key: string) => SelfHistoryAxis;
  /** 哪幾個軸的資料是後抓的，載入中時位置欄顯示「載入中」而不是「歷史不足」。 */
  asyncKeys: string[];
  loading: boolean;
  note: ReactNode;
}

function RadarView({ title, icon, intro, symbol, axes, positions, axisOf, asyncKeys, loading, note }: RadarViewProps) {
  const missing = axes.filter((_, i) => positions[i] == null).map((spec) => spec.label);
  return (
    <section className="flex flex-col gap-stack-md rounded-xl border border-outline-variant bg-surface-container-lowest shadow-sm p-4">
      <div>
        <h3 className="font-headline-md text-headline-md text-primary flex items-center gap-2">
          <span className="material-symbols-outlined text-[20px]">{icon}</span>
          {title}
        </h3>
        <p className="font-body-sm text-body-sm text-on-surface-variant">{intro}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-stack-lg items-center">
        <RadarChart
          axes={axes.map((spec) => spec.label)}
          series={[{ label: symbol, values: positions, className: 'stroke-primary' }]}
        />
        <table className="w-full text-left border-collapse">
          <thead className="border-b border-outline-variant">
            <tr>
              <th className="p-2 font-label-caps text-label-caps text-on-surface-variant uppercase">軸</th>
              <th className="p-2 text-right font-label-caps text-label-caps text-on-surface-variant uppercase">讀數</th>
              <th className="p-2 text-right font-label-caps text-label-caps text-on-surface-variant uppercase">位置</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/50">
            {axes.map((spec) => {
              const axis = axisOf(spec.key);
              return (
                <tr key={spec.key}>
                  <td className="p-2 py-3">
                    <span className="font-body-md text-body-md text-on-surface">{spec.label}</span>
                    <span className="ml-2 font-body-sm text-body-sm text-outline">{spec.hint}</span>
                  </td>
                  <td className="p-2 py-3 text-right font-data-md text-data-md">{spec.format(axis.value)}</td>
                  <td className="p-2 py-3 text-right font-data-md text-data-md">
                    {axis.percentile == null ? (
                      <span className="text-outline">{loading && asyncKeys.includes(spec.key) ? '載入中' : '歷史不足'}</span>
                    ) : (
                      formatNumber(axis.percentile)
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="font-body-sm text-body-sm text-on-surface-variant">
        {note}
        歷史不足 {HISTORY_MIN_SAMPLES} 個讀數的軸不畫點（不是畫在 0）
        {missing.length > 0 && !loading ? `，這一檔目前缺：${missing.join('、')}` : ''}；
        法人只有上市有歷史、融資融券只有登記的個股才收，收集多久就只有多久。
      </p>
    </section>
  );
}

/**
 * 個股總覽的兩張雷達：
 *  1. 五軸（法人、動能、波動、趨勢、籌碼）：整體的位置；
 *  2. 籌碼（外資、投信、自營商、融資、融券）：把法人拆開、加上融券，看是誰在買賣、槓桿多寡。
 * 兩張都是「現在的讀數在這一檔自己歷史裡的百分位」，只畫輪廓、不填面積、不合成總分（軸之間沒有好壞）。
 *
 * 日 K 用個股總覽已經載入的那一份（比雙股對比抓得更長），法人與融資融券這裡抓一次、兩張共用，
 * 沒有資料的軸不畫點、輪廓跨缺口那段改細虛線，不畫成 0。
 */
export default function SymbolRadarCard({ symbol, quotes }: { symbol: string; quotes: DailyQuote[] }) {
  const institutional = useAsyncData(() => getInstitutionalHistory(symbol, { limit: INSTITUTIONAL_HISTORY }), [symbol], {
    enabled: !!symbol,
  });
  const margin = useAsyncData(() => getMarginHistory(symbol, { limit: INSTITUTIONAL_HISTORY }), [symbol], {
    enabled: !!symbol,
  });
  const loading = institutional.loading || margin.loading;
  const overview = useMemo(
    () => computeSelfHistory(quotes, institutional.data?.items ?? [], margin.data?.balances ?? []),
    [quotes, institutional.data, margin.data]
  );
  const chip = useMemo(
    () => computeChipRadar(quotes, institutional.data?.items ?? [], margin.data?.balances ?? []),
    [quotes, institutional.data, margin.data]
  );

  return (
    <>
      <RadarView
        title="五軸雷達（相對自己的歷史）"
        icon="radar"
        intro="法人、動能、波動、趨勢、籌碼：現在的讀數在這一檔自己過去裡排第幾百分位，100＝自己的歷史最高。"
        symbol={symbol}
        axes={SELF_HISTORY_AXES as SelfHistoryAxisSpec<string>[]}
        positions={axisPositions(overview)}
        axisOf={(key) => (overview as unknown as Record<string, SelfHistoryAxis>)[key]}
        asyncKeys={['institutional', 'chip']}
        loading={loading}
        note={
          <>
            位置是跟「這一檔自己」比，不是跟別檔比，也不是好壞：動能高代表近期漲得比自己平常多，波動高代表近期比自己平常更晃，
            趨勢高代表離季線比自己平常更遠，籌碼高代表融資餘額比自己平常更大；每一軸都不代表該買或該賣，所以不合成總分，
            雷達只畫輪廓、不填面積。
          </>
        }
      />
      <RadarView
        title="籌碼雷達：三大法人與融資融券"
        icon="groups"
        intro="外資、投信、自營商、融資、融券：誰在買賣、槓桿多寡，各自在這一檔自己歷史裡排第幾百分位。"
        symbol={symbol}
        axes={CHIP_RADAR_AXES as SelfHistoryAxisSpec<string>[]}
        positions={chipAxisPositions(chip)}
        axisOf={(key) => (chip as unknown as Record<string, SelfHistoryAxis>)[key]}
        asyncKeys={['foreign', 'trust', 'dealers', 'margin', 'short']}
        loading={loading}
        note={
          <>
            法人三軸的讀數是近 20 日買賣超占同期成交量：位置高＝買超得比自己平常多，位置低＝賣超得比平常多（賣超也有位置）。
            融資、融券看的是餘額的水準，不是增減：融資高代表散戶槓桿比平常多，融券高代表放空比平常多，都不代表漲跌。
            借券賣出沒有放進來：後端目前沒有把借券餘額開給前端。每一軸都不合成總分，雷達只畫輪廓、不填面積。
          </>
        }
      />
    </>
  );
}
