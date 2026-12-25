import { ChevronLeft, ChevronRight, Crosshair } from 'lucide-react';
import type { OrganItem } from '../types/anatomy';
import type { LiveQuizFormat } from './QuizFormatBar';

interface InfoCardProps {
  item: OrganItem | null;
  hintsOn: boolean;
  indexText: string;
  canPracticeFunction: boolean;
  onPrev: () => void;
  onNext: () => void;
  onZoom: () => void;
  onQuickPractice: (format: LiveQuizFormat) => void;
}

export default function InfoCard({
  item,
  hintsOn,
  indexText,
  canPracticeFunction,
  onPrev,
  onNext,
  onZoom,
  onQuickPractice,
}: InfoCardProps) {
  if (!item) return null;

  return (
    <div className="absolute bottom-3 left-3 z-20 w-[min(360px,calc(100%-24px))] rounded-xl border border-slate-700/80 bg-[#0f1623]/92 p-3.5 shadow-2xl backdrop-blur">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-base font-bold text-slate-100">
            {item.nameVi ?? item.nameEn}
          </h3>
          <p className="text-xs text-sky-300">{item.nameEn}</p>
          {item.nameLatin && (
            <p className="text-[11px] italic text-slate-400">
              {item.nameLatin} {item.ta2Id ? `(TA2: ${item.ta2Id})` : ''}
            </p>
          )}
        </div>
        <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
          {indexText}
        </span>
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5 text-[10px]">
        <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-slate-300">
          {item.id}
        </span>
        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
          {item.layer}
        </span>
        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-400">
          {item.elementFiles.length} mesh
        </span>
      </div>

      {hintsOn && item.hint && (
        <div className="mt-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-200">
          <span className="font-semibold">Gợi ý: </span>
          {item.hint}
        </div>
      )}

      <p className="mt-2 max-h-24 overflow-y-auto text-xs leading-relaxed text-slate-200">
        {item.description}
      </p>
      <p className="mt-1 text-[10px] text-slate-500">
        Nguồn: {item.descriptionSource ?? 'Chưa có trong PDF đối chiếu'}
      </p>

      <div className="mt-2.5 flex gap-1.5">
        <button
          type="button"
          onClick={onPrev}
          className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2 py-1.5 text-xs text-slate-200 hover:border-sky-400"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Trước
        </button>
        <button
          type="button"
          onClick={onZoom}
          className="flex items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs text-sky-300 hover:border-sky-400"
          title="Zoom tới cơ quan này"
        >
          <Crosshair className="h-3.5 w-3.5" />
          Zoom
        </button>
        <button
          type="button"
          onClick={onNext}
          className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2 py-1.5 text-xs text-slate-200 hover:border-sky-400"
        >
          Sau
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mt-2.5 border-t border-slate-800 pt-2">
        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Luyện nhanh bộ phận này
        </p>
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => onQuickPractice('nameit')}
            className="rounded-md border border-[#3A404D] bg-[#272B33] px-2 py-1 text-[11px] font-semibold text-slate-200 hover:border-[#7DD1FF] hover:text-[#7DD1FF]"
          >
            Điền tên
          </button>
          <button
            type="button"
            onClick={() => onQuickPractice('mcq-name')}
            className="rounded-md border border-[#3A404D] bg-[#272B33] px-2 py-1 text-[11px] font-semibold text-[#7DD1FF] hover:border-[#7DD1FF]"
          >
            MCQ 2 · Tên
          </button>
          <button
            type="button"
            disabled={!canPracticeFunction}
            title={
              canPracticeFunction
                ? 'Hỏi chức năng của bộ phận này theo MCQ 2'
                : 'Hệ này chưa đủ 4 mục có mô tả tiếng Việt kiểm chứng'
            }
            onClick={() => onQuickPractice('mcq-function')}
            className="rounded-md border border-[#3A404D] bg-[#272B33] px-2 py-1 text-[11px] font-semibold text-[#7DD1FF] hover:border-[#7DD1FF] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Chức năng
          </button>
        </div>
      </div>
    </div>
  );
}
