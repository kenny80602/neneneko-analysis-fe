import { useMemo } from 'react';
import { ChartPatterns, PriceLevel } from '../api/types';
import { levelScenarios } from '../utils/levelScenarios';
import { DASH, formatNumber, formatPrice } from '../utils/format';

const signed = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1)}%`;

function LevelRow({ level, fmt }: { level: PriceLevel; fmt: (v: number) => string }) {
  const isRes = level.kind === 'resistance';
  return (
    <li className="flex flex-wrap items-baseline gap-x-3">
      <span className={`w-10 font-body-md text-body-md font-semibold ${isRes ? 'text-level-resistance' : 'text-level-support'}`}>
        {isRes ? '壓力' : '支撐'}
      </span>
      <span className="w-24 font-data-md text-data-md text-on-surface">{fmt(level.price)}</span>
      <span className="font-body-sm text-body-sm text-on-surface-variant">
        離現價 {signed(level.distance_pct)}，碰過 {level.touches} 次
        {level.in_zone && '，現價就在這個區間裡'}
      </span>
    </li>
  );
}

/**
 * 壓力與支撐的摘要，放在三面向上面：現價上下最近的價位，以及收盤跌破（站上）之後下一個已知價位在哪。
 *
 * 只描述價位的相對位置。「跌破之後實際會怎麼走」沒有檢定過，這裡不寫，也不寫成停損或買點。
 * 全部來自後端 /patterns 的 levels 與 trend_breaks，前端不自己算價位。
 */
export default function LevelScenarioCard({
  patterns,
  title = '壓力與支撐',
  digits = 2,
  unit = '',
}: {
  patterns: ChartPatterns | undefined;
  /** 卡片標題。指數用「指數壓力與支撐」。 */
  title?: string;
  /** 價位的小數位。個股兩位；指數是點數，取整數。 */
  digits?: number;
  /** 價位後面接的單位，例如指數的「 點」。 */
  unit?: string;
}) {
  const fmt = (v: number) => (digits === 2 ? formatPrice(v) : formatNumber(v, digits)) + unit;
  const s = useMemo(() => (patterns ? levelScenarios(patterns) : null), [patterns]);
  if (!patterns || !s) return null;

  return (
    <section className="flex flex-col gap-stack-md rounded-xl border border-outline-variant bg-surface-container-lowest shadow-sm p-4">
      <div>
        <h3 className="font-headline-md text-headline-md text-primary flex items-center gap-2">
          <span className="material-symbols-outlined text-[20px]">vertical_align_center</span>
          {title}
          <span className="font-body-sm text-body-sm text-on-surface-variant font-normal">
            最新收盤 {fmt(s.close)}
          </span>
        </h3>
      </div>

      {s.resistances.length === 0 && s.supports.length === 0 ? (
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          找不到碰過兩次以上的價位：資料太短，或這段走勢沒有在同一個價位反覆轉折過（例如一路創高沒有壓力、一路探底沒有支撐）。
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {s.resistances.slice().reverse().map((l) => <LevelRow key={`r${l.price}`} level={l} fmt={fmt} />)}
          <li className="flex items-baseline gap-x-3 border-y border-outline-variant/60 py-1">
            <span className="w-10 font-body-md text-body-md text-on-surface font-semibold">現價</span>
            <span className="w-24 font-data-md text-data-md text-on-surface">{fmt(s.close)}</span>
          </li>
          {s.supports.map((l) => <LevelRow key={`s${l.price}`} level={l} fmt={fmt} />)}
        </ul>
      )}

      <div className="flex flex-col gap-1 font-body-sm text-body-sm text-on-surface-variant">
        <p>
          <span className="text-on-surface font-semibold">收盤跌破支撐 </span>
          {s.breakDown ? (
            <>
              {fmt(s.breakDown.level.price)}（{signed(s.breakDown.level.distance_pct)}）
              {s.breakDown.next && s.breakDown.gapPct != null ? (
                <>
                  ：下一個已知支撐在 {fmt(s.breakDown.next.price)}，從 {fmt(s.breakDown.level.price)} 再往下{' '}
                  {signed(s.breakDown.gapPct)}（離現價 {signed(s.breakDown.next.distance_pct)}）。
                </>
              ) : (
                <>：下方沒有碰過兩次以上的價位，沒有可參考的下一站——不代表不會繼續跌。</>
              )}
            </>
          ) : (
            <>{DASH} 下方沒有碰過兩次以上的支撐（例如一路探底）。</>
          )}
        </p>
        <p>
          <span className="text-on-surface font-semibold">收盤站上壓力 </span>
          {s.breakUp ? (
            <>
              {fmt(s.breakUp.level.price)}（{signed(s.breakUp.level.distance_pct)}）
              {s.breakUp.next && s.breakUp.gapPct != null ? (
                <>
                  ：上方下一個壓力在 {fmt(s.breakUp.next.price)}，從 {fmt(s.breakUp.level.price)} 再往上{' '}
                  {signed(s.breakUp.gapPct)}（離現價 {signed(s.breakUp.next.distance_pct)}）。
                </>
              ) : (
                <>：上方沒有碰過兩次以上的價位，沒有已知的壓力（例如創高區）。</>
              )}
            </>
          ) : (
            <>{DASH} 上方沒有碰過兩次以上的壓力（例如一路創高）。</>
          )}
        </p>
        {s.recentBreak && (
          <p>
            <span className="text-on-surface font-semibold">最近一次跌破前低：</span>
            {s.recentBreak.date.slice(0, 10)} 收盤 {fmt(s.recentBreak.close)} 跌破 {s.recentBreak.level_date.slice(0, 10)} 的低點{' '}
            {fmt(s.recentBreak.level)}
            {s.recentBreak.in_downtrend && '，而且當時已經處在下跌趨勢中'}。
          </p>
        )}
      </div>

      <p className="font-body-sm text-body-sm text-on-surface-variant">
        做法是把已確認的高低轉折點依價位聚成區間，碰過至少兩次才算，上下各取離現價最近的兩個；高點與低點放在一起聚，
        被跌破的支撐會變成壓力、被突破的壓力會變成支撐。⚠️ 這只是歷史轉折點的位置，碰過幾次不代表這次會擋住；
        「下一個已知價位」最多只有第二個，再下去是沒有碰過兩次以上的價位，不是沒有風險。
        跌破或站上之後實際會怎麼走，這裡沒有檢定過，所以不寫停損、停利或買賣點。日 K 沒有還原權值，很久以前的價位要保留一點懷疑。
      </p>
    </section>
  );
}
