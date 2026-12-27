import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Box,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  FolderOpen,
  HelpCircle,
  RotateCcw,
  Search,
  Shuffle,
} from 'lucide-react';
import type { ExamAttempt, FolderMeta, LessonDoc, ModuleManifest, QuizQuestion } from '../../types/moduleHub';
import { formatRemNoteBlocks } from '../../utils/remnoteExport';
import QuizRunner from './QuizRunner';

type DashTab = 'folders' | 'lessons' | 'exams' | 'retry';

interface HubDashboardProps {
  moduleId: string;
  systemId: string;
  manifest: ModuleManifest;
  folders: FolderMeta[];
  lessons: LessonDoc[];
  questionsByLesson: Record<string, QuizQuestion[]>;
  allQuestions: QuizQuestion[];
  activeFolderId?: string | null;
  studiedSet: Set<string>;
  wrongIds: Set<string>;
  attempts: ExamAttempt[];
  onRecordAnswer: (questionId: string, isCorrect: boolean, removeWhenCorrect: boolean) => void;
  onNotify: (msg: string) => void;
}

export default function HubDashboard({
  moduleId,
  systemId,
  manifest,
  folders,
  lessons,
  questionsByLesson,
  allQuestions,
  activeFolderId = null,
  studiedSet,
  wrongIds,
  attempts,
  onRecordAnswer,
  onNotify,
}: HubDashboardProps) {
  const [tab, setTab] = useState<DashTab>('folders');
  const [filterText, setFilterText] = useState('');

  const avgScore = useMemo(() => {
    if (attempts.length === 0) return '—';
    const avg = attempts.reduce((acc, a) => acc + a.score10, 0) / attempts.length;
    return `${avg.toFixed(1)}/10`;
  }, [attempts]);

  const activeFolder = useMemo(
    () => (activeFolderId ? folders.find((f) => f.id === activeFolderId) : undefined),
    [activeFolderId, folders],
  );

  const visibleLessons = useMemo(() => {
    const base = activeFolder
      ? lessons.filter((l) => l.folderId === activeFolder.id)
      : lessons;
    const q = filterText.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (l) => l.title.toLowerCase().includes(q) || l.sourceFile.toLowerCase().includes(q),
    );
  }, [lessons, activeFolder, filterText]);

  const wrongQuestions = useMemo(
    () => allQuestions.filter((q) => wrongIds.has(q.id)),
    [allQuestions, wrongIds],
  );

  const copyLessonRemNote = async (lessonId: string, title: string) => {
    const qs = questionsByLesson[lessonId] ?? [];
    if (qs.length === 0) return;
    const text = formatRemNoteBlocks(qs);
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
    onNotify(`Đã copy ${qs.length} câu RemNote của "${title}"!`);
  };

  // Folder drill-down view
  if (activeFolder) {
    return (
      <div className="space-y-5">
        <div
          className="rounded-2xl border border-slate-800 bg-[#111827] p-5"
          style={{ borderTopWidth: '3px', borderTopColor: activeFolder.accent }}
        >
          <a
            href={`#/hub/${moduleId}`}
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400 hover:text-[#7DD1FF]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Tất cả phân môn
          </a>
          <h1 className="mt-2 text-xl font-extrabold text-slate-100">{activeFolder.title}</h1>
          <p className="mt-1 text-xs text-slate-400">{activeFolder.description}</p>
        </div>

        {visibleLessons.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-700 bg-[#111827] p-10 text-center text-xs text-slate-400">
            <p className="font-bold text-slate-200">Phân môn này đang chờ bổ sung PDF bài giảng</p>
            <p className="mt-1">
              Khi bạn gửi thêm tài liệu PDF cho phân môn <strong>{activeFolder.title}</strong>,
              hệ thống sẽ trích nguyên văn tóm tắt &amp; tạo bộ câu hỏi chuẩn RemNote Zero-Hint.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {visibleLessons.map((lesson) => {
              const qs = questionsByLesson[lesson.id] ?? [];
              const studied = studiedSet.has(lesson.id);
              const easyC = qs.filter((q) => q.difficulty === 'easy').length;
              const medC = qs.filter((q) => q.difficulty === 'medium').length;
              return (
                <LessonCard
                  key={lesson.id}
                  moduleId={moduleId}
                  systemId={systemId}
                  lesson={lesson}
                  easyCount={easyC}
                  medCount={medC}
                  isStudied={studied}
                  accent={activeFolder.accent}
                  onCopyRemNote={() => copyLessonRemNote(lesson.id, lesson.shortTitle)}
                />
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Dark Hero Banner */}
      <div className="rounded-2xl border border-slate-800 bg-gradient-to-br from-[#111827] via-[#0f172a] to-[#0b1322] p-5 shadow-xl sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#7DD1FF]">
              {manifest.institution}
            </span>
            <h1 className="mt-2 text-2xl font-black tracking-tight text-slate-100 sm:text-3xl">
              {manifest.title}
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-300 sm:text-sm">
              {manifest.subtitle}. {manifest.difficultyPolicy.removedNote}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(moduleId === 'tieu-hoa' || moduleId === 'tim-mach') && (
              <a
                href={`#/embryology/${moduleId}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-200 transition hover:border-amber-300 hover:bg-amber-500/25"
              >
                <Clock className="h-4 w-4" />
                Timeline Phôi thai →
              </a>
            )}
            <a
              href={`#/atlas?system=${systemId}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/50 bg-sky-500/15 px-3.5 py-2 text-xs font-bold text-[#7DD1FF] transition hover:border-[#7DD1FF] hover:bg-sky-500/25"
            >
              <Box className="h-4 w-4" />
              Mở 3D Organ Atlas →
            </a>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <KpiCard
            label="Bài học"
            value={`${lessons.length}`}
            sub={`${folders.filter((f) => f.lessonIds.length > 0).length}/7 phân môn đã nạp`}
          />
          <KpiCard
            label="Câu trắc nghiệm"
            value={`${allQuestions.length}`}
            sub="Chuẩn Zero-Hint (0 hard)"
          />
          <KpiCard
            label="Đã học xong"
            value={`${studiedSet.size}/${lessons.length}`}
            sub="Lưu trên thiết bị"
          />
          <KpiCard label="Điểm TB đề trộn" value={avgScore} sub={`${attempts.length} lượt thi`} />
        </div>
      </div>

      {/* Filter + 4 Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-800 bg-[#111827] p-1 text-xs">
          {(
            [
              { id: 'folders', label: `Thư mục con (${folders.length + 1})` },
              { id: 'lessons', label: `Tất cả bài học (${lessons.length})` },
              { id: 'exams', label: 'Đề ôn tập' },
              { id: 'retry', label: `Làm lại quiz sai (${wrongQuestions.length})` },
            ] as { id: DashTab; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                tab === t.id
                  ? 'bg-[#1E2024] text-[#7DD1FF] ring-1 ring-sky-500/40'
                  : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative min-w-[210px]">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
          <input
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Lọc nhanh bài học..."
            className="w-full rounded-xl border border-slate-800 bg-[#111827] py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#7DD1FF] focus:outline-none"
          />
        </div>
      </div>

      {/* Tab: Folders (7 + Mix Exam) */}
      {tab === 'folders' && (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {folders.map((folder) => {
            const fLessons = lessons.filter((l) => l.folderId === folder.id);
            const studiedCount = fLessons.filter((l) => studiedSet.has(l.id)).length;
            const qCount = fLessons.reduce(
              (acc, l) => acc + (questionsByLesson[l.id]?.length ?? 0),
              0,
            );
            const pct = fLessons.length > 0 ? Math.round((studiedCount / fLessons.length) * 100) : 0;
            return (
              <a
                key={folder.id}
                href={`#/folder/${moduleId}/${folder.id}`}
                className="group flex flex-col justify-between rounded-2xl border border-slate-800 bg-[#111827] p-4 transition hover:border-slate-600 hover:bg-[#161f31]"
                style={{ borderTopWidth: '3px', borderTopColor: folder.accent }}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <FolderOpen className="h-5 w-5" style={{ color: folder.accent }} />
                    {fLessons.length === 0 ? (
                      <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                        Chờ bổ sung PDF
                      </span>
                    ) : (
                      <span className="rounded bg-[#1E2024] px-2 py-0.5 font-mono text-[10px] text-slate-300">
                        {fLessons.length} bài · {qCount} câu
                      </span>
                    )}
                  </div>
                  <h3 className="mt-3 text-sm font-bold text-slate-100 group-hover:text-[#7DD1FF]">
                    {folder.title}
                  </h3>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                    {folder.description}
                  </p>
                </div>
                <div className="mt-4">
                  <div className="mb-1 flex justify-between text-[10px] text-slate-400">
                    <span>Đã học {studiedCount}/{fLessons.length}</span>
                    <span>{pct}%</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[#1E2024]">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: folder.accent }}
                    />
                  </div>
                </div>
              </a>
            );
          })}

          {/* 8th highlighted card: Trộn đề thi thử */}
          <a
            href={`#/mix-exam/${moduleId}`}
            className="group flex flex-col justify-between rounded-2xl border border-sky-500/50 bg-gradient-to-br from-sky-950/60 via-[#111827] to-[#1E2024] p-4 transition hover:border-[#7DD1FF]"
          >
            <div>
              <div className="flex items-center justify-between">
                <Shuffle className="h-5 w-5 text-[#7DD1FF]" />
                <span className="rounded bg-sky-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-[#7DD1FF]">
                  30 / 60 câu
                </span>
              </div>
              <h3 className="mt-3 text-sm font-extrabold text-sky-100">Trộn đề thi thử</h3>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                Chọn nhiều bài học, bấm giờ, bảng nhảy câu, chấm điểm /10 (A–F) và xếp hạng bài yếu.
              </p>
            </div>
            <span className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-[#7DD1FF] group-hover:translate-x-0.5 transition">
              Mở phòng thi thử →
            </span>
          </a>
        </div>
      )}

      {/* Tab: All 18 lessons */}
      {tab === 'lessons' && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {visibleLessons.map((lesson) => {
            const folder = folders.find((f) => f.id === lesson.folderId);
            const qs = questionsByLesson[lesson.id] ?? [];
            return (
              <LessonCard
                key={lesson.id}
                moduleId={moduleId}
                systemId={systemId}
                lesson={lesson}
                folderTitle={folder?.title}
                easyCount={qs.filter((q) => q.difficulty === 'easy').length}
                medCount={qs.filter((q) => q.difficulty === 'medium').length}
                isStudied={studiedSet.has(lesson.id)}
                accent={folder?.accent ?? '#7DD1FF'}
                onCopyRemNote={() => copyLessonRemNote(lesson.id, lesson.shortTitle)}
              />
            );
          })}
        </div>
      )}

      {/* Tab: Exams */}
      {tab === 'exams' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-sky-500/40 bg-[#111827] p-5">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-100">
              <Shuffle className="h-4 w-4 text-[#7DD1FF]" />
              Trộn đề theo bài (30 / 60 câu)
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              Bốc đều từ {allQuestions.length} câu hỏi chuẩn RemNote Zero-Hint của 18 PDF gốc, tự
              động trộn thứ tự đáp án A/B/C/D và lưu lịch sử bài yếu.
            </p>
            <a
              href={`#/mix-exam/${moduleId}`}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-sky-400 bg-sky-500/20 px-4 py-2 text-xs font-bold text-sky-100 hover:bg-sky-500/30"
            >
              Vào trộn đề thi thử →
            </a>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-[#111827] p-5">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-100">
              <RotateCcw className="h-4 w-4 text-amber-300" />
              Đề Leak / Đề tổng hợp
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              [Chưa có thông tin trong tài liệu / Chưa có file Đề Leak đính kèm.] Giao diện đã sẵn
              sàng để gắn đề thi thật khi bạn gửi thêm sau.
            </p>
            <a
              href={`#/mix-exam/${moduleId}`}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#1E2024] px-4 py-2 text-xs font-semibold text-slate-200 hover:border-amber-400"
            >
              Xem khung Đề Leak →
            </a>
          </div>
        </div>
      )}

      {/* Tab: Retry wrong globally */}
      {tab === 'retry' && (
        <QuizRunner
          questions={wrongQuestions}
          wrongIds={wrongIds}
          retryMode
          onRecordAnswer={onRecordAnswer}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}

function KpiCard({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-[#0b0f17]/80 px-3.5 py-2.5">
      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</p>
      <p className="mt-0.5 font-mono text-xl font-black text-[#7DD1FF]">{value}</p>
      <p className="text-[10px] text-slate-500">{sub}</p>
    </div>
  );
}

function resolveAtlasHref(rawId: string, defaultSys: string): string {
  if (rawId.includes(':')) {
    const [sys, fma] = rawId.split(':');
    return `#/atlas?system=${encodeURIComponent(sys)}&fma=${encodeURIComponent(fma)}`;
  }
  return `#/atlas?system=${encodeURIComponent(defaultSys)}&fma=${encodeURIComponent(rawId)}`;
}

function LessonCard({
  moduleId,
  systemId,
  lesson,
  folderTitle,
  easyCount,
  medCount,
  isStudied,
  accent,
  onCopyRemNote,
}: {
  moduleId: string;
  systemId: string;
  lesson: LessonDoc;
  folderTitle?: string;
  easyCount: number;
  medCount: number;
  isStudied: boolean;
  accent: string;
  onCopyRemNote: () => void;
}) {
  return (
    <div
      className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-[#111827] p-4 transition hover:border-slate-600"
      style={{ borderLeftWidth: '3px', borderLeftColor: accent }}
    >
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
          <span className="font-mono text-slate-400">
            {folderTitle ? `${folderTitle} · ` : ''}
            {lesson.id}
          </span>
          <div className="flex items-center gap-1.5">
            <span className="rounded bg-[#1E2024] px-1.5 py-0.5 text-slate-300">
              {easyCount} Dễ · {medCount} TB
            </span>
            {isStudied && (
              <span className="inline-flex items-center gap-1 rounded bg-emerald-500/20 px-1.5 py-0.5 font-bold text-emerald-300">
                <CheckCircle2 className="h-3 w-3" />
                Đã học
              </span>
            )}
          </div>
        </div>
        <h3 className="mt-2 text-sm font-bold text-slate-100">{lesson.title}</h3>
        <p className="mt-0.5 truncate text-[11px] text-slate-500">{lesson.sourceFile}</p>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <a
          href={`#/lesson/${moduleId}/${lesson.id}`}
          className="inline-flex items-center gap-1 rounded-lg border border-sky-400/50 bg-sky-500/15 px-2.5 py-1 text-[11px] font-semibold text-[#7DD1FF] hover:bg-sky-500/25"
        >
          <BookOpen className="h-3 w-3" />
          Đọc bài
        </a>
        <a
          href={`#/lesson/${moduleId}/${lesson.id}?tab=quiz`}
          className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/20"
        >
          <HelpCircle className="h-3 w-3" />
          Làm Quiz
        </a>
        <button
          type="button"
          onClick={onCopyRemNote}
          className="inline-flex items-center gap-1 rounded-lg border border-purple-500/40 bg-purple-500/10 px-2.5 py-1 text-[11px] font-semibold text-purple-200 hover:bg-purple-500/20"
        >
          <ClipboardCopy className="h-3 w-3" />
          Copy RemNote
        </button>
        {lesson.linkedFmaIds.length > 0 && (
          <a
            href={resolveAtlasHref(lesson.linkedFmaIds[0], systemId)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#1E2024] px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:border-amber-400"
          >
            <Box className="h-3 w-3" />
            Xem 3D →
          </a>
        )}
      </div>
    </div>
  );
}
