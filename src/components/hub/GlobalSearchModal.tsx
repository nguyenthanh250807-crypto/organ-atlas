import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Box, HelpCircle, Search, X } from 'lucide-react';
import type { OrganItem } from '../../types/anatomy';
import type { LessonDoc, QuizQuestion } from '../../types/moduleHub';

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
  moduleId: string;
  lessons: LessonDoc[];
  questions: QuizQuestion[];
  organs: OrganItem[];
}

function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

export default function GlobalSearchModal({
  open,
  onClose,
  moduleId,
  lessons,
  questions,
  organs,
}: GlobalSearchModalProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      const id = window.setTimeout(() => inputRef.current?.focus(), 40);
      return () => window.clearTimeout(id);
    }
    setQuery('');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const results = useMemo(() => {
    const q = norm(query.trim());
    if (!q) {
      return {
        lessons: lessons.slice(0, 6),
        questions: [] as QuizQuestion[],
        organs: organs.filter((o) => o.isCore).slice(0, 6),
      };
    }

    const matchLessons = lessons
      .filter((l) => {
        if (norm(l.title).includes(q) || norm(l.sourceFile).includes(q)) return true;
        return l.sections.some((s) => norm(s.heading).includes(q));
      })
      .slice(0, 8);

    const matchQuestions = questions
      .filter(
        (it) =>
          norm(it.question).includes(q) ||
          norm(it.explanation).includes(q) ||
          it.tags.some((t) => norm(t).includes(q)),
      )
      .slice(0, 8);

    const matchOrgans = organs
      .filter(
        (o) =>
          norm(o.nameVi ?? '').includes(q) ||
          norm(o.nameEn).includes(q) ||
          o.id.toLowerCase().includes(q),
      )
      .slice(0, 8);

    return { lessons: matchLessons, questions: matchQuestions, organs: matchOrgans };
  }, [query, lessons, questions, organs]);

  if (!open) return null;

  const totalCount =
    results.lessons.length + results.questions.length + results.organs.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/75 px-3 pt-16 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[78vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-[#111827] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-slate-800 px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-[#7DD1FF]" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm bài học, mục tóm tắt, câu hỏi trắc nghiệm hoặc cơ quan 3D (vd: gan, Vespignani, FMA14812)..."
            className="w-full bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
            aria-label="Đóng tìm kiếm"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
          {totalCount === 0 && (
            <p className="py-8 text-center text-slate-400">
              Không tìm thấy kết quả phù hợp cho &ldquo;{query}&rdquo;.
            </p>
          )}

          {results.lessons.length > 0 && (
            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-sky-300">
                <BookOpen className="h-3 w-3" />
                Bài học ({results.lessons.length})
              </p>
              <div className="space-y-1">
                {results.lessons.map((l) => (
                  <a
                    key={l.id}
                    href={`#/lesson/${moduleId}/${l.id}`}
                    onClick={onClose}
                    className="block rounded-lg border border-slate-800 bg-[#1E2024] px-3 py-2 transition hover:border-[#7DD1FF]"
                  >
                    <p className="font-semibold text-slate-100">{l.title}</p>
                    <p className="mt-0.5 truncate text-[10px] text-slate-400">{l.sourceFile}</p>
                  </a>
                ))}
              </div>
            </div>
          )}

          {results.questions.length > 0 && (
            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                <HelpCircle className="h-3 w-3" />
                Câu hỏi trắc nghiệm ({results.questions.length})
              </p>
              <div className="space-y-1">
                {results.questions.map((it) => (
                  <a
                    key={it.id}
                    href={`#/lesson/${moduleId}/${it.lessonId}?tab=quiz&q=${it.id}`}
                    onClick={onClose}
                    className="block rounded-lg border border-slate-800 bg-[#1E2024] px-3 py-2 transition hover:border-emerald-400"
                  >
                    <p className="line-clamp-2 font-medium text-slate-100">{it.question}</p>
                    <p className="mt-0.5 text-[10px] text-slate-400">
                      {it.lessonId} · tr.{it.sourcePage}
                    </p>
                  </a>
                ))}
              </div>
            </div>
          )}

          {results.organs.length > 0 && (
            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                <Box className="h-3 w-3" />
                Mô hình 3D Tiêu hóa ({results.organs.length})
              </p>
              <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                {results.organs.map((o) => (
                  <a
                    key={o.id}
                    href={`#/atlas?system=${o.system}&fma=${o.id}`}
                    onClick={onClose}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#1E2024] px-3 py-2 transition hover:border-amber-400"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-100">
                        {o.nameVi ?? o.nameEn}
                      </p>
                      <p className="truncate text-[10px] text-slate-400">{o.nameEn}</p>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-[#7DD1FF]">{o.id}</span>
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
