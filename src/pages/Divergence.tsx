import { Link } from 'react-router-dom';
import IndexDivergenceExample from '../components/IndexDivergenceExample';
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

// 示意圖的座標是手畫的，不是哪一檔的真實走勢。底背離的價格線是頂背離上下翻轉。
const XS = [20, 60, 100, 140, 180, 220, 260, 310, 345, 380];
const TOP_YS = [130, 100, 55, 95, 115, 92, 70, 35, 60, 75];
// 成交量長條高度：第一個高（低）點附近大、第二個附近小。
const VOLUMES = [22, 36, 58, 30, 20, 24, 28, 30, 22, 18];
const FIRST = 2;
const SECOND = 7;

function Schematic({ kind }: { kind: 'top' | 'bottom' }) {
  const top = kind === 'top';
  const ys = top ? TOP_YS : TOP_YS.map((y) => 185 - y);
  const labelY = (i: number) => (top ? ys[i] - 12 : ys[i] + 22);
  const volumeTop = (i: number) => 250 - VOLUMES[i];
  const caption = top ? '價格創新高，量反而變少' : '價格破新低，量反而變少';

  return (
    <figure className="flex flex-col gap-stack-sm">
      <svg viewBox="0 0 400 276" className="w-full h-auto" role="img" aria-label={`${top ? '頂' : '底'}背離示意圖：${caption}`}>
        <text x="4" y="14" fontSize="13" className="font-body-sm fill-on-surface-variant">價格</text>
        <text x="4" y="182" fontSize="13" className="font-body-sm fill-on-surface-variant">成交量</text>
        <line x1="0" y1="168" x2="400" y2="168" className="stroke-outline-variant" />
        <line x1="0" y1="250" x2="400" y2="250" className="stroke-outline-variant" />

        <polyline
          points={XS.map((x, i) => `${x},${ys[i]}`).join(' ')}
          fill="none"
          strokeWidth="2.5"
          strokeLinejoin="round"
          className="stroke-primary"
        />
        {XS.map((x, i) => (
          <rect
            key={x}
            x={x - 11}
            y={volumeTop(i)}
            width="22"
            height={VOLUMES[i]}
            className={i === FIRST || i === SECOND ? 'fill-predict-drop' : 'fill-outline-variant'}
          />
        ))}

        {/* 兩條虛線的斜率相反，就是「背離」 */}
        <g className="stroke-predict-drop" strokeWidth="2" strokeDasharray="6 4">
          <line x1={XS[FIRST]} y1={ys[FIRST]} x2={XS[SECOND]} y2={ys[SECOND]} />
          <line x1={XS[FIRST]} y1={volumeTop(FIRST) - 6} x2={XS[SECOND]} y2={volumeTop(SECOND) - 6} />
        </g>
        {[FIRST, SECOND].map((i) => (
          <g key={i}>
            <circle cx={XS[i]} cy={ys[i]} r="5" className="fill-predict-drop" />
            <text x={XS[i]} y={labelY(i)} fontSize="13" fontWeight="700" textAnchor="middle" className="fill-on-surface">
              {i === FIRST ? (top ? '前高' : '前低') : top ? '新高' : '新低'}
            </text>
          </g>
        ))}
        <text x={XS[FIRST]} y="268" fontSize="13" textAnchor="middle" className="fill-on-surface">量大</text>
        <text x={XS[SECOND]} y="268" fontSize="13" textAnchor="middle" className="fill-on-surface">量小</text>
      </svg>
      <figcaption className="text-center font-body-md text-body-md text-on-surface">
        <span className="font-semibold">{top ? '頂背離' : '底背離'}</span>：{caption}
      </figcaption>
    </figure>
  );
}

const FORMULAS = [
  { name: '這一波均量', formula: '最近 5 個交易日成交量總和 ÷ 5' },
  { name: '前高（低）均量', formula: '前高（低）那天與前後各 2 天，共 5 天成交量總和 ÷ 5' },
  { name: '量比', formula: '這一波均量 ÷ 前高（低）均量 × 100%' },
  { name: '量增減', formula: '量比 − 100%（負的是量縮）' },
  { name: '價增減', formula: '（新高（低）價 − 前高（低）價）÷ 前高（低）價 × 100%' },
];

// 「大小」是本站為了好讀自訂的分級，沒有公認標準。80% 是判定門檻（utils/divergence.ts 的 SHRINK_RATIO）。
const LEVELS = [
  { level: '大背離', ratio: '低於 60%', change: '量少超過 40%', note: '很少見，加權指數 1998 年以來幾乎沒出現過' },
  { level: '一般背離', ratio: '60% 到未滿 80%', change: '量少 20～40%', note: '本站會標示' },
  { level: '小幅量縮', ratio: '80% 到未滿 100%', change: '量少不到 20%', note: '不算背離，視為正常起伏' },
  { level: '沒有背離', ratio: '100% 以上', change: '量持平或增加', note: '價量同向' },
];

function TextTable({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-outline-variant">
      <table className="w-full">
        <thead className="bg-surface-container-low border-b border-outline-variant">
          <tr>
            {head.map((h) => (
              <th key={h} className={`${TH} text-left first:pl-4`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-outline-variant/50">
          {rows.map((row) => (
            <tr key={row[0]}>
              {row.map((cell, i) => (
                <td key={head[i]} className="p-2 py-3 first:pl-4 font-body-md text-body-md text-on-surface">{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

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
          <div className="grid grid-cols-1 md:grid-cols-2 gap-stack-lg">
            <Schematic kind="top" />
            <Schematic kind="bottom" />
          </div>
          <p className="font-body-sm text-body-sm text-on-surface-variant">
            示意圖，不是真實走勢。頂背離的兩條虛線一上一下；底背離的兩條都往下，「背離」指的是價格破了新低，
            量（賣壓）卻沒有跟著放大。
          </p>
        </section>

        <section className={CARD}>
          <h3 className="font-headline-md text-headline-md text-primary">公式</h3>
          <TextTable head={['項目', '怎麼算']} rows={FORMULAS.map((f) => [f.name, f.formula])} />
          <p className={TEXT}>
            例：前高均量 100 億股、這一波 70 億股，量比 = 70 ÷ 100 = 70%，量增減 = -30%。指數同時創高，就是一般的頂背離。
          </p>

          <h3 className="font-headline-md text-headline-md text-primary">背離大小</h3>
          <p className={TEXT}>前提是價格已經突破前高或跌破前低（價增減不限幅度），再看量比：</p>
          <TextTable head={['分級', '量比', '量增減', '說明']} rows={LEVELS.map((l) => [l.level, l.ratio, l.change, l.note])} />
          <p className="font-body-sm text-body-sm text-on-surface-variant">
            分級是本站為了好讀自訂的，沒有公認標準。「大」只代表量差得多，不代表之後跌（漲）得多——回測看不出這種關係。
          </p>
        </section>

        <section className={CARD}>
          <h3 className="font-headline-md text-headline-md text-primary">大盤實例（加權指數）</h3>
          <IndexDivergenceExample />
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
