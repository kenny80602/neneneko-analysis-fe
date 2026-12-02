import { useMemo } from 'react';
import RadarChart from './RadarChart';
import { getInstitutionalHistory } from '../api/institutional';
import { getMarginHistory } from '../api/margin';
import { DailyQuote } from '../api/types';
import { useAsyncData } from '../hooks/useAsyncData';
import { INSTITUTIONAL_HISTORY } from '../hooks/useSymbolSnapshot';
import { formatNumber } from '../utils/format';
import { HISTORY_MIN_SAMPLES, SelfHistoryAxis, computeSelfHistory } from '../utils/selfHistory';
import { SELF_HISTORY_AXES, axisPositions } from '../utils/selfHistoryAxes';

/**
 * 這一檔自己的五軸雷達：法人、動能、波動、趨勢、籌碼，各自是「現在的讀數在自己歷史裡的百分位」。
 *
 * 只畫輪廓、不填面積、不合成總分：軸之間沒有好壞（波動高不是好事），圍成面積比大小沒有意義。
 * 日 K 用個股總覽已經載入的那一份（比雙股對比抓得更長），法人與融資自己再抓；
 * 沒有資料的軸不畫點、輪廓跨缺口的那段改細虛線，不畫成 0。
 */
export default function SymbolRadarCard({ symbol, quotes }: { symbol: string; quotes: DailyQuote[] }) {
  const institutional = useAsyncData(() => getInstitutionalHistory(symbol, { limit: INSTITUTIONAL_HISTORY }), [symbol], {
    enabled: !!symbol,
  });
  const margin = useAsyncData(() => getMarginHistory(symbol, { limit: INSTITUTIONAL_HISTORY }), [symbol], {
    enabled: !!symbol,
  });
  const metrics = useMemo(
    () => computeSelfHistory(quotes, institutional.data?.items ?? [], margin.data?.balances ?? []),
    [quotes, institutional.data, margin.data]
  );
  const positions = axisPositions(metrics);
  const loading = institutional.loading || margin.loading;
  const missing = SELF_HISTORY_AXES.filter((_, i) => positions[i] == null).map((spec) => spec.label);

  return (
    <section className="flex flex-col gap-stack-md rounded-xl border border-outline-variant bg-surface-container-lowest shadow-sm p-4">
      <div>
        <h3 className="font-headline-md text-headline-md text-primary flex items-center gap-2">
          <span className="material-symbols-outlined text-[20px]">radar</span>
          五軸雷達（相對自己的歷史）
        </h3>
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          法人、動能、波動、趨勢、籌碼：現在的讀數在這一檔自己過去裡排第幾百分位，100＝自己的歷史最高。
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-stack-lg items-center">
        <RadarChart
          axes={SELF_HISTORY_AXES.map((spec) => spec.label)}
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
            {SELF_HISTORY_AXES.map((spec) => {
              const axis = metrics[spec.key] as SelfHistoryAxis;
              return (
                <tr key={spec.key}>
                  <td className="p-2 py-3">
                    <span className="font-body-md text-body-md text-on-surface">{spec.label}</span>
                    <span className="ml-2 font-body-sm text-body-sm text-outline">{spec.hint}</span>
                  </td>
                  <td className="p-2 py-3 text-right font-data-md text-data-md">{spec.format(axis.value)}</td>
                  <td className="p-2 py-3 text-right font-data-md text-data-md">
                    {axis.percentile == null ? (
                      <span className="text-outline">{loading && (spec.key === 'institutional' || spec.key === 'chip') ? '載入中' : '歷史不足'}</span>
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
        位置是跟「這一檔自己」比，不是跟別檔比，也不是好壞：動能高代表近期漲得比自己平常多，波動高代表近期比自己平常更晃，
        趨勢高代表離季線比自己平常更遠，籌碼高代表融資餘額比自己平常更大；每一軸都不代表該買或該賣，所以不合成總分，
        雷達只畫輪廓、不填面積。歷史不足 {HISTORY_MIN_SAMPLES} 個讀數的軸不畫點（不是畫在 0）
        {missing.length > 0 && !loading ? `，這一檔目前缺：${missing.join('、')}` : ''}；
        法人只有上市有歷史、融資只有登記的個股才收，收集多久就只有多久。
      </p>
    </section>
  );
}
