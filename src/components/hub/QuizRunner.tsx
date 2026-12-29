import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Code2,
  Eye,
  EyeOff,
  RotateCcw,
  Search,
  Shuffle,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import type { QuizDifficulty, QuizOptionKey, QuizQuestion } from '../../types/moduleHub';
import {
  buildQuickTwenty,
  buildShuffledItem,
  scoreOnTenScale,
  shuffleArray,
  type ShuffledQuizItem,
} from '../../utils/examMixer';
import {
  filterQuestionsForRemNote,
  formatRemNoteBlocks,
  wrapRemNoteMarkdownFence,
  type RemNoteFilter,
} from '../../utils/remnoteExport';

const PAGE_SIZE = 20;

interface QuizRunnerProps {
  questions: QuizQuestion[];
  wrongIds: Set<string>;
  retryMode?: boolean;
  highlightQuestionId?: string | null;
  onRecordAnswer: (questionId: string, isCorrect: boolean, removeWhenCorrect: boolean) => void;
  onJumpToSection?: (lessonId: string, sectionId?: string) => void;
  onNotify?: (msg: string) => void;
}

export default function QuizRunner({
  questions,
  wrongIds,
  retryMode = false,
  highlightQuestionId = null,
  onRecordAnswer,
  onJumpToSection,
  onNotify,
}: QuizRunnerProps) {
  const [deck, setDeck] = useState<ShuffledQuizItem[]>(() =>
    questions.map((q) => buildShuffledItem(q, false)),
  );
  const [answers, setAnswers] = useState<Record<string, QuizOptionKey>>({});
  const [page, setPage] = useState(1);
  const [diffFilter, setDiffFilter] = useState<'all' | QuizDifficulty>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unanswered' | 'wrong'>('all');
  const [searchText, setSearchText] = useState('');
  const [showAnswers, setShowAnswers] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);
  const [remnoteFilter, setRemnoteFilter] = useState<RemNoteFilter>('all');
  const [mdModalOpen, setMdModalOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<'raw' | 'fenced' | null>(null);

  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Sync deck when source questions list changes (switching lesson)
  const sourceSig = useMemo(() => questions.map((q) => q.id).join('|'), [questions]);
  useEffect(() => {
    setDeck(questions.map((q) => buildShuffledItem(q, false)));
    setAnswers({});
    setPage(1);
    setSearchText('');
    setDiffFilter('all');
    setStatusFilter('all');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceSig]);

  // Scroll to highlighted question from global search
  useEffect(() => {
    if (!highlightQuestionId) return;
    const idx = deck.findIndex((it) => it.question.id === highlightQuestionId);
    if (idx >= 0) {
      setPage(Math.floor(idx / PAGE_SIZE) + 1);
      const id = window.setTimeout(() => {
        cardRefs.current[highlightQuestionId]?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }, 80);
      return () => window.clearTimeout(id);
    }
  }, [highlightQuestionId, deck]);

  const filteredDeck = useMemo(() => {
    const qLow = searchText.trim().toLowerCase();
    return deck.filter((item) => {
      const q = item.question;
      if (diffFilter !== 'all' && q.difficulty !== diffFilter) return false;
      const picked = answers[q.id];
      if (statusFilter === 'unanswered' && picked) return false;
      if (statusFilter === 'wrong' && (!picked || picked === item.correctDisplayKey)) return false;
      if (
        qLow &&
        !q.question.toLowerCase().includes(qLow) &&
        !q.explanation.toLowerCase().includes(qLow)
      ) {
        return false;
      }
      return true;
    });
  }, [deck, diffFilter, statusFilter, searchText, answers]);

  const totalPages = Math.max(1, Math.ceil(filteredDeck.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredDeck.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const answeredStats = useMemo(() => {
    let correct = 0;
    let done = 0;
    for (const item of deck) {
      const picked = answers[item.question.id];
      if (!picked) continue;
      done++;
      if (picked === item.correctDisplayKey) correct++;
    }
    return { correct, done, total: deck.length, score10: scoreOnTenScale(correct, deck.length) };
  }, [deck, answers]);

  const remnoteTargets = useMemo(
    () => filterQuestionsForRemNote(questions, remnoteFilter, wrongIds),
    [questions, remnoteFilter, wrongIds],
  );
  const remnoteRaw = useMemo(() => formatRemNoteBlocks(remnoteTargets), [remnoteTargets]);
  const remnoteFenced = useMemo(() => wrapRemNoteMarkdownFence(remnoteRaw), [remnoteRaw]);

  const handleCopyRemNote = async (kind: 'raw' | 'fenced') => {
    if (remnoteTargets.length === 0) {
      onNotify?.('Không có câu hỏi nào trong bộ lọc RemNote hiện tại.');
      return;
    }
    const text = kind === 'raw' ? remnoteRaw : remnoteFenced;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedId(kind);
    window.setTimeout(() => setCopiedId(null), 2000);
    onNotify?.(
      kind === 'raw'
        ? `Đã copy ${remnoteTargets.length} câu chuẩn RemNote (>>A))!`
        : `Đã copy khối Markdown (${remnoteTargets.length} câu)!`,
    );
  };

  const handleShuffle = () => {
    setDeck((prev) => shuffleArray(prev).map((it) => buildShuffledItem(it.question, true)));
    setAnswers({});
    setPage(1);
    onNotify?.('Đã trộn thứ tự câu hỏi và đáp án A/B/C/D (an toàn Zero-Hint).');
  };

  const handleQuickTwenty = () => {
    const picked = buildQuickTwenty(questions);
    setDeck(picked.map((q) => buildShuffledItem(q, true)));
    setAnswers({});
    setPage(1);
    onNotify?.(`Đã tạo đề nhanh ${picked.length} câu (ưu tiên Trung bình → Dễ).`);
  };

  const handleReset = () => {
    setDeck(questions.map((q) => buildShuffledItem(q, false)));
    setAnswers({});
    setPage(1);
    setDiffFilter('all');
    setStatusFilter('all');
    setSearchText('');
  };

  const handleSelectOption = (item: ShuffledQuizItem, displayKey: QuizOptionKey) => {
    const qid = item.question.id;
    if (answers[qid]) return; // Anti-edit lock
    const isCorrect = displayKey === item.correctDisplayKey;
    setAnswers((prev) => ({ ...prev, [qid]: displayKey }));
    onRecordAnswer(qid, isCorrect, retryMode);

    if (autoScroll) {
      const curIdx = pageItems.findIndex((x) => x.question.id === qid);
      const nextItem = pageItems[curIdx + 1];
      if (nextItem) {
        window.setTimeout(() => {
          cardRefs.current[nextItem.question.id]?.scrollIntoView({
            behavior: 'smooth',
            block: 'nearest',
          });
        }, 260);
      }
    }
  };

  if (questions.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-[#111827] p-10 text-center text-sm text-slate-400">
        {retryMode
          ? 'Tuyệt vời! Bạn hiện không còn câu sai nào trong danh sách này.'
          : 'Chưa có câu hỏi trắc nghiệm nào.'}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Control Toolbar */}
      <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#111827] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 font-mono font-bold text-[#7DD1FF]">
              Điểm: {answeredStats.score10.toFixed(2)} / 10 ({answeredStats.correct}/
              {answeredStats.total})
            </span>
            <span className="rounded-lg border border-slate-700 bg-[#1E2024] px-2.5 py-1 text-slate-300">
              Đã làm: {answeredStats.done}/{answeredStats.total}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleShuffle}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#1E2024] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-[#7DD1FF] hover:text-[#7DD1FF]"
            >
              <Shuffle className="h-3.5 w-3.5" />
              Trộn câu &amp; đáp án
            </button>
            <button
              type="button"
              onClick={handleQuickTwenty}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#1E2024] px-2.5 py-1.5 text-xs font-medium text-amber-200 hover:border-amber-400"
            >
              <Zap className="h-3.5 w-3.5" />
              Đề nhanh (Ưu tiên TB)
            </button>
            <button
              type="button"
              onClick={() => setShowAnswers((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                showAnswers
                  ? 'border-emerald-400/70 bg-emerald-500/15 text-emerald-200'
                  : 'border-slate-700 bg-[#1E2024] text-slate-200 hover:border-slate-500'
              }`}
            >
              {showAnswers ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              Hiện đáp án
            </button>
            <button
              type="button"
              onClick={() => setAutoScroll((v) => !v)}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                autoScroll
                  ? 'border-sky-400/60 bg-sky-500/15 text-sky-200'
                  : 'border-slate-700 bg-[#1E2024] text-slate-400'
              }`}
            >
              Tự cuộn: {autoScroll ? 'Bật' : 'Tắt'}
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#1E2024] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:border-slate-500"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Làm lại
            </button>
          </div>
        </div>

        {/* Filters + Search */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
            <input
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm trong danh sách câu hỏi..."
              className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#7DD1FF] focus:outline-none"
            />
          </div>

          <select
            value={diffFilter}
            onChange={(e) => {
              setDiffFilter(e.target.value as 'all' | QuizDifficulty);
              setPage(1);
            }}
            className="rounded-lg border border-slate-700 bg-[#0b0f17] px-2.5 py-1.5 text-xs text-slate-200 focus:border-[#7DD1FF] focus:outline-none"
            aria-label="Lọc độ khó"
          >
            <option value="all">Mức độ: Tất cả</option>
            <option value="easy">Dễ</option>
            <option value="medium">Trung bình</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'all' | 'unanswered' | 'wrong');
              setPage(1);
            }}
            className="rounded-lg border border-slate-700 bg-[#0b0f17] px-2.5 py-1.5 text-xs text-slate-200 focus:border-[#7DD1FF] focus:outline-none"
            aria-label="Lọc trạng thái"
          >
            <option value="all">Trạng thái: Tất cả</option>
            <option value="unanswered">Chưa làm</option>
            <option value="wrong">Đã làm sai</option>
          </select>
        </div>

        {/* RemNote Zero-Hint Export Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2.5">
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
            <span className="font-semibold text-purple-300">Xuất RemNote (Zero-Hint):</span>
            <select
              value={remnoteFilter}
              onChange={(e) => setRemnoteFilter(e.target.value as RemNoteFilter)}
              className="rounded-md border border-slate-700 bg-[#0b0f17] px-2 py-1 text-[11px] text-slate-200 focus:border-purple-400 focus:outline-none"
              aria-label="Bộ lọc xuất RemNote"
            >
              <option value="all">Tất cả ({questions.length})</option>
              <option value="easy">
                Chỉ Dễ ({questions.filter((q) => q.difficulty === 'easy').length})
              </option>
              <option value="medium">
                Chỉ Trung bình ({questions.filter((q) => q.difficulty === 'medium').length})
              </option>
              <option value="wrong">
                Chỉ câu sai ({questions.filter((q) => wrongIds.has(q.id)).length})
              </option>
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleCopyRemNote('raw')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-purple-500/50 bg-purple-500/15 px-3 py-1.5 text-xs font-semibold text-purple-200 transition hover:border-purple-400 hover:bg-purple-500/25"
            >
              {copiedId === 'raw' ? (
                <Check className="h-3.5 w-3.5 text-emerald-300" />
              ) : (
                <ClipboardCopy className="h-3.5 w-3.5" />
              )}
              Copy RemNote ({remnoteTargets.length})
            </button>
            <button
              type="button"
              onClick={() => setMdModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#1E2024] px-2.5 py-1.5 text-xs text-slate-300 hover:border-purple-400 hover:text-purple-200"
            >
              <Code2 className="h-3.5 w-3.5" />
              Xem mã Markdown
            </button>
          </div>
        </div>
      </div>

      {/* Question Cards — ZERO hints, difficulty badges, tags, or quotes before locked answer */}
      <div className="space-y-3">
        {pageItems.map((item, idxOnPage) => {
          const q = item.question;
          const globalNum = (safePage - 1) * PAGE_SIZE + idxOnPage + 1;
          const picked = answers[q.id];
          const isLocked = Boolean(picked);
          const reveal = isLocked || showAnswers;

          return (
            <div
              key={q.id}
              ref={(el) => {
                cardRefs.current[q.id] = el;
              }}
              className={`rounded-2xl border bg-[#111827] p-4 transition ${
                highlightQuestionId === q.id
                  ? 'border-[#7DD1FF] ring-1 ring-[#7DD1FF]/50'
                  : 'border-slate-800'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 shrink-0 rounded-md bg-[#1E2024] px-2 py-0.5 font-mono text-[11px] font-bold text-[#7DD1FF]">
                  {globalNum}
                </span>
                <p className="text-sm font-semibold leading-relaxed text-slate-100">
                  {q.question}
                </p>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {item.displayOptions.map((opt) => {
                  const isChosen = picked === opt.displayKey;
                  const isRightOpt = opt.displayKey === item.correctDisplayKey;

                  let cls =
                    'border-slate-700/90 bg-[#1E2024] text-slate-200 hover:border-[#7DD1FF] hover:bg-slate-800';
                  if (reveal) {
                    if (isRightOpt) {
                      cls = 'border-emerald-500 bg-emerald-500/15 text-emerald-100';
                    } else if (isChosen && !isRightOpt) {
                      cls = 'border-rose-500 bg-rose-500/15 text-rose-100';
                    } else {
                      cls = 'border-slate-800 bg-[#0b0f17]/70 text-slate-400';
                    }
                  }

                  return (
                    <button
                      key={opt.displayKey}
                      type="button"
                      disabled={isLocked}
                      onClick={() => handleSelectOption(item, opt.displayKey)}
                      className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs transition disabled:cursor-default ${cls}`}
                    >
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-950/60 font-mono text-[11px] font-bold">
                        {opt.displayKey}
                      </span>
                      <span className="flex-1 leading-relaxed">{opt.text}</span>
                      {reveal && isRightOpt && (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                      )}
                      {reveal && isChosen && !isRightOpt && (
                        <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                      )}
                    </button>
                  );
                })}
              </div>

              {reveal && (
                <div className="mt-3 space-y-2 rounded-xl border border-slate-700/80 bg-[#0b0f17]/90 p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`font-bold ${
                        !picked
                          ? 'text-sky-300'
                          : picked === item.correctDisplayKey
                            ? 'text-emerald-300'
                            : 'text-rose-300'
                      }`}
                    >
                      {!picked
                        ? `Đáp án đúng: ${item.correctDisplayKey}`
                        : picked === item.correctDisplayKey
                          ? `✓ Chính xác! Đáp án ${item.correctDisplayKey}.`
                          : `✕ Chưa đúng. Đáp án đúng là ${item.correctDisplayKey}.`}
                    </span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                      Mức: {q.difficulty === 'easy' ? 'Dễ' : 'Trung bình'}
                    </span>
                  </div>
                  <p className="leading-relaxed text-slate-200">{q.explanation}</p>
                  <div className="rounded-lg border border-slate-800 bg-[#111827] px-2.5 py-2 text-[11px] text-slate-300">
                    <p className="font-semibold text-[#7DD1FF]">
                      Nguồn: {q.sourceFile} · Trang {q.sourcePage}
                    </p>
                    <p className="mt-0.5 italic text-slate-400">&ldquo;{q.sourceQuote}&rdquo;</p>
                    {onJumpToSection && (
                      <button
                        type="button"
                        onClick={() => onJumpToSection(q.lessonId, q.targetSectionId)}
                        className="mt-1.5 inline-flex items-center gap-1 font-semibold text-sky-300 hover:underline"
                      >
                        <BookOpen className="h-3 w-3" />
                        Xem bài giảng gốc →
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-2 text-xs">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded-lg border border-slate-700 bg-[#111827] px-3 py-1.5 text-slate-200 disabled:opacity-40"
          >
            ← Trang trước
          </button>
          <span className="font-mono text-slate-400">
            {safePage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="rounded-lg border border-slate-700 bg-[#111827] px-3 py-1.5 text-slate-200 disabled:opacity-40"
          >
            Trang sau →
          </button>
        </div>
      )}

      {/* Markdown Code Preview Modal (single ```markdown fence per remnote-flashcards) */}
      {mdModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
          onClick={() => setMdModalOpen(false)}
        >
          <div
            className="flex max-h-[82vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-[#111827] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
              <div>
                <h3 className="text-sm font-bold text-slate-100">
                  Mã RemNote Flashcards ({remnoteTargets.length} câu)
                </h3>
                <p className="text-[11px] text-slate-400">
                  Đáp án đúng luôn ở dòng con đầu tiên · Thụt đúng 2 dấu cách · Không trích dẫn /
                  đánh số.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMdModalOpen(false)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              <pre className="whitespace-pre-wrap rounded-xl border border-slate-800 bg-[#0b0f17] p-3.5 font-mono text-[11px] leading-relaxed text-slate-200">
                {remnoteFenced}
              </pre>
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-800 px-4 py-3">
              <button
                type="button"
                onClick={() => handleCopyRemNote('raw')}
                className="rounded-lg border border-purple-400/60 bg-purple-500/20 px-3 py-1.5 text-xs font-semibold text-purple-100 hover:bg-purple-500/30"
              >
                Copy nội dung dán thẳng vào RemNote
              </button>
              <button
                type="button"
                onClick={() => handleCopyRemNote('fenced')}
                className="rounded-lg border border-slate-700 bg-[#1E2024] px-3 py-1.5 text-xs text-slate-200 hover:border-[#7DD1FF]"
              >
                {copiedId === 'fenced' ? 'Đã copy ```markdown!' : 'Copy cả khối ```markdown'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
