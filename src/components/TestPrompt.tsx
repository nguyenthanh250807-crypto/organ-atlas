import { useEffect, useMemo, useRef, useState } from 'react';
import type { McqKind, OrganItem, StudyMode } from '../types/anatomy';
import { evaluateSlotProgress, getDisplayTargetName } from '../utils/letterSlots';
import { isCorrectAnswer } from '../utils/matching';
import QuizFormatBar, { type LiveQuizFormat } from './QuizFormatBar';

interface TestPromptProps {
  mode: StudyMode;
  mcqKind: McqKind;
  canUseFunctionMcq: boolean;
  isMissesRun: boolean;
  targetItem: OrganItem;
  answeredCount: number;
  totalCount: number;
  streak: number;
  timerSec: number;
  hintsOn: boolean;
  inputValue: string;
  feedback: { ok: boolean; text: string } | null;
  onInputChange: (val: string) => void;
  onCompleteCorrect: () => void;
  onSubmitWrong: () => void;
  onSkip: () => void;
  onSwitchFormat: (format: LiveQuizFormat) => void;
}

export default function TestPrompt({
  mode,
  mcqKind,
  canUseFunctionMcq,
  isMissesRun,
  targetItem,
  answeredCount,
  totalCount,
  streak,
  timerSec,
  hintsOn,
  inputValue,
  feedback,
  onInputChange,
  onCompleteCorrect,
  onSubmitWrong,
  onSkip,
  onSwitchFormat,
}: TestPromptProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const advanceTimerRef = useRef<number | null>(null);
  const [lockedSuccess, setLockedSuccess] = useState(false);

  const displayTarget = useMemo(() => getDisplayTargetName(targetItem), [targetItem]);
  const progress = useMemo(
    () => evaluateSlotProgress(inputValue, displayTarget),
    [inputValue, displayTarget],
  );

  // Reset lock & refocus whenever target changes
  useEffect(() => {
    setLockedSuccess(false);
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    const id = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => {
      window.clearTimeout(id);
      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = null;
      }
    };
  }, [targetItem.id]);

  // Auto flash green & advance when all letter slots match!
  useEffect(() => {
    if (lockedSuccess) return;
    if (progress.isAllCorrect) {
      setLockedSuccess(true);
      advanceTimerRef.current = window.setTimeout(() => {
        advanceTimerRef.current = null;
        onCompleteCorrect();
      }, 480);
    }
  }, [progress.isAllCorrect, lockedSuccess, onCompleteCorrect]);

  const pct = totalCount > 0 ? Math.min(100, (answeredCount / totalCount) * 100) : 0;

  return (
    <div className="absolute bottom-3 left-1/2 z-20 w-[min(600px,calc(100%-24px))] -translate-x-1/2 rounded-xl border border-[#3A404D] bg-[#1E2024]/95 p-3.5 shadow-2xl backdrop-blur">
      <QuizFormatBar
        mode={mode}
        mcqKind={mcqKind}
        canUseFunctionMcq={canUseFunctionMcq}
        answeredCount={answeredCount}
        totalCount={totalCount}
        streak={streak}
        timerSec={timerSec}
        isMissesRun={isMissesRun}
        onSwitchFormat={onSwitchFormat}
      />

      <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
        <span>
          <span className="font-bold tracking-wider text-red-400">NAME IT</span>
          {' · '}
          Bộ phận đang tô đỏ trên mô hình 3D
        </span>
        <span className="font-mono text-[#7DD1FF]">
          {progress.wordCount} từ · {progress.totalLetters} chữ
        </span>
      </div>

      {hintsOn && targetItem.hint && (
        <div className="mb-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs text-amber-200">
          <span className="font-semibold">Gợi ý: </span>
          {targetItem.hint}
        </div>
      )}

      {/* FA-Quiz style letter-by-letter blank underscores with transparent IME input */}
      <div
        className="relative my-1 min-h-[60px] cursor-text rounded-lg border border-[#3A404D] bg-[#14171D] px-3 py-2.5 transition focus-within:border-[#7DD1FF]/70"
        onClick={() => inputRef.current?.focus()}
      >
        <input
          ref={inputRef}
          type="text"
          value={inputValue}
          disabled={lockedSuccess}
          onChange={(e) => onInputChange(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape') {
              e.currentTarget.blur();
              return;
            }
            if (e.key === 'Enter') {
              e.preventDefault();
              if (lockedSuccess) return;
              if (!inputValue.trim()) {
                onSkip();
                return;
              }
              if (isCorrectAnswer(inputValue, targetItem)) {
                setLockedSuccess(true);
                advanceTimerRef.current = window.setTimeout(() => {
                  advanceTimerRef.current = null;
                  onCompleteCorrect();
                }, 480);
              } else {
                onSubmitWrong();
              }
            }
          }}
          aria-label="Nhập tên cơ quan vào ô chữ"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          className="absolute inset-0 h-full w-full cursor-text opacity-0"
        />

        <div className="pointer-events-none flex flex-wrap items-center justify-center gap-x-5 gap-y-2 py-1">
          {progress.words.map((word, wIdx) => (
            <div key={wIdx} className="flex items-center gap-1">
              {word.chars.map((slot, cIdx) => {
                if (lockedSuccess) {
                  return (
                    <span
                      key={cIdx}
                      className="flex h-8 w-5 items-center justify-center border-b-2 border-emerald-400 font-mono text-base font-bold text-emerald-400 drop-shadow-[0_0_8px_rgba(52,211,153,0.45)] sm:w-6 sm:text-lg"
                    >
                      {slot.targetChar}
                    </span>
                  );
                }

                const showChar =
                  slot.typedChar !== null
                    ? slot.typedChar
                    : slot.isWordStart
                      ? slot.targetChar
                      : '';
                const isHintChar = slot.typedChar === null && slot.isWordStart;

                return (
                  <span
                    key={cIdx}
                    className={`flex h-8 w-5 items-center justify-center border-b-2 font-mono text-base font-semibold transition-colors sm:w-6 sm:text-lg ${
                      slot.isActive
                        ? 'border-l-2 border-l-[#7DD1FF] border-b-[#7DD1FF] bg-[#7DD1FF]/10'
                        : slot.typedChar !== null
                          ? 'border-b-[#7DD1FF]'
                          : 'border-b-slate-500/80'
                    } ${isHintChar ? 'text-slate-400/75' : 'text-slate-100'}`}
                  >
                    {showChar}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <span>
          <kbd className="rounded bg-[#272B33] px-1 py-0.5 font-mono text-[10px] text-slate-200">
            Enter
          </kbd>{' '}
          để bỏ qua ·{' '}
          <kbd className="rounded bg-[#272B33] px-1 py-0.5 font-mono text-[10px] text-slate-200">
            Ctrl+A
          </kbd>{' '}
          để gõ lại
        </span>
        <div className="flex gap-1.5">
          <button
            type="button"
            disabled={lockedSuccess || !inputValue}
            onClick={() => {
              onInputChange('');
              inputRef.current?.focus();
            }}
            className="rounded-md border border-[#3A404D] bg-[#272B33] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-[#7DD1FF] disabled:opacity-40"
          >
            Gõ lại
          </button>
          <button
            type="button"
            disabled={lockedSuccess}
            onClick={onSkip}
            className="rounded-md border border-[#3A404D] bg-[#272B33] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-orange-400 disabled:opacity-40"
          >
            Bỏ qua (Skip)
          </button>
        </div>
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
          className="h-full bg-[#7DD1FF] transition-all duration-200"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
