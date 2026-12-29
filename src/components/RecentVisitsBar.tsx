import { Clock, Flame, History, Trash2, ArrowRight } from 'lucide-react';
import {
  formatRelativeVisitTime,
  type VisitHistoryItem,
  type VisitHistoryStore,
  type VisitItemKind,
} from '../utils/visitHistory';

const KIND_BADGE: Record<VisitItemKind, { label: string; dot: string }> = {
  plate2d: { label: '2D', dot: '#38bdf8' },
  masking: { label: 'Lab', dot: '#2dd4bf' },
  quiz2d: { label: 'Quiz', dot: '#fbbf24' },
  '3d': { label: '3D', dot: '#a78bfa' },
  hub: { label: 'Hub', dot: '#34d399' },
};

export interface RecentVisitsBarProps {
  store: VisitHistoryStore;
  onClear: () => void;
  /** Optionally exclude current route from chips */
  excludeHref?: string;
}

export default function RecentVisitsBar({
  store,
  onClear,
  excludeHref,
}: RecentVisitsBarProps) {
  const items: VisitHistoryItem[] = excludeHref
    ? store.recent.filter((it) => it.href !== excludeHref)
    : store.recent;

  if (store.totalVisits === 0 && items.length === 0) {
    return null;
  }

  const latest = items[0] ?? null;

  return (
    <section className="space-y-2 rounded-2xl border border-slate-800 bg-[#0f1623] p-3 sm:px-4 sm:py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
            <History className="h-3.5 w-3.5 text-[#7DD1FF]" />
            Gần đây
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-700/80 bg-[#0b0f17] px-2 py-0.5 text-[11px] text-slate-300">
            <Clock className="h-3 w-3 text-slate-400" />
            {store.totalVisits} lượt truy cập
          </span>
          {store.streakDays > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-200">
              <Flame className="h-3 w-3 text-amber-400" />
              Chuỗi {store.streakDays} ngày
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {latest && (
            <a
              href={latest.href}
              className="inline-flex max-w-[230px] items-center gap-1 rounded-lg bg-[#7DD1FF]/15 px-2.5 py-1 text-[11px] font-semibold text-[#7DD1FF] ring-1 ring-[#7DD1FF]/40 transition hover:bg-[#7DD1FF]/25 sm:max-w-[300px]"
              title={`Tiếp tục: ${latest.title}`}
            >
              <span className="truncate">Tiếp tục: {latest.title}</span>
              <ArrowRight className="h-3 w-3 shrink-0" />
            </a>
          )}
          {items.length > 0 && (
            <button
              type="button"
              onClick={onClear}
              title="Xóa lịch sử đã xem gần đây"
              aria-label="Xóa lịch sử gần đây"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-[#0b0f17] px-2 py-1 text-[11px] text-slate-400 transition hover:border-rose-400/50 hover:text-rose-300"
            >
              <Trash2 className="h-3 w-3" />
              <span className="hidden sm:inline">Xóa</span>
            </button>
          )}
        </div>
      </div>

      {items.length > 0 && (
        <div className="no-scrollbar flex flex-nowrap gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible">
          {items.slice(0, 8).map((item) => {
            const badge = KIND_BADGE[item.kind];
            const rel = formatRelativeVisitTime(item.visitedAt);
            return (
              <a
                key={item.id}
                href={item.href}
                title={`${item.title}${rel ? ` · ${rel}` : ''}`}
                className="inline-flex max-w-[220px] shrink-0 items-center gap-1.5 rounded-full border border-slate-800 bg-[#0b0f17] px-2.5 py-1 text-[11px] text-slate-200 transition hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF]"
              >
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: badge.dot }}
                />
                <span className="font-mono text-[10px] font-semibold text-slate-400">
                  {badge.label}
                </span>
                <span className="truncate">{item.title}</span>
              </a>
            );
          })}
        </div>
      )}
    </section>
  );
}
