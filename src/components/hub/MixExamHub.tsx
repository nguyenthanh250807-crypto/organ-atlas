import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  History,
  Play,
  RotateCcw,
  ShieldAlert,
  Shuffle,
  Trophy,
  X,
} from 'lucide-react';
import type {
  ExamAttempt,
  FolderMeta,
  LessonDoc,
  QuizOptionKey,
  QuizQuestion,
} from '../../types/moduleHub';
import {
  buildMixedExam,
  gradeFromTenScore,
  rankWeakLessons,
  scoreOnTenScale,
  type ShuffledQuizItem,
} from '../../utils/examMixer';

type MixTab = 'builder' | 'leak' | 'history';

interface MixExamHubProps {
  moduleId: string;
  moduleTitle: string;
  folders: FolderMeta[];
  lessons: LessonDoc[];
  allQuestions: QuizQuestion[];
  attempts: ExamAttempt[];
  onSaveAttempt: (attempt: ExamAttempt) => void;
  onNotify: (msg: string) => void;
}

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export default function MixExamHub({
  moduleId,
  moduleTitle,
  folders,
  lessons,
  allQuestions,
  attempts,
  onSaveAttempt,
  onNotify,
}: MixExamHubProps) {
  const [tab, setTab] = useState<MixTab>('builder');
  const [selectedLessonIds, setSelectedLessonIds] = useState<string[]>(() =>
    lessons.map((l) => l.id),
  );
  const [targetCount, setTargetCount] = useState<30 | 60>(30);
  const [timerEnabled, setTimerEnabled] = useState(true);

  // Active exam state
  const [activeExam, setActiveExam] = useState<ShuffledQuizItem[] | null>(null);
  const [examTitle, setExamTitle] = useState('');
  const [examMode, setExamMode] = useState<'mix30' | 'mix60'>('mix30');
  const [answers, setAnswers] = useState<Record<string, QuizOptionKey>>({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [remainingSec, setRemainingSec] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [resultAttempt, setResultAttempt] = useState<ExamAttempt | null>(null);

  useEffect(() => {
    if (selectedLessonIds.length === 0 && lessons.length > 0) {
      setSelectedLessonIds(lessons.map((l) => l.id));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lessons.length]);

  useEffect(() => {
    if (!activeExam || resultAttempt) return;
    const t = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
      if (timerEnabled) {
        setRemainingSec((prev) => Math.max(0, prev - 1));
      }
    }, 1000);
    return () => window.clearInterval(t);
  }, [activeExam, resultAttempt, timerEnabled]);

  const weakLessons = useMemo(() => rankWeakLessons(attempts, lessons), [attempts, lessons]);

  const toggleLesson = (id: string) => {
    setSelectedLessonIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const toggleFolder = (folder: FolderMeta) => {
    const allSelected = folder.lessonIds.every((id) => selectedLessonIds.includes(id));
    setSelectedLessonIds((prev) => {
      const set = new Set(prev);
      for (const id of folder.lessonIds) {
        if (allSelected) set.delete(id);
        else set.add(id);
      }
      return Array.from(set);
    });
  };

  const startExam = (lessonIds: string[], count: 30 | 60, label: string) => {
    if (lessonIds.length === 0) {
      onNotify('Hãy chọn ít nhất 1 bài học để trộn đề.');
      return;
    }
    const items = buildMixedExam(allQuestions, lessonIds, count);
    if (items.length === 0) {
      onNotify('Không có câu hỏi nào trong các bài đã chọn.');
      return;
    }
    setActiveExam(items);
    setExamTitle(label);
    setExamMode(count === 60 ? 'mix60' : 'mix30');
    setAnswers({});
    setCurrentIdx(0);
    setElapsedSec(0);
    setRemainingSec(count === 60 ? 50 * 60 : 25 * 60);
    setResultAttempt(null);
    setConfirmOpen(false);
  };

  const submitExam = () => {
    if (!activeExam) return;
    let correct = 0;
    const missedIds: string[] = [];
    const perLessonStats: Record<string, { correct: number; total: number }> = {};

    for (const item of activeExam) {
      const q = item.question;
      const st = perLessonStats[q.lessonId] ?? { correct: 0, total: 0 };
      st.total++;
      const picked = answers[q.id];
      if (picked === item.correctDisplayKey) {
        correct++;
        st.correct++;
      } else {
        missedIds.push(q.id);
      }
      perLessonStats[q.lessonId] = st;
    }

    const total = activeExam.length;
    const score10 = scoreOnTenScale(correct, total);
    const attempt: ExamAttempt = {
      id: `att_${Date.now()}`,
      timestamp: new Date().toISOString(),
      mode: examMode,
      title: examTitle,
      lessonIds: Array.from(new Set(activeExam.map((it) => it.question.lessonId))),
      correct,
      total,
      score10,
      grade: gradeFromTenScore(score10),
      timeSec: elapsedSec,
      missedQuestionIds: missedIds,
      perLessonStats,
    };

    onSaveAttempt(attempt);
    setConfirmOpen(false);
    setResultAttempt(attempt);
    onNotify(`Đã nộp bài! Điểm: ${score10.toFixed(2)}/10 (${attempt.grade}).`);
  };

  // Auto-submit if countdown reaches 0 while running
  useEffect(() => {
    if (activeExam && !resultAttempt && timerEnabled && remainingSec === 0 && elapsedSec > 0) {
      submitExam();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remainingSec]);

  if (activeExam && !resultAttempt) {
    const cur = activeExam[currentIdx];
    const doneCount = Object.keys(answers).length;
    const pct = Math.round((doneCount / activeExam.length) * 100);

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-[#111827] px-4 py-3">
          <div>
            <h2 className="text-sm font-bold text-slate-100">{examTitle}</h2>
            <p className="text-[11px] text-slate-400">
              Đã chọn {doneCount}/{activeExam.length} câu ({pct}%) · Zero-Hint (chỉ hiện giải thích
              sau khi nộp bài)
            </p>
          </div>
          <div className="flex items-center gap-2">
            {timerEnabled && (
              <span
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-mono text-xs font-bold ${
                  remainingSec <= 120
                    ? 'border-rose-500/60 bg-rose-500/15 text-rose-200'
                    : 'border-slate-700 bg-[#0b0f17] text-[#7DD1FF]'
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                {fmtTime(remainingSec)}
              </span>
            )}
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              className="rounded-lg border border-emerald-500/70 bg-emerald-500/20 px-3 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/30"
            >
              Nộp bài
            </button>
            <button
              type="button"
              onClick={() => setActiveExam(null)}
              className="rounded-lg border border-slate-700 bg-[#1E2024] px-2.5 py-1.5 text-xs text-slate-300 hover:text-rose-200"
            >
              Thoát
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_260px]">
          <div className="rounded-2xl border border-slate-800 bg-[#111827] p-5">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span className="rounded bg-[#1E2024] px-2 py-0.5 font-mono font-bold text-[#7DD1FF]">
                Câu {currentIdx + 1} / {activeExam.length}
              </span>
            </div>
            <p className="mt-3 text-base font-semibold leading-relaxed text-slate-100">
              {cur.question.question}
            </p>
            <div className="mt-4 space-y-2">
              {cur.displayOptions.map((opt) => {
                const selected = answers[cur.question.id] === opt.displayKey;
                return (
                  <button
                    key={opt.displayKey}
                    type="button"
                    onClick={() =>
                      setAnswers((prev) => ({ ...prev, [cur.question.id]: opt.displayKey }))
                    }
                    className={`flex w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left text-sm transition ${
                      selected
                        ? 'border-[#7DD1FF] bg-sky-500/15 text-sky-100'
                        : 'border-slate-700 bg-[#1E2024] text-slate-200 hover:border-slate-500'
                    }`}
                  >
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-950/70 font-mono text-xs font-bold">
                      {opt.displayKey}
                    </span>
                    <span>{opt.text}</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-5 flex items-center justify-between">
              <button
                type="button"
                disabled={currentIdx <= 0}
                onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                className="rounded-lg border border-slate-700 bg-[#1E2024] px-3.5 py-2 text-xs font-semibold text-slate-200 disabled:opacity-40"
              >
                ← Câu trước
              </button>
              <button
                type="button"
                disabled={currentIdx >= activeExam.length - 1}
                onClick={() => setCurrentIdx((i) => Math.min(activeExam.length - 1, i + 1))}
                className="rounded-lg border border-sky-400/60 bg-sky-500/15 px-3.5 py-2 text-xs font-semibold text-[#7DD1FF] disabled:opacity-40"
              >
                Câu tiếp →
              </button>
            </div>
          </div>

          <aside className="rounded-2xl border border-slate-800 bg-[#111827] p-4">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Bảng nhảy câu
            </p>
            <div className="grid grid-cols-6 gap-1.5">
              {activeExam.map((it, i) => {
                const answered = Boolean(answers[it.question.id]);
                const isCur = i === currentIdx;
                return (
                  <button
                    key={it.question.id}
                    type="button"
                    onClick={() => setCurrentIdx(i)}
                    className={`rounded-md py-1.5 font-mono text-[11px] font-bold transition ${
                      isCur
                        ? 'border border-[#7DD1FF] bg-sky-500/25 text-white'
                        : answered
                          ? 'bg-emerald-500/25 text-emerald-200'
                          : 'bg-[#1E2024] text-slate-400 hover:bg-slate-800'
                    }`}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
          </aside>
        </div>

        {confirmOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-[#111827] p-5 shadow-2xl">
              <h3 className="text-sm font-bold text-slate-100">Xác nhận nộp bài?</h3>
              <p className="mt-2 text-xs text-slate-300">
                Bạn đã trả lời <strong>{doneCount}</strong> / <strong>{activeExam.length}</strong>{' '}
                câu. {doneCount < activeExam.length ? 'Các câu bỏ trống sẽ tính là sai.' : ''}
              </p>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmOpen(false)}
                  className="rounded-lg border border-slate-700 bg-[#1E2024] px-3 py-1.5 text-xs text-slate-300"
                >
                  Làm tiếp
                </button>
                <button
                  type="button"
                  onClick={submitExam}
                  className="rounded-lg border border-emerald-500 bg-emerald-500/25 px-3 py-1.5 text-xs font-bold text-emerald-100"
                >
                  Nộp ngay
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <a
          href={`#/hub/${moduleId}`}
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400 hover:text-[#7DD1FF]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Quay lại {moduleTitle}
        </a>
        <div className="flex gap-1.5 rounded-xl border border-slate-800 bg-[#111827] p-1 text-xs">
          {(
            [
              { id: 'builder', label: 'Trộn đề theo bài', icon: <Shuffle className="h-3.5 w-3.5" /> },
              { id: 'leak', label: 'Đề Leak / Tổng hợp', icon: <ShieldAlert className="h-3.5 w-3.5" /> },
              {
                id: 'history',
                label: `Lịch sử (${attempts.length})`,
                icon: <History className="h-3.5 w-3.5" />,
              },
            ] as { id: MixTab; label: string; icon: React.ReactNode }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                tab === t.id
                  ? 'bg-[#1E2024] text-[#7DD1FF] ring-1 ring-sky-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'builder' && (
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#111827] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-slate-100">
                Trộn đề thi thử (30 / 60 câu)
              </h2>
              <p className="text-xs text-slate-400">
                Chọn các bài học muốn ôn → xáo trộn ngẫu nhiên câu &amp; đáp án A/B/C/D → bấm giờ &amp;
                chấm điểm /10 (xếp loại A–F).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="grid grid-cols-2 rounded-lg border border-slate-700 bg-[#0b0f17] p-0.5">
                {([30, 60] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setTargetCount(cnt)}
                    className={`rounded-md px-3 py-1 font-bold ${
                      targetCount === cnt
                        ? 'bg-[#1E2024] text-[#7DD1FF]'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {cnt} câu
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setTimerEnabled((v) => !v)}
                className={`rounded-lg border px-2.5 py-1.5 font-semibold ${
                  timerEnabled
                    ? 'border-sky-400/60 bg-sky-500/15 text-sky-200'
                    : 'border-slate-700 bg-[#0b0f17] text-slate-400'
                }`}
              >
                <Clock className="mr-1 inline h-3.5 w-3.5" />
                {timerEnabled ? `Bấm giờ (${targetCount === 60 ? 50 : 25}p)` : 'Không giới hạn'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setSelectedLessonIds(lessons.map((l) => l.id))}
              className="rounded-lg border border-slate-700 bg-[#1E2024] px-2.5 py-1 text-slate-200 hover:border-[#7DD1FF]"
            >
              Chọn tất cả ({lessons.length})
            </button>
            <button
              type="button"
              onClick={() => setSelectedLessonIds([])}
              className="rounded-lg border border-slate-700 bg-[#1E2024] px-2.5 py-1 text-slate-400 hover:text-slate-200"
            >
              Bỏ chọn tất cả
            </button>
            <span className="text-slate-400">
              Đang chọn: <strong className="text-[#7DD1FF]">{selectedLessonIds.length}</strong> bài (
              {selectedLessonIds.length * 15} câu nguồn)
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {folders.map((folder) => {
              const allOn = folder.lessonIds.every((id) => selectedLessonIds.includes(id));
              return (
                <div
                  key={folder.id}
                  className="rounded-xl border border-slate-800 bg-[#0b0f17]/70 p-3"
                >
                  <label className="flex cursor-pointer items-center gap-2 border-b border-slate-800 pb-2 text-xs font-bold text-slate-100">
                    <input
                      type="checkbox"
                      checked={allOn}
                      onChange={() => toggleFolder(folder)}
                      className="accent-sky-400"
                    />
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: folder.accent }}
                    />
                    {folder.title}
                  </label>
                  <div className="mt-2 space-y-1">
                    {folder.lessonIds.map((lid) => {
                      const l = lessons.find((x) => x.id === lid);
                      if (!l) return null;
                      return (
                        <label
                          key={lid}
                          className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-[11px] text-slate-300 hover:bg-slate-900"
                        >
                          <input
                            type="checkbox"
                            checked={selectedLessonIds.includes(lid)}
                            onChange={() => toggleLesson(lid)}
                            className="accent-sky-400"
                          />
                          <span className="truncate">{l.shortTitle}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() =>
              startExam(
                selectedLessonIds,
                targetCount,
                `Đề trộn ${targetCount} câu (${selectedLessonIds.length} bài)`,
              )
            }
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-sky-400 bg-sky-500/20 py-3 text-sm font-extrabold text-sky-100 transition hover:bg-sky-500/30 sm:w-auto sm:px-8"
          >
            <Play className="h-4 w-4" />
            Bắt đầu làm đề ({targetCount} câu)
          </button>
        </div>
      )}

      {tab === 'leak' && (
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#111827] p-6 text-center">
          <AlertTriangle className="mx-auto h-10 w-10 text-amber-400" />
          <h2 className="text-base font-bold text-slate-100">Đề Leak / Đề tổng hợp cũ</h2>
          <p className="mx-auto max-w-lg text-xs leading-relaxed text-slate-400">
            [Chưa có thông tin trong tài liệu / Chưa có file Đề Leak đính kèm.] Khi bạn gửi bổ sung
            file đề ôn tập/đề Leak sau này, mình sẽ gắn trực tiếp vào tab này kèm trích dẫn gốc.
            Hiện tại bạn có thể thi thử toàn bộ 7 phân môn ngay bên dưới:
          </p>
          <button
            type="button"
            onClick={() =>
              startExam(
                lessons.map((l) => l.id),
                60,
                'Đề thi thử tổng hợp 7 phân môn (60 câu)',
              )
            }
            className="inline-flex items-center gap-2 rounded-xl border border-amber-400/70 bg-amber-500/15 px-5 py-2.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
          >
            <Play className="h-3.5 w-3.5" />
            Làm ngay đề tổng hợp 60 câu (18 bài PDF)
          </button>
        </div>
      )}

      {tab === 'history' && (
        <div className="space-y-4">
          {weakLessons.length > 0 && (
            <div className="rounded-2xl border border-rose-500/30 bg-[#111827] p-4">
              <p className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-rose-300">
                <Trophy className="h-3.5 w-3.5" />
                Xếp hạng bài yếu cần ưu tiên ôn lại
              </p>
              <div className="space-y-2">
                {weakLessons.slice(0, 6).map((row) => (
                  <div
                    key={row.lessonId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0b0f17] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-100">{row.title}</p>
                      <p className="text-[10px] text-slate-400">
                        Đúng {row.correct}/{row.total} ({row.accuracy}%) · TB {row.score10.toFixed(1)}/10
                      </p>
                    </div>
                    <a
                      href={`#/lesson/${moduleId}/${row.lessonId}?tab=quiz`}
                      className="rounded-lg border border-sky-400/50 bg-sky-500/15 px-2.5 py-1 text-[11px] font-semibold text-[#7DD1FF] hover:bg-sky-500/25"
                    >
                      Ôn lại bài này →
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-slate-800 bg-[#111827] p-4">
            <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-400">
              Lịch sử làm đề ({attempts.length})
            </p>
            {attempts.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                Chưa có lượt thi thử nào. Hãy thử làm một đề trộn 30 câu!
              </p>
            ) : (
              <div className="space-y-2">
                {attempts.map((att) => (
                  <div
                    key={att.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0b0f17] px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-100">{att.title}</p>
                      <p className="text-[10px] text-slate-400">
                        {new Date(att.timestamp).toLocaleString('vi-VN')} · {fmtTime(att.timeSec)} ·
                        Đúng {att.correct}/{att.total}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-[#1E2024] px-2 py-1 font-mono font-bold text-[#7DD1FF]">
                        {att.score10.toFixed(2)}/10
                      </span>
                      <span
                        className={`rounded-md px-2 py-1 font-mono font-extrabold ${
                          att.grade === 'A'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : att.grade === 'B'
                              ? 'bg-sky-500/20 text-sky-300'
                              : att.grade === 'C'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {att.grade}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Result Circular /10 Score Modal */}
      {resultAttempt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#111827] p-6 text-center shadow-2xl">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setResultAttempt(null);
                  setActiveExam(null);
                  setTab('history');
                }}
                className="rounded p-1 text-slate-400 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ScoreRing score10={resultAttempt.score10} grade={resultAttempt.grade} />
            <h3 className="mt-3 text-base font-extrabold text-slate-100">
              Hoàn thành {resultAttempt.title}
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Đúng <strong className="text-emerald-300">{resultAttempt.correct}</strong> /{' '}
              {resultAttempt.total} câu · Thời gian {fmtTime(resultAttempt.timeSec)} ·{' '}
              <span className="text-rose-300">
                Sai {resultAttempt.missedQuestionIds.length} câu (đã thêm vào Câu sai)
              </span>
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {resultAttempt.missedQuestionIds.length > 0 && (
                <a
                  href={`#/retry/${moduleId}`}
                  onClick={() => {
                    setResultAttempt(null);
                    setActiveExam(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/60 bg-rose-500/15 px-4 py-2 text-xs font-bold text-rose-200 hover:bg-rose-500/25"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Làm lại câu sai ({resultAttempt.missedQuestionIds.length})
                </a>
              )}
              <button
                type="button"
                onClick={() => {
                  setResultAttempt(null);
                  setActiveExam(null);
                  setTab('history');
                }}
                className="rounded-xl border border-sky-400/60 bg-sky-500/15 px-4 py-2 text-xs font-bold text-[#7DD1FF] hover:bg-sky-500/25"
              >
                Xem lịch sử &amp; bài yếu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ScoreRing({ score10, grade }: { score10: number; grade: string }) {
  const r = 48;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - Math.max(0, Math.min(10, score10)) / 10);
  const strokeColor =
    score10 >= 8.5
      ? '#22C55E'
      : score10 >= 7
        ? '#7DD1FF'
        : score10 >= 5.5
          ? '#FBBF24'
          : '#EF4444';

  return (
    <div className="relative mx-auto flex h-32 w-32 items-center justify-center">
      <svg className="h-32 w-32 -rotate-90" viewBox="0 0 120 120">
        <circle cx="60" cy="60" r={r} fill="none" stroke="#1E2024" strokeWidth="10" />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono text-2xl font-black text-slate-100">
          {score10.toFixed(1)}
        </span>
        <span className="text-[11px] font-bold" style={{ color: strokeColor }}>
          /10 · Loại {grade}
        </span>
      </div>
    </div>
  );
}
