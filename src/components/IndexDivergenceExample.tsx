import { useMemo, useState } from 'react';
import PageState from './PageState';
import { getMarketIndexPatterns } from '../api/margin';
import { useAsyncData } from '../hooks/useAsyncData';
import { Candle, toCandles } from '../utils/chart';
import { Divergence, PIVOT_LOOKBACK, volumeDivergence } from '../utils/divergence';
import { formatNumber, formatPercent, formatPrice, quoteColor } from '../utils/format';

/** 事件之後看幾個交易日，跟說明頁引用的回測一致。 */
const AFTER = 20;

interface IndexEvent extends Divergence {
  /** 第一次符合條件那天（當時才看得到）。 */
  at: number;
  /** 之後 AFTER 日的漲跌幅（%）；還沒滿就是 null，不是 0。 */
  after: number | null;
}

/** 逐日重播，每天只看得到當天以前的資料；同一方向 AFTER 日內只記第一次。 */
function findEvents(candles: Candle[]): IndexEvent[] {
  const events: IndexEvent[] = [];
  const last: Record<Divergence['kind'], number> = { top: -AFTER, bottom: -AFTER };
  for (let at = PIVOT_LOOKBACK; at < candles.length; at += 1) {
    for (const item of volumeDivergence(candles.slice(0, at + 1)) ?? []) {
      if (at - last[item.kind] < AFTER) continue;
      last[item.kind] = at;
      const end = candles[at + AFTER];
      events.push({ ...item, at, after: end ? (end.close / candles[at].close - 1) * 100 : null });
    }
  }
  return events.reverse();
}

// 加權指數 1998 年起 5,868 日，突破前高／跌破前低時依量的增減分組。抄自後端 analysis/divergence_study/buckets.py
// （2026-12-24），帶日期的快照。跟上面的實例不同：這裡量增的也算，每個前高低只記第一次。
const BUCKETS = [
  { label: '量少 20% 以上', top: { n: 21, mean: '+0.04%', down: '43%' }, bottom: { n: 16, mean: '+2.31%', down: '38%' } },
  { label: '量少 0～20%', top: { n: 85, mean: '+1.06%', down: '40%' }, bottom: { n: 65, mean: '+0.89%', down: '37%' } },
  { label: '量多 0～20%', top: { n: 72, mean: '+0.90%', down: '46%' }, bottom: { n: 49, mean: '+0.53%', down: '43%' } },
  { label: '量多 20% 以上', top: { n: 25, mean: '+0.32%', down: '48%' }, bottom: { n: 24, mean: '+1.76%', down: '33%' } },
];

const average = (list: Candle[]) => list.reduce((sum, c) => sum + c.volume, 0) / list.length;
const signed = (value: number) => `${value > 0 ? '+' : ''}${formatNumber(value, 1)}%`;
/** 全市場成交股數，換成億股。 */
const lots = (value: number) => `${formatNumber(value / 1e8, 1)} 億股`;

/** 比較的兩段均量與價、量的增減幅（%）。 */
function compare(candles: Candle[], event: IndexEvent) {
  const prev = candles.findIndex((c) => c.date === event.prevDate);
  return {
    prevVolume: average(candles.slice(prev - 2, prev + 3)),
    nowVolume: average(candles.slice(event.at - 4, event.at + 1)),
    priceChange: (event.nowPrice / event.prevPrice - 1) * 100,
    volumeChange: (event.volumeRatio - 1) * 100,
  };
}

const WIDTH = 800;
const PRICE_BOTTOM = 220;
const VOLUME_BOTTOM = 320;

function EventChart({ candles, event }: { candles: Candle[]; event: IndexEvent }) {
  const prev = candles.findIndex((c) => c.date === event.prevDate);
  const now = candles.findIndex((c) => c.date === event.nowDate);
  const start = Math.max(0, prev - 10);
  const view = candles.slice(start, event.at + AFTER + 1);
  const max = Math.max(...view.map((c) => c.high));
  const min = Math.min(...view.map((c) => c.low));
  const volumeMax = Math.max(1, ...view.map((c) => c.volume));
  const step = WIDTH / view.length;
  const x = (i: number) => (i - start + 0.5) * step;
  const y = (v: number) => PRICE_BOTTOM - ((v - min) / Math.max(max - min, 1)) * (PRICE_BOTTOM - 36);
  const volumeY = (v: number) => VOLUME_BOTTOM - (v / volumeMax) * 50;
  const top = event.kind === 'top';
  const stats = compare(candles, event);
  // 標籤靠近圖緣時往內收，免得被裁掉。
  const inside = (value: number) => Math.min(Math.max(value, 70), WIDTH - 70);

  return (
    <svg
      viewBox={`0 0 ${WIDTH} 344`}
      className="w-full h-auto"
      role="img"
      aria-label={`加權指數 ${event.nowDate} 的${top ? '頂' : '底'}背離與之後走勢`}
    >
      {/* 灰底是「發現之後」的走勢：當下看不到這一段 */}
      <rect x={x(event.at) + step / 2} y="0" width={Math.max(0, WIDTH - x(event.at) - step / 2)} height={VOLUME_BOTTOM} className="fill-surface-container" />
      <text x={x(event.at) + step / 2 + 6} y="14" fontSize="13" className="fill-on-surface-variant">之後的走勢</text>

      {view.map((c, k) => {
        const i = start + k;
        const marked = Math.abs(i - prev) <= 2 || (i > event.at - 5 && i <= event.at);
        const color = c.close >= c.open ? 'fill-quote-up stroke-quote-up' : 'fill-quote-down stroke-quote-down';
        return (
          <g key={c.date}>
            <g className={color}>
              <line x1={x(i)} y1={y(c.high)} x2={x(i)} y2={y(c.low)} />
              <rect x={x(i) - step * 0.3} y={y(Math.max(c.open, c.close))} width={step * 0.6} height={Math.max(1, Math.abs(y(c.open) - y(c.close)))} />
            </g>
            <rect
              x={x(i) - step * 0.35}
              y={volumeY(c.volume)}
              width={step * 0.7}
              height={VOLUME_BOTTOM - volumeY(c.volume)}
              className={marked ? 'fill-predict-drop' : 'fill-outline-variant'}
            />
          </g>
        );
      })}

      <line x1={x(prev)} y1={y(event.prevPrice)} x2={x(now)} y2={y(event.nowPrice)} strokeWidth="2" strokeDasharray="6 4" className="stroke-predict-drop" />
      {[
        { i: prev, price: event.prevPrice, label: top ? '前高' : '前低' },
        { i: now, price: event.nowPrice, label: top ? '新高' : '新低' },
      ].map((point) => (
        <g key={point.label}>
          <circle cx={x(point.i)} cy={y(point.price)} r="5" className="fill-predict-drop" />
          <text
            x={x(point.i)}
            y={top ? y(point.price) - 10 : y(point.price) + 20}
            fontSize="13"
            fontWeight="700"
            textAnchor="middle"
            className="fill-on-surface"
          >
            {point.label}
          </text>
        </g>
      ))}

      {[
        { i: prev, lines: [`均量 ${lots(stats.prevVolume)}`] },
        { i: event.at, lines: [`均量 ${lots(stats.nowVolume)}`, `量 ${signed(stats.volumeChange)}`, `價 ${signed(stats.priceChange)}`] },
      ].map((tag) => (
        <g key={tag.i}>
          {tag.lines.map((line, row) => (
            <text
              key={line}
              x={inside(x(tag.i))}
              y={236 + row * 15}
              fontSize="13"
              fontWeight="700"
              textAnchor="middle"
              paintOrder="stroke"
              strokeWidth="4"
              className="fill-on-surface stroke-surface-container-lowest"
            >
              {line}
            </text>
          ))}
        </g>
      ))}

      <text x={x(prev)} y={VOLUME_BOTTOM + 18} fontSize="12" textAnchor="middle" className="fill-on-surface">{event.prevDate.slice(2)}</text>
      <text x={x(event.at)} y={VOLUME_BOTTOM + 18} fontSize="12" textAnchor="middle" className="fill-on-surface">發現 {candles[event.at].date.slice(2)}</text>
    </svg>
  );
}

export default function IndexDivergenceExample() {
  const { data, loading, error, reload } = useAsyncData(
    () => getMarketIndexPatterns({ market: 'TWSE', limit: 1000 }),
    []
  );
  const candles = useMemo(() => toCandles(data?.quotes, 'day'), [data]);
  const events = useMemo(() => findEvents(candles), [candles]);
  const [picked, setPicked] = useState<string | null>(null);
  const key = (e: IndexEvent) => `${e.kind}-${e.at}`;
  const event = events.find((e) => key(e) === picked) ?? events[0];
  const current = volumeDivergence(candles);

  if (loading) return <PageState kind="loading" />;
  if (error) return <PageState kind="error" message={error} onRetry={reload} />;
  if (!event) {
    return (
      <PageState
        kind="empty"
        message="找不到大盤的背離實例"
        hint={current === null ? '指數日 K 不到 61 根，判斷不了——需要先收集加權指數。' : '這段期間加權指數沒有符合本站定義的背離。'}
      />
    );
  }

  const done = events.filter((e) => e.after !== null);
  const summary = (['top', 'bottom'] as const).map((kind) => {
    const list = done.filter((e) => e.kind === kind);
    return { kind, total: list.length, down: list.filter((e) => (e.after as number) < 0).length };
  });
  const now = current && current.length ? current.map((d) => (d.kind === 'top' ? '頂背離' : '底背離')).join('、') : '沒有背離';

  return (
    <>
      <p className="font-body-md text-body-md text-on-surface">
        加權指數目前（{candles[candles.length - 1].date}）：<span className="font-semibold">{now}</span>
      </p>
      <p className="font-body-md text-body-md text-on-surface-variant">
        下圖是 {candles[event.at].date} 出現的
        <span className="font-semibold text-on-surface">{event.kind === 'top' ? '頂背離' : '底背離'}</span>：
        {event.kind === 'top' ? '指數高過' : '指數低過'} {event.prevDate} 的 {formatPrice(event.prevPrice)}，但近 5 日均量只有當時的{' '}
        {formatNumber(event.volumeRatio * 100, 0)}%（琥珀色的量）。
        {event.after === null ? `之後還沒滿 ${AFTER} 個交易日。` : `之後 ${AFTER} 個交易日指數 ${formatPercent(event.after)}。`}
      </p>
      <EventChart candles={candles} event={event} />
      <p className="font-body-md text-body-md text-on-surface">
        價 {signed(compare(candles, event).priceChange)}、量 {signed(compare(candles, event).volumeChange)}（均量{' '}
        {lots(compare(candles, event).prevVolume)} → {lots(compare(candles, event).nowVolume)}）
      </p>

      <h4 className="font-body-md text-body-md text-on-surface font-semibold">量增減多少，之後 {AFTER} 日怎麼走</h4>
      <div className="overflow-x-auto rounded-xl border border-outline-variant">
        <table className="w-full">
          <thead className="bg-surface-container-low border-b border-outline-variant">
            <tr>
              {['量比前高（低）', '指數創高後', '下跌機率', '指數破底後', '下跌機率'].map((head, i) => (
                <th key={i} className="p-2 font-label-caps text-label-caps text-on-surface-variant uppercase whitespace-nowrap text-left first:pl-4">
                  {head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/50">
            {BUCKETS.map((b) => (
              <tr key={b.label}>
                <td className="p-2 pl-4 py-3 font-body-md text-body-md text-on-surface whitespace-nowrap">{b.label}</td>
                {[b.top, b.bottom].flatMap((cell, side) => [
                  <td key={`${side}-mean`} className="p-2 font-data-md text-data-md text-on-surface whitespace-nowrap">
                    {cell.mean}（{cell.n} 次）
                  </td>,
                  <td key={`${side}-down`} className="p-2 font-data-md text-data-md text-on-surface">{cell.down}</td>,
                ])}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="font-body-sm text-body-sm text-on-surface-variant">
        加權指數 1998 年起的統計（2026-12-24），百分比是之後 {AFTER} 個交易日的平均漲跌。全部交易日是 +0.91%、下跌機率
        40%。各組跟這個數字差距不大、次數又少，看不出「量少多少就會跌」的門檻。
      </p>

      <p className="font-body-sm text-body-sm text-on-surface-variant">
        {candles[0].date} 起的全部實例如下（點一列換圖），沒有挑過。
        {summary.map((s) => `${s.kind === 'top' ? '頂背離' : '底背離'}滿 ${AFTER} 日的 ${s.total} 次裡，下跌 ${s.down} 次`).join('；')}。
        次數很少，不能當勝率看。
      </p>
      <div className="overflow-x-auto rounded-xl border border-outline-variant">
        <table className="w-full">
          <thead className="bg-surface-container-low border-b border-outline-variant">
            <tr>
              {['發現日', '類型', '量比', `之後 ${AFTER} 日`].map((head) => (
                <th key={head} className="p-2 font-label-caps text-label-caps text-on-surface-variant uppercase whitespace-nowrap text-left first:pl-4">
                  {head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/50">
            {events.map((e) => (
              <tr key={key(e)} className={key(e) === key(event) ? 'bg-surface-container' : 'hover:bg-surface-container-low/50 transition-colors'}>
                <td className="p-2 pl-4 py-3">
                  <button type="button" onClick={() => setPicked(key(e))} className="font-data-md text-data-md text-primary underline">
                    {candles[e.at].date}
                  </button>
                </td>
                <td className="p-2 font-body-md text-body-md text-on-surface">{e.kind === 'top' ? '頂背離' : '底背離'}</td>
                <td className="p-2 font-data-md text-data-md text-on-surface">{formatNumber(e.volumeRatio * 100, 0)}%</td>
                <td className={`p-2 font-data-md text-data-md ${quoteColor(e.after)}`}>{formatPercent(e.after)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="font-body-sm text-body-sm text-on-surface-variant">
        量是整個市場的成交股數；「之後 {AFTER} 日」的破折號是還沒滿天數。實例多半比示意圖亂，這是正常的。
      </p>
    </>
  );
}
