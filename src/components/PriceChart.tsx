import { useMemo, useState } from 'react';
import ChartControls from './ChartControls';
import { ChartPatterns, DailyQuote, PriceLevel } from '../api/types';
import PatternPanel from './PatternPanel';
import DivergenceStatus from './DivergenceStatus';
import { volumeDivergence } from '../utils/divergence';
import { useChartViewport } from '../hooks/useChartViewport';
import {
  ANALOG_HIT_RATE,
  analogNextCandle,
  AnalogWindow,
  bollinger,
  CandleInterval,
  FORECAST_WINDOW,
  fibonacciSwing,
  forecastCone,
  movingAverage,
  percentB,
  toCandles,
} from '../utils/chart';
import { DASH, formatNumber, formatPrice, formatShareToLot } from '../utils/format';
import {
  directionClasses,
  GAP_CLASSES,
  gapName,
  PATTERN_INFO,
  PatternFamily,
  patternFamily,
  patternMeasure,
  patternName,
  retiredPatternIds,
  isBottomReversal,
} from '../utils/patterns';

interface PriceChartProps {
  /** 每日收盤，日期由新到舊（後端原樣）。併週併月與均線都在前端算。 */
  quotes: DailyQuote[];
  /** 後端偵測到的 W 底與 M 頭。沒給（還在載入或失敗）就只畫 K 線。 */
  patterns?: ChartPatterns;
  /** 型態偵測失敗的訊息。K 線本身不受影響，只是少了疊圖，所以只在圖旁邊提一句。 */
  patternsError?: string | null;
  /** 型態表要不要顯示「歷史達成率」。統計來自個股，指數的型態傳 false。 */
  showHitRate?: boolean;
}

// SVG 的內部座標系。刻意不加 preserveAspectRatio="none"：讓它等比縮放，
// 否則容器一變寬，線寬與文字會跟著被橫向拉長。
const WIDTH = 1000;
const HEIGHT = 436;
const PRICE_TOP = 12;
const PRICE_BOTTOM = 300;
const VOLUME_TOP = 332;
const VOLUME_BOTTOM = 408;
const LEFT = 4;
// 右側留給價格刻度；刻度畫在圖內側會壓到 K 棒。
// 寬度要放得下「12,345」這種五位數加千分位，太窄的話 SVG 會把尾數裁掉。
const RIGHT_GUTTER = 80;
const PLOT_WIDTH = WIDTH - LEFT - RIGHT_GUTTER;
const GRID_LINES = 5;

// 每個週期**預設**顯示幾根 K。再多會擠成一片黑，而落地的收盤行情本來就不長
// （只有自選股、且從開始收集那天才有），設計稿的「年線」湊不出幾根，先不做。
//
// 這只是進來時的視窗，不是上限：縮小或拖曳看得到更早的資料，資料有多長就能看多長。
const VISIBLE_CANDLES: Record<CandleInterval, number> = { day: 120, week: 104, month: 36 };

// 未來區間往右畫幾格、每格等於幾個交易日。總長一律約 20 個交易日：
// 回測只驗證到 20 日（名目 80% 區間在 5、10、20 日實際涵蓋 79～81%），再往後沒有證據就不畫。
const FORECAST_SLOTS: Record<CandleInterval, { slots: number; daysPerSlot: number }> = {
  day: { slots: 20, daysPerSlot: 1 },
  week: { slots: 4, daysPerSlot: 5 },
  month: { slots: 1, daysPerSlot: 21 },
};

const INTERVALS: { key: CandleInterval; label: string }[] = [
  { key: 'day', label: '日線' },
  { key: 'week', label: '週線' },
  { key: 'month', label: '月線' },
];

// 均線用線型區分而不是各自配色：設計系統的語意色裡，綠（secondary）與紅（error）
// 已經被漲跌佔走，剩下的角色彼此太接近，硬湊三個顏色不如實線／虛線／點線好認。
const MA_SERIES = [
  { period: 5, dash: '', className: 'stroke-primary' },
  { period: 20, dash: '8 5', className: 'stroke-on-primary-container' },
  { period: 60, dash: '2 5', className: 'stroke-outline' },
];

/**
 * y 軸刻度的小數位。千元以上的股票不需要小數，兩位小數只是把標籤撐長到被裁掉。
 *
 * 位數由整條軸的級距一次決定，不逐格判斷——不然同一條軸上會同時出現
 * 「1,650」與「822.68」兩種精度，看起來像兩套單位。
 */
function axisDigits(max: number): number {
  return Math.abs(max) >= 1000 ? 0 : 2;
}

/** x 軸標籤：日線與週線標到日，月線只標到月。 */
function axisLabel(date: string, interval: CandleInterval): string {
  return interval === 'month' ? date.slice(0, 7) : date.slice(5).replace('-', '/');
}

export default function PriceChart({ quotes, patterns, patternsError, showHitRate = true }: PriceChartProps) {
  const [interval, setInterval] = useState<CandleInterval>('day');
  const [showPatterns, setShowPatterns] = useState(true);
  const [showGaps, setShowGaps] = useState(true);
  const [showBands, setShowBands] = useState(false);
  // 未來波動區間：依近期波動算的價格範圍，不假設方向，不是預測。預設關閉——
  // 它會往右多佔幾格並撐大價格刻度，沒有要看的人不該被它改掉原本的圖。
  const [showForecast, setShowForecast] = useState(false);
  // 預測 K：用相似走勢推下一根日 K。null＝關閉。回測幾乎沒有方向預測力，預設關閉。
  const [analogWindow, setAnalogWindow] = useState<AnalogWindow | null>(null);
  // 籌碼亂的期間：框出來提醒「那段時間大戶在出、散戶在接」。不是賣出訊號。
  const [showChip, setShowChip] = useState(true);
  // 下跌趨勢與跌破前低：機械規則的現況描述，不是賣出建議。
  const [showTrend, setShowTrend] = useState(true);
  // 現在的壓力與支撐：歷史轉折點聚出來的價位區間，不是預測。
  const [showLevels, setShowLevels] = useState(true);
  // 量測目標線：型態確認後傳統上預期走到的價位（頸線再走一個落差）。慣例上的算術，不是預測。
  const [showTargets, setShowTargets] = useState(true);
  // 費波那契回撤與延伸：取目前顯示範圍的最高與最低當一個波段，畫固定比例的價位。
  // 只是價位參考，回測沒有發現這些比例比旁邊的比例特別（見圖鑑）。預設關閉。
  const [showFib, setShowFib] = useState(false);
  // 預設只畫「主要判讀」：同一段走勢常被好幾個型態名稱重複認出來，全畫會蓋成一團。
  // 展開看全部時，失敗的型態用灰色淡化。
  const [showAllPatterns, setShowAllPatterns] = useState(false);
  // 目標已碰到、而且已有新型態接手的，預設不畫（按「顯示全部」才看得到）。
  const retired = useMemo(() => retiredPatternIds(patterns?.patterns ?? []), [patterns]);
  // 型態分類：圖上與清單一起篩，型態一多（十八種）全畫會蓋住 K 棒。
  const [family, setFamily] = useState<PatternFamily | 'all'>('all');
  // 表格點選的那一個型態（patterns.patterns 的索引），圖上加粗、其他淡化。
  const [selected, setSelected] = useState<number | null>(null);

  const candles = useMemo(() => toCandles(quotes, interval), [quotes, interval]);

  const viewport = useChartViewport(candles.length, VISIBLE_CANDLES[interval]);
  const { start, count } = viewport;

  // 區間一律用日 K 估波動（週 K、月 K 太短估不穩），再依週期換算每格天數。
  // 只在視窗停在最新那根時畫：拖到過去的話，圖右緣不是「現在」，接著畫「未來」會對錯位置。
  const dailyCandles = useMemo(
    () => (interval === 'day' ? candles : toCandles(quotes, 'day')),
    [candles, quotes, interval]
  );
  // 狀態列講的是「現在」，固定看全部日 K 的最後一根，不跟著週期切換與拖曳變動。
  const divergences = useMemo(() => volumeDivergence(dailyCandles), [dailyCandles]);
  const atLatest = candles.length > 0 && start + count >= candles.length;
  const cone = useMemo(() => {
    if (!showForecast || !atLatest) return null;
    const { slots, daysPerSlot } = FORECAST_SLOTS[interval];
    return forecastCone(dailyCandles, slots, daysPerSlot);
  }, [showForecast, atLatest, dailyCandles, interval]);
  // 只在日線、而且視窗停在最新一根時畫：其他情況圖右緣的下一格不是「明天」。
  const analog = useMemo(
    () => (analogWindow && interval === 'day' && atLatest ? analogNextCandle(candles, analogWindow) : null),
    [analogWindow, interval, atLatest, candles]
  );
  const futureSlots = Math.max(cone ? cone.points.length : 0, analog ? 1 : 0);

  // 均線先用全部資料算，再跟著 K 棒一起裁切；只算可見範圍的話，
  // 左邊界那幾根會因為「前面沒有資料」而斷掉一截——放大之後這件事更明顯，
  // 所以裁切一定要在算完之後做。
  const series = useMemo(() => {
    const end = start + count;
    const allBands = bollinger(candles);
    return {
      bands: allBands.slice(start, end),
      percentBs: percentB(candles, allBands).slice(start, end),
      view: candles.slice(start, end),
      averages: MA_SERIES.map((ma) => ({
        ...ma,
        values: movingAverage(candles, ma.period).slice(start, end),
      })),
    };
  }, [candles, start, count]);

  const { view, averages, bands, percentBs } = series;

  const scale = useMemo(() => {
    const values: number[] = [];
    view.forEach((candle) => values.push(candle.high, candle.low));
    averages.forEach((ma) =>
      ma.values.forEach((value) => {
        if (value != null) values.push(value);
      })
    );
    // 開著布林通道時上下軌也要納入刻度，不然軌道會畫出圖外。
    if (showBands) {
      bands.forEach((band) => {
        if (band.upper != null) values.push(band.upper);
        if (band.lower != null) values.push(band.lower);
      });
    }

    // 區間最外緣也要在刻度內，不然錐形會畫出圖外壓到成交量。
    if (cone) {
      const edge = cone.points[cone.points.length - 1];
      values.push(edge.lo80, edge.hi80);
    }

    if (analog) values.push(analog.high, analog.low);

    const rawMin = values.length ? Math.min(...values) : 0;
    const rawMax = values.length ? Math.max(...values) : 0;
    // 全部同價（只有一根 K，或整段沒動）時上下各撐開一點，否則除以 0。
    const padding = rawMax - rawMin > 0 ? (rawMax - rawMin) * 0.05 : Math.max(rawMax * 0.01, 1);
    const min = rawMin - padding;
    const max = rawMax + padding;

    const volumeMax = Math.max(1, ...view.map((candle) => candle.volume));

    return {
      min,
      max,
      volumeMax,
      y: (value: number) => PRICE_BOTTOM - ((value - min) / (max - min)) * (PRICE_BOTTOM - PRICE_TOP),
      volumeY: (value: number) => VOLUME_BOTTOM - (value / volumeMax) * (VOLUME_BOTTOM - VOLUME_TOP),
    };
  }, [view, averages, bands, showBands, cone, analog]);

  const fib = useMemo(() => (showFib ? fibonacciSwing(view) : null), [showFib, view]);

  // 把型態與缺口對到目前週期的 K 棒：日期取「第一根收盤日 ≥ 該日」的 K 棒，
  // 週線與月線的 K 棒日期是那一週／那一月最後一個交易日，所以轉折點會落在它所屬的那一根。
  // 型態的第一個與最後一個轉折點都在可視範圍內才畫：只畫一半的型態比不畫更容易讓人讀錯。
  const overlay = useMemo(() => {
    const indexOf = (date: string) => candles.findIndex((candle) => candle.date >= date);
    const last = start + count - 1;
    const shapes = (patterns?.patterns ?? []).map((pattern, id) => {
      const idx = pattern.pivots.map((pivot) => indexOf(pivot.date));
      const confirmIdx = pattern.confirmed_at ? indexOf(pattern.confirmed_at) : -1;
      const visible = idx.length > 0 && idx[0] >= start && idx[idx.length - 1] <= last && idx.every((i) => i >= 0);
      return { id, pattern, idx, confirmIdx, visible };
    });
    const gaps = (patterns?.gaps ?? []).map((gap) => {
      const idx = indexOf(gap.date);
      const fillIdx = gap.filled ? indexOf(gap.filled_at) : candles.length - 1;
      return { gap, idx, fillIdx, visible: idx >= start && idx <= last };
    });
    const chip = (patterns?.chip_periods ?? []).map((period) => {
      const fromIdx = indexOf(period.from);
      const toIdx = indexOf(period.to);
      return { period, fromIdx, toIdx, visible: fromIdx >= 0 && toIdx >= start && fromIdx <= last };
    });
    const breaks = (patterns?.trend_breaks ?? []).map((item) => {
      const idx = indexOf(item.date);
      return { item, idx, levelIdx: indexOf(item.level_date), visible: idx >= start && idx <= last };
    });
    const downtrends = (patterns?.downtrends ?? []).map((period) => {
      const fromIdx = indexOf(period.from);
      const toIdx = indexOf(period.to);
      return { period, fromIdx, toIdx, visible: fromIdx >= 0 && toIdx >= start && fromIdx <= last };
    });
    return { shapes, gaps, chip, breaks, downtrends, last };
  }, [patterns, candles, start, count]);

  const visibleIds = useMemo(
    () => new Set(overlay.shapes.filter((shape) => shape.visible).map((shape) => shape.id)),
    [overlay]
  );

  const intervalButton = (active: boolean) =>
    active
      ? 'px-3 py-1 rounded font-body-sm text-body-sm bg-primary text-on-primary transition-colors'
      : 'px-3 py-1 rounded font-body-sm text-body-sm text-on-surface-variant hover:text-primary hover:bg-surface-container transition-colors';

  if (view.length === 0) {
    return (
      <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-6 shadow-sm">
        <h3 className="font-headline-md text-headline-md text-primary">價格走勢</h3>
        <p className="font-body-sm text-body-sm text-on-surface-variant mt-2">
          這個區間沒有可以畫的收盤資料。收盤行情只落地自選股清單裡的檔，可到「每日收盤」頁手動觸發收集。
        </p>
      </section>
    );
  }

  // 右側多留 futureSlots 格給未來區間；K 棒只佔左邊那一段。
  const step = PLOT_WIDTH / (view.length + futureSlots);
  const bodyWidth = Math.max(1.5, step * 0.6);
  const centerX = (index: number) => LEFT + (index + 0.5) * step;

  const gridValues = Array.from(
    { length: GRID_LINES },
    (_, i) => scale.max - ((scale.max - scale.min) / (GRID_LINES - 1)) * i
  );

  const priceDigits = axisDigits(scale.max);

  // x 軸最多標六個日期，等距挑；每根都標會疊在一起。
  const labelStep = Math.max(1, Math.ceil(view.length / 6));

  // 被「看漲反轉預設不畫」收起來的目標線有幾條，圖例要講，不然會以為目標線不見了是壞掉。
  const hiddenBottomTargets =
    showPatterns && showTargets && !showAllPatterns
      ? overlay.shapes.filter(
          (shape) =>
            shape.visible &&
            (family === 'all' || patternFamily(shape.pattern.kind) === family) &&
            shape.pattern.primary &&
            !retired.has(shape.id) &&
            !shape.pattern.failed &&
            isBottomReversal(shape.pattern) &&
            patternMeasure(shape.pattern).target != null &&
            (shape.pattern.status === 'confirmed' || shape.pattern.direction !== 'neutral')
        ).length
      : 0;

  // 量測目標線：已確認的型態從確認日畫到碰到目標那天（沒碰到就畫到右緣）；形成中而且方向已定的畫淡一點、
  // 標「若確認」。目標價超出目前的價格刻度時不畫線（畫出去會壓到成交量區），只在邊緣標箭頭與價位。
  const targets = showPatterns && showTargets
    ? overlay.shapes
        .filter(
          (shape) =>
            shape.visible &&
            (family === 'all' || patternFamily(shape.pattern.kind) === family) &&
            (showAllPatterns || (shape.pattern.primary && !retired.has(shape.id))) &&
            !shape.pattern.failed && // 失敗的型態目標已經不成立，不畫
            // 看漲反轉型態的目標線預設不畫：全市場回測確認後 20 日沒有優勢（W 底、頭肩底、三重底都沒有「抄到底」），
            // 畫一條漂亮的目標線只會讓人以為它有根據。按「顯示全部」才畫；型態表仍列目標與歷史達成率。
            (showAllPatterns || !isBottomReversal(shape.pattern)) &&
            patternMeasure(shape.pattern).target != null &&
            (shape.pattern.status === 'confirmed' || shape.pattern.direction !== 'neutral')
        )
        .map(({ id, pattern, confirmIdx }) => {
          const measure = patternMeasure(pattern);
          const price = measure.target as number;
          // 後端算的型態看 outcome；推算的目標（圓弧）後端沒判斷，確認之後自己掃日 K 看有沒有碰到。
          let hitIdx = pattern.outcome?.target_hit ? candles.findIndex((c) => c.date >= pattern.outcome!.target_hit_at) : -1;
          if (measure.derived && pattern.status === 'confirmed' && confirmIdx >= 0) {
            for (let i = confirmIdx + 1; i <= overlay.last; i++) {
              if (pattern.direction === 'down' ? candles[i].low <= price : candles[i].high >= price) {
                hitIdx = i;
                break;
              }
            }
          }
          const fromIdx = confirmIdx >= start ? confirmIdx : overlay.last;
          const endX = hitIdx >= start && hitIdx <= overlay.last ? centerX(hitIdx - start) : LEFT + PLOT_WIDTH - 6;
          const y = scale.y(price);
          return {
            id,
            pattern,
            price,
            y,
            inRange: y >= PRICE_TOP && y <= PRICE_BOTTOM,
            x1: centerX(Math.max(fromIdx, start) - start),
            x2: endX,
            hit: hitIdx >= 0,
            tentative: pattern.status !== 'confirmed',
            derived: measure.derived,
            height: measure.height,
          };
        })
    : [];

  // 型態與缺口的文字標籤：一個一個放，跟已經放好的框重疊就上下挪開，挪不開的不畫。
  // 擠在一起的標籤互相蓋住比少一個標籤更難讀；完整資訊都在底下的清單與滑鼠提示裡。
  const labels = placeLabels(
    [
      ...(showPatterns
        ? overlay.shapes
            .filter((shape) => shape.visible && (family === 'all' || patternFamily(shape.pattern.kind) === family) &&
              (showAllPatterns || (shape.pattern.primary && !retired.has(shape.id))))
            .map(({ id, pattern, idx }) => {
              const mid = Math.floor(idx.length / 2);
              return {
                key: `p${id}`,
                text: `${patternName(pattern.kind, pattern.box_size)}${pattern.kind === 'rectangle' ? ` ${formatNumber(pattern.depth_pct, 0)}% ${pattern.span_bars}日` : ''}${pattern.failed ? '·失敗' : pattern.status === 'confirmed' ? '' : '?'}`,
                x: centerX(idx[mid] - start),
                y: scale.y(pattern.pivots[mid].price) + (pattern.pivots[mid].kind === 'low' ? 20 : -10),
                className: pattern.failed ? 'fill-outline' : directionClasses(pattern.direction).fill,
                priority: selected === id ? 2 : pattern.failed ? 0 : 1,
              };
            })
        : []),
      ...(showTrend
        ? overlay.breaks
            .filter((entry) => entry.visible)
            .map(({ item, idx }) => ({
              key: `b${item.date}`,
              text: item.in_downtrend ? '下跌中破前低' : '破前低',
              x: centerX(idx - start),
              y: scale.y(candles[idx].low) + 26,
              className: 'fill-pattern-down',
              priority: item.in_downtrend ? 1 : 0,
            }))
        : []),
      ...targets.map((item) => ({
        key: `t${item.id}`,
        text: `${item.y < PRICE_TOP ? '↑ ' : item.y > PRICE_BOTTOM ? '↓ ' : ''}${item.tentative ? '若確認 ' : ''}目標 ${formatPrice(item.price)}${item.height != null ? `（H ${formatPrice(item.height)}${item.derived ? '，推算' : ''}）` : ''}${item.hit ? ' 達成' : ''}`,
        x: item.x2 - 60,
        y: item.y - 6,
        className: directionClasses(item.pattern.direction).fill,
        priority: selected === item.id ? 2 : 0,
      })),
      ...(showGaps
        ? overlay.gaps
            .filter((item) => item.visible && item.gap.kind !== 'common')
            .map(({ gap, idx }) => ({
              key: `g${gap.date}`,
              text: `${gap.direction === 'up' ? '↑' : '↓'}${gapName(gap.kind)}`,
              x: centerX(idx - start),
              y: scale.y(gap.direction === 'up' ? gap.low : gap.high) + (gap.direction === 'up' ? 16 : -6),
              className: GAP_CLASSES.fill,
              priority: 0,
            }))
        : []),
    ],
    LEFT + 16,
    LEFT + PLOT_WIDTH - 16,
    PRICE_TOP + 10,
    PRICE_BOTTOM - 2
  );

  return (
    <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 sm:p-6 shadow-sm flex flex-col gap-stack-md">
      <div className="flex flex-wrap justify-between items-center gap-stack-sm">
        <h3 className="font-headline-md text-headline-md text-primary flex items-center gap-2">
          <span className="material-symbols-outlined text-[20px]">show_chart</span>
          價格走勢
        </h3>
        <div className="flex flex-wrap items-center gap-stack-sm">
          <ChartControls
            viewport={viewport}
            rangeLabel={
              view.length > 0
                ? `${axisLabel(view[0].date, interval)} ～ ${axisLabel(
                    view[view.length - 1].date,
                    interval
                  )}`
                : undefined
            }
          />
          <button
            type="button"
            onClick={() => setShowPatterns((value) => !value)}
            aria-pressed={showPatterns}
            title="價格型態是後端用機械規則偵測的，包含已確認的歷史型態與目前形成中的"
            className={`${intervalButton(showPatterns)} border border-outline-variant`}
          >
            型態{patterns ? `（${patterns.count}）` : ''}
          </button>
          <button
            type="button"
            onClick={() => setShowLevels((value) => !value)}
            aria-pressed={showLevels}
            title="現在的壓力與支撐：把已確認的高低轉折點依價位聚成區間，碰過至少兩次才算，取離最新收盤最近的上下各兩個。歷史統計不是預測，突破或跌破要看收盤"
            className={`${intervalButton(showLevels)} border border-outline-variant`}
          >
            支撐壓力
          </button>
          <button
            type="button"
            onClick={() => setShowTrend((value) => !value)}
            aria-pressed={showTrend}
            title="下跌趨勢：高點越來越低、低點越來越低、收盤在 60 日均線之下且均線下彎。跌破前低：收盤跌破最近一個已確認的波段低點。機械規則的現況描述，不是賣出建議；全市場回測只有「已在下跌趨勢中又跌破前低」之後明顯偏弱，其餘差距小"
            className={`${intervalButton(showTrend)} border border-outline-variant`}
          >
            趨勢
          </button>
          <button
            type="button"
            onClick={() => setShowChip((value) => !value)}
            aria-pressed={showChip}
            title="籌碼亂的期間：集保近 4 週大戶減、散戶增，而且有法人賣超或融資增加佐證。集保只有約十週的歷史，更早的日子是資料不足，沒框不代表當時籌碼穩。這是現況描述，不是賣出訊號"
            className={`${intervalButton(showChip)} border border-outline-variant`}
          >
            籌碼亂{patterns ? `（${patterns.chip_periods.length}）` : ''}
          </button>
          <button
            type="button"
            onClick={() => setShowTargets((value) => !value)}
            aria-pressed={showTargets}
            title="量測目標線：頸線（突破線）再往突破方向走一個型態高度。只是慣例上的算術，沒有驗證過價格真的會走到"
            className={`${intervalButton(showTargets)} border border-outline-variant`}
          >
            目標線
          </button>
          <button
            type="button"
            onClick={() => setShowFib((value) => !value)}
            aria-pressed={showFib}
            title="費波那契回撤與延伸：取目前顯示範圍的最高與最低當一個波段，畫 23.6、38.2、50、61.8、78.6% 回撤與 127.2、161.8% 延伸。縮放與拖曳可以換成別段。只是價位參考。2026-11-27 全市場回測沒有發現這些比例比旁邊的比例更容易止跌或遇壓（見技術型態圖鑑）"
            className={`${intervalButton(showFib)} border border-outline-variant`}
          >
            費波
          </button>
          <button
            type="button"
            onClick={() => setShowBands((value) => !value)}
            aria-pressed={showBands}
            title="布林通道（20 日、2 倍標準差）：輔助辨認盤整期間，通道走平、寬度收窄代表波動縮小。不要直接拿上下軌當箱頂箱底"
            className={`${intervalButton(showBands)} border border-outline-variant`}
          >
            布林
          </button>
          <button
            type="button"
            onClick={() => setShowForecast((value) => !value)}
            aria-pressed={showForecast}
            title="未來約 20 個交易日的價格範圍：依近 60 日波動推算的 50% 與 80% 區間，中心固定在最新收盤、不假設漲跌。是波動範圍，不是預測"
            className={`${intervalButton(showForecast)} border border-outline-variant`}
          >
            波動區間
          </button>
          {showHitRate &&
            ([5, 20] as const).map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => setAnalogWindow((value) => (value === size ? null : size))}
                aria-pressed={analogWindow === size}
                title={`預測下一根 K：找過去最像最近 ${size} 根的走勢，取它們隔天的中位數。回測方向命中率 ${ANALOG_HIT_RATE[size]}%，跟丟銅板差不多`}
                className={`${intervalButton(analogWindow === size)} border border-outline-variant`}
              >
                預測K {size}日
              </button>
            ))}
          <button
            type="button"
            onClick={() => setShowGaps((value) => !value)}
            aria-pressed={showGaps}
            title="跳空缺口：突破、逃逸、竭盡、普通"
            className={`${intervalButton(showGaps)} border border-outline-variant`}
          >
            缺口{patterns ? `（${patterns.gaps.length}）` : ''}
          </button>
          <div className="flex gap-1 bg-surface-container-low p-1 rounded-xl border border-outline-variant">
          {INTERVALS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setInterval(item.key)}
              aria-pressed={interval === item.key}
              className={intervalButton(interval === item.key)}
            >
              {item.label}
            </button>
          ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-stack-md">
        {averages.map((ma) => {
          const latest = ma.values[ma.values.length - 1];
          return (
            <span key={ma.period} className="flex items-center gap-1.5">
              <svg width="20" height="6" aria-hidden="true">
                <line
                  x1="0"
                  y1="3"
                  x2="20"
                  y2="3"
                  strokeWidth="2"
                  strokeDasharray={ma.dash || undefined}
                  className={ma.className}
                />
              </svg>
              <span className="font-body-sm text-body-sm text-on-surface-variant">MA{ma.period}</span>
              <span className="font-data-md text-data-md text-on-surface">{formatPrice(latest)}</span>
            </span>
          );
        })}
      </div>

      <DivergenceStatus items={divergences} />

      {showBands && (
        <div className="flex flex-col gap-1 font-body-sm text-body-sm text-on-surface-variant">
          <div className="flex flex-wrap items-center gap-stack-md">
            <span>
              %b{' '}
              <span className="font-data-md text-data-md text-on-surface">
                {formatNumber(percentBs[percentBs.length - 1], 2)}
              </span>
              （{view.length ? view[view.length - 1].date : DASH}）
            </span>
          </div>
          <p>
            %b 是收盤在通道裡的位置：0 在下軌、0.5 在中軌、1 在上軌，可以小於 0 或大於 1（收在軌道之外）。
            跟著圖上最後一根可見的 K 棒變動；破折號是前 19 根或 20 日收盤完全沒變（上下軌重合），不是 0。
            這是位置的描述，不是買賣訊號：強勢股會長時間貼著上軌，沒有檢定過「大於 1 之後會回檔」。
          </p>
        </div>
      )}

      {patterns && (showPatterns || showGaps || showChip || showTrend || showLevels) && (
        <div className="flex flex-wrap items-center gap-stack-md font-body-sm text-body-sm text-on-surface-variant">
          {showPatterns && (
            <>
              <LegendSwatch className="bg-pattern-up" label="看漲型態" />
              <LegendSwatch className="bg-pattern-down" label="看跌型態" />
              <LegendSwatch className="bg-pattern-neutral" label="方向未定" />
            </>
          )}
          {showGaps && <LegendSwatch className="bg-pattern-gap" label="跳空缺口" />}
          {showLevels && <LegendSwatch className="bg-level-resistance" label="壓力" />}
          {showLevels && <LegendSwatch className="bg-level-support" label="支撐" />}
          {showTrend && <LegendSwatch className="bg-pattern-down/30" label="下跌趨勢（▼＝跌破前低）" />}
          {showChip && <LegendSwatch className="bg-primary/30" label="籌碼亂的期間" />}
          <span>實線已確認、虛線形成中{showPatterns && showTargets && '、點劃線是量測目標（慣例上的算術，不是預測）'}</span>
          {showPatterns && showTargets && hiddenBottomTargets > 0 && (
            <span title="全市場回測：看漲反轉型態（W 底、頭肩底、三重底）確認後 20 日沒有優勢，所以預設不畫它們的目標線。">
              ｜{hiddenBottomTargets} 條看漲反轉的目標線預設不畫（回測確認後沒有優勢，按「顯示全部」才畫）
            </span>
          )}
        </div>
      )}

      {showFib && (
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          {fib ? (
            <>
              <span className="text-on-surface font-semibold">
                費波那契：{fib.direction === 'up' ? '上升' : '下降'}波段
              </span>
              ，{fib.direction === 'up' ? '低' : '高'} {formatPrice(fib.direction === 'up' ? fib.low : fib.high)}（
              {axisLabel(view[fib.direction === 'up' ? fib.lowIndex : fib.highIndex].date, interval)}）→{' '}
              {fib.direction === 'up' ? '高' : '低'} {formatPrice(fib.direction === 'up' ? fib.high : fib.low)}（
              {axisLabel(view[fib.direction === 'up' ? fib.highIndex : fib.lowIndex].date, interval)}），
              取自目前顯示範圍的最高價與最低價，縮放或拖曳會換成別段。價位只是參考：2026-11-27 全市場回測沒有發現價格在這些比例比在旁邊的比例更容易止跌或遇壓（見技術型態圖鑑），
              所以不是支撐壓力或買賣點；範圍外的延伸價位不畫。
            </>
          ) : (
            '目前顯示範圍的最高與最低落在同一根 K 棒（或整段沒動），沒有波段可畫；放大成至少兩根不同的 K 棒再看。'
          )}
        </p>
      )}

      {showForecast && (
        <div className="flex flex-col gap-1 font-body-sm text-body-sm text-on-surface-variant">
          {cone ? (
            <>
              <div className="flex flex-wrap items-center gap-stack-md">
                <LegendSwatch className="bg-pattern-neutral/25" label="50% 區間" />
                <LegendSwatch className="bg-pattern-neutral/10" label="80% 區間" />
                <span>日波動 {formatNumber(cone.dailySigma * 100, 2)}%（近 {FORECAST_WINDOW} 日），中心是最新收盤 {formatPrice(cone.base)}</span>
              </div>
              <p>
                這是價格會落在哪個範圍，不是會漲還是會跌：中心固定不動，寬度只由近期波動決定，所以波動大的股票錐形就寬。
                2020～2026 年成交值前 300 檔回測，名目 80% 區間實際涵蓋約 80%（79～81%；疫情崩盤的 2020 年只有 68%）、
                名目 50% 實際約 53～56%。不畫 95%：實測只涵蓋約 92%，股價的極端行情比常態分布多。
                財報、法說、除權息與大盤急殺都可能讓價格跑出區間；收盤價未還原權值，近 {FORECAST_WINDOW} 日內有除權息的話區間會略寬。
              </p>
            </>
          ) : (
            <p>
              {!atLatest
                ? '波動區間只在圖拖到最新一根時畫——拖到過去的話，圖右緣不是「現在」，接著畫未來會對錯位置。'
                : `波動區間需要至少 ${FORECAST_WINDOW + 1} 個交易日的收盤才估得準，這一檔的資料還不夠長（不是波動為零）。`}
            </p>
          )}
        </div>
      )}

      {analogWindow && (
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          {analog ? (
            <>
              <span className="text-predict font-semibold">預測 K（藍色）：</span>
              開 {formatPrice(analog.open)}、高 {formatPrice(analog.high)}、低 {formatPrice(analog.low)}、收{' '}
              {formatPrice(analog.close)}。取最像最近 {analogWindow} 根的 {analog.matches} 段歷史，其中 {analog.ups}{' '}
              段隔天收漲。
              <span className="text-error">
                回測（300 檔、約 10 年）猜對漲跌方向只有 {ANALOG_HIT_RATE[analogWindow]}%，跟丟銅板差不多，不要當買賣依據。
              </span>
              中空是收高於開、實心是收低於開；框起來的是拿來比對的 K 棒，<span className="text-predict-drop font-semibold">琥珀色「移出」</span>那根明天會換掉。
            </>
          ) : interval !== 'day' ? (
            '預測 K 只支援日線。'
          ) : !atLatest ? (
            '預測 K 只在圖拖到最新一根時畫。'
          ) : (
            '歷史資料不夠長，至少要約 250 個交易日才比對得出來（不是預測持平）。'
          )}
        </p>
      )}

      <div
        {...viewport.containerProps}
        className={viewport.pannable ? 'cursor-grab active:cursor-grabbing' : undefined}
      >
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="w-full h-auto select-none"
        role="img"
        aria-label={`${view.length} 根${INTERVALS.find((i) => i.key === interval)?.label} K 棒與成交量，共 ${candles.length} 根`}
      >
        {gridValues.map((value) => (
          <g key={value}>
            <line
              x1={LEFT}
              y1={scale.y(value)}
              x2={LEFT + PLOT_WIDTH}
              y2={scale.y(value)}
              strokeWidth="1"
              className="stroke-outline-variant"
              opacity="0.5"
            />
            <text
              x={LEFT + PLOT_WIDTH + 8}
              y={scale.y(value) + 4}
              fontSize="13"
              className="font-data-md fill-on-surface-variant"
            >
              {formatNumber(value, priceDigits)}
            </text>
          </g>
        ))}

        {showLevels &&
          (patterns?.levels ?? [])
            .filter((level) => level.low <= scale.max && level.high >= scale.min)
            .map((level) => {
              const isRes = level.kind === 'resistance';
              const yTop = Math.max(PRICE_TOP, scale.y(level.high));
              const yBottom = Math.min(PRICE_BOTTOM, scale.y(level.low));
              const y = scale.y(level.price);
              return (
                <g key={`level-${level.kind}-${level.price}`}>
                  <title>{`${isRes ? '壓力' : '支撐'} ${formatPrice(level.price)}（區間 ${formatPrice(level.low)} ～ ${formatPrice(
                    level.high
                  )}），碰過 ${level.touches} 次，最近一次 ${level.last_touch}，距離最新收盤 ${level.distance_pct > 0 ? '+' : ''}${level.distance_pct.toFixed(1)}%`}</title>
                  <rect
                    x={LEFT}
                    y={yTop}
                    width={PLOT_WIDTH}
                    height={Math.max(2, yBottom - yTop)}
                    className={isRes ? 'fill-level-resistance' : 'fill-level-support'}
                    fillOpacity="0.1"
                  />
                  <line
                    x1={LEFT}
                    y1={y}
                    x2={LEFT + PLOT_WIDTH}
                    y2={y}
                    strokeWidth="1.4"
                    strokeDasharray="10 4"
                    className={isRes ? 'stroke-level-resistance' : 'stroke-level-support'}
                    opacity="0.85"
                  />
                  <text
                    x={LEFT + 4}
                    y={y - 5}
                    fontSize="12"
                    paintOrder="stroke"
                    strokeWidth="3"
                    strokeLinejoin="round"
                    className={`font-body-sm stroke-surface-container-lowest ${isRes ? 'fill-level-resistance' : 'fill-level-support'}`}
                  >
                    {`${isRes ? '壓力' : '支撐'} ${formatPrice(level.price)} ×${level.touches}`}
                  </text>
                </g>
              );
            })}

        {fib && (
          <g>
            <line
              x1={centerX(fib.direction === 'up' ? fib.lowIndex : fib.highIndex)}
              y1={scale.y(fib.direction === 'up' ? fib.low : fib.high)}
              x2={centerX(fib.direction === 'up' ? fib.highIndex : fib.lowIndex)}
              y2={scale.y(fib.direction === 'up' ? fib.high : fib.low)}
              strokeWidth="1.2"
              strokeDasharray="3 3"
              className="stroke-pattern-neutral"
              opacity="0.8"
            />
            {fib.levels
              .filter((level) => level.price >= scale.min && level.price <= scale.max)
              .map((level) => {
                const y = scale.y(level.price);
                const endpoint = level.kind === 'retracement' && (level.ratio === 0 || level.ratio === 1);
                return (
                  <g key={`fib-${level.kind}-${level.ratio}`}>
                    <title>{`費波那契${level.kind === 'retracement' ? '回撤' : '延伸'} ${formatNumber(level.ratio * 100, 1)}%：${formatPrice(level.price)}（只是價位參考，回測沒有發現這些比例特別）`}</title>
                    <line
                      x1={centerX(Math.min(fib.highIndex, fib.lowIndex))}
                      y1={y}
                      x2={LEFT + PLOT_WIDTH}
                      y2={y}
                      strokeWidth={endpoint ? 1 : 1.2}
                      strokeDasharray={level.kind === 'extension' ? '2 4' : endpoint ? '6 3' : '8 3'}
                      className="stroke-pattern-neutral"
                      opacity={endpoint ? 0.45 : 0.85}
                    />
                    <text
                      x={LEFT + PLOT_WIDTH - 4}
                      y={y - 4}
                      fontSize="12"
                      textAnchor="end"
                      paintOrder="stroke"
                      strokeWidth="3"
                      strokeLinejoin="round"
                      className="font-body-sm stroke-surface-container-lowest fill-pattern-neutral"
                    >
                      {`${formatNumber(level.ratio * 100, 1)}% ${formatPrice(level.price)}`}
                    </text>
                  </g>
                );
              })}
          </g>
        )}

        {showTrend &&
          overlay.downtrends
            .filter((item) => item.visible)
            .map(({ period, fromIdx, toIdx }) => {
              const a = Math.max(fromIdx, start);
              const b = Math.min(toIdx, overlay.last);
              const x1 = centerX(a - start) - step / 2;
              const x2 = centerX(b - start) + step / 2;
              return (
                <g key={`down-${period.from}`}>
                  <title>{`下跌趨勢 ${period.from} ～ ${period.to}（${period.days} 個交易日）：高點越來越低、低點越來越低、收盤在 60 日均線之下且均線下彎`}</title>
                  <rect
                    x={x1}
                    y={PRICE_TOP}
                    width={Math.max(2, x2 - x1)}
                    height={PRICE_BOTTOM - PRICE_TOP}
                    className="fill-pattern-down"
                    fillOpacity="0.09"
                  />
                  <text
                    x={x1 + 4}
                    y={PRICE_BOTTOM - 6}
                    fontSize="12"
                    paintOrder="stroke"
                    strokeWidth="3"
                    strokeLinejoin="round"
                    className="font-body-sm fill-pattern-down stroke-surface-container-lowest"
                  >
                    下跌趨勢
                  </text>
                </g>
              );
            })}

        {showChip &&
          overlay.chip
            .filter((item) => item.visible)
            .map(({ period, fromIdx, toIdx }) => {
              const a = Math.max(fromIdx, start);
              const b = Math.min(toIdx, overlay.last);
              const x1 = centerX(a - start) - step / 2;
              const x2 = centerX(b - start) + step / 2;
              return (
                <g key={`chip-${period.from}`}>
                  <title>{`籌碼亂 ${period.from} ～ ${period.to}（${period.days} 個交易日）\n${period.reasons.join('；')}`}</title>
                  <rect
                    x={x1}
                    y={PRICE_TOP}
                    width={Math.max(2, x2 - x1)}
                    height={PRICE_BOTTOM - PRICE_TOP}
                    className="fill-primary stroke-primary"
                    fillOpacity="0.1"
                    strokeOpacity="0.55"
                    strokeWidth="1.2"
                    strokeDasharray="5 3"
                  />
                  <text
                    x={x1 + 4}
                    y={PRICE_TOP + 14}
                    fontSize="12"
                    paintOrder="stroke"
                    strokeWidth="3"
                    strokeLinejoin="round"
                    className="font-body-sm fill-primary stroke-surface-container-lowest"
                  >
                    籌碼亂
                  </text>
                </g>
              );
            })}

        {showBands &&
          (['upper', 'lower'] as const).map((edge) => {
            const points = bands
              .map((band, index) => (band[edge] == null ? '' : `${centerX(index)},${scale.y(band[edge] as number)}`))
              .filter(Boolean)
              .join(' ');
            if (!points) return null;
            return (
              <polyline
                key={edge}
                points={points}
                fill="none"
                strokeWidth="1.2"
                strokeDasharray="1 4"
                strokeLinecap="round"
                className="stroke-on-surface-variant"
                opacity="0.7"
              />
            );
          })}

        {averages.map((ma) => {
          const points = ma.values
            .map((value, index) => (value == null ? '' : `${centerX(index)},${scale.y(value)}`))
            .filter(Boolean)
            .join(' ');
          // 資料根數不夠算這條均線時整條不畫，而不是畫半截讓人以為均線走平。
          if (!points) return null;
          return (
            <polyline
              key={ma.period}
              points={points}
              fill="none"
              strokeWidth="1.6"
              strokeLinejoin="round"
              strokeDasharray={ma.dash || undefined}
              className={ma.className}
            />
          );
        })}

        {cone &&
          (() => {
            // 錐形從最後一根 K 的收盤出發，往右一格一格張開。用 pattern-neutral（方向未定）而不是
            // 漲跌色：它不表達方向，換成紅或綠就等於在說「看漲／看跌」。
            const x0 = centerX(view.length - 1);
            const y0 = scale.y(cone.base);
            const pts = cone.points;
            const xk = (slot: number) => centerX(view.length - 1 + slot);
            const poly = (lo: (p: (typeof pts)[number]) => number, hi: (p: (typeof pts)[number]) => number) =>
              [
                `${x0},${y0}`,
                ...pts.map((p) => `${xk(p.slot)},${scale.y(hi(p))}`),
                ...[...pts].reverse().map((p) => `${xk(p.slot)},${scale.y(lo(p))}`),
              ].join(' ');
            const edge = pts[pts.length - 1];
            const totalDays = pts.length * cone.daysPerSlot;
            const xEnd = xk(edge.slot);
            return (
              <g>
                <title>{`未來約 ${totalDays} 個交易日的價格範圍（依近 ${FORECAST_WINDOW} 日波動推算，不假設漲跌，不是預測）：50% 區間 ${formatPrice(
                  edge.lo50
                )} ～ ${formatPrice(edge.hi50)}；80% 區間 ${formatPrice(edge.lo80)} ～ ${formatPrice(edge.hi80)}`}</title>
                <line
                  x1={x0}
                  y1={PRICE_TOP}
                  x2={x0}
                  y2={PRICE_BOTTOM}
                  strokeWidth="1"
                  strokeDasharray="2 4"
                  className="stroke-outline"
                  opacity="0.6"
                />
                <polygon points={poly((p) => p.lo80, (p) => p.hi80)} className="fill-pattern-neutral" fillOpacity="0.10" />
                <polygon points={poly((p) => p.lo50, (p) => p.hi50)} className="fill-pattern-neutral" fillOpacity="0.25" />
                <line
                  x1={x0}
                  y1={y0}
                  x2={xEnd}
                  y2={y0}
                  strokeWidth="1.2"
                  strokeDasharray="5 4"
                  className="stroke-pattern-neutral"
                  opacity="0.8"
                />
                <text x={x0 + 6} y={PRICE_TOP + 12} fontSize="12" className="fill-pattern-neutral">
                  未來約 {totalDays} 日・波動範圍，非預測
                </text>
                <text x={xEnd - 4} y={scale.y(edge.hi80) - 5} fontSize="12" textAnchor="end" className="font-data-md fill-pattern-neutral">
                  {formatPrice(edge.hi80)}
                </text>
                <text x={xEnd - 4} y={scale.y(edge.lo80) + 14} fontSize="12" textAnchor="end" className="font-data-md fill-pattern-neutral">
                  {formatPrice(edge.lo80)}
                </text>
              </g>
            );
          })()}

        {analog && analogWindow && view.length >= analogWindow &&
          (() => {
            const first = view.length - analogWindow;
            const x = centerX(view.length);
            const top = scale.y(Math.max(analog.open, analog.close));
            const bottom = scale.y(Math.min(analog.open, analog.close));
            const column = Math.max(step, 8);
            const height = PRICE_BOTTOM - PRICE_TOP;
            return (
              <g>
                <rect
                  x={centerX(first) - step / 2}
                  y={PRICE_TOP}
                  width={step * analogWindow}
                  height={height}
                  className="fill-predict stroke-predict"
                  fillOpacity="0.05"
                  strokeOpacity="0.5"
                  strokeDasharray="4 3"
                />
                <rect x={centerX(first) - column / 2} y={PRICE_TOP} width={column} height={height} className="fill-predict-drop" fillOpacity="0.28" />
                <rect x={x - column / 2} y={PRICE_TOP} width={column} height={height} className="fill-predict" fillOpacity="0.2" />
                <g className="fill-predict stroke-predict" strokeWidth="1.8">
                  <line x1={x} y1={scale.y(analog.high)} x2={x} y2={scale.y(analog.low)} />
                  <rect
                    x={x - bodyWidth / 2}
                    y={top}
                    width={bodyWidth}
                    height={Math.max(1, bottom - top)}
                    fillOpacity={analog.close >= analog.open ? 0 : 1}
                  />
                </g>
              </g>
            );
          })()}

        {view.map((candle, index) => {
          // K 棒顏色照台股看盤慣例比「收盤 vs 開盤」，跟表格那種比昨收的漲跌是兩回事。
          // 紅綠用的是跟 quoteColor 同一組漲跌專用色（tailwind.config.js 的 quote-up／quote-down），
          // 調色只要改那兩個色票，這裡與表格就會一起變。
          const rising = candle.close >= candle.open;
          const color = rising
            ? 'fill-quote-up stroke-quote-up'
            : 'fill-quote-down stroke-quote-down';
          const top = scale.y(Math.max(candle.open, candle.close));
          const bottom = scale.y(Math.min(candle.open, candle.close));
          const x = centerX(index);

          return (
            <g key={candle.date} className={color}>
              <title>
                {`${candle.date} 開 ${formatPrice(candle.open)} 高 ${formatPrice(
                  candle.high
                )} 低 ${formatPrice(candle.low)} 收 ${formatPrice(
                  candle.close
                )} 量 ${formatShareToLot(candle.volume)} 張`}
              </title>
              <line
                x1={x}
                y1={scale.y(candle.high)}
                x2={x}
                y2={scale.y(candle.low)}
                strokeWidth="1"
              />
              {/* 開收同價（一字線）時實體高度會是 0，補一條 1 單位的橫線才看得見。 */}
              <rect
                x={x - bodyWidth / 2}
                y={top}
                width={bodyWidth}
                height={Math.max(1, bottom - top)}
              />
              <rect
                x={x - bodyWidth / 2}
                y={scale.volumeY(candle.volume)}
                width={bodyWidth}
                height={Math.max(1, VOLUME_BOTTOM - scale.volumeY(candle.volume))}
                opacity="0.75"
              />
            </g>
          );
        })}

        {showGaps &&
          overlay.gaps
            .filter((item) => item.visible)
            .map(({ gap, idx, fillIdx }) => {
              const color = GAP_CLASSES;
              const endIdx = Math.min(Math.max(fillIdx, idx), overlay.last);
              const x1 = centerX(idx - start) - step / 2;
              const x2 = centerX(endIdx - start) + step / 2;
              const yTop = scale.y(gap.high);
              const yBottom = scale.y(gap.low);
              const notable = gap.kind !== 'common';
              return (
                <g key={gap.date} opacity={gap.filled ? 0.55 : 1}>
                  <title>{`${gap.date} ${gapName(gap.kind)}（${gap.direction === 'up' ? '向上' : '向下'}）${formatPrice(
                    gap.low
                  )} ～ ${formatPrice(gap.high)}${gap.filled ? `，${gap.filled_at} 回補` : '，尚未回補'}`}</title>
                  <rect
                    x={x1}
                    y={yTop}
                    width={Math.max(2, x2 - x1)}
                    height={Math.max(2, yBottom - yTop)}
                    className={`${color.fill} ${color.stroke}`}
                    fillOpacity={notable ? 0.22 : 0.1}
                    strokeWidth="1"
                    strokeDasharray={gap.filled ? '3 3' : undefined}
                  />
                </g>
              );
            })}

        {showPatterns &&
          overlay.shapes
            .filter((shape) => shape.visible && (family === 'all' || patternFamily(shape.pattern.kind) === family) &&
              (showAllPatterns || (shape.pattern.primary && !retired.has(shape.id))))
            .map(({ id, pattern, idx, confirmIdx }) => {
              const info = PATTERN_INFO[pattern.kind];
              // 失敗的型態（只有展開全部時才會畫）用灰色淡化：確認過，但後來被打回來了。
              const color = pattern.failed
                ? { stroke: 'stroke-outline', fill: 'fill-outline', text: 'text-outline' }
                : directionClasses(pattern.direction);
              const isSelected = selected === id;
              const dimmed = selected != null && !isSelected;
              const confirmed = pattern.status === 'confirmed';
              const lastIdx = overlay.last;
              const xs = idx.map((i) => centerX(i - start));
              const ys = pattern.pivots.map((pivot) => scale.y(pivot.price));
              const candleIndexOf = (date: string) => candles.findIndex((candle) => candle.date >= date);

              // 邊界線：端點若超出可視範圍就裁在邊界上，價位照直線內插，不然線會畫到圖外。
              const lines = pattern.lines
                .map((line) => {
                  const fi = candleIndexOf(line.from.date);
                  const ti = candleIndexOf(line.to.date);
                  if (fi < 0 || ti < 0 || ti < start || fi > lastIdx) return null;
                  const priceAt = (i: number) =>
                    ti === fi ? line.from.price : line.from.price + ((line.to.price - line.from.price) * (i - fi)) / (ti - fi);
                  const a = Math.max(fi, start);
                  const b = Math.min(ti, lastIdx);
                  return { label: line.label, x1: centerX(a - start), y1: scale.y(priceAt(a)), x2: centerX(b - start), y2: scale.y(priceAt(b)) };
                })
                .filter((line): line is NonNullable<typeof line> => line != null);

              const curve = pattern.curve
                .map((point) => ({ i: candleIndexOf(point.date), price: point.price }))
                .filter((point) => point.i >= start && point.i <= lastIdx)
                .map((point) => `${centerX(point.i - start)},${scale.y(point.price)}`)
                .join(' ');

              return (
                <g key={id} opacity={dimmed ? 0.25 : pattern.failed ? 0.5 : 1}>
                  <title>
                    {`${patternName(pattern.kind, pattern.box_size)}${pattern.failed ? `（已確認後失敗 ${pattern.failed_at}）` : confirmed ? '（已確認）' : '（形成中）'} 關鍵價 ${formatPrice(
                      pattern.neckline
                    )}${(() => {
                      const m = patternMeasure(pattern);
                      return m.target != null ? ` 目標 ${formatPrice(m.target)}（H ${formatPrice(m.height as number)}${m.derived ? '，推算' : ''}）` : '';
                    })()}`}
                  </title>
                  {lines.map((line) => (
                    <line
                      key={line.label}
                      x1={line.x1}
                      y1={line.y1}
                      x2={line.x2}
                      y2={line.y2}
                      strokeWidth={isSelected ? 2 : 1.5}
                      strokeDasharray="3 4"
                      className={color.stroke}
                    />
                  ))}
                  {curve && (
                    <polyline
                      points={curve}
                      fill="none"
                      strokeWidth={isSelected ? 3.5 : 2.2}
                      strokeDasharray={confirmed ? undefined : '7 5'}
                      className={color.stroke}
                    />
                  )}
                  {info?.line !== false && !curve && (
                    <polyline
                      points={xs.map((x, i) => `${x},${ys[i]}`).join(' ')}
                      fill="none"
                      strokeWidth={isSelected ? 3.5 : 2.2}
                      strokeLinejoin="round"
                      strokeDasharray={confirmed ? undefined : '7 5'}
                      className={color.stroke}
                    />
                  )}
                  {xs.map((x, i) => (
                    <circle key={i} cx={x} cy={ys[i]} r={isSelected ? 5 : 3.5} className={color.fill} />
                  ))}
                  {confirmed && confirmIdx >= start && confirmIdx <= lastIdx && pattern.confirm_close != null && (
                    <circle
                      cx={centerX(confirmIdx - start)}
                      cy={scale.y(pattern.confirm_close)}
                      r="6"
                      strokeWidth="2.5"
                      className={`fill-surface-container-lowest ${color.stroke}`}
                    />
                  )}
                </g>
              );
            })}

        {targets
          .filter((item) => item.inRange)
          .map((item) => {
            const color = directionClasses(item.pattern.direction);
            const dimmed = selected != null && selected !== item.id;
            return (
              <g key={`target-${item.id}`} opacity={dimmed ? 0.2 : item.tentative ? 0.55 : 0.9}>
                <title>{`量測目標 ${formatPrice(item.price)}（頸線再走一個型態高度，慣例上的算術，不是預測）`}</title>
                <line
                  x1={item.x1}
                  y1={item.y}
                  x2={item.x2}
                  y2={item.y}
                  strokeWidth="1.6"
                  strokeDasharray="8 3 2 3"
                  className={color.stroke}
                />
                <circle cx={item.x2} cy={item.y} r="3.5" className={item.hit ? color.fill : 'fill-surface-container-lowest ' + color.stroke} strokeWidth="1.6" />
              </g>
            );
          })}

        {showTrend &&
          overlay.breaks
            .filter((entry) => entry.visible)
            .map(({ item, idx, levelIdx }) => {
              const candle = candles[idx];
              const x = centerX(idx - start);
              const y = scale.y(candle.low) + 5;
              const strong = item.in_downtrend;
              const fromX = centerX(Math.max(levelIdx, start) - start);
              return (
                <g key={`break-${item.date}`} opacity={strong ? 1 : 0.6}>
                  <title>{`${item.date} 收盤 ${formatPrice(item.close)} 跌破前低 ${formatPrice(item.level)}（${item.level_date}）${
                    strong ? '，而且已在下跌趨勢中' : ''
                  }`}</title>
                  <line
                    x1={fromX}
                    y1={scale.y(item.level)}
                    x2={x}
                    y2={scale.y(item.level)}
                    strokeWidth="1.3"
                    strokeDasharray="4 3"
                    className="stroke-pattern-down"
                  />
                  <polygon points={`${x - 5},${y} ${x + 5},${y} ${x},${y + 9}`} className="fill-pattern-down" />
                </g>
              );
            })}

        {labels.map((label) => (
          <text
            key={label.key}
            x={label.x}
            y={label.y}
            fontSize="12"
            textAnchor="middle"
            paintOrder="stroke"
            strokeWidth="3"
            strokeLinejoin="round"
            className={`font-body-sm stroke-surface-container-lowest ${label.className}`}
          >
            {label.text}
          </text>
        ))}

        {analog && analogWindow && view.length >= analogWindow && (
          <>
            <ChartBadge x={centerX(view.length - analogWindow)} y={PRICE_BOTTOM - 20} text="移出" className="fill-predict-drop" />
            <ChartBadge x={centerX(view.length)} y={PRICE_BOTTOM - 20} text="預測" className="fill-predict" />
          </>
        )}

        <line
          x1={LEFT}
          y1={VOLUME_BOTTOM}
          x2={LEFT + PLOT_WIDTH}
          y2={VOLUME_BOTTOM}
          strokeWidth="1"
          className="stroke-outline-variant"
        />
        <text
          x={LEFT + PLOT_WIDTH + 8}
          y={VOLUME_TOP + 10}
          fontSize="13"
          className="font-data-md fill-on-surface-variant"
        >
          {formatShareToLot(scale.volumeMax)}
        </text>
        <text x={LEFT} y={VOLUME_TOP - 4} fontSize="13" className="font-body-sm fill-outline">
          成交量（張）
        </text>

        {view.map((candle, index) =>
          index % labelStep === 0 ? (
            <text
              key={candle.date}
              x={centerX(index)}
              y={HEIGHT - 8}
              fontSize="13"
              // 第一個標籤靠左對齊：置中的話一半會跑出圖外被切掉（「06/08」只剩「5/08」）。
              textAnchor={index === 0 ? 'start' : 'middle'}
              className="font-data-md fill-on-surface-variant"
            >
              {axisLabel(candle.date, interval)}
            </text>
          ) : null
        )}
      </svg>
      </div>

      {patternsError && (
        <p className="font-body-sm text-body-sm text-error">型態偵測失敗：{patternsError}（K 線不受影響）</p>
      )}
      {showLevels && patterns && <LevelPanel patterns={patterns} />}
      {(showPatterns || showGaps) && patterns && (
        <PatternPanel
          patterns={patterns}
          visibleIds={visibleIds}
          family={family}
          onFamily={setFamily}
          showAll={showAllPatterns}
          onShowAll={setShowAllPatterns}
          selected={selected}
          onSelect={setSelected}
          showHitRate={showHitRate}
        />
      )}

      <p className="font-body-sm text-body-sm text-on-surface-variant">
        K 棒紅綠比的是收盤與開盤（漲紅跌綠），均線以目前顯示的週期計算——週線的 MA5 是五週均線。
        當日無成交的交易日不畫，收盤價未還原權值，跨除權息日的均線與漲幅會有落差。
      </p>
    </section>
  );
}

/** 實心底的圖上標籤：小字直接寫在圖上會被 K 棒吃掉。 */
function ChartBadge({ x, y, text, className }: { x: number; y: number; text: string; className: string }) {
  return (
    <g>
      <rect x={x - 17} y={y} width="34" height="18" rx="4" className={className} />
      <text x={x} y={y + 13} fontSize="12" fontWeight="700" textAnchor="middle" className="fill-surface-container-lowest">
        {text}
      </text>
    </g>
  );
}

function LegendSwatch({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`inline-block w-3 h-3 rounded-sm ${className}`} aria-hidden="true" />
      {label}
    </span>
  );
}

interface LabelInput {
  key: string;
  text: string;
  x: number;
  y: number;
  className: string;
  /** 數字大的先放（先搶到位置）。選中的型態優先。 */
  priority: number;
}

/**
 * 標籤防重疊：依優先序與位置一個一個放，跟已放好的標籤重疊就依序試上下挪開，都不行就不畫。
 * 文字寬度用字數估（中日韓字 12 像素、半形 7 像素），不量測 DOM：量測要等 render 之後，
 * 而標籤位置又是 render 的輸入。
 */
function placeLabels(items: LabelInput[], minX: number, maxX: number, minY: number, maxY: number): LabelInput[] {
  const width = (text: string) =>
    Array.from(text).reduce((sum, ch) => sum + (ch.charCodeAt(0) > 255 ? 12 : 7), 0) + 6;
  const placed: (LabelInput & { w: number })[] = [];
  const order = [...items].sort((a, b) => b.priority - a.priority || a.x - b.x);
  const offsets = [0, -15, 15, -30, 30, -45, 45];
  for (const item of order) {
    const w = width(item.text);
    const x = Math.min(Math.max(item.x, minX + w / 2), maxX - w / 2);
    for (const offset of offsets) {
      const y = Math.min(Math.max(item.y + offset, minY), maxY);
      const clash = placed.some((o) => Math.abs(o.y - y) < 14 && Math.abs(o.x - x) < (o.w + w) / 2);
      if (!clash) {
        placed.push({ ...item, x, y, w });
        break;
      }
    }
  }
  return placed;
}

/**
 * 現在的壓力與支撐清單：離最新收盤最近的上下各最多兩個，附距離、碰過幾次、最近一次。
 * 被跌破的支撐會變成壓力，所以是壓力還是支撐只看它現在在收盤價的哪一邊。
 */
function LevelPanel({ patterns }: { patterns: ChartPatterns }) {
  const resistances = patterns.levels.filter((level) => level.kind === 'resistance');
  const supports = patterns.levels.filter((level) => level.kind === 'support');
  const row = (level: PriceLevel) => {
    const isRes = level.kind === 'resistance';
    return (
      <li key={`${level.kind}-${level.price}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <span className={`font-body-md text-body-md font-semibold ${isRes ? 'text-level-resistance' : 'text-level-support'}`}>
          {isRes ? '壓力' : '支撐'}
        </span>
        <span className="font-data-md text-data-md text-on-surface">{formatPrice(level.price)}</span>
        <span className="font-body-sm text-body-sm text-on-surface-variant">
          區間 {formatPrice(level.low)} ～ {formatPrice(level.high)}，距離 {level.distance_pct > 0 ? '+' : ''}
          {level.distance_pct.toFixed(1)}%，碰過 {level.touches} 次（{level.first_touch.slice(2)} ～ {level.last_touch.slice(2)}）
          {level.in_zone && '，現價就在這個區間裡'}
        </span>
      </li>
    );
  };
  return (
    <div className="flex flex-col gap-stack-sm">
      <h4 className="font-body-md text-body-md text-on-surface font-semibold">
        現在的壓力與支撐
        <span className="font-body-sm text-body-sm text-on-surface-variant font-normal">
          　最新收盤 {formatPrice(patterns.last_close)}
        </span>
      </h4>
      {patterns.levels.length === 0 ? (
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          找不到碰過兩次以上的價位——資料太短，或這一段走勢沒有在同一個價位反覆轉折過（例如一路創高沒有壓力、一路探底沒有支撐）。
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {resistances.slice().reverse().map(row)}
          {supports.map(row)}
        </ul>
      )}
      <p className="font-body-sm text-body-sm text-on-surface-variant">
        做法是把已確認的高低轉折點依價位聚成區間（區間寬度跟著這一檔的波動走），碰過至少兩次才算，上下各取離現價最近的兩個。
        高點與低點放在一起聚：被跌破的支撐會變成壓力、被突破的壓力會變成支撐。這是歷史轉折點的統計，不是預測——
        碰過幾次不代表這次會擋住，突破或跌破要看收盤；日 K 沒有還原權值，很久以前的價位（跨過除權息）要保留一點懷疑。
      </p>
    </div>
  );
}
