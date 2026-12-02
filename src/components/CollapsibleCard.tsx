import { ReactNode, useState } from 'react';

interface CollapsibleCardProps {
  title: string;
  icon: string;
  /** 收起時標題旁的一句話，讓人不用展開就知道裡面是什麼。 */
  hint?: string;
  defaultOpen?: boolean;
  children: ReactNode;
}

/**
 * 可收合的卡片。個股總覽的統計類卡片（型態歷史、價格分布、乖離與回檔）各自很長，
 * 全部展開整頁超過一萬像素；收起來只佔一行，要看再點開。
 *
 * 收起時不渲染內容：那幾張卡片都會自己算東西，沒人點開就不必算。
 */
export default function CollapsibleCard({ title, icon, hint, defaultOpen = false, children }: CollapsibleCardProps) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="flex flex-col gap-stack-md">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex items-center gap-2 w-full rounded-xl border border-outline-variant bg-surface-container-lowest px-4 py-3 text-left shadow-sm hover:bg-surface-container-low transition-colors"
      >
        <span className="material-symbols-outlined text-[20px] text-primary">{icon}</span>
        <span className="font-headline-md text-headline-md text-primary">{title}</span>
        {hint && <span className="font-body-sm text-body-sm text-on-surface-variant truncate">{hint}</span>}
        <span className="material-symbols-outlined ml-auto text-on-surface-variant">
          {open ? 'expand_less' : 'expand_more'}
        </span>
      </button>
      {open && children}
    </div>
  );
}
