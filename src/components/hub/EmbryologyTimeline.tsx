import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Box,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  HelpCircle,
  Image as ImageIcon,
  Info,
  Maximize2,
  Search,
  X,
} from 'lucide-react';
import {
  EMBRYOLOGY_PLANS,
  type EmbryologySystemId,
} from '../../data/embryologyTimeline';
import type { SectionPlate } from '../../types/sections';
import { loadSectionPlate, resolvePlateImageUrl } from '../../utils/sectionsLoader';

const STORAGE_KEY = 'organ-atlas:embryology-progress:v1';

function loadCompletedStages(): Set<string> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((x): x is string => typeof x === 'string'));
  } catch {
    return new Set();
  }
}

function saveCompletedStages(set: Set<string>): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...set]));
  } catch {
    // Ignore storage quota/privacy failures
  }
}

interface EmbryologyTimelineProps {
  systemId: EmbryologySystemId;
}

export default function EmbryologyTimeline({ systemId }: EmbryologyTimelineProps) {
  const plan = EMBRYOLOGY_PLANS[systemId];
  const [stageIndex, setStageIndex] = useState(0);
  const [platesById, setPlatesById] = useState<Record<string, SectionPlate>>({});
  const [plateErrors, setPlateErrors] = useState<Record<string, string>>({});
  const [lightboxPlate, setLightboxPlate] = useState<SectionPlate | null>(null);
  const [anomalyFilter, setAnomalyFilter] = useState('');
  const [completedStages, setCompletedStages] = useState<Set<string>>(() =>
    typeof window !== 'undefined' ? loadCompletedStages() : new Set(),
  );

  // Reset stage when switching digestive <-> cardiovascular
  useEffect(() => {
    setStageIndex(0);
    setAnomalyFilter('');
    setLightboxPlate(null);
  }, [systemId]);

  const activeStage = plan.stages[stageIndex] ?? plan.stages[0];

  // Lazy-load JSON metadata for the active stage's plates
  useEffect(() => {
    let cancelled = false;
    const toLoad = activeStage.plateIds.filter((pid) => !platesById[pid]);
    if (toLoad.length === 0) return;

    toLoad.forEach((plateId) => {
      loadSectionPlate({ plateId, localOnly: false })
        .then((plate) => {
          if (cancelled) return;
          setPlatesById((prev) => (prev[plateId] ? prev : { ...prev, [plateId]: plate }));
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setPlateErrors((prev) => ({
            ...prev,
            [plateId]: err instanceof Error ? err.message : 'Không tải được hình phôi thai.',
          }));
        });
    });

    return () => {
      cancelled = true;
    };
  }, [activeStage.plateIds, platesById]);

  // Keyboard shortcuts: ArrowLeft / ArrowRight to step timeline, Escape to close lightbox
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && lightboxPlate) {
        e.preventDefault();
        setLightboxPlate(null);
        return;
      }
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowRight') {
        setStageIndex((prev) => Math.min(plan.stages.length - 1, prev + 1));
      } else if (e.key === 'ArrowLeft') {
        setStageIndex((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxPlate, plan.stages.length]);

  const toggleStageCompleted = useCallback((stageId: string) => {
    setCompletedStages((prev) => {
      const next = new Set(prev);
      if (next.has(stageId)) {
        next.delete(stageId);
      } else {
        next.add(stageId);
      }
      saveCompletedStages(next);
      return next;
    });
  }, []);

  const systemCompletedCount = useMemo(
    () => plan.stages.filter((s) => completedStages.has(s.id)).length,
    [plan.stages, completedStages],
  );

  const filteredAnomalies = useMemo(() => {
    const base = activeStage.anomalies.length > 0 ? activeStage.anomalies : plan.allAnomalies;
    const q = anomalyFilter.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.group.toLowerCase().includes(q) ||
        a.mechanism.toLowerCase().includes(q),
    );
  }, [activeStage.anomalies, plan.allAnomalies, anomalyFilter]);

  const isStageDone = completedStages.has(activeStage.id);
  const progressPct = Math.round((systemCompletedCount / plan.stages.length) * 100);

  return (
    <div className="min-h-screen bg-[#0b0f17] text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#111827]/95 backdrop-blur">
        <div className="mx-auto flex h-12 max-w-7xl items-center justify-between gap-2 px-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <a
              href={`#/hub/${plan.moduleId}`}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-700 bg-[#1E2024] px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition hover:border-[#7DD1FF] hover:text-[#7DD1FF]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Module Hub</span>
            </a>
            <span className="truncate text-xs font-black tracking-wide text-slate-100 sm:text-sm">
              TIMELINE <span className="text-[#7DD1FF]">PHÔI THAI</span>
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <a
              href={`#/atlas?system=${encodeURIComponent(plan.default3DSystem)}`}
              className="inline-flex items-center gap-1 rounded-full border border-sky-400/40 bg-sky-500/10 px-2.5 py-1 text-[11px] font-bold text-[#7DD1FF] transition hover:border-[#7DD1FF] hover:bg-sky-500/20"
            >
              <Box className="h-3 w-3" />
              <span className="hidden sm:inline">3D Organ Atlas</span>
              <span className="sm:hidden">3D</span>
            </a>
            <span className="rounded-full border border-slate-700 bg-[#0b0f17] px-2.5 py-1 font-mono text-[11px] text-emerald-300">
              {systemCompletedCount}/{plan.stages.length}
            </span>
          </div>
        </div>

        {/* System Switcher */}
        <div className="border-t border-slate-800/80 bg-[#0b0f17]/90">
          <div className="mx-auto flex max-w-7xl items-center gap-2 overflow-x-auto px-3 py-1.5 text-[11px] sm:px-5">
            <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Hệ cơ quan:
            </span>
            {(
              [
                { id: 'tieu-hoa', label: 'Tiêu hóa (6 buổi · 13 hình)', dot: '#f59e0b' },
                { id: 'tim-mach', label: 'Tim mạch (6 giai đoạn · 17 hình)', dot: '#ef4444' },
              ] as { id: EmbryologySystemId; label: string; dot: string }[]
            ).map((opt) => {
              const active = opt.id === systemId;
              return (
                <a
                  key={opt.id}
                  href={`#/embryology/${opt.id}`}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-0.5 font-semibold transition ${
                    active
                      ? 'border-sky-400/70 bg-sky-500/15 text-slate-100'
                      : 'border-slate-800 bg-[#111827] text-slate-400 hover:border-slate-600 hover:text-slate-200'
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: opt.dot }}
                  />
                  {opt.label}
                </a>
              );
            })}
            <span className="ml-auto hidden shrink-0 items-center gap-1 text-[10px] text-slate-500 lg:inline-flex">
              Hô hấp &amp; Tiết niệu: chưa có PDF phôi thai
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-3 py-5 sm:px-5">
        {/* Hero */}
        <section
          className="rounded-2xl border border-slate-800 bg-gradient-to-br from-[#111827] via-[#0f172a] to-[#0b1322] p-5 shadow-xl"
          style={{ borderTopWidth: '3px', borderTopColor: plan.accent }}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-3xl">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-[#0b0f17]/80 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-300">
                <Clock className="h-3 w-3 text-[#7DD1FF]" />
                {plan.sourceFile}
              </div>
              <h1 className="mt-2 text-xl font-black tracking-tight text-slate-100 sm:text-2xl">
                {plan.title}
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-slate-300 sm:text-sm">
                {plan.subtitle}
              </p>
              <p className="mt-1 text-[11px] text-slate-400">{plan.sourceNote}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={plan.quizHref}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-3.5 py-2 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/25"
              >
                <HelpCircle className="h-4 w-4" />
                {plan.quizLabel}
              </a>
              <div className="rounded-xl border border-slate-800 bg-[#0b0f17]/80 px-3 py-1.5 text-center">
                <p className="text-[10px] font-semibold text-slate-400">Tiến độ</p>
                <p className="font-mono text-sm font-black text-[#7DD1FF]">{progressPct}%</p>
              </div>
            </div>
          </div>

          {/* Interactive Timeline Scrubber */}
          <div className="mt-5 space-y-3 rounded-xl border border-slate-800 bg-[#0b0f17]/80 p-3.5">
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
              <span>Kéo thanh trượt hoặc dùng phím ← / → để chuyển giai đoạn</span>
              <span className="font-mono text-[#7DD1FF]">
                Mốc {stageIndex + 1} / {plan.stages.length}
              </span>
            </div>

            <input
              type="range"
              min={0}
              max={plan.stages.length - 1}
              step={1}
              value={stageIndex}
              onChange={(e) => setStageIndex(Number(e.target.value))}
              aria-label="Thanh trượt trục thời gian phôi thai"
              className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-800 accent-[#7DD1FF]"
            />

            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-6">
              {plan.stages.map((st, idx) => {
                const isAct = idx === stageIndex;
                const done = completedStages.has(st.id);
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setStageIndex(idx)}
                    className={`flex flex-col items-start rounded-xl border px-2.5 py-2 text-left transition ${
                      isAct
                        ? 'border-sky-400 bg-sky-500/15 text-slate-100 shadow'
                        : 'border-slate-800 bg-[#111827] text-slate-400 hover:border-slate-600 hover:text-slate-200'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1 text-[10px]">
                      <span className="font-mono font-bold text-[#7DD1FF]">{st.order}</span>
                      {done && <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />}
                    </div>
                    <span className="mt-0.5 line-clamp-1 text-[10px] text-slate-400">
                      {st.timeLabel}
                    </span>
                    <span className="mt-0.5 line-clamp-1 text-[11px] font-bold text-slate-100">
                      {st.shortTitle}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Active Stage Detail */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-[1.05fr_1.15fr]">
          {/* Left: Mechanism, Bullets, 3D Links, Controls */}
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-800 bg-[#111827] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold text-slate-950"
                    style={{ backgroundColor: plan.accent }}
                  >
                    {activeStage.timeLabel}
                  </span>
                  <span className="rounded-md bg-[#1E2024] px-2 py-0.5 font-mono text-[10px] text-slate-400">
                    {activeStage.sourcePages}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => toggleStageCompleted(activeStage.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                    isStageDone
                      ? 'border-emerald-500/70 bg-emerald-500/20 text-emerald-200'
                      : 'border-slate-700 bg-[#1E2024] text-slate-300 hover:border-emerald-400'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {isStageDone ? 'Đã nắm vững' : 'Đánh dấu đã học'}
                </button>
              </div>

              <h2 className="mt-3 text-lg font-extrabold text-slate-100">{activeStage.title}</h2>
              <p className="mt-2 text-xs leading-relaxed text-slate-200 sm:text-sm">
                {activeStage.summary}
              </p>

              <ul className="mt-3 list-disc space-y-2 pl-5 text-xs leading-relaxed text-slate-300">
                {activeStage.bullets.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>

              {activeStage.sourceNote && (
                <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-[11px] text-amber-100">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                  <span>{activeStage.sourceNote}</span>
                </div>
              )}

              {/* 3D Deep-links */}
              {activeStage.fmaLinks.length > 0 && (
                <div className="mt-4 border-t border-slate-800 pt-3">
                  <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Đối chiếu cấu trúc 3D tương ứng
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {activeStage.fmaLinks.map((link) => (
                      <a
                        key={`${link.system}:${link.id}`}
                        href={`#/atlas?system=${encodeURIComponent(link.system)}&fma=${encodeURIComponent(link.id)}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-500/35 bg-sky-500/10 px-2.5 py-1 text-[11px] font-semibold text-[#7DD1FF] transition hover:border-[#7DD1FF] hover:bg-sky-500/20"
                      >
                        <Box className="h-3 w-3" />
                        {link.label}
                        <span className="font-mono text-[9px] text-sky-300/75">{link.id}</span>
                        <ArrowRight className="h-3 w-3" />
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Prev / Next Navigation */}
              <div className="mt-5 flex items-center justify-between gap-2 border-t border-slate-800 pt-3">
                <button
                  type="button"
                  disabled={stageIndex === 0}
                  onClick={() => setStageIndex((prev) => Math.max(0, prev - 1))}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#1E2024] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-[#7DD1FF] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Giai đoạn trước
                </button>
                <button
                  type="button"
                  disabled={stageIndex === plan.stages.length - 1}
                  onClick={() =>
                    setStageIndex((prev) => Math.min(plan.stages.length - 1, prev + 1))
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/50 bg-sky-500/15 px-3 py-1.5 text-xs font-bold text-[#7DD1FF] transition hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Giai đoạn tiếp
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Right: 2D Plates Gallery */}
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#111827] px-3.5 py-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-slate-200">
                <ImageIcon className="h-4 w-4 text-[#7DD1FF]" />
                Hình phôi thai đối chiếu ({activeStage.plateIds.length})
              </span>
              <span className="text-[10px] text-slate-400">Bấm vào hình để phóng to</span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {activeStage.plateIds.map((pid) => {
                const plate = platesById[pid];
                const err = plateErrors[pid];
                return (
                  <article
                    key={pid}
                    className="flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-[#111827]"
                  >
                    {err ? (
                      <div className="flex h-44 items-center justify-center bg-rose-950/30 p-4 text-center text-xs text-rose-200">
                        {err}
                      </div>
                    ) : !plate ? (
                      <div className="flex h-44 items-center justify-center bg-[#0b0f17] text-xs text-slate-500">
                        Đang tải {pid}...
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => setLightboxPlate(plate)}
                          className="group relative flex h-52 items-center justify-center bg-white p-2 transition hover:brightness-95"
                          title="Phóng to hình phôi thai"
                        >
                          <img
                            src={resolvePlateImageUrl(plate)}
                            alt={plate.title}
                            loading="lazy"
                            className="max-h-full max-w-full object-contain"
                          />
                          <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-md bg-slate-950/75 px-1.5 py-1 text-[10px] font-semibold text-white opacity-90 transition group-hover:opacity-100">
                            <Maximize2 className="h-3 w-3" />
                            Phóng to
                          </span>
                        </button>
                        <div className="flex flex-1 flex-col justify-between p-3">
                          <div>
                            <h3 className="text-xs font-bold leading-snug text-slate-100">
                              {plate.title}
                            </h3>
                            <p className="mt-1 text-[10px] text-slate-400">
                              {plate.attribution ?? `${plate.sourceFile} · tr. ${plate.sourcePage}`}
                            </p>
                          </div>
                          {plate.labels.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1 border-t border-slate-800 pt-2">
                              {plate.labels.slice(0, 6).map((lbl) => (
                                <span
                                  key={lbl.id}
                                  className="rounded bg-[#1E2024] px-1.5 py-0.5 text-[10px] text-slate-300"
                                >
                                  {lbl.text}
                                </span>
                              ))}
                              {plate.labels.length > 6 && (
                                <button
                                  type="button"
                                  onClick={() => setLightboxPlate(plate)}
                                  className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#7DD1FF]"
                                >
                                  +{plate.labels.length - 6} nhãn
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Congenital Anomalies Section */}
        <section className="rounded-2xl border border-slate-800 bg-[#111827] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-100 sm:text-base">
                <AlertTriangle className="h-4 w-4 text-amber-400" />
                {activeStage.anomalies.length > 0
                  ? `Dị tật bẩm sinh liên quan (${filteredAnomalies.length})`
                  : `Tổng hợp dị tật bẩm sinh (${filteredAnomalies.length})`}
              </h2>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Trích nguyên văn cơ chế từ {plan.sourceFile}.
              </p>
            </div>
            <div className="relative min-w-[210px]">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
              <input
                value={anomalyFilter}
                onChange={(e) => setAnomalyFilter(e.target.value)}
                placeholder="Tìm tên hoặc cơ chế dị tật..."
                className="w-full rounded-xl border border-slate-700 bg-[#0b0f17] py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#7DD1FF] focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-3 overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#1E2024] text-[11px] text-slate-200">
                <tr>
                  <th className="border-b border-slate-700 px-3 py-2 font-bold">Nhóm</th>
                  <th className="border-b border-slate-700 px-3 py-2 font-bold">Dị tật bẩm sinh</th>
                  <th className="border-b border-slate-700 px-3 py-2 font-bold">
                    Cơ chế phôi thai (nguyên văn PDF)
                  </th>
                  <th className="border-b border-slate-700 px-3 py-2 font-bold whitespace-nowrap">
                    Trang
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 bg-[#0b0f17]/70 text-slate-300">
                {filteredAnomalies.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-5 text-center text-slate-500">
                      Không tìm thấy dị tật khớp từ khóa.
                    </td>
                  </tr>
                ) : (
                  filteredAnomalies.map((an, idx) => (
                    <tr key={`${an.name}-${idx}`}>
                      <td className="px-3 py-2.5 align-top whitespace-nowrap text-[11px] font-semibold text-amber-300">
                        {an.group}
                      </td>
                      <td className="px-3 py-2.5 align-top font-bold text-slate-100">{an.name}</td>
                      <td className="px-3 py-2.5 align-top leading-relaxed">{an.mechanism}</td>
                      <td className="px-3 py-2.5 align-top font-mono text-[10px] text-slate-400 whitespace-nowrap">
                        tr.{an.sourcePage}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Honest Source Gap Notice */}
        <section className="flex items-start gap-2.5 rounded-2xl border border-slate-800 bg-[#111827]/70 p-4 text-xs text-slate-400">
          <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
          <div>
            <p className="font-semibold text-slate-200">Khoảng trống tài liệu phôi thai</p>
            <p className="mt-0.5 leading-relaxed">
              Phôi thai học <strong>Hệ Hô hấp</strong> và <strong>Hệ Tiết niệu</strong>:{' '}
              <span className="text-amber-300">
                [Không có thông tin trong tài liệu / Chưa đủ dữ liệu xác thực]
              </span>
              . Gửi thêm PDF bài giảng để bổ sung trực tiếp vào Timeline.
            </p>
          </div>
        </section>
      </main>

      {/* Lightbox Modal */}
      {lightboxPlate &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={lightboxPlate.title}
            className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/92 p-3 backdrop-blur-sm sm:p-6"
            onClick={(e) => {
              if (e.target === e.currentTarget) setLightboxPlate(null);
            }}
          >
            <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-[#0f1623] shadow-2xl">
              <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-2.5">
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-bold text-slate-100">
                    {lightboxPlate.title}
                  </h3>
                  <p className="truncate text-[11px] text-slate-400">
                    {lightboxPlate.attribution ??
                      `${lightboxPlate.sourceFile} · tr. ${lightboxPlate.sourcePage}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setLightboxPlate(null)}
                  aria-label="Đóng cửa sổ phóng to"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-200 hover:border-rose-400/60 hover:text-rose-300"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-auto bg-white p-3 text-center">
                <img
                  src={resolvePlateImageUrl(lightboxPlate)}
                  alt={lightboxPlate.title}
                  className="mx-auto max-h-[68vh] w-auto object-contain"
                />
              </div>

              {lightboxPlate.labels.length > 0 && (
                <div className="max-h-36 overflow-y-auto border-t border-slate-800 bg-slate-950/80 px-4 py-2.5">
                  <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Chú thích nguyên văn ({lightboxPlate.labels.length})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {lightboxPlate.labels.map((lbl) => (
                      <span
                        key={lbl.id}
                        className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200"
                      >
                        {lbl.text}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
