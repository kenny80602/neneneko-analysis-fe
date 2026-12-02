import { useMemo } from 'react';
import { DailyQuote } from '../api/types';
import {
  BiasBucket,
  BiasStudy,
  biasBucketLabel,
  computeBias,
  pickBiasBucket,
} from '../utils/biasStudy';
import { DASH, formatNumber, formatSignedPercent } from '../utils/format';

const th =
  'p-2 font-label-caps text-label-caps text-on-surface-variant uppercase whitespace-nowrap text-right';
const td = 'p-2 py-3 text-right font-data-md text-data-md whitespace-nowrap';

const pct = (v: number) => `${formatNumber(v, 1)}%`;
const pct0 = (v: number) => `${formatNumber(v, 0)}%`;

interface TableProps {
  study: BiasStudy;
  title: string;
  buckets: BiasBucket[];
  current: BiasBucket | null;
  /** 主視窗：5 日乖離看 5 日內、20 日乖離看 20 日內。 */
  horizon: 'h5' | 'h20';
  days: 5 | 20;
}

/** 回檔相對平常的倍數。平常的回檔中位數不是負數（理論上不會）時回 null，不拿 0 去除。 */
function multiple(value: number, base: number): string {
  if (base >= 0) return DASH;
  return `${formatNumber(value / base, 1)}×`;
}

function BiasTable({ study, title, buckets, current, horizon, days }: TableProps) {
  const base = study.base;
  return (
    <div className="flex flex-col gap-stack-sm">
      <h4 className="font-body-md text-body-md text-on-surface font-semibold">{title}</h4>
      <div className="overflow-x-auto rounded-lg border border-outline-variant">
        <table className="w-full text-left border-collapse">
          <thead className="bg-surface-container-low border-b border-outline-variant">
            <tr>
              <th className={`${th} !text-left pl-4`}>乖離</th>
              <th className={th}>{days} 日內回檔</th>
              <th className={th}>相對平常</th>
              <th className={th}>回檔≥{study.dropA}%</th>
              <th className={th}>回檔≥{study.dropB}%</th>
              <th className={th}>{days} 日後報酬</th>
              <th className={th}>10 日內回檔</th>
              <th className={th}>{study.unit}數</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/50">
            {buckets.map((b) => {
              const isCurrent = current === b;
              return (
                <tr
                  key={b.lo}
                  className={isCurrent ? 'bg-surface-container-low border-l-[3px] border-l-primary' : ''}
                >
                  <td className="p-2 pl-4 py-3 whitespace-nowrap font-body-md text-body-md text-on-surface">
                    {biasBucketLabel(b)}
                    {isCurrent && <span className="ml-2 text-primary font-semibold">現在</span>}
                    {b.n < study.minSamples && <span className="ml-2 text-outline">樣本少</span>}
                  </td>
                  <td className={td}>{pct(b[horizon].ddMed)}</td>
                  <td className={td}>{multiple(b[horizon].ddMed, base[horizon].ddMed)}</td>
                  <td className={td}>{pct0(b[horizon].pA)}</td>
                  <td className={td}>{pct0(b[horizon].pB)}</td>
                  <td className={td}>{formatSignedPercent(b[horizon].retMed, 1)}</td>
                  <td className={td}>{pct(b.h10.ddMed)}</td>
                  <td className={`${td} text-on-surface-variant`}>{formatNumber(b.n)}</td>
                </tr>
              );
            })}
            <tr className="bg-surface-container-low/50">
              <td className="p-2 pl-4 py-3 whitespace-nowrap font-body-md text-body-md text-on-surface-variant">
                平常（全部交易日）
              </td>
              <td className={td}>{pct(base[horizon].ddMed)}</td>
              <td className={td}>1.0×</td>
              <td className={td}>{pct0(base[horizon].pA)}</td>
              <td className={td}>{pct0(base[horizon].pB)}</td>
              <td className={td}>{formatSignedPercent(base[horizon].retMed, 1)}</td>
              <td className={td}>{pct(base.h10.ddMed)}</td>
              <td className={`${td} text-on-surface-variant`}>{formatNumber(base.n)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface SummaryProps {
  study: BiasStudy;
  name: string;
  bias: number | null;
  bucket: BiasBucket | null;
  /** 拿哪一個視窗的數字當說明：5 日乖離看 5 日內，20 日乖離看 20 日內，跟下面的表一致。 */
  horizon: 'h5' | 'h20';
  days: 5 | 20;
}

function Summary({ study, name, bias, bucket, horizon, days }: SummaryProps) {
  const base = study.base;
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-outline-variant p-3">
      <div className="flex items-baseline gap-2">
        <span className="font-body-md text-body-md text-on-surface-variant">{name}</span>
        <span className="font-data-lg text-data-lg text-on-surface">
          {bias == null ? DASH : formatSignedPercent(bias, 1)}
        </span>
      </div>
      {bias == null && (
        <p className="font-body-sm text-body-sm text-on-surface-variant">日 K 不足，算不出來。</p>
      )}
      {bias != null && !bucket && (
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          現價在均線之下。這份統計只看高於均線（漲多了）的情況，不適用。
        </p>
      )}
      {bucket && (
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          歷史上乖離在 {biasBucketLabel(bucket)} 的 {formatNumber(bucket.n)} 個{study.unit}
          {bucket.n < study.minSamples && '（樣本少，只能參考）'}，之後 {days} 日內收盤回檔中位{' '}
          <span className="text-on-surface font-semibold">{pct(bucket[horizon].ddMed)}</span>
          （平常 {pct(base[horizon].ddMed)}）；有 {pct0(bucket[horizon].pA)} 的次數回檔至少 {study.dropA}%（平常{' '}
          {pct0(base[horizon].pA)}），{pct0(bucket[horizon].pB)} 至少 {study.dropB}%（平常 {pct0(base[horizon].pB)}）。
          但 {days} 日後的報酬中位 {formatSignedPercent(bucket[horizon].retMed, 1)}
          （平常 {formatSignedPercent(base[horizon].retMed, 1)}），
          {bucket[horizon].retMed >= base[horizon].retMed ? '並沒有比平常差' : '比平常差'}。
        </p>
      )}
    </div>
  );
}

/**
 * 5 日與 20 日乖離過大之後，歷史上通常會回檔多少。
 * 統計是帶日期的快照（見 utils/biasStudy.ts），這張卡只負責算「這一檔（這個指數）現在」並對到區間。
 * 乖離用未還原收盤算：跟 K 線圖上的均線同一個口徑，個股統計用的是還原價，區間內有除權息時會有些許差。
 */
export default function BiasPullbackCard({ quotes, study }: { quotes: DailyQuote[]; study: BiasStudy }) {
  const closes = useMemo(
    () =>
      quotes
        .filter((q) => q.traded && q.close > 0)
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((q) => q.close),
    [quotes]
  );
  const bias5 = useMemo(() => computeBias(closes, 5), [closes]);
  const bias20 = useMemo(() => computeBias(closes, 20), [closes]);
  const bucket5 = pickBiasBucket(study.b5, bias5);
  const bucket20 = pickBiasBucket(study.b20, bias20);

  return (
    <section className="flex flex-col gap-stack-md rounded-xl border border-outline-variant bg-surface-container-lowest shadow-sm p-4">
      <div>
        <h3 className="font-headline-md text-headline-md text-primary flex items-center gap-2">
          <span className="material-symbols-outlined text-[20px]">south_east</span>
          乖離與回檔（{study.subject}）
        </h3>
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          乖離＝收盤相對均線漲了多少。下面是歷史統計：乖離大到某個程度之後，通常會回檔多少。
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-stack-md">
        <Summary study={study} name="5 日乖離" bias={bias5} bucket={bucket5} horizon="h5" days={5} />
        <Summary study={study} name="20 日乖離" bias={bias20} bucket={bucket20} horizon="h20" days={20} />
      </div>

      <BiasTable study={study} title="5 日乖離" buckets={study.b5} current={bucket5} horizon="h5" days={5} />
      <BiasTable study={study} title="20 日乖離" buckets={study.b20} current={bucket20} horizon="h20" days={20} />

      <p className="font-body-sm text-body-sm text-on-surface-variant">
        做法（{study.asOf} 的快照，不會自己更新）：{study.method}
        回檔＝之後 N 日內收盤相對當天收盤的最低點，用收盤不用盤中低點；表裡是中位數，「相對平常」＝該區間的回檔中位數 ÷
        平常的回檔中位數，2.0× 就是回檔深兩倍。「平常」＝全部交易日，乖離大的日子本來就是價格在漲，要跟平常比才知道有沒有差。
      </p>
      <p className="font-body-sm text-body-sm text-on-surface-variant">
        ⚠️ 怎麼讀：{study.reading}
      </p>
      <p className="font-body-sm text-body-sm text-on-surface-variant">
        ⚠️ 限制：{study.limits}數字是歷史統計，這一次不一定照走。
      </p>
    </section>
  );
}
