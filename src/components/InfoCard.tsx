import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Crosshair,
  ExternalLink,
  EyeOff,
  Focus,
  Layers,
  Link2,
  Microscope,
  X,
} from 'lucide-react';
import type { OrganItem } from '../types/anatomy';
import type { HistologyEmbryologyEntry, HistologyEmbryologyMap } from '../types/moduleHub';
import type { SectionIndex, SectionPlate } from '../types/sections';
import { loadSectionIndex, matchPlatesForOrgan } from '../utils/sectionsLoader';
import type { LiveQuizFormat } from './QuizFormatBar';
import SectionPanel from './SectionPanel';
import DeepDiveViewerModal from './DeepDiveViewerModal';

const BASE = import.meta.env.BASE_URL;
let cachedHeMap: HistologyEmbryologyMap | null = null;
let heFetchPromise: Promise<HistologyEmbryologyMap | null> | null = null;

function loadAlimentaryHeMap(): Promise<HistologyEmbryologyMap | null> {
  if (cachedHeMap) return Promise.resolve(cachedHeMap);
  if (!heFetchPromise) {
    heFetchPromise = fetch(`${BASE}data/histology_embryology/alimentary.json`)
      .then((r) => (r.ok ? (r.json() as Promise<HistologyEmbryologyMap>) : null))
      .then((data) => {
        cachedHeMap = data;
        return data;
      })
      .catch(() => null);
  }
  return heFetchPromise;
}

interface InfoCardProps {
  item: OrganItem | null;
  systemLabel?: string;
  systemColor?: string;
  hintsOn: boolean;
  showEnglish: boolean;
  indexText: string;
  canPracticeFunction: boolean;
  isIsolated: boolean;
  highlightedPieceFile: string | null;
  onSelectPieceFile: (pieceFile: string | null) => void;
  onDeselect: () => void;
  onPrev: () => void;
  onNext: () => void;
  onZoom: () => void;
  onToggleIsolate: () => void;
  onHideItem: () => void;
  onCopyDeepLink: () => void;
  onQuickPractice: (format: LiveQuizFormat) => void;
  matchingBundle?: { id: string; nameVi: string } | null;
  isBundleActive?: boolean;
  onEnterBundle?: (bundleId: string) => void;
  onOpenDeepDive?: (plate: SectionPlate) => void;
}

export default function InfoCard({
  item,
  systemLabel,
  systemColor,
  hintsOn,
  showEnglish,
  indexText,
  canPracticeFunction,
  isIsolated,
  highlightedPieceFile,
  onSelectPieceFile,
  onDeselect,
  onPrev,
  onNext,
  onZoom,
  onToggleIsolate,
  onHideItem,
  onCopyDeepLink,
  onQuickPractice,
  matchingBundle,
  isBundleActive,
  onEnterBundle,
  onOpenDeepDive,
}: InfoCardProps) {
  const [cardTab, setCardTab] = useState<'macro' | 'micro' | 'sections'>('macro');
  const [piecesOpen, setPiecesOpen] = useState<boolean>(false);
  const [heMap, setHeMap] = useState<HistologyEmbryologyMap | null>(cachedHeMap);
  const [sectionIndex, setSectionIndex] = useState<SectionIndex | null>(null);
  const [sectionIndexLoading, setSectionIndexLoading] = useState(false);
  const [sectionIndexError, setSectionIndexError] = useState<string | null>(null);
  const [deepDivePlate, setDeepDivePlate] = useState<SectionPlate | null>(null);

  const handleOpenDeepDive = useCallback(
    (plate: SectionPlate) => {
      if (onOpenDeepDive) {
        onOpenDeepDive(plate);
      } else {
        setDeepDivePlate(plate);
      }
    },
    [onOpenDeepDive],
  );

  const fetchSectionIndex = useCallback(() => {
    setSectionIndexLoading(true);
    setSectionIndexError(null);
    loadSectionIndex()
      .then((index) => {
        setSectionIndex(index);
        setSectionIndexLoading(false);
      })
      .catch((error: unknown) => {
        setSectionIndexError(
          error instanceof Error
            ? error.message
            : 'Không thể tải danh mục mặt cắt 2D.',
        );
        setSectionIndexLoading(false);
      });
  }, []);

  useEffect(() => {
    if (
      item &&
      sectionIndex === null &&
      !sectionIndexLoading &&
      sectionIndexError === null
    ) {
      fetchSectionIndex();
    }
  }, [
    item,
    sectionIndex,
    sectionIndexLoading,
    sectionIndexError,
    fetchSectionIndex,
  ]);

  const matchedSectionCount = useMemo(() => {
    if (!sectionIndex || !item) {
      return 0;
    }
    return matchPlatesForOrgan(sectionIndex.plates, item.id, item.parentId).plates
      .length;
  }, [sectionIndex, item]);

  useEffect(() => {
    setPiecesOpen(false);
    onSelectPieceFile(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id]);

  useEffect(() => {
    if (!item || item.system !== 'alimentary' || cachedHeMap) return;
    let alive = true;
    loadAlimentaryHeMap().then((data) => {
      if (alive && data) setHeMap(data);
    });
    return () => {
      alive = false;
    };
  }, [item]);

  if (!item) return null;

  const directEntry: HistologyEmbryologyEntry | undefined =
    item.system === 'alimentary' ? heMap?.items[item.id] : undefined;
  const parentEntry: HistologyEmbryologyEntry | undefined =
    !directEntry && item.system === 'alimentary' && item.parentId
      ? heMap?.items[item.parentId]
      : undefined;
  const heEntry = directEntry ?? parentEntry;
  const isParentFallback = !directEntry && Boolean(parentEntry);

  const hasMicroFacts = Boolean(
    heEntry && (heEntry.histology.length > 0 || heEntry.embryology.length > 0),
  );

  return (
    <div className="absolute bottom-3 left-3 z-20 max-h-[calc(100%-24px)] w-[min(340px,calc(100%-24px))] overflow-x-hidden overflow-y-auto rounded-xl border border-slate-700/80 bg-[#0f1623]/95 p-3 shadow-2xl backdrop-blur">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          {systemLabel && (
            <div className="mb-1 inline-flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-900/90 px-2 py-0.5 text-[10px] font-semibold text-slate-200">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: systemColor ?? '#38bdf8' }}
              />
              {systemLabel}
            </div>
          )}
          <h3 className="break-words text-base font-bold leading-snug text-slate-100">
            {item.nameVi ?? item.nameEn}
          </h3>
          {showEnglish && <p className="text-xs text-sky-300">{item.nameEn}</p>}
          {item.nameLatin && (
            <p className="text-[11px] italic text-slate-400">
              {item.nameLatin} {item.ta2Id ? `(TA2: ${item.ta2Id})` : ''}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
            {indexText}
          </span>
          <button
            type="button"
            onClick={onDeselect}
            title="Bỏ chọn cấu trúc"
            aria-label="Bỏ chọn"
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5 text-[10px]">
        <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-slate-300">
          {item.id}
        </span>
        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
          {item.layer === 'superficial'
            ? 'Nông'
            : item.layer === 'middle'
              ? 'Giữa'
              : item.layer === 'deep'
                ? 'Sâu'
                : item.layer}
        </span>
        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
          Mảnh được chọn: {item.elementFiles.length}
        </span>
      </div>

      {/* Tabs: Đại thể | Vi thể | Mặt cắt */}
      <div className="mt-2.5 grid grid-cols-3 gap-1 rounded-lg border border-slate-800 bg-slate-950/70 p-0.5">
        <button
          type="button"
          onClick={() => setCardTab('macro')}
          className={`rounded-md px-1.5 py-1 text-[11px] font-semibold transition ${
            cardTab === 'macro'
              ? 'bg-[#1E2024] text-[#7DD1FF] shadow'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Đại thể
        </button>
        <button
          type="button"
          onClick={() => setCardTab('micro')}
          className={`flex items-center justify-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-semibold transition ${
            cardTab === 'micro'
              ? 'bg-[#1E2024] text-[#7DD1FF] shadow'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Microscope className="h-3 w-3 shrink-0" />
          Vi thể
        </button>
        <button
          type="button"
          onClick={() => setCardTab('sections')}
          className={`flex items-center justify-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-semibold transition ${
            cardTab === 'sections'
              ? 'bg-[#1E2024] text-[#7DD1FF] shadow'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Layers className="h-3 w-3 shrink-0" />
          <span>Mặt cắt</span>
          {sectionIndex !== null && matchedSectionCount > 0 && (
            <span className="text-[10px] text-[#7DD1FF]">({matchedSectionCount})</span>
          )}
        </button>
      </div>

      {cardTab === 'macro' && (
        <>
          {hintsOn && item.hint && (
            <div className="mt-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-200">
              <span className="font-semibold">Gợi ý: </span>
              {item.hint}
            </div>
          )}

          <p className="mt-2 max-h-24 overflow-y-auto break-words text-xs leading-relaxed text-slate-200 [overflow-wrap:anywhere]">
            {item.description}
          </p>
          <p className="mt-1 break-words text-[10px] leading-snug text-slate-400 [overflow-wrap:anywhere]">
            Nguồn: {item.descriptionSource ?? 'Chưa có trong PDF đối chiếu'}
          </p>
        </>
      )}

      {cardTab === 'micro' && (
        <div className="mt-2 max-h-40 space-y-2 overflow-y-auto pr-0.5 text-xs">
          {isParentFallback && (
            <p className="text-[10px] italic text-amber-300/90">
              Theo cấu trúc cha ({item.parentId}) — dữ liệu chi tiết dùng chung từ bài giảng gốc.
            </p>
          )}
          {hasMicroFacts && heEntry ? (
            <>
              {heEntry.histology.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                    Mô học (Vi thể)
                  </p>
                  {heEntry.histology.map((h, i) => (
                    <div
                      key={i}
                      className="rounded-md border border-slate-800 bg-slate-900/70 p-2"
                    >
                      <p className="font-semibold text-slate-100">{h.label}</p>
                      <p className="mt-0.5 leading-relaxed text-slate-300">{h.text}</p>
                      <p className="mt-1 break-words text-[10px] text-slate-400 [overflow-wrap:anywhere]">
                        Nguồn: {h.sourceFile} · tr.{h.sourcePage}
                      </p>
                    </div>
                  ))}
                </div>
              )}
              {heEntry.embryology.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-purple-300">
                    Phôi thai học
                  </p>
                  {heEntry.embryology.map((e, i) => (
                    <div
                      key={i}
                      className="rounded-md border border-slate-800 bg-slate-900/70 p-2"
                    >
                      <p className="font-semibold text-slate-100">{e.label}</p>
                      <p className="mt-0.5 leading-relaxed text-slate-300">{e.text}</p>
                      <p className="mt-1 break-words text-[10px] text-slate-400 [overflow-wrap:anywhere]">
                        Nguồn: {e.sourceFile} · tr.{e.sourcePage}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="rounded-md border border-slate-800 bg-slate-900/60 p-2.5 text-[11px] text-slate-400">
              [Chưa có thông tin trong tài liệu / Chưa đủ dữ liệu xác thực] cho mục vi thể &amp; mô
              phôi của cấu trúc này.
            </div>
          )}
        </div>
      )}

      {cardTab === 'sections' && (
        <SectionPanel
          organId={item.id}
          organParentId={item.parentId}
          organNameVi={item.nameVi ?? item.nameEn}
          sectionIndex={sectionIndex}
          indexLoading={sectionIndexLoading}
          indexError={sectionIndexError}
          onRetryIndex={fetchSectionIndex}
          onOpenDeepDive={handleOpenDeepDive}
        />
      )}

      {heEntry && heEntry.linkedLessons.length > 0 && (
        <div className="mt-2 border-t border-slate-800/80 pt-2">
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Đọc bài giảng gốc (Module Tiêu Hóa)
          </p>
          <div className="flex flex-wrap gap-1">
            {heEntry.linkedLessons.slice(0, 3).map((ref) => (
              <a
                key={ref.lessonId}
                href={`#/lesson/tieu-hoa/${ref.lessonId}`}
                className="inline-flex items-center gap-1 rounded-md border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold text-[#7DD1FF] transition hover:border-[#7DD1FF] hover:bg-sky-500/20"
              >
                <BookOpen className="h-2.5 w-2.5" />
                {ref.title} →
              </a>
            ))}
          </div>
        </div>
      )}

      <div className="mt-2.5 flex gap-1.5">
        <button
          type="button"
          onClick={onPrev}
          className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2 py-1.5 text-xs text-slate-200 hover:border-sky-400"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Trước
        </button>
        <button
          type="button"
          onClick={onZoom}
          className="flex items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs text-sky-300 hover:border-sky-400"
          title="Zoom tới cơ quan này"
        >
          <Crosshair className="h-3.5 w-3.5" />
          Zoom
        </button>
        <button
          type="button"
          onClick={onNext}
          className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2 py-1.5 text-xs text-slate-200 hover:border-sky-400"
        >
          Sau
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Deep Organ Focus Bundle Entry */}
      {matchingBundle && !isBundleActive && onEnterBundle && (
        <button
          type="button"
          onClick={() => onEnterBundle(matchingBundle.id)}
          className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-bold text-amber-200 transition hover:border-amber-300 hover:bg-amber-500/25"
        >
          Học chuyên sâu: {matchingBundle.nameVi} (ĐM · TM · Mạc) →
        </button>
      )}

      {/* RASA / BioDigital Dissection & Reference Actions */}
      <div className="mt-2 grid grid-cols-2 gap-1 sm:grid-cols-4">
        <button
          type="button"
          onClick={onToggleIsolate}
          className={`flex items-center justify-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-1 text-[10px] font-semibold transition ${
            isIsolated
              ? 'border-[#7DD1FF] bg-sky-500/20 text-[#7DD1FF]'
              : 'border-slate-700 bg-slate-900/70 text-slate-200 hover:border-sky-400'
          }`}
          title={isIsolated ? 'Hiện lại các cấu trúc xung quanh' : 'Cô lập cấu trúc đang chọn'}
        >
          <Focus className="h-3 w-3 shrink-0" />
          {isIsolated ? 'Hiện hết' : 'Cô lập'}
        </button>
        <button
          type="button"
          onClick={onHideItem}
          className="flex items-center justify-center gap-1 whitespace-nowrap rounded-md border border-slate-700 bg-slate-900/70 px-1.5 py-1 text-[10px] font-semibold text-slate-200 hover:border-amber-400 hover:text-amber-200"
          title="Ẩn mảnh này để xem cấu trúc sâu hơn"
        >
          <EyeOff className="h-3 w-3 shrink-0" />
          Ẩn mảnh
        </button>
        <a
          href={`https://www.rasa.org.vn/vi/human-atlas?body=male&fma=${item.id}#atlas-lab`}
          target="_blank"
          rel="noreferrer"
          className="flex items-center justify-center gap-0.5 whitespace-nowrap rounded-md border border-slate-700 bg-slate-900/70 px-1.5 py-1 text-[10px] font-semibold text-sky-300 hover:border-sky-400"
          title="Đối chiếu trực tiếp trên RASA Human Atlas"
        >
          RASA
          <ExternalLink className="h-2.5 w-2.5 shrink-0" />
        </a>
        <button
          type="button"
          onClick={onCopyDeepLink}
          className="flex items-center justify-center gap-1 whitespace-nowrap rounded-md border border-slate-700 bg-slate-900/70 px-1.5 py-1 text-[10px] font-semibold text-slate-200 hover:border-sky-400"
          title="Sao chép đường dẫn tới cơ quan 3D này"
        >
          <Link2 className="h-3 w-3 shrink-0" />
          Link
        </button>
      </div>

      {/* Expandable component pieces list for multi-piece organs (RASA parity) */}
      {item.elementFiles.length > 1 && (
        <div className="mt-2 rounded-lg border border-slate-800 bg-slate-950/60">
          <button
            type="button"
            onClick={() => setPiecesOpen((v) => !v)}
            className="flex w-full items-center justify-between px-2.5 py-1.5 text-[10.5px] font-semibold text-slate-300 hover:text-[#7DD1FF]"
          >
            <span>Các mảnh thành phần ({item.elementFiles.length})</span>
            {piecesOpen ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
          {piecesOpen && (
            <div className="max-h-28 overflow-y-auto border-t border-slate-800 p-1.5">
              <div className="flex flex-wrap gap-1">
                {item.elementFiles.map((fn) => {
                  const activePiece = highlightedPieceFile === fn;
                  return (
                    <button
                      key={fn}
                      type="button"
                      onClick={() => onSelectPieceFile(activePiece ? null : fn)}
                      className={`rounded border px-1.5 py-0.5 font-mono text-[9.5px] transition ${
                        activePiece
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                          : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-[#7DD1FF]'
                      }`}
                    >
                      {fn.replace(/\.obj$/i, '')}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="mt-2.5 border-t border-slate-800 pt-2">
        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Luyện nhanh bộ phận này
        </p>
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => onQuickPractice('nameit')}
            className="rounded-md border border-[#3A404D] bg-[#272B33] px-2 py-1 text-[11px] font-semibold text-slate-200 hover:border-[#7DD1FF] hover:text-[#7DD1FF]"
          >
            Điền tên
          </button>
          <button
            type="button"
            onClick={() => onQuickPractice('mcq-name')}
            className="rounded-md border border-[#3A404D] bg-[#272B33] px-2 py-1 text-[11px] font-semibold text-[#7DD1FF] hover:border-[#7DD1FF]"
          >
            MCQ 2 · Tên
          </button>
          <button
            type="button"
            disabled={!canPracticeFunction}
            title={
              canPracticeFunction
                ? 'Hỏi chức năng của bộ phận này theo MCQ 2'
                : 'Hệ này chưa đủ 4 mục có mô tả tiếng Việt kiểm chứng'
            }
            onClick={() => onQuickPractice('mcq-function')}
            className="rounded-md border border-[#3A404D] bg-[#272B33] px-2 py-1 text-[11px] font-semibold text-[#7DD1FF] hover:border-[#7DD1FF] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Chức năng
          </button>
        </div>
      </div>

      {deepDivePlate && (
        <DeepDiveViewerModal
          plate={deepDivePlate}
          onClose={() => setDeepDivePlate(null)}
        />
      )}
    </div>
  );
}
