import { useMemo } from 'react';
import { ChartPatterns } from '../api/types';
import { DASH, formatNumber, formatPercent, formatSignedPercent, quoteColor } from '../utils/format';
import { patternName } from '../utils/patterns';
import { summarizePatterns } from '../utils/patternStats';

// 樣本少於這個數字的列用淡色，提醒那個勝率不能當真。門檻是經驗值，不是檢定出來的。
const THIN_SAMPLE = 5;

const th =
  'p-2 font-label-caps text-label-caps text-on-surface-variant uppercase whitespace-nowrap text-right';
const td = 'p-2 py-3 text-right font-data-md text-data-md';

/**
 * 這一檔自己的型態歷史表：每種型態出現幾次、確認後 5 日與 20 日往預期方向走的比例與平均報酬。
 * 全部從 `/patterns` 已回傳的 outcome 彙總，不另外發請求。
 */
export default function PatternStatsCard({ patterns }: { patterns: ChartPatterns | undefined }) {
  const stats = useMemo(() => summarizePatterns(patterns?.patterns ?? []), [patterns]);

  return (
    <section className="flex flex-col gap-stack-md rounded-xl border border-outline-variant bg-surface-container-lowest shadow-sm p-4">
      <div>
        <h3 className="font-headline-md text-headline-md text-primary flex items-center gap-2">
          <span className="material-symbols-outlined text-[20px]">query_stats</span>
          這一檔的型態歷史
        </h3>
        {patterns && (
          <p className="font-body-sm text-body-sm text-on-surface-variant">
            {patterns.from} ～ {patterns.to}，{formatNumber(patterns.bars)} 根日 K
          </p>
        )}
      </div>

      {stats.length === 0 ? (
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          這段期間沒有已確認而且走完 5 日的型態。型態本來就不常出現：一檔幾百根日 K 裡常常只有個位數，
          空的不代表系統壞了。
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-outline-variant">
          <table className="w-full text-left border-collapse">
            <thead className="bg-surface-container-low border-b border-outline-variant">
              <tr>
                <th className={`${th} !text-left pl-4`}>型態</th>
                <th className={th}>次數</th>
                <th className={th}>失敗</th>
                <th className={th}>5 日勝率</th>
                <th className={th}>5 日平均</th>
                <th className={th}>20 日勝率</th>
                <th className={th}>20 日平均</th>
                <th className={th}>達成目標</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/50">
              {stats.map((s) => {
                const thin = s.count < THIN_SAMPLE;
                return (
                  <tr
                    key={s.kind}
                    className={`hover:bg-surface-container-low/50 transition-colors ${thin ? 'opacity-70' : ''}`}
                  >
                    <td className="p-2 pl-4 py-3 whitespace-nowrap font-body-md text-body-md text-on-surface">
                      {patternName(s.kind)}
                      {thin && <span className="ml-2 font-body-sm text-body-sm text-outline">樣本少</span>}
                    </td>
                    <td className={td}>{s.count}</td>
                    <td className={td}>{s.failed}</td>
                    <td className={td}>
                      {s.win5 == null ? DASH : `${formatPercent(s.win5, 0)}`}
                      <span className="ml-1 text-outline">/{s.n5}</span>
                    </td>
                    <td className={`${td} ${quoteColor(s.avg5)}`}>{formatSignedPercent(s.avg5)}</td>
                    <td className={td}>
                      {s.win20 == null ? DASH : `${formatPercent(s.win20, 0)}`}
                      <span className="ml-1 text-outline">/{s.n20}</span>
                    </td>
                    <td className={`${td} ${quoteColor(s.avg20)}`}>{formatSignedPercent(s.avg20)}</td>
                    <td className={td}>
                      {s.targetCount === 0 ? DASH : `${s.targetHit}/${s.targetCount}`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className="font-body-sm text-body-sm text-on-surface-variant">
        勝率＝確認後收盤往型態預期方向走的比例（看漲要收漲、看跌要收跌，平盤不算贏），斜線後面是分母，
        還沒走到那一天的不算。平均是原始漲跌，不是順著方向換算。失敗（確認後又收回頸線另一側）的型態照樣計入，
        同一段走勢的重複名字只算一次。⚠️ 這是這一檔自己的歷史，樣本通常只有個位數，勝率很容易被一兩次左右；
        全市場回測的結論是型態確認之後沒有穩定的超額報酬，見「技術型態圖鑑」。這張表是回顧，不是進出場訊號。
      </p>
    </section>
  );
}
