import { useEffect, useMemo, useState } from 'react';
import { BookOpen, Box, ExternalLink, Layers, X } from 'lucide-react';

export interface Reference3DModel {
  id: string;
  title: string;
  source: string;
  category: 'tieu-hoa' | 'ho-hap' | 'co-xuong';
  moduleId: string | null;
  lessonId: string | null;
  embeddable: boolean;
  embedUrl: string;
  originalUrl: string;
  description: string;
  labelsVi: { vi: string; en: string }[];
}

const BASE = import.meta.env.BASE_URL;
let cachedRefModels: Reference3DModel[] | null = null;

interface Reference3DModalProps {
  open: boolean;
  onClose: () => void;
  initialCategory?: 'all' | 'tieu-hoa' | 'ho-hap' | 'co-xuong';
  initialModelId?: string | null;
}

export default function Reference3DModal({
  open,
  onClose,
  initialCategory = 'all',
  initialModelId = null,
}: Reference3DModalProps) {
  const [models, setModels] = useState<Reference3DModel[]>(cachedRefModels ?? []);
  const [loading, setLoading] = useState<boolean>(!cachedRefModels);
  const [cat, setCat] = useState<'all' | 'tieu-hoa' | 'ho-hap' | 'co-xuong'>(initialCategory);
  const [activeId, setActiveId] = useState<string | null>(initialModelId);

  useEffect(() => {
    if (!open || cachedRefModels) return;
    setLoading(true);
    fetch(`${BASE}data/reference_3d_models.json`)
      .then((r) => (r.ok ? (r.json() as Promise<Reference3DModel[]>) : []))
      .then((list) => {
        cachedRefModels = list;
        setModels(list);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [open]);

  useEffect(() => {
    if (open) {
      setCat(initialCategory);
      setActiveId(initialModelId);
    }
  }, [open, initialCategory, initialModelId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const filtered = useMemo(
    () => (cat === 'all' ? models : models.filter((m) => m.category === cat)),
    [models, cat],
  );
  const activeModel = useMemo(
    () => (activeId ? models.find((m) => m.id === activeId) ?? null : null),
    [activeId, models],
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-5"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-[#111827] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-[#7DD1FF]" />
            <div>
              <h2 className="text-sm font-bold text-slate-100">
                Thư viện 3D Chuyên đề Tham khảo ({models.length || 9} mô hình BioDigital &amp; MSD VI)
              </h2>
              <p className="text-[11px] text-slate-400">
                Nhúng trực tiếp từ nguồn bạn cung cấp — giữ tách biệt bản quyền khỏi mesh cục bộ BodyParts3D.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="https://www.rasa.org.vn/vi/human-atlas?body=male#atlas-lab"
              target="_blank"
              rel="noreferrer"
              className="hidden items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-[11px] font-semibold text-[#7DD1FF] hover:bg-sky-500/20 sm:inline-flex"
            >
              RASA Human Atlas ↗
            </a>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              aria-label="Đóng"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Category Filters */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-800 bg-[#0b0f17]/70 px-4 py-2 text-xs">
          {(
            [
              { id: 'all', label: `Tất cả (${models.length})` },
              {
                id: 'tieu-hoa',
                label: `Tiêu hóa (${models.filter((m) => m.category === 'tieu-hoa').length})`,
              },
              {
                id: 'ho-hap',
                label: `Hô hấp – Thanh quản (${models.filter((m) => m.category === 'ho-hap').length})`,
              },
              {
                id: 'co-xuong',
                label: `Cơ – Xương (${models.filter((m) => m.category === 'co-xuong').length})`,
              },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setCat(t.id)}
              className={`rounded-lg px-3 py-1 font-semibold transition ${
                cat === t.id
                  ? 'bg-[#1E2024] text-[#7DD1FF] ring-1 ring-sky-500/40'
                  : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body: List or Active Embed */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {activeModel ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_300px]">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveId(null)}
                    className="rounded-lg border border-slate-700 bg-[#1E2024] px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-[#7DD1FF]"
                  >
                    ← Danh sách {models.length} mô hình
                  </button>
                  <a
                    href={activeModel.originalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-xs font-semibold text-[#7DD1FF]"
                  >
                    Mở trang gốc <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                {activeModel.embeddable ? (
                  <iframe
                    title={activeModel.title}
                    src={activeModel.embedUrl}
                    allowFullScreen
                    loading="lazy"
                    className="h-[62vh] w-full rounded-xl border border-slate-700 bg-black"
                  />
                ) : (
                  <div className="flex h-[50vh] flex-col items-center justify-center rounded-xl border border-dashed border-slate-700 bg-[#0b0f17] p-6 text-center text-xs text-slate-300">
                    <Box className="mb-2 h-8 w-8 text-[#7DD1FF]" />
                    <p className="font-bold text-slate-100">{activeModel.title}</p>
                    <p className="mt-1 max-w-md text-slate-400">
                      Trang MSD Manuals Tiếng Việt không cho phép nhúng trực tiếp qua iframe — bấm nút
                      bên dưới để mở trực tiếp trong tab mới.
                    </p>
                    <a
                      href={activeModel.originalUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-sky-400 bg-sky-500/20 px-4 py-2 font-bold text-[#7DD1FF]"
                    >
                      Mở MSD Manuals 3D <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                )}
              </div>

              <div className="space-y-3 rounded-xl border border-slate-800 bg-[#0b0f17] p-4 text-xs">
                <div>
                  <span className="rounded bg-[#1E2024] px-2 py-0.5 text-[10px] font-bold text-sky-300">
                    {activeModel.source}
                  </span>
                  <h3 className="mt-2 text-sm font-bold text-slate-100">{activeModel.title}</h3>
                  <p className="mt-1 leading-relaxed text-slate-400">{activeModel.description}</p>
                </div>
                <div className="border-t border-slate-800 pt-2.5">
                  <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Đối chiếu nhãn Tiếng Việt – English ({activeModel.labelsVi.length})
                  </p>
                  <ul className="space-y-1.5">
                    {activeModel.labelsVi.map((lb, i) => (
                      <li
                        key={i}
                        className="rounded-lg border border-slate-800/80 bg-[#111827] px-2.5 py-1.5"
                      >
                        <p className="font-semibold text-slate-100">{lb.vi}</p>
                        <p className="text-[10px] text-slate-400">{lb.en}</p>
                      </li>
                    ))}
                  </ul>
                </div>
                {activeModel.moduleId && activeModel.lessonId && (
                  <a
                    href={`#/lesson/${activeModel.moduleId}/${activeModel.lessonId}`}
                    onClick={onClose}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 py-2 font-semibold text-emerald-200 hover:bg-emerald-500/20"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    Mở bài giảng liên quan →
                  </a>
                )}
              </div>
            </div>
          ) : loading && models.length === 0 ? (
            <div className="flex h-48 items-center justify-center text-xs text-slate-400">
              Đang tải danh sách mô hình 3D chuyên đề...
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#0b0f17]/80 p-4 transition hover:border-slate-600"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="rounded bg-[#1E2024] px-2 py-0.5 font-semibold text-sky-300">
                        {m.embeddable ? 'BioDigital Nhúng 3D' : 'MSD Manuals VI'}
                      </span>
                      <span className="text-slate-500">{m.labelsVi.length} nhãn</span>
                    </div>
                    <h3 className="mt-2 text-sm font-bold text-slate-100">{m.title}</h3>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                      {m.description}
                    </p>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {m.embeddable ? (
                      <button
                        type="button"
                        onClick={() => setActiveId(m.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-400/50 bg-sky-500/15 px-3 py-1.5 text-[11px] font-bold text-[#7DD1FF] hover:bg-sky-500/25"
                      >
                        <Box className="h-3 w-3" />
                        Tương tác 3D ngay
                      </button>
                    ) : (
                      <a
                        href={m.originalUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-500/15 px-3 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-amber-500/25"
                      >
                        Mở trang MSD ↗
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveId(m.id)}
                      className="rounded-lg border border-slate-700 bg-[#1E2024] px-2.5 py-1.5 text-[11px] text-slate-300 hover:border-slate-500"
                    >
                      Nhãn VI
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
