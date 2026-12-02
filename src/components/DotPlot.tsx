import { DASH, formatNumber } from '../utils/format';

export interface DotPlotRow {
  label: string;
  /** 說明這一列在量什麼，放在標籤下方。 */
  hint: string;
  /** 兩檔各自的位置（0～100）與旁邊要寫的原始讀數。位置 null＝歷史不足，不畫點。 */
  a: { position: number | null; text: string };
  b: { position: number | null; text: string };
}

interface DotPlotProps {
  nameA: string;
  nameB: string;
  rows: DotPlotRow[];
}

// 兩檔位置幾乎一樣時，點會疊在一起、後畫的蓋住先畫的（A 的實心點被 B 的空心點遮掉），
// 所以把兩個點各往上下挪一點，讓兩個都看得到。挪的是畫面位置，不影響上面寫的數字。
const OVERLAP_GAP = 4;
const NUDGE_PX = 6;

/**
 * 點狀對比圖：每一列是一條 0～100 的水平軸，兩檔各一個點（A 實心、B 空心）。
 *
 * 位置是「現在的讀數在這一檔自己歷史裡的百分位」，不是跟另一檔比，也不是好壞。
 * 沒有資料的點不畫，而不是畫在 0——0 會被讀成「歷史最低」。
 */
export default function DotPlot({ nameA, nameB, rows }: DotPlotProps) {
  return (
    <div className="flex flex-col gap-stack-md">
      <div className="flex flex-wrap items-center gap-stack-md font-body-sm text-body-sm text-on-surface-variant">
        <span className="flex items-center gap-1">
          <span className="inline-block w-3 h-3 rounded-[9999px] bg-primary" /> {nameA}
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block w-3 h-3 rounded-[9999px] border-2 border-on-primary-container bg-surface-container-lowest" />{' '}
          {nameB}
        </span>
      </div>

      {rows.map((row) => (
        <div key={row.label} className="flex flex-col gap-1">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <span className="font-body-md text-body-md text-on-surface">{row.label}</span>
            <span className="font-body-sm text-body-sm text-outline">{row.hint}</span>
          </div>

          {/* 軸線與刻度；點的 left 用百分比，容器寬度變了也跟著等比。 */}
          <div className="relative h-8 mx-2">
            <div className="absolute left-0 right-0 top-1/2 h-[2px] -translate-y-1/2 bg-outline-variant" />
            {[0, 25, 50, 75, 100].map((tick) => (
              <span
                key={tick}
                className="absolute top-1/2 h-3 w-px -translate-y-1/2 bg-outline-variant"
                style={{ left: `${tick}%` }}
              />
            ))}
            {(() => {
              const overlap =
                row.a.position != null && row.b.position != null && Math.abs(row.a.position - row.b.position) < OVERLAP_GAP;
              return (
                <>
                  {row.a.position != null && (
                    <span
                      title={`${nameA}：位置 ${formatNumber(row.a.position)}`}
                      className="absolute top-1/2 w-4 h-4 -translate-x-1/2 -translate-y-1/2 rounded-[9999px] bg-primary"
                      style={{ left: `${row.a.position}%`, marginTop: overlap ? -NUDGE_PX : 0 }}
                    />
                  )}
                  {row.b.position != null && (
                    <span
                      title={`${nameB}：位置 ${formatNumber(row.b.position)}`}
                      className="absolute top-1/2 w-4 h-4 -translate-x-1/2 -translate-y-1/2 rounded-[9999px] border-2 border-on-primary-container bg-surface-container-lowest"
                      style={{ left: `${row.b.position}%`, marginTop: overlap ? NUDGE_PX : 0 }}
                    />
                  )}
                </>
              );
            })()}
          </div>
          <div className="flex justify-between mx-2 font-body-sm text-body-sm text-outline">
            <span>0 自己歷史最低</span>
            <span>100 自己歷史最高</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-stack-lg font-data-md text-data-md text-on-surface">
            <span>
              <span className="text-on-surface-variant font-body-sm text-body-sm">{nameA}　</span>
              {row.a.text}
              <span className="ml-2 text-outline">
                {row.a.position == null ? '歷史不足' : `位置 ${formatNumber(row.a.position)}`}
              </span>
            </span>
            <span>
              <span className="text-on-surface-variant font-body-sm text-body-sm">{nameB}　</span>
              {row.b.text}
              <span className="ml-2 text-outline">
                {row.b.position == null ? '歷史不足' : `位置 ${formatNumber(row.b.position)}`}
              </span>
            </span>
          </div>
        </div>
      ))}
      {rows.every((r) => r.a.position == null && r.b.position == null) && (
        <p className="font-body-sm text-body-sm text-on-surface-variant">{DASH} 兩檔的歷史都不足 40 個讀數，畫不出位置。</p>
      )}
    </div>
  );
}
