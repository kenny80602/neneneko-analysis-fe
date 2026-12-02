import { useMemo } from 'react';
import { ChartPatterns } from '../api/types';
import { levelScenarios } from '../utils/levelScenarios';
import { OutlookItem, patternOutlook } from '../utils/patternOutlook';
import { formatNumber } from '../utils/format';
import { patternName } from '../utils/patterns';

const pts = (v: number) => `${formatNumber(v, 0)} 點`;
const gap = (price: number, close: number) =>
  close > 0 ? `${price >= close ? '+' : ''}${(((price / close) - 1) * 100).toFixed(1)}%` : '';

function Item({ item, close, dir }: { item: OutlookItem; close: number; dir: 'up' | 'down' }) {
  const { pattern } = item;
  const name = patternName(pattern.kind, pattern.box_size);
  const verb = dir === 'up' ? '站上' : '跌破';
  const target = pattern.target;
  return (
    <li className="flex flex-col gap-0.5">
      <span className="font-body-md text-body-md text-on-surface font-semibold">
        {name}
        <span className="ml-2 font-body-sm text-body-sm text-on-surface-variant font-normal">
          {item.confirmed ? `已確認 ${pattern.confirmed_at.slice(0, 10)}` : '形成中'}
        </span>
      </span>
      <span className="font-body-sm text-body-sm text-on-surface-variant">
        {item.confirmed ? '關鍵價 ' : `收盤${verb} `}
        <span className="font-data-md text-data-md text-on-surface">{pts(pattern.neckline)}</span>
        （離現價 {gap(pattern.neckline, close)}）
        {item.confirmed ? '' : ' 才算確認'}
        {target != null ? (
          <>
            ；量測目標{' '}
            <span className="font-data-md text-data-md text-on-surface">{pts(target)}</span>
            （離現價 {gap(target, close)}）{item.confirmed && '，尚未達成'}
          </>
        ) : (
          '；這個型態沒有慣用目標'
        )}
        {item.wrongSide && (
          <span className="text-error">　⚠ 現價已回到關鍵價的另一側，這個型態可能已經失效</span>
        )}
      </span>
    </li>
  );
}

/**
 * 指數的看漲、看跌各自要等什麼、目標在哪，全部用指數點位寫出來。
 * 資料全是後端 /patterns 的偵測結果，這裡只整理與措辭，不自己偵測。
 * 形成中的型態是條件句（收盤站上／跌破關鍵價才算），確認之前不預設立場。
 */
export default function IndexOutlookCard({ patterns, indexName }: { patterns: ChartPatterns | undefined; indexName: string }) {
  const outlook = useMemo(() => (patterns ? patternOutlook(patterns) : null), [patterns]);
  const levels = useMemo(() => (patterns ? levelScenarios(patterns) : null), [patterns]);
  if (!patterns || !outlook || !levels) return null;
  const { close } = outlook;
  const up = levels.breakUp;
  const down = levels.breakDown;

  return (
    <section className="flex flex-col gap-stack-md rounded-xl border border-outline-variant bg-surface-container-lowest shadow-sm p-4">
      <h3 className="font-headline-md text-headline-md text-primary flex items-center gap-2">
        <span className="material-symbols-outlined text-[20px]">swap_vert</span>
        {indexName}多空情境（點數）
        <span className="font-body-sm text-body-sm text-on-surface-variant font-normal">最新收盤 {pts(close)}</span>
      </h3>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-stack-lg">
        <div className="flex flex-col gap-stack-sm">
          <h4 className="font-body-md text-body-md font-semibold text-pattern-up">看漲</h4>
          <p className="font-body-sm text-body-sm text-on-surface-variant">
            <span className="text-on-surface font-semibold">價位條件：</span>
            {up ? (
              <>
                收盤站上最近的壓力 <span className="font-data-md text-data-md text-on-surface">{pts(up.level.price)}</span>
                （離現價 {gap(up.level.price, close)}）偏看漲
                {up.next ? (
                  <>
                    ，上方下一個壓力在 <span className="font-data-md text-data-md text-on-surface">{pts(up.next.price)}</span>
                    （離現價 {gap(up.next.price, close)}）。
                  </>
                ) : (
                  '，上方沒有碰過兩次以上的壓力。'
                )}
              </>
            ) : (
              '上方沒有碰過兩次以上的壓力（例如創高區），沒有可寫的站上條件。'
            )}
          </p>
          {outlook.bullish.length === 0 ? (
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              型態：目前沒有有效的看漲型態（已達標的、失敗的、確認超過 90 天的都不列）。
            </p>
          ) : (
            <ul className="flex flex-col gap-stack-sm">
              {outlook.bullish.map((item) => <Item key={item.id} item={item} close={close} dir="up" />)}
            </ul>
          )}
        </div>
        <div className="flex flex-col gap-stack-sm">
          <h4 className="font-body-md text-body-md font-semibold text-pattern-down">看跌</h4>
          <p className="font-body-sm text-body-sm text-on-surface-variant">
            <span className="text-on-surface font-semibold">價位條件：</span>
            {down ? (
              <>
                收盤跌破最近的支撐 <span className="font-data-md text-data-md text-on-surface">{pts(down.level.price)}</span>
                （離現價 {gap(down.level.price, close)}）偏看跌
                {down.next ? (
                  <>
                    ，下方下一個支撐在 <span className="font-data-md text-data-md text-on-surface">{pts(down.next.price)}</span>
                    （離現價 {gap(down.next.price, close)}）。
                  </>
                ) : (
                  '，下方沒有碰過兩次以上的支撐，不代表不會繼續跌。'
                )}
              </>
            ) : (
              '下方沒有碰過兩次以上的支撐（例如一路探底），沒有可寫的跌破條件。'
            )}
          </p>
          {outlook.bearish.length === 0 ? (
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              型態：目前沒有有效的看跌型態（已達標的、失敗的、確認超過 90 天的都不列）。
            </p>
          ) : (
            <ul className="flex flex-col gap-stack-sm">
              {outlook.bearish.map((item) => <Item key={item.id} item={item} close={close} dir="down" />)}
            </ul>
          )}
        </div>
      </div>

      {outlook.neutral.length > 0 && (
        <div className="flex flex-col gap-stack-sm">
          <h4 className="font-body-md text-body-md font-semibold text-pattern-neutral">方向未定的整理</h4>
          <ul className="flex flex-col gap-stack-sm">
            {outlook.neutral.map(({ id, pattern, upper, lower }) => (
              <li key={id} className="font-body-sm text-body-sm text-on-surface-variant">
                <span className="font-body-md text-body-md text-on-surface font-semibold">
                  {patternName(pattern.kind, pattern.box_size)}
                </span>
                　{upper != null && lower != null ? (
                  <>
                    上緣 <span className="font-data-md text-data-md text-on-surface">{pts(upper)}</span>、下緣{' '}
                    <span className="font-data-md text-data-md text-on-surface">{pts(lower)}</span>：收盤站上上緣偏看漲、跌破下緣偏看跌，
                    突破之前不預設立場。
                  </>
                ) : (
                  '還沒有突破，方向未定。'
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="font-body-sm text-body-sm text-on-surface-variant">
        ⚠️ 這是型態偵測的現況描述，不是預測。量測目標只是「關鍵價再走一個型態高度」的算術，沒有驗證過指數會走到。
        個股的全市場回測顯示看漲反轉型態（W 底、破底翻等）確認後 20 日沒有優勢；指數的型態樣本太少，檢定不了，
        不能拿來當進出場訊號。看跌型態在大反彈當天常被判失敗（2026 年的頭肩頂就是），失敗的不列在這裡。
        目標已達成、確認超過 90 天的型態屬於歷史，也不列；完整清單在上方型態表按「顯示全部」。
      </p>
    </section>
  );
}
