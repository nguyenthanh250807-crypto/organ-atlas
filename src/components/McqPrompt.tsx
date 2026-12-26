import { useEffect, useMemo, useRef, useState } from 'react';
import type { McqKind, OrganItem, StudyMode } from '../types/anatomy';
import {
  buildFunctionMcq,
  buildNameMcq,
  loadMcqWriteExpPref,
  saveMcqWriteExpPref,
  type McqOptionKey,
} from '../utils/mcq';
import QuizFormatBar, { type LiveQuizFormat } from './QuizFormatBar';

interface McqPromptProps {
  mode: StudyMode;
  mcqKind: McqKind;
  canUseFunctionMcq: boolean;
  isMissesRun: boolean;
  targetItem: OrganItem;
  systemItems: OrganItem[];
  answeredCount: number;
  totalCount: number;
  streak: number;
  timerSec: number;
  onCompleteMcq: (isRight: boolean) => void;
  onSkip: () => void;
  onSwitchFormat: (format: LiveQuizFormat) => void;
}

export default function McqPrompt({
  mode,
  mcqKind,
  canUseFunctionMcq,
  isMissesRun,
  targetItem,
  systemItems,
  answeredCount,
  totalCount,
  streak,
  timerSec,
  onCompleteMcq,
  onSkip,
  onSwitchFormat,
}: McqPromptProps) {
  const [pickedKey, setPickedKey] = useState<McqOptionKey | null>(null);
  const [guessText, setGuessText] = useState<string>('');
  const [revealed, setRevealed] = useState<boolean>(false);
  const [writeExpOn, setWriteExpOn] = useState<boolean>(() => loadMcqWriteExpPref());
  const guessRef = useRef<HTMLTextAreaElement | null>(null);

  const toggleWriteExp = () => {
    setWriteExpOn((prev) => {
      const next = !prev;
      saveMcqWriteExpPref(next);
      return next;
    });
  };

  const effectiveRevealed = revealed || !writeExpOn;

  const { question, fallbackNotice } = useMemo(() => {
    if (mcqKind === 'function') {
      const fnQ = buildFunctionMcq(targetItem, systemItems);
      if (fnQ) return { question: fnQ, fallbackNotice: null };
      const nameQ = buildNameMcq(targetItem, systemItems);
      return {
        question: nameQ,
        fallbackNotice:
          'Mục này chưa có mô tả chức năng tiếng Việt trong PDF — tạm hiển thị câu hỏi Tên.',
      };
    }
    return { question: buildNameMcq(targetItem, systemItems), fallbackNotice: null };
  }, [targetItem, systemItems, mcqKind]);

  // Reset local step state when question or kind changes
  useEffect(() => {
    setPickedKey(null);
    setGuessText('');
    setRevealed(false);
  }, [targetItem.id, mcqKind]);

  // Auto-focus prediction textarea only when user opted into writing explanations
  useEffect(() => {
    if (pickedKey && !revealed && writeExpOn) {
      const id = window.setTimeout(() => guessRef.current?.focus(), 30);
      return () => window.clearTimeout(id);
    }
  }, [pickedKey, revealed, writeExpOn]);

  // Press Enter (outside inputs) to advance immediately once explanation is visible
  useEffect(() => {
    if (!question || pickedKey === null || !effectiveRevealed) return;
    const isCorrectNow = pickedKey === question.correctKey;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      onCompleteMcq(isCorrectNow);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [question, pickedKey, effectiveRevealed, onCompleteMcq]);

  if (!question) {
    return (
      <div className="w-full">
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
        <p className="text-xs text-slate-300">
          Chưa đủ lựa chọn khác nhau trong hệ này để tạo câu hỏi trắc nghiệm.
        </p>
        <button
          type="button"
          onClick={() => onSwitchFormat('nameit')}
          className="mt-2 rounded-lg bg-[#7DD1FF] px-3 py-1.5 text-xs font-bold text-[#0b0f17]"
        >
          Chuyển sang Điền tên (Ô chữ)
        </button>
      </div>
    );
  }

  const isRight = pickedKey !== null && pickedKey === question.correctKey;
  const correctOpt = question.options.find((o) => o.key === question.correctKey);
  const correctLabel = correctOpt ? `${correctOpt.key} (${correctOpt.text})` : question.correctKey;
  const pct = totalCount > 0 ? Math.min(100, (answeredCount / totalCount) * 100) : 0;

  return (
    <div className="w-full">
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

      {fallbackNotice && (
        <div className="mb-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-200">
          {fallbackNotice}
        </div>
      )}

      {/* Question header + Ghi giải thích toggle */}
      <div className="mb-2.5 flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1 text-[13.5px] font-semibold leading-snug text-[#7DD1FF] sm:text-[14.5px]">
          {question.question}
        </div>
        <button
          type="button"
          onClick={toggleWriteExp}
          aria-pressed={writeExpOn}
          title={
            writeExpOn
              ? 'Đang bật bước nhập dự đoán giải thích — bấm để tắt và qua câu trong 1 click'
              : 'Đang tắt bước nhập dự đoán — chọn đáp án sẽ hiện ngay giải thích chuẩn để qua câu 1 click'
          }
          className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-bold transition ${
            writeExpOn
              ? 'border-sky-400/60 bg-sky-500/15 text-[#7DD1FF]'
              : 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
          }`}
        >
          Ghi giải thích: {writeExpOn ? 'BẬT' : 'TẮT'}
        </button>
      </div>

      {/* Options A / B / C / D */}
      <div className="flex flex-col gap-1.5">
        {question.options.map((opt) => {
          const isLocked = pickedKey !== null;
          const isCorrectOpt = opt.key === question.correctKey;
          const isWrongPicked = isLocked && opt.key === pickedKey && !isRight;

          let btnStyle =
            'border-[#3A404D] bg-[#272B33] text-[#7DD1FF] hover:border-[#7DD1FF] hover:bg-[#2E333D]';
          let keyStyle = 'border-[#3A404D] bg-[#1B1E24] text-[#7DD1FF]';
          let badge: { text: string; cls: string } | null = null;
          let opacityCls = 'opacity-100';

          if (isLocked) {
            if (isCorrectOpt) {
              btnStyle = 'border-[#22C55E] bg-[#132E20] text-[#86EFAC]';
              keyStyle = 'border-[#22C55E] bg-[#22C55E] text-[#052E16]';
              badge = {
                text: '✓ ĐÚNG',
                cls: 'border border-[#22C55E] bg-[#22C55E]/20 text-[#86EFAC]',
              };
            } else if (isWrongPicked) {
              btnStyle = 'border-[#EF4444] bg-[#33181B] text-[#FCA5A5]';
              keyStyle = 'border-[#EF4444] bg-[#EF4444] text-[#450A0A]';
              badge = {
                text: '✕ SAI',
                cls: 'border border-[#EF4444] bg-[#EF4444]/20 text-[#FCA5A5]',
              };
            } else {
              btnStyle = 'border-[#3A404D] bg-[#272B33] text-[#7DD1FF]';
              opacityCls = 'opacity-72';
            }
          }

          return (
            <button
              key={opt.key}
              type="button"
              disabled={isLocked}
              onClick={() => setPickedKey(opt.key)}
              className={`flex w-full items-start gap-2 rounded-[10px] border-[1.5px] px-2.5 py-2 text-left text-[12.5px] transition sm:text-[13px] ${btnStyle} ${opacityCls} ${
                isLocked ? 'cursor-default' : 'cursor-pointer'
              }`}
            >
              <span
                className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-xs font-bold ${keyStyle}`}
              >
                {opt.key}
              </span>
              <span className="min-w-0 flex-1 break-words leading-snug">{opt.text}</span>
              {badge && (
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide ${badge.cls}`}
                >
                  {badge.text}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Skip button before picking */}
      {pickedKey === null && (
        <div className="mt-2.5 flex justify-end">
          <button
            type="button"
            onClick={onSkip}
            className="rounded-md border border-[#3A404D] bg-[#272B33] px-3 py-1 text-xs text-slate-300 hover:border-orange-400"
          >
            Bỏ qua (Skip)
          </button>
        </div>
      )}

      {/* Feedback bar after picking */}
      {pickedKey !== null && (
        <div
          className={`mt-3 rounded-lg border px-3 py-2 text-xs font-semibold sm:text-[13px] ${
            isRight
              ? 'border-[#22C55E] bg-[#132E20] text-[#86EFAC]'
              : 'border-[#EF4444] bg-[#33181B] text-[#FCA5A5]'
          }`}
        >
          {isRight
            ? `✓ Chính xác! Đáp án đúng là ${correctOpt?.key}.`
            : `✕ Chưa đúng — Bạn chọn ${pickedKey}, đáp án đúng là ${
                question.kind === 'name' ? correctLabel : correctOpt?.key
              }.`}
        </div>
      )}

      {/* Step 2: Prediction textarea (only when Ghi giải thích is ON and not yet revealed) */}
      {pickedKey !== null && !effectiveRevealed && (
        <div className="mt-3 rounded-[10px] border border-[#3A404D] bg-[#23272F] p-3">
          <label
            htmlFor="mcq2-guess-input"
            className="mb-1.5 block text-xs font-semibold text-[#7DD1FF]"
          >
            Dự đoán phần giải thích của bạn
          </label>
          <textarea
            ref={guessRef}
            id="mcq2-guess-input"
            rows={2}
            value={guessText}
            onChange={(e) => setGuessText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.currentTarget.blur();
                return;
              }
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                setRevealed(true);
                return;
              }
              e.stopPropagation();
            }}
            placeholder="Gõ nhanh lý do chọn đáp án... (sau đó bấm Xem giải thích chuẩn)"
            className="w-full resize-y rounded-lg border-[1.5px] border-[#3A404D] bg-[#1E2024] px-2.5 py-2 text-xs leading-relaxed text-[#E6EDF3] placeholder-[#9CA3AF] outline-none focus:border-[#7DD1FF] sm:text-sm"
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-[#9CA3AF]">
              <b className="text-slate-300">Esc</b> thoát ô gõ ·{' '}
              <b className="text-slate-300">Ctrl+Enter</b> xem giải thích.
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onCompleteMcq(isRight)}
                className="rounded-lg border border-[#3A404D] bg-[#272B33] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-[#7DD1FF] hover:text-[#7DD1FF]"
              >
                Qua câu ngay →
              </button>
              <button
                type="button"
                onClick={() => setRevealed(true)}
                className="rounded-lg bg-[#7DD1FF] px-3.5 py-1.5 text-xs font-bold text-[#0b0f17] hover:brightness-110"
              >
                Xem giải thích chuẩn
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Step 3: Back-side comparison (Prediction vs Standard Explanation) */}
      {pickedKey !== null && effectiveRevealed && (
        <div className="mt-3 space-y-2.5">
          {writeExpOn && guessText.trim() && (
            <div className="rounded-[10px] border border-[#3A404D] border-l-[3.5px] border-l-[#9CA3AF] bg-[#23272F] px-3 py-2.5">
              <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-[#9CA3AF]">
                Dự đoán giải thích của bạn
              </div>
              <div className="whitespace-pre-wrap text-xs leading-relaxed text-[#E6EDF3] sm:text-[13px]">
                {guessText.trim()}
              </div>
            </div>
          )}

          <div className="rounded-[10px] border border-[#3A404D] border-l-[3.5px] border-l-[#7DD1FF] bg-[#23272F] px-3 py-2.5">
            <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-[#7DD1FF]">
              Giải thích chuẩn
            </div>
            <div className="mb-1 text-xs font-semibold text-[#7DD1FF]">
              {question.explanationTitle}
            </div>
            <div className="whitespace-pre-wrap text-xs leading-relaxed text-[#E6EDF3] sm:text-[13px]">
              {question.explanationBody}
            </div>
            <div className="mt-1.5 text-[10px] text-[#9CA3AF]">
              Nguồn: {question.explanationSource ?? 'Chưa có thông tin trong tài liệu / Chưa đủ dữ liệu xác thực'}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[10.5px] text-[#9CA3AF]">
              Nhấn <b className="text-slate-300">Enter</b> để qua câu tiếp
            </span>
            <button
              type="button"
              onClick={() => onCompleteMcq(isRight)}
              className="rounded-lg bg-[#7DD1FF] px-4 py-2 text-xs font-bold text-[#0b0f17] hover:brightness-110"
            >
              Câu tiếp theo →
            </button>
          </div>
        </div>
      )}

      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className="h-full bg-[#7DD1FF] transition-all duration-200"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
