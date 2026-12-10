// 價格型態與跳空缺口的顯示用常數與判斷。純函式，不碰畫面也不碰 api。

import { ChartPattern, GapKind, PatternKind } from '../api/types';

export type PatternFamily = 'bottom' | 'top' | 'continuation';

export const FAMILIES: { key: PatternFamily | 'all'; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'bottom', label: '底部反轉' },
  { key: 'top', label: '頭部反轉' },
  { key: 'continuation', label: '中繼整理' },
];

/**
 * 每種型態的中文名稱、所屬分類，以及圖上的畫法。
 *
 * line＝要不要把轉折點連成折線：反轉型態與旗型連起來才看得出形狀；箱型、三角形、喇叭
 * 是用兩條邊界線描述的，再連折線只會跟邊界線疊在一起，所以只畫轉折點的圓點。
 */
export const PATTERN_INFO: Record<PatternKind, { name: string; family: PatternFamily; line: boolean }> = {
  double_bottom: { name: 'W 底', family: 'bottom', line: true },
  head_shoulders_bottom: { name: '頭肩底', family: 'bottom', line: true },
  triple_bottom: { name: '三重底', family: 'bottom', line: true },
  rounded_bottom: { name: '圓弧底', family: 'bottom', line: false },
  v_bottom: { name: 'V 型反轉', family: 'bottom', line: true },
  spring: { name: '破底翻', family: 'bottom', line: true },
  double_top: { name: 'M 頭', family: 'top', line: true },
  head_shoulders_top: { name: '頭肩頂', family: 'top', line: true },
  triple_top: { name: '三重頂', family: 'top', line: true },
  rounded_top: { name: '圓弧頂', family: 'top', line: false },
  spire_top: { name: '倒 V 型反轉', family: 'top', line: true },
  rectangle: { name: '箱型整理', family: 'continuation', line: false },
  triangle_symmetrical: { name: '對稱三角收斂', family: 'continuation', line: false },
  triangle_ascending: { name: '上升三角形', family: 'continuation', line: false },
  triangle_descending: { name: '下降三角形', family: 'continuation', line: false },
  flag_bull: { name: '上升旗型', family: 'continuation', line: true },
  flag_bear: { name: '下降旗型', family: 'continuation', line: true },
  broadening: { name: '喇叭波', family: 'continuation', line: false },
};

export interface PatternMeasure {
  /** 型態高度 H（價位，點）。null＝這個型態沒有慣用的量測算式。 */
  height: number | null;
  /** 量測目標價。 */
  target: number | null;
  /** true＝後端沒給目標價，是前端依圓弧的幾何補的（見 patternMeasure）。 */
  derived: boolean;
}

/**
 * 型態的高度 H（點）與量測目標。
 *
 * 後端有給 target 的型態，H 取「目標與突破線的距離」：後端各型態的算式都是「突破線再走一個 H」
 * （W 底、頭肩、箱型、三角形、旗型皆如此），所以反推出來的 H 就是它用的那個 H，不另外各算一份。
 *
 * 圓弧頂與圓弧底後端刻意不給目標價（沒有慣用算式，見 /patterns 的說明），這裡照使用者的要求補上：
 * H ＝ 弧頂（底）收盤與左緣的價差，目標 ＝ 左緣往突破方向再走一個 H。左緣就是後端的 neckline，
 * pivots[1] 是弧的頂點。這是推算不是後端的值，所以 derived 為 true，畫面一律標「推算」，
 * 而且後端沒有算「有沒有碰到目標」。
 */
export function patternMeasure(pattern: ChartPattern): PatternMeasure {
  if (pattern.target != null) {
    return { height: Math.abs(pattern.target - pattern.neckline), target: pattern.target, derived: false };
  }
  if ((pattern.kind === 'rounded_top' || pattern.kind === 'rounded_bottom') && pattern.pivots.length >= 3) {
    const height = Math.abs(pattern.pivots[1].price - pattern.neckline);
    const target = pattern.kind === 'rounded_top' ? pattern.neckline - height : pattern.neckline + height;
    // 圓弧頂的 H 超過左緣價位時目標會是負數，沒有意義，不給。
    if (height > 0 && target > 0) return { height, target, derived: true };
  }
  return { height: null, target: null, derived: false };
}

const BOX_SIZE_LABEL: Record<string, string> = {
  narrow: '窄幅',
  normal: '一般',
  wide: '寬幅',
  large: '大型',
};

/**
 * 型態名稱。箱型整理帶大小分級（例如「箱型整理·寬幅」）。
 * 後端新增了前端還不認得的種類時照原碼顯示，不要因為沒翻譯就藏起來。
 */
export function patternName(kind: string, boxSize?: string): string {
  const name = PATTERN_INFO[kind as PatternKind]?.name ?? kind;
  const size = boxSize ? BOX_SIZE_LABEL[boxSize] : undefined;
  return size ? `${name}·${size}` : name;
}

/**
 * 依預期方向決定型態的顏色：看漲青藍、看跌橘、方向未定紫。
 *
 * 刻意不用漲跌的紅綠：型態疊在紅綠 K 棒上，同樣是紅綠的話分不出哪條線是型態、哪根是 K 棒。
 * 回傳 stroke／fill／text 三種 class，圖上與表格共用。
 */
export function directionClasses(direction: string): { stroke: string; fill: string; text: string } {
  if (direction === 'up') return { stroke: 'stroke-pattern-up', fill: 'fill-pattern-up', text: 'text-pattern-up' };
  if (direction === 'down') {
    return { stroke: 'stroke-pattern-down', fill: 'fill-pattern-down', text: 'text-pattern-down' };
  }
  return { stroke: 'stroke-pattern-neutral', fill: 'fill-pattern-neutral', text: 'text-pattern-neutral' };
}

export function directionLabel(direction: string): string {
  if (direction === 'up') return '看漲';
  if (direction === 'down') return '看跌';
  return '方向未定';
}

/** 這個型態屬於哪個分類；不認得的種類歸到中繼整理（至少不會被篩掉）。 */
export function patternFamily(kind: string): PatternFamily {
  return PATTERN_INFO[kind as PatternKind]?.family ?? 'continuation';
}

/**
 * 量能的一句話：只描述事實與傳統的量價紀律，不下買賣結論。
 *
 * 底部型態（預期往上）突破要有量才算真突破；頭部型態（預期往下）跌破不需要量，
 * 無量下跌更可怕——所以同樣是「沒量」，底部型態會標警語，頭部型態只陳述數字。
 */
export function volumeNote(pattern: ChartPattern): { text: string; warn: boolean } | null {
  const v = pattern.volume;
  if (!v || v.key_ratio == null) return null;
  const ratio = `${v.key_ratio.toFixed(1)} 倍`;
  if (pattern.direction === 'up' && pattern.status === 'confirmed') {
    return v.heavy
      ? { text: `突破有量（${ratio}）`, warn: false }
      : { text: `突破無量（${ratio}），底部型態缺量的突破可信度較低`, warn: true };
  }
  if (pattern.direction === 'down' && pattern.status === 'confirmed') {
    return { text: `跌破量 ${ratio}（頭部型態跌破不需要量）`, warn: false };
  }
  return { text: `量比 ${ratio}`, warn: false };
}

export const GAP_INFO: Record<GapKind, { name: string; hint: string }> = {
  breakaway: { name: '突破缺口', hint: '整理之後帶量跳過箱頂（箱底），暗示新一波趨勢啟動' },
  runaway: { name: '逃逸缺口', hint: '趨勢中途的缺口，行情正走在主升段（主跌段）' },
  exhaustion: { name: '竭盡缺口', hint: '長期趨勢末端的缺口，幾天內就被回補，暗示趨勢到頭' },
  common: { name: '普通缺口', hint: '盤整裡的缺口，沒有趨勢意義，通常很快被回補' },
};

export function gapName(kind: string): string {
  return GAP_INFO[kind as GapKind]?.name ?? kind;
}

export function gapHint(kind: string): string {
  return GAP_INFO[kind as GapKind]?.hint ?? '';
}

/** 缺口一律用琥珀色，方向用箭頭區分；跟型態的青藍、橘、紫與 K 棒的紅綠都不同色。 */
export const GAP_CLASSES = { stroke: 'stroke-pattern-gap', fill: 'fill-pattern-gap', text: 'text-pattern-gap' };

/** 型態「最晚的一天」：已確認取確認日，形成中取最後一個轉折點。只取日期（YYYY-MM-DD）。 */
function patternEndDate(pattern: ChartPattern): string {
  const date = pattern.status === 'confirmed' ? pattern.confirmed_at : pattern.pivots[pattern.pivots.length - 1]?.date;
  return (date ?? '').slice(0, 10);
}

/**
 * 已經「功成身退」的型態：量測目標已經碰到，而且碰到之後又出現了新的型態接手。
 *
 * 兩個條件缺一不可：
 *  - 目標碰到了：型態的任務算完成，目標線與型態框繼續掛在圖上只會越積越多；
 *  - 之後有別的型態：沒有新型態接手時，這個型態仍然是「目前最近的一個判讀」，拿掉會讓圖空掉。
 * 新型態指目標碰到「之後」才確認（形成中的取最後轉折點）、而且沒有失敗的另一個型態。
 *
 * 只影響預設的圖與清單；按「顯示全部」仍然看得到，跟失敗的型態同一個待遇。
 * 回傳的是 patterns 陣列的索引（跟圖上 shape.id 同一個）。
 */
export function retiredPatternIds(patterns: ChartPattern[]): Set<number> {
  const retired = new Set<number>();
  patterns.forEach((pattern, id) => {
    if (pattern.status !== 'confirmed' || pattern.failed) return;
    const outcome = pattern.outcome;
    if (!outcome?.target_hit || !outcome.target_hit_at) return;
    const hitDate = outcome.target_hit_at.slice(0, 10);
    const superseded = patterns.some(
      (other, otherId) => otherId !== id && !other.failed && patternEndDate(other) > hitDate
    );
    if (superseded) retired.add(id);
  });
  return retired;
}

/**
 * 各型態「確認之後，曾經碰到量測目標」的歷史比例。帶日期的快照，不會自己更新。
 *
 * 來源：後端 docs/market/pattern-probability.md（2026-11-24）的逐一型態表，個股 262 檔、
 * 2024-09～2026-11，同一檔 10 日內的型態只算一次。換了資料重跑就要回來改這張表，
 * 畫面上的日期與限制不能拿掉。
 *
 * ⚠️ 這不是勝率：沒有時間限制（越早確認的型態有越多時間碰到）、沒扣市場本身的漲跌
 * （這兩年是大多頭，往上的目標更容易碰到）、也不回答「碰到之前會不會先跌破停損」。
 * 箱型的目標離確認價很近，所以特別高。同一份報告的結論是看漲反轉型態確認後 20 日沒有優勢。
 *
 * 鍵是「型態:方向」，因為同一種型態往不同方向突破是不同的統計，報告只列了有足夠事件數的那幾組；
 * 沒列的組合回 null（畫面顯示破折號），不拿別的方向的數字頂替。
 */
export interface PatternHitRate {
  hit: number;
  total: number;
  /** 95% Wilson 區間（%），報告原值。 */
  lo: number;
  hi: number;
}

// 頭肩兩列在偵測規則放寬（允許夾小波動）後於 2026-12-10 用同一套去重方法重算。
export const PATTERN_HIT_RATE_ASOF = '2026-11-24（頭肩兩種 2026-12-10 重算）';

const HIT_RATES: Record<string, PatternHitRate> = {
  'triple_top:down': { hit: 36, total: 60, lo: 47, hi: 71 },
  'head_shoulders_top:down': { hit: 103, total: 279, lo: 31, hi: 43 },
  'triangle_ascending:down': { hit: 61, total: 108, lo: 47, hi: 65 },
  'triangle_symmetrical:down': { hit: 57, total: 174, lo: 26, hi: 40 },
  'double_top:down': { hit: 328, total: 496, lo: 62, hi: 70 },
  'triangle_descending:down': { hit: 46, total: 111, lo: 33, hi: 51 },
  'flag_bear:down': { hit: 59, total: 183, lo: 26, hi: 39 },
  'flag_bull:up': { hit: 59, total: 128, lo: 38, hi: 55 },
  'rectangle:down': { hit: 570, total: 710, lo: 77, hi: 83 },
  'head_shoulders_bottom:up': { hit: 75, total: 183, lo: 34, hi: 48 },
  'double_bottom:up': { hit: 265, total: 400, lo: 61, hi: 71 },
  'triple_bottom:up': { hit: 34, total: 56, lo: 48, hi: 72 },
};

export function patternHitRate(kind: string, direction: string): PatternHitRate | null {
  return HIT_RATES[`${kind}:${direction}`] ?? null;
}

/** 看漲反轉型態（底部型態往上突破：W 底、頭肩底、三重底…）。全市場回測確認後 20 日沒有優勢，圖上的目標線預設不畫。 */
export function isBottomReversal(pattern: ChartPattern): boolean {
  return patternFamily(pattern.kind) === 'bottom' && pattern.direction === 'up';
}
