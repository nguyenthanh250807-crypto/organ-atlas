import type { McqKind, StudyMode } from '../types/anatomy';

export type LiveQuizFormat = 'nameit' | 'mcq-name' | 'mcq-function';

interface QuizFormatBarProps {
  mode: StudyMode;
  mcqKind: McqKind;
  canUseFunctionMcq: boolean;
  answeredCount: number;
  totalCount: number;
  streak: number;
  timerSec: number;
  isMissesRun?: boolean;
  onSwitchFormat: (format: LiveQuizFormat) => void;
}

function formatTime(sec: number): string {
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export default function QuizFormatBar({
  mode,
  mcqKind,
  canUseFunctionMcq,
  answeredCount,
  totalCount,
  streak,
  timerSec,
  isMissesRun,
  onSwitchFormat,
}: QuizFormatBarProps) {
  const activeFormat: LiveQuizFormat =
    mode === 'mcq' ? (mcqKind === 'function' ? 'mcq-function' : 'mcq-name') : 'nameit';

  const tabClass = (active: boolean, disabled = false) =>
    `rounded-md border px-2 py-0.5 text-[11px] font-semibold transition ${
      disabled
        ? 'cursor-not-allowed border-slate-800 bg-slate-900/50 text-slate-600'
        : active
          ? 'border-[#7DD1FF] bg-[#7DD1FF]/15 text-[#7DD1FF]'
          : 'border-[#3A404D] bg-[#272B33] text-slate-300 hover:border-[#7DD1FF]/70 hover:text-white'
    }`;

  return (
    <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => onSwitchFormat('nameit')}
          className={tabClass(activeFormat === 'nameit')}
        >
          Điền tên (Ô chữ)
        </button>
        <button
          type="button"
          onClick={() => onSwitchFormat('mcq-name')}
          className={tabClass(activeFormat === 'mcq-name')}
        >
          MCQ 2 · Tên
        </button>
        <button
          type="button"
          disabled={!canUseFunctionMcq}
          title={
            canUseFunctionMcq
              ? 'Hỏi chức năng / đặc điểm giải phẫu theo MCQ 2'
              : 'Hệ này chưa đủ 4 mục có mô tả tiếng Việt kiểm chứng'
          }
          onClick={() => {
            if (canUseFunctionMcq) onSwitchFormat('mcq-function');
          }}
          className={tabClass(activeFormat === 'mcq-function', !canUseFunctionMcq)}
        >
          MCQ 2 · Chức năng
        </button>
        {isMissesRun && (
          <span className="ml-0.5 rounded bg-orange-500/20 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-orange-300">
            ÔN CÂU SAI
          </span>
        )}
      </div>

      <span className="font-mono text-[10.5px] text-slate-300">
        {answeredCount} / {totalCount} · Streak {streak} · {formatTime(timerSec)}
      </span>
    </div>
  );
}
