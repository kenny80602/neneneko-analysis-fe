import { Link } from 'react-router-dom';
import PageHeader from '../components/PageHeader';

const CARD = 'rounded-xl border border-outline-variant bg-surface-container-lowest p-4 sm:p-6 shadow-sm flex flex-col gap-stack-sm';
const TEXT = 'font-body-md text-body-md text-on-surface-variant';
const TH = 'p-2 font-label-caps text-label-caps text-on-surface-variant uppercase whitespace-nowrap';
const TD = 'p-2 py-3 text-right font-data-md text-data-md';

// 數字抄自後端 repo analysis/divergence_study（2026-12-24）。帶日期的快照，資料變了要重跑再回來改。
const STOCK_ROWS = [
  { name: '價創高、量縮（頂背離）', count: '9,846', excess: '+0.36%', down: '46%' },
  { name: '價創高、量沒縮（對照）', count: '17,258', excess: '+0.43%', down: '46%' },
  { name: '價破底、量縮（底背離）', count: '10,370', excess: '-0.62%', down: '45%' },
  { name: '價破底、量沒縮（對照）', count: '12,987', excess: '-0.60%', down: '44%' },
];

export default function DivergencePage() {
  return (
    <>
      <PageHeader title="量價背離" subtitle="價格和成交量的方向對不上" />

      <div className="flex flex-col gap-stack-lg">
        <section className={CARD}>
          <h3 className="font-headline-md text-headline-md text-primary">是什麼</h3>
          <p className={TEXT}>
            價格走到新高或新低，成交量卻沒有跟上。傳統說法是「量是因、價是果」，量跟不上代表這一波的力道在減弱。
          </p>
          <ul className={`${TEXT} list-disc pl-5`}>
            <li>頂背離（價漲量縮）：價格高過前一個高點，量卻比當時少。傳統解讀是追價的人變少。</li>
            <li>底背離（價跌量縮）：價格低過前一個低點，量卻比當時少。傳統解讀是賣壓減輕。</li>
          </ul>
        </section>

        <section className={CARD}>
          <h3 className="font-headline-md text-headline-md text-primary">本站怎麼判斷</h3>
          <ul className={`${TEXT} list-disc pl-5`}>
            <li>前一個高（低）點：前後各 5 根日 K 都沒有更高（低），取最近一個，距今 10 到 60 根。</li>
            <li>這一波：近 5 根的最高（低）價已經超過它。</li>
            <li>量縮：近 5 日均量低於前高（低）附近 5 日均量的 80%。</li>
          </ul>
          <p className={TEXT}>
            狀態顯示在<Link to="/dashboard" className="text-primary underline">個股總覽</Link>與
            <Link to="/market" className="text-primary underline">市場概況</Link>的 K 線圖上方，只看日線的最新狀態。
            「目前沒有」跟「資料不足」不同，後者是不到 61 個交易日、判斷不了。
          </p>
        </section>

        <section className={CARD}>
          <h3 className="font-headline-md text-headline-md text-primary">準不準（2026-12-24 回測）</h3>
          <p className={TEXT}>
            成交值前 300 檔中可讀的 298 檔、約 10 年還原日 K，看事件之後 20 個交易日。超額報酬是減掉同一天全部股票的平均。
          </p>
          <div className="overflow-x-auto rounded-xl border border-outline-variant">
            <table className="w-full">
              <thead className="bg-surface-container-low border-b border-outline-variant">
                <tr>
                  <th className={`${TH} pl-4 text-left`}>情況</th>
                  <th className={`${TH} text-right`}>次數</th>
                  <th className={`${TH} text-right`}>20 日超額</th>
                  <th className={`${TH} text-right`}>下跌機率</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/50">
                {STOCK_ROWS.map((row) => (
                  <tr key={row.name}>
                    <td className="p-2 pl-4 py-3 font-body-md text-body-md text-on-surface">{row.name}</td>
                    <td className={TD}>{row.count}</td>
                    <td className={TD}>{row.excess}</td>
                    <td className={TD}>{row.down}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={TEXT}>
            <span className="text-on-surface font-semibold">量縮和量沒縮幾乎沒有差別。</span>
            頂背離之後平均還略贏大盤，不能當賣出理由；底背離之後平均略輸，也不能當抄底理由。
          </p>
          <p className={TEXT}>
            加權指數（1998 年起資料、5,868 日）：頂背離 42 次，之後 20 日平均 +0.61%、下跌機率 38%；底背離 53 次，平均 +1.43%、下跌機率
            38%；全部交易日是 +0.91%、40%。次數少而且期間重疊，看不出可靠的差異。
          </p>
          <p className={TEXT}>
            限制：股票池是現在的熱門股（存活者偏誤）、這十年長多、沒扣成本，也只測了這一種定義。畫面判斷用的是未還原權值的收盤資料，除權息前後可能跟回測不同。
          </p>
        </section>
      </div>
    </>
  );
}
