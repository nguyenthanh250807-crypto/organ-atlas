import { Trophy } from 'lucide-react';

interface ResultsModalProps {
  open: boolean;
  systemName: string;
  correct: number;
  total: number;
  accuracy: number;
  timeSec: number;
  bestStreak: number;
  missedCount: number;
  isNewBest: boolean;
  onPracticeMisses: () => void;
  onGoAgain: () => void;
  onClose: () => void;
}

function formatTime(sec: number): string {
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export default function ResultsModal({
  open,
  systemName,
  correct,
  total,
  accuracy,
  timeSec,
  bestStreak,
  missedCount,
  isNewBest,
  onPracticeMisses,
  onGoAgain,
  onClose,
}: ResultsModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#111827] p-6 text-center shadow-2xl">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">
          <Trophy className="h-6 w-6" />
        </div>
        <div className="flex items-center justify-center gap-2">
          <h2 className="text-xl font-bold text-slate-100">Hoàn thành lượt kiểm tra</h2>
          {isNewBest && (
            <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
              NEW BEST
            </span>
          )}
        </div>
        <p className="mt-1 text-xs text-slate-400">{systemName}</p>

        <div className="my-5 grid grid-cols-2 gap-2.5">
          <Metric value={`${correct} / ${total}`} label="ĐIỂM" />
          <Metric value={`${accuracy}%`} label="CHÍNH XÁC" />
          <Metric value={formatTime(timeSec)} label="THỜI GIAN" />
          <Metric value={`${bestStreak}`} label="STREAK CAO NHẤT" />
        </div>

        <p className="mb-4 text-xs text-slate-300">
          {missedCount > 0
            ? `Còn ${missedCount} mục tô cam trên mô hình 3D cần ôn lại.`
            : 'Xuất sắc! Bạn đã trả lời đúng toàn bộ lượt này.'}
        </p>

        <div className="flex flex-col gap-2">
          {missedCount > 0 && (
            <button
              type="button"
              onClick={onPracticeMisses}
              className="w-full rounded-lg bg-sky-400 py-2.5 text-sm font-bold text-slate-950 hover:bg-sky-300"
            >
              Ôn lại câu sai (Practise the misses)
            </button>
          )}
          <button
            type="button"
            onClick={onGoAgain}
            className="w-full rounded-lg border border-slate-700 bg-slate-800 py-2 text-sm font-medium text-slate-100 hover:border-sky-400"
          >
            Làm lại (Go again)
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-lg border border-slate-800 bg-transparent py-2 text-xs text-slate-400 hover:text-slate-200"
          >
            Đóng để bấm xem lại mô hình 3D
          </button>
        </div>
      </div>
    </div>
  );
}

function Metric({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-[#0b0f17] px-3 py-2.5">
      <div className="text-xl font-extrabold text-sky-300">{value}</div>
      <div className="text-[10px] tracking-wider text-slate-400">{label}</div>
    </div>
  );
}
