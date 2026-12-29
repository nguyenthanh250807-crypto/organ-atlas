import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Box,
  CheckCircle2,
  Clock,
  Columns2,
  FileText,
  HelpCircle,
  Link2,
  List,
  RotateCcw,
  Upload,
} from 'lucide-react';
import type { OrganItem } from '../../types/anatomy';
import type { FolderMeta, LessonBlock, LessonDoc, QuizQuestion } from '../../types/moduleHub';
import type { Reference3DModel } from '../Reference3DModal';
import QuizRunner from './QuizRunner';

export type LessonTab = 'summary' | 'pdf' | 'split' | 'quiz' | 'retry';

interface LessonReaderProps {
  moduleId: string;
  systemId: string;
  lesson: LessonDoc;
  folder: FolderMeta | undefined;
  questions: QuizQuestion[];
  organsById: Map<string, OrganItem>;
  refModels?: Reference3DModel[];
  initialTab: LessonTab;
  highlightQuestionId?: string | null;
  highlightSectionId?: string | null;
  isStudied: boolean;
  fontScale: number;
  wrongIds: Set<string>;
  customPdfUrl: string;
  onToggleStudied: () => void;
  onChangeFontScale: (next: number) => void;
  onSavePdfUrl: (url: string) => void;
  onOpenRefModel?: (modelId: string) => void;
  onRecordAnswer: (questionId: string, isCorrect: boolean, removeWhenCorrect: boolean) => void;
  onNotify: (msg: string) => void;
}

export default function LessonReader({
  moduleId,
  systemId,
  lesson,
  folder,
  questions,
  organsById,
  refModels = [],
  initialTab,
  highlightQuestionId,
  highlightSectionId,
  isStudied,
  fontScale,
  wrongIds,
  customPdfUrl,
  onToggleStudied,
  onChangeFontScale,
  onSavePdfUrl,
  onOpenRefModel,
  onRecordAnswer,
  onNotify,
}: LessonReaderProps) {
  const [tab, setTab] = useState<LessonTab>(initialTab);
  const [splitRightMode, setSplitRightMode] = useState<'quiz' | 'pdf'>('quiz');
  const [localPdfUrl, setLocalPdfUrl] = useState<string | null>(null);
  const [urlDraft, setUrlDraft] = useState(customPdfUrl);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, lesson.id]);

  useEffect(() => {
    setUrlDraft(customPdfUrl);
  }, [customPdfUrl, lesson.id]);

  useEffect(() => {
    return () => {
      if (localPdfUrl) URL.revokeObjectURL(localPdfUrl);
    };
  }, [localPdfUrl]);

  useEffect(() => {
    if (!highlightSectionId) return;
    setTab('summary');
    const id = window.setTimeout(() => {
      sectionRefs.current[highlightSectionId]?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 80);
    return () => window.clearTimeout(id);
  }, [highlightSectionId, lesson.id]);

  const lessonWrongQuestions = useMemo(
    () => questions.filter((q) => wrongIds.has(q.id)),
    [questions, wrongIds],
  );

  const activePdfSrc = localPdfUrl ?? (customPdfUrl.trim() || lesson.pdfPath);

  const handleSelectLocalPdf = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (localPdfUrl) URL.revokeObjectURL(localPdfUrl);
    setLocalPdfUrl(URL.createObjectURL(file));
    onNotify(`Đã mở PDF cục bộ: ${file.name}`);
  };

  const renderSummaryBody = () => (
    <div className="space-y-4" style={{ fontSize: `${Math.round(fontScale * 100)}%` }}>
      {lesson.objectives.length > 0 && (
        <div className="rounded-2xl border border-sky-500/30 bg-sky-500/10 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#7DD1FF]">
            Mục tiêu bài học
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[0.82em] leading-relaxed text-sky-100/90">
            {lesson.objectives.map((obj, i) => (
              <li key={i}>{obj}</li>
            ))}
          </ul>
        </div>
      )}

      {lesson.sections.map((sec) => (
        <section
          key={sec.id}
          ref={(el) => {
            sectionRefs.current[sec.id] = el;
          }}
          className="scroll-mt-20 rounded-2xl border border-slate-800 bg-[#111827] p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
            <h2 className="text-[1em] font-bold text-slate-100">{sec.heading}</h2>
            <span className="rounded-md bg-[#1E2024] px-2 py-0.5 font-mono text-[10px] text-slate-400">
              tr.{sec.sourcePage}
            </span>
          </div>
          <div className="mt-3 space-y-3">
            {sec.blocks.map((block, bi) => (
              <SummaryBlock key={bi} block={block} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );

  const renderPdfPane = () => (
    <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#111827] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold text-slate-100">Trình xem PDF gốc ({lesson.sourceFile})</p>
          <p className="text-[11px] text-slate-400">
            PDF không commit lên GitHub public để giữ repo gọn nhẹ; bạn có thể mở trực tiếp từ máy
            hoặc gắn link Google Drive cá nhân (lưu cục bộ).
          </p>
        </div>
        <div>
          <input
            ref={pdfInputRef}
            type="file"
            accept="application/pdf"
            className="hidden"
            onChange={handleSelectLocalPdf}
          />
          <button
            type="button"
            onClick={() => pdfInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/50 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-[#7DD1FF] hover:bg-sky-500/25"
          >
            <Upload className="h-3.5 w-3.5" />
            Chọn file PDF trên máy
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Link2 className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
          <input
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            placeholder="Hoặc dán link Google Drive / PDF nhúng (https://...)"
            className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#7DD1FF] focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => {
            onSavePdfUrl(urlDraft);
            onNotify(urlDraft.trim() ? 'Đã lưu link PDF cho bài học.' : 'Đã xóa link PDF.');
          }}
          className="rounded-lg border border-slate-700 bg-[#1E2024] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-[#7DD1FF]"
        >
          Lưu link
        </button>
      </div>

      {activePdfSrc ? (
        <iframe
          title={`PDF ${lesson.title}`}
          src={activePdfSrc}
          className="h-[68vh] w-full rounded-xl border border-slate-800 bg-slate-950"
        />
      ) : (
        <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-dashed border-slate-700 bg-[#0b0f17] p-6 text-center text-xs text-slate-400">
          <FileText className="mb-2 h-8 w-8 text-slate-600" />
          <p className="font-semibold text-slate-300">Chưa gắn file PDF gốc</p>
          <p className="mt-1 max-w-md">
            Bạn có thể dùng ngay tab <strong>Tóm tắt</strong> đã trích nguyên văn bảng biểu từ PDF,
            hoặc chọn file cục bộ phía trên để xem đối chiếu.
          </p>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Lesson Header */}
      <div className="rounded-2xl border border-slate-800 bg-[#111827] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <a
            href={folder ? `#/folder/${moduleId}/${folder.id}` : `#/hub/${moduleId}`}
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400 hover:text-[#7DD1FF]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {folder ? folder.title : moduleId}
          </a>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg border border-slate-700 bg-[#0b0f17] px-1 py-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => onChangeFontScale(fontScale - 0.05)}
                className="rounded px-1.5 py-0.5 text-slate-300 hover:bg-slate-800"
                title="Giảm cỡ chữ"
              >
                A-
              </button>
              <span className="font-mono text-[10px] text-slate-400">
                {Math.round(fontScale * 100)}%
              </span>
              <button
                type="button"
                onClick={() => onChangeFontScale(fontScale + 0.05)}
                className="rounded px-1.5 py-0.5 text-slate-300 hover:bg-slate-800"
                title="Tăng cỡ chữ"
              >
                A+
              </button>
            </div>
            <button
              type="button"
              onClick={onToggleStudied}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                isStudied
                  ? 'border-emerald-500/70 bg-emerald-500/20 text-emerald-200'
                  : 'border-slate-700 bg-[#1E2024] text-slate-200 hover:border-emerald-400'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {isStudied ? 'Đã học xong' : 'Đánh dấu đã học'}
            </button>
          </div>
        </div>

        <h1 className="mt-2.5 text-lg font-extrabold text-slate-100 sm:text-xl">{lesson.title}</h1>
        <p className="mt-1 text-[11px] text-slate-400">
          Nguồn: <span className="font-mono text-slate-300">{lesson.sourceFile}</span> ·{' '}
          {lesson.pageCount} trang · {questions.length} câu trắc nghiệm (Dễ &amp; Trung bình)
        </p>

        {lesson.id === 'pt_b1_tieu_hoa' && (
          <div className="mt-2.5">
            <a
              href="#/embryology/tieu-hoa"
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
            >
              <Clock className="h-3.5 w-3.5" />
              Mở Timeline Phôi thai tương tác (6 buổi · 9 hình) →
            </a>
          </div>
        )}

        {lesson.linkedFmaIds.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Xem 3D:
            </span>
            {lesson.linkedFmaIds.slice(0, 8).map((rawId) => {
              const [explicitSys, fmaId] = rawId.includes(':')
                ? rawId.split(':')
                : [systemId, rawId];
              const organ = organsById.get(fmaId);
              const resolvedSys = organ?.system ?? explicitSys;
              return (
                <a
                  key={rawId}
                  href={`#/atlas?system=${encodeURIComponent(resolvedSys)}&fma=${encodeURIComponent(fmaId)}`}
                  className="inline-flex items-center gap-1 rounded-md border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-[11px] font-semibold text-[#7DD1FF] transition hover:border-[#7DD1FF] hover:bg-sky-500/20"
                >
                  <Box className="h-3 w-3" />
                  {organ?.nameVi ?? organ?.nameEn ?? fmaId} →
                </a>
              );
            })}
          </div>
        )}

        {refModels.length > 0 && onOpenRefModel && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-purple-300">
              3D Chuyên đề:
            </span>
            {refModels.map((rm) => (
              <button
                key={rm.id}
                type="button"
                onClick={() => onOpenRefModel(rm.id)}
                className="inline-flex items-center gap-1 rounded-md border border-purple-500/40 bg-purple-500/10 px-2 py-0.5 text-[11px] font-semibold text-purple-200 transition hover:border-purple-400 hover:bg-purple-500/20"
              >
                <Box className="h-3 w-3" />
                {rm.title}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 5 Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-800 bg-[#111827] p-1.5 text-xs">
        {(
          [
            { id: 'summary', label: 'Tóm tắt', icon: <List className="h-3.5 w-3.5" /> },
            { id: 'pdf', label: 'PDF gốc', icon: <FileText className="h-3.5 w-3.5" /> },
            { id: 'split', label: 'Chia đôi', icon: <Columns2 className="h-3.5 w-3.5" /> },
            {
              id: 'quiz',
              label: `Trắc nghiệm (${questions.length})`,
              icon: <HelpCircle className="h-3.5 w-3.5" />,
            },
            {
              id: 'retry',
              label: `Làm lại quiz sai (${lessonWrongQuestions.length})`,
              icon: <RotateCcw className="h-3.5 w-3.5" />,
            },
          ] as { id: LessonTab; label: string; icon: React.ReactNode }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
              tab === t.id
                ? 'bg-[#1E2024] text-[#7DD1FF] shadow ring-1 ring-sky-500/40'
                : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {tab === 'summary' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[240px_1fr]">
          <aside className="hidden lg:block">
            <div className="sticky top-16 rounded-2xl border border-slate-800 bg-[#111827] p-3.5">
              <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Mục lục bài học
              </p>
              <nav className="space-y-1">
                {lesson.toc.map((tocItem) => (
                  <button
                    key={tocItem.id}
                    type="button"
                    onClick={() =>
                      sectionRefs.current[tocItem.id]?.scrollIntoView({
                        behavior: 'smooth',
                        block: 'start',
                      })
                    }
                    className="block w-full rounded-lg px-2 py-1.5 text-left text-xs text-slate-300 transition hover:bg-[#1E2024] hover:text-[#7DD1FF]"
                  >
                    {tocItem.label}
                  </button>
                ))}
              </nav>
            </div>
          </aside>
          <div>{renderSummaryBody()}</div>
        </div>
      )}

      {tab === 'pdf' && renderPdfPane()}

      {tab === 'split' && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <div className="max-h-[78vh] overflow-y-auto pr-1">{renderSummaryBody()}</div>
          <div className="space-y-3">
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-[#111827] p-1 text-xs">
              <button
                type="button"
                onClick={() => setSplitRightMode('quiz')}
                className={`flex-1 rounded-lg py-1.5 font-semibold ${
                  splitRightMode === 'quiz'
                    ? 'bg-[#1E2024] text-[#7DD1FF]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Trắc nghiệm song song
              </button>
              <button
                type="button"
                onClick={() => setSplitRightMode('pdf')}
                className={`flex-1 rounded-lg py-1.5 font-semibold ${
                  splitRightMode === 'pdf'
                    ? 'bg-[#1E2024] text-[#7DD1FF]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                PDF gốc
              </button>
            </div>
            <div className="max-h-[72vh] overflow-y-auto pr-1">
              {splitRightMode === 'quiz' ? (
                <QuizRunner
                  questions={questions}
                  wrongIds={wrongIds}
                  onRecordAnswer={onRecordAnswer}
                  onJumpToSection={(_lid, sid) => {
                    if (sid) sectionRefs.current[sid]?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  onNotify={onNotify}
                />
              ) : (
                renderPdfPane()
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'quiz' && (
        <QuizRunner
          questions={questions}
          wrongIds={wrongIds}
          highlightQuestionId={highlightQuestionId}
          onRecordAnswer={onRecordAnswer}
          onJumpToSection={(_lid, sid) => {
            setTab('summary');
            if (sid) {
              window.setTimeout(() => {
                sectionRefs.current[sid]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }, 80);
            }
          }}
          onNotify={onNotify}
        />
      )}

      {tab === 'retry' && (
        <QuizRunner
          questions={lessonWrongQuestions}
          wrongIds={wrongIds}
          retryMode
          onRecordAnswer={onRecordAnswer}
          onJumpToSection={(_lid, sid) => {
            setTab('summary');
            if (sid) {
              window.setTimeout(() => {
                sectionRefs.current[sid]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }, 80);
            }
          }}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}

function SummaryBlock({ block }: { block: LessonBlock }) {
  if (block.type === 'paragraph') {
    return <p className="text-[0.84em] leading-relaxed text-slate-200">{block.text}</p>;
  }
  if (block.type === 'bullets') {
    return (
      <ul className="list-disc space-y-1.5 pl-5 text-[0.84em] leading-relaxed text-slate-200">
        {block.items.map((it, i) => (
          <li key={i}>{it}</li>
        ))}
      </ul>
    );
  }
  if (block.type === 'callout') {
    const toneCls =
      block.tone === 'warn'
        ? 'border-amber-500/40 bg-amber-500/10 text-amber-100'
        : 'border-sky-500/35 bg-sky-500/10 text-sky-100';
    return (
      <div className={`rounded-xl border p-3 text-[0.8em] leading-relaxed ${toneCls}`}>
        {block.title && <p className="mb-1 font-bold">{block.title}</p>}
        <p>{block.text}</p>
      </div>
    );
  }
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-800">
      <table className="w-full text-left text-[0.78em]">
        <thead className="bg-[#1E2024] text-slate-200">
          <tr>
            {block.headers.map((h, i) => (
              <th key={i} className="border-b border-slate-700 px-3 py-2 font-bold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800 bg-[#0b0f17]/70 text-slate-300">
          {block.rows.map((row, ri) => (
            <tr key={ri}>
              {row.map((cell, ci) => (
                <td key={ci} className="px-3 py-2 align-top leading-relaxed">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
