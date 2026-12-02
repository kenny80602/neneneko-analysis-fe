import { ReactElement } from 'react';
import { formatNumber } from '../utils/format';

export interface RadarSeries {
  label: string;
  /** 每個軸 0～100 的位置，順序同 axes。null＝這個軸沒有資料，不畫點（畫在 0 會被讀成「歷史最低」）。 */
  values: (number | null)[];
  className: string;
  dash?: string;
}

const SIZE = 340;
const CENTER = SIZE / 2;
const RADIUS = 112;
const RINGS = [25, 50, 75, 100];

const point = (index: number, count: number, value: number) => {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count;
  const r = (value / 100) * RADIUS;
  return { x: CENTER + r * Math.cos(angle), y: CENTER + r * Math.sin(angle) };
};

/**
 * 雷達圖：每個軸是「目前讀數在這一檔自己歷史裡的百分位」。
 *
 * 只畫輪廓線、不填色：填滿的面積會讓人拿來比大小，而軸之間沒有好壞之分（波動高不是好事）。
 * 某個軸沒有資料時，那個軸不畫點，輪廓跨過缺口的那一段改成細虛線——不能畫在 0，
 * 也不能整條線消失：融資、法人的歷史常常不夠，其他軸仍然讀得出來。
 * 有資料的軸不到三個時畫不成輪廓，只畫點。
 */
export default function RadarChart({ axes, series }: { axes: string[]; series: RadarSeries[] }) {
  const count = axes.length;
  const ringPath = (value: number) =>
    axes
      .map((_, i) => {
        const p = point(i, count, value);
        return `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      })
      .join(' ') + ' Z';

  return (
    <svg
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      className="w-full max-w-[380px] mx-auto"
      role="img"
      aria-label={`雷達圖：${axes.join('、')}`}
    >
      {RINGS.map((value) => (
        <path key={value} d={ringPath(value)} className="fill-none stroke-outline-variant" strokeWidth={1} />
      ))}
      {axes.map((label, i) => {
        const end = point(i, count, 100);
        const text = point(i, count, 122);
        return (
          <g key={label}>
            <line x1={CENTER} y1={CENTER} x2={end.x} y2={end.y} className="stroke-outline-variant" strokeWidth={1} />
            <text x={text.x} y={text.y} textAnchor="middle" dominantBaseline="middle" className="fill-on-surface-variant" fontSize={13}>
              {label}
            </text>
          </g>
        );
      })}
      {RINGS.map((value) => {
        const p = point(0, count, value);
        return (
          <text key={value} x={p.x + 4} y={p.y} fontSize={9} className="fill-outline">
            {formatNumber(value)}
          </text>
        );
      })}
      {series.map((s) => {
        const present = s.values
          .map((v, i) => (v == null ? null : { i, v }))
          .filter((x): x is { i: number; v: number } => x !== null);
        const segments: ReactElement[] = [];
        if (present.length >= 3) {
          present.forEach((cur, k) => {
            const nxt = present[(k + 1) % present.length];
            // 兩個相鄰的有資料軸，中間隔著沒資料的軸，這一段是「跳過去」的，用虛線。
            const gap = (nxt.i - cur.i + count) % count !== 1;
            const a = point(cur.i, count, cur.v);
            const b = point(nxt.i, count, nxt.v);
            segments.push(
              <line
                key={`${s.label}-${cur.i}`}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                className={s.className}
                strokeWidth={gap ? 1 : 2}
                strokeDasharray={gap ? '2 4' : s.dash}
              />
            );
          });
        }
        return (
          <g key={s.label}>
            {segments}
            {present.map(({ i, v }) => {
              const p = point(i, count, v);
              return <circle key={i} cx={p.x} cy={p.y} r={3.5} className={s.className.replace('stroke-', 'fill-')} />;
            })}
          </g>
        );
      })}
    </svg>
  );
}
