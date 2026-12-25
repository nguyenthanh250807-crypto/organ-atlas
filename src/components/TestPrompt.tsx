import { useEffect, useRef } from 'react';
import type { OrganItem } from '../types/anatomy';

interface TestPromptProps {
  label: string;
  targetItem: OrganItem;
  answeredCount: number;
  totalCount: number;
  streak: number;
  timerSec: number;
  hintsOn: boolean;
  inputValue: string;
  feedback: { ok: boolean; text: string } | null;
  onInputChange: (val: string) => void;
  onSubmit: () => void;
  onSkip: () => void;
}

function formatTime(sec: number): string {
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export default function TestPrompt({
  label,
  targetItem,
  answeredCount,
  totalCount,
  streak,
  timerSec,
  hintsOn,
  inputValue,
  feedback,
  onInputChange,
  onSubmit,
  onSkip,
}: TestPromptProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, [targetItem.id]);

  const pct = totalCount > 0 ? Math.min(100, (answeredCount / totalCount) * 100) : 0;

  const fallbackHint = targetItem.hint
    ? targetItem.hint
    : targetItem.nameVi
      ? `Bắt đầu bằng "${targetItem.nameVi[0].toUpperCase()}" (${targetItem.nameVi.length} ký tự)`
      : `Bắt đầu bằng "${targetItem.nameEn[0].toUpperCase()}" (${targetItem.nameEn.length} ký tự)`;

  return (
    <div className="absolute bottom-3 left-1/2 z-20 w-[min(520px,calc(100%-24px))] -translate-x-1/2 rounded-xl border border-slate-700/90 bg-[#0f1623]/95 p-3.5 shadow-2xl backdrop-blur">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-bold tracking-wider text-red-400">{label}</span>
        <span className="font-mono text-slate-300">
          {answeredCount} / {totalCount} · Streak {streak} · {formatTime(timerSec)}
        </span>
      </div>

      {hintsOn && (
        <div className="mb-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs text-amber-200">
          <span className="font-semibold">Gợi ý: </span>
          {fallbackHint}
        </div>
      )}

      <div className="flex gap-2">
        <input
          ref={inputRef}
          type="text"
          value={inputValue}
          onChange={(e) => onInputChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onSubmit();
            }
          }}
          placeholder="Gõ tên tiếng Việt, English hoặc Latin..."
          autoComplete="off"
          className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-[#0b0f17] px-3 py-2 text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-sky-400"
        />
        <button
          type="button"
          onClick={onSubmit}
          className="rounded-lg bg-sky-400 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-sky-300"
        >
          Gửi
        </button>
        <button
          type="button"
          onClick={onSkip}
          className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:border-slate-500"
        >
          Skip
        </button>
      </div>

      {feedback && (
        <p
          className={`mt-2 text-xs font-medium ${
            feedback.ok ? 'text-emerald-400' : 'text-orange-400'
          }`}
        >
          {feedback.text}
        </p>
      )}

      <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className="h-full bg-sky-400 transition-all duration-200"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
