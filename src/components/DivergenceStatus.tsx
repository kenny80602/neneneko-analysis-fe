import { Link } from 'react-router-dom';
import { Divergence } from '../utils/divergence';
import { formatNumber, formatPrice } from '../utils/format';

/** 「現在有沒有量價背離」的狀態列。個股與指數的 K 線圖共用。 */
export default function DivergenceStatus({ items }: { items: Divergence[] | null }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-outline-variant bg-surface-container-low p-3 font-body-sm text-body-sm text-on-surface-variant">
      <div className="flex flex-wrap items-center justify-between gap-stack-sm">
        <span className="text-on-surface font-semibold">
          量價背離（日線）：
          {items === null
            ? '資料不足，判斷不了'
            : items.length === 0
              ? '目前沒有'
              : items.map((d) => (d.kind === 'top' ? '頂背離（價創高、量縮）' : '底背離（價破底、量縮）')).join('、')}
        </span>
        <Link to="/divergence" className="text-primary underline">
          什麼是量價背離
        </Link>
      </div>
      {items?.map((d) => (
        <p key={d.kind}>
          {d.nowDate} {d.kind === 'top' ? '高點' : '低點'} {formatPrice(d.nowPrice)}
          {d.kind === 'top' ? '高過' : '低過'} {d.prevDate} 的 {formatPrice(d.prevPrice)}，但近 5 日均量只有當時的{' '}
          {formatNumber(d.volumeRatio * 100, 0)}%。
        </p>
      ))}
      {items && items.length > 0 && <p>這是現況描述，不是買賣訊號：回測裡量縮跟量沒縮的後續表現幾乎一樣。</p>}
    </div>
  );
}
