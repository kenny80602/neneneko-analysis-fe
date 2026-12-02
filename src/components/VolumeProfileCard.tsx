import { useMemo, useState } from 'react';
import { DailyQuote } from '../api/types';
import { computeVolumeProfile } from '../utils/volumeProfile';
import { DASH, formatNumber, formatPercent, formatPrice } from '../utils/format';

const WINDOWS = [20, 60, 120];

/** x 軸上限：往上取到 1、2、5 × 10^k 的整數，刻度才會是人話（「500 張」而不是「437 張」）。 */
function niceCeil(value: number): number {
  if (value <= 0) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(value)));
  const f = value / exp;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10;
  return nice * exp;
}

/**
 * 成交價格分布：這段期間哪個價位成交最密，現價與成交均價（VWAP）落在哪裡。
 * 純描述：密集區是「過去成交最多的地方」，不是會擋住或撐住的價位。
 */
export default function VolumeProfileCard({ quotes }: { quotes: DailyQuote[] }) {
  const [days, setDays] = useState(60);
  const profile = useMemo(() => computeVolumeProfile(quotes, days), [quotes, days]);

  const latest = useMemo(
    () =>
      quotes
        .filter((q) => q.traded)
        .reduce<DailyQuote | undefined>((best, q) => (!best || q.date > best.date ? q : best), undefined),
    [quotes]
  );
  const close = latest?.close;
  // x 軸單位是張（上游是股，這裡換算）；上限取整，長條與刻度共用同一把尺。
  const totalVolume = profile ? profile.bins.reduce((acc, b) => acc + b.volume, 0) : 0;
  const maxLots = profile ? Math.max(...profile.bins.map((b) => b.volume)) / 1000 : 0;
  const axisMax = niceCeil(maxLots);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((r) => axisMax * r);
  const poc = profile?.bins[profile.pocIndex];

  // 由高價排到低價，跟 K 線圖的上下方向一致。
  const rows = profile ? [...profile.bins].map((bin, index) => ({ bin, index })).reverse() : [];

  return (
    <section className="flex flex-col gap-stack-md rounded-xl border border-outline-variant bg-surface-container-lowest shadow-sm p-4">
      <div className="flex flex-wrap items-center justify-between gap-stack-sm">
        <h3 className="font-headline-md text-headline-md text-primary flex items-center gap-2">
          <span className="material-symbols-outlined text-[20px]">align_horizontal_left</span>
          成交價格分布
        </h3>
        <div className="flex items-center gap-1">
          {WINDOWS.map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => setDays(w)}
              className={`px-3 py-1 rounded font-body-sm text-body-sm border transition-colors ${
                days === w
                  ? 'bg-primary text-on-primary border-primary'
                  : 'bg-surface border-outline-variant text-primary hover:bg-surface-container-low'
              }`}
            >
              近 {w} 日
            </button>
          ))}
        </div>
      </div>

      {!profile ? (
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          沒有可用的日 K。這檔可能不在個股清單、剛登記還在補歷史，或這段期間都沒有成交。
        </p>
      ) : (
        <>
          <p className="font-body-sm text-body-sm text-on-surface-variant">
            {profile.from} ～ {profile.to}，實際納入 {profile.days} 個交易日
            {profile.days < days && '（收集的歷史不足所選天數）'}　·　成交均價（VWAP）{' '}
            <span className="font-data-md text-data-md text-on-surface">
              {profile.vwap == null ? DASH : formatPrice(profile.vwap)}
            </span>
            　·　成交密集區{' '}
            <span className="font-data-md text-data-md text-on-surface">
              {poc ? `${formatPrice(poc.low)} ～ ${formatPrice(poc.high)}` : DASH}
            </span>
          </p>

          <div className="flex flex-col gap-[2px]">
            <div className="flex items-center gap-2 font-label-caps text-label-caps text-on-surface-variant uppercase">
              <span className="w-36 shrink-0 text-right">價格（元）</span>
              <span className="flex-1">成交量（張）→</span>
              <span className="w-32 shrink-0 text-right">張數／佔比</span>
            </div>
            <ul className="flex flex-col gap-[2px]">
              {rows.map(({ bin, index }) => {
                const isPoc = index === profile.pocIndex;
                const hasClose = close != null && close >= bin.low && (close < bin.high || index === profile.bins.length - 1);
                const hasVwap =
                  profile.vwap != null &&
                  profile.vwap >= bin.low &&
                  (profile.vwap < bin.high || index === profile.bins.length - 1);
                const lots = bin.volume / 1000;
                return (
                  <li key={index} className="flex items-center gap-2">
                    <span className="w-36 shrink-0 text-right font-data-md text-data-md text-on-surface-variant">
                      {formatPrice(bin.low)}～{formatPrice(bin.high)}
                    </span>
                    <div className="relative flex-1 h-4 bg-surface-container-low rounded-sm overflow-hidden">
                      {/* 垂直格線對齊下方 x 軸刻度。 */}
                      {ticks.slice(1, 4).map((t) => (
                        <span
                          key={t}
                          className="absolute top-0 bottom-0 w-px bg-outline-variant/60"
                          style={{ left: `${(t / axisMax) * 100}%` }}
                        />
                      ))}
                      <div
                        className={`h-full ${isPoc ? 'bg-primary' : 'bg-primary/40'}`}
                        style={{ width: `${(lots / axisMax) * 100}%` }}
                      />
                    </div>
                    <span className="w-32 shrink-0 text-right font-data-md text-data-md text-on-surface-variant">
                      {formatNumber(lots)}
                      <span className="ml-2 text-on-surface">
                        {totalVolume > 0 ? formatPercent((bin.volume / totalVolume) * 100, 1) : DASH}
                      </span>
                    </span>
                    <span className="w-16 shrink-0 font-body-sm text-body-sm">
                      {hasClose && <span className="mr-1 text-primary font-semibold">現價</span>}
                      {hasVwap && <span className="text-on-surface-variant">均價</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
            {/* x 軸刻度，位置跟上面長條的欄位對齊。 */}
            <div className="flex items-center gap-2">
              <span className="w-36 shrink-0" />
              <div className="relative flex-1 h-5 border-t border-outline-variant">
                {ticks.map((t, i) => (
                  <span
                    key={t}
                    className="absolute top-1 font-body-sm text-body-sm text-outline"
                    style={{
                      left: `${(t / axisMax) * 100}%`,
                      transform: i === 0 ? 'none' : i === ticks.length - 1 ? 'translateX(-100%)' : 'translateX(-50%)',
                    }}
                  >
                    {formatNumber(t)}
                  </span>
                ))}
              </div>
              <span className="w-32 shrink-0" />
              <span className="w-16 shrink-0" />
            </div>
          </div>

          <p className="font-body-sm text-body-sm text-on-surface-variant">
            縱軸是價格帶（把這段期間的最低到最高價切成 24 格），橫軸是成交量（張），右邊的 % 是該價格帶佔這段期間總成交量的比例，全部加起來是 100%。⚠️ 只有日 K、沒有逐筆成交，所以每天的量是平均攤在當天最低到最高價之間，
            不是真的每個價位成交了多少；一天震盪越大越不準，但累積幾十天後哪一區最密的大輪廓可以讀。
            成交均價＝成交金額 ÷ 成交股數。收盤價未還原權值，區間內有除權息時較早的價位會偏高。
            密集區是過去成交最多的地方，不是會擋住或撐住的價位——這張圖沒有檢定過，只當描述。
          </p>
        </>
      )}
    </section>
  );
}
