// File: src/components/atlas2d/Atlas2DApp.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileJson,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import type {
  SectionAtlasGroup,
  SectionIndex,
  SectionPlate,
  SectionPlateSummary,
  SectionProgressStore,
} from '../../types/sections';
import {
  SECTION_ATLAS_GROUPS,
  getAtlasGroupMeta,
  resolvePlateAtlasGroup,
} from '../../utils/sectionGroups';
import {
  getCachedSectionPlate,
  isLabelTestable,
  loadSectionIndex,
  loadSectionLabelsIndex,
  loadSectionPlate,
  resolvePlateImageUrl,
  type SectionLabelSearchEntry,
  type SectionLabelsIndex,
} from '../../utils/sectionsLoader';
import { loadSectionProgress } from '../../utils/sectionStorage';
import { normalizeAnswer } from '../../utils/matching';
import {
  clearRecentVisits,
  loadAtlas2DFilterPrefs,
  loadVisitHistory,
  recordRecentVisit,
  saveAtlas2DFilterPrefs,
  type VisitHistoryStore,
} from '../../utils/visitHistory';
import RecentVisitsBar from '../RecentVisitsBar';
import PlateNameItWorkspace from './PlateNameItWorkspace';

export interface Atlas2DAppProps {
  /** plateId đang mở từ route #/atlas-2d/<plateId>, hoặc null nếu ở trang danh sách */
  plateId: string | null;
  /** labelId cần soi sáng ngay khi mở tấm ảnh từ tìm kiếm chi tiết */
  highlightLabelId?: string | null;
}

type StatusFilter = 'all' | 'ready' | 'draft-labels' | 'empty';
type WorkspaceInitialMode = 'study' | 'nameit' | 'mcq-name' | 'mcq-fn' | 'editor';
type PlateProgressEntry = SectionProgressStore['plates'][string];

interface CustomPlateEntry {
  plate: SectionPlate;
  imageUrl?: string;
  initialMode: WorkspaceInitialMode;
}

interface PlateMasteryInfo {
  percent: number;
  masteredCount: number;
  hasProgress: boolean;
}

function safeDecodePlateId(rawId: string | null): string | null {
  if (!rawId) return null;
  try {
    return decodeURIComponent(rawId);
  } catch {
    return rawId;
  }
}

function getSummaryStatus(summary: SectionPlateSummary): Exclude<StatusFilter, 'all'> {
  const boxed = summary.boxedCount ?? 0;
  const pinned = summary.pinnedCount ?? 0;
  const labels = summary.labelCount ?? 0;
  if (boxed > 0 || pinned > 0) return 'ready';
  if (labels > 0) return 'draft-labels';
  return 'empty';
}

function shortenSourceFile(sourceFile: string | undefined): string {
  if (!sourceFile) return '';
  const normalized = sourceFile.replace(/\\/g, '/');
  const lastSegment = normalized.split('/').pop() ?? normalized;
  return lastSegment.replace(/\.(pdf|pptx|ppt|docx|zip)$/i, '');
}

function formatSourceOptionLabel(sourceFile: string, maxLen = 42): string {
  const clean = shortenSourceFile(sourceFile).replace(/_/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(' ');
  const trimmed = (lastSpace > maxLen * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s\-–—,(]+$/, '');
  return `${trimmed}…`;
}

function readPlateMasteryInfo(
  summary: SectionPlateSummary,
  progress: PlateProgressEntry | undefined
): PlateMasteryInfo {
  if (!progress || typeof progress !== 'object') {
    return { percent: 0, masteredCount: 0, hasProgress: false };
  }

  const raw = progress as unknown as Record<string, unknown>;
  const labelMapCandidate = raw.labels ?? raw.labelStats ?? raw.labelProgress;

  if (labelMapCandidate && typeof labelMapCandidate === 'object' && !Array.isArray(labelMapCandidate)) {
    const entries = Object.values(labelMapCandidate as Record<string, unknown>);
    if (entries.length > 0) {
      let masteredCount = 0;
      let attemptedCount = 0;

      for (const entry of entries) {
        if (!entry || typeof entry !== 'object') continue;
        const rec = entry as Record<string, unknown>;
        const correct = typeof rec.correct === 'number' ? rec.correct : 0;
        const wrong = typeof rec.wrong === 'number' ? rec.wrong : 0;
        const attempts = typeof rec.attempts === 'number' ? rec.attempts : correct + wrong;
        const streak = typeof rec.streak === 'number' ? rec.streak : 0;
        const explicitMastered = rec.mastered === true;

        if (attempts > 0 || correct > 0 || wrong > 0 || explicitMastered) {
          attemptedCount += 1;
        }
        if (explicitMastered || (correct > 0 && (streak >= 1 || correct >= wrong))) {
          masteredCount += 1;
        }
      }

      const denominator = Math.max(summary.labelCount ?? 0, entries.length);
      const percent = denominator > 0 ? Math.min(100, Math.round((masteredCount / denominator) * 100)) : 0;
      return {
        percent,
        masteredCount,
        hasProgress: attemptedCount > 0 || masteredCount > 0,
      };
    }
  }

  for (const key of ['masteryPercent', 'bestAccuracy', 'accuracy']) {
    const val = raw[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      const pct = val > 0 && val <= 1 ? Math.round(val * 100) : Math.round(val);
      return {
        percent: Math.max(0, Math.min(100, pct)),
        masteredCount: pct >= 80 ? Math.max(1, summary.labelCount ?? 1) : 0,
        hasProgress: true,
      };
    }
  }

  return { percent: 0, masteredCount: 0, hasProgress: false };
}

function buildSummaryFromPlate(plate: SectionPlate): SectionPlateSummary {
  let boxedCount = 0;
  let pinnedCount = 0;
  for (const label of plate.labels) {
    if (label.box) boxedCount += 1;
    if (label.pin) pinnedCount += 1;
  }

  return {
    plateId: plate.plateId,
    title: plate.title,
    fmaIds: [...plate.fmaIds],
    system: plate.system,
    category: plate.category,
    atlasGroup: resolvePlateAtlasGroup(plate),
    localOnly: plate.localOnly,
    sourceFile: plate.sourceFile,
    labelCount: plate.labels.length,
    boxedCount,
    pinnedCount,
  };
}

function readImageDimensions(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || 1200,
        height: img.naturalHeight || 900,
      });
    };
    img.onerror = () => {
      resolve({ width: 1200, height: 900 });
    };
    img.src = url;
  });
}

function parseUploadedPlateJson(raw: unknown): SectionPlate | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  if (typeof obj.plateId !== 'string' || !obj.plateId.trim()) return null;
  if (typeof obj.title !== 'string' || !obj.title.trim()) return null;
  if (typeof obj.image !== 'string' || !obj.image.trim()) return null;
  if (!Array.isArray(obj.labels)) return null;

  const width = typeof obj.width === 'number' && obj.width > 0 ? obj.width : 1200;
  const height = typeof obj.height === 'number' && obj.height > 0 ? obj.height : 900;
  const fmaIds = Array.isArray(obj.fmaIds)
    ? obj.fmaIds.filter((item): item is string => typeof item === 'string')
    : [];

  return {
    ...(obj as unknown as SectionPlate),
    plateId: obj.plateId.trim(),
    title: obj.title.trim(),
    image: obj.image.trim(),
    width,
    height,
    fmaIds,
    category:
      typeof obj.category === 'string' && obj.category.trim()
        ? (obj.category as SectionPlate['category'])
        : ('anatomy' as SectionPlate['category']),
    localOnly: Boolean(obj.localOnly),
    labels: obj.labels as SectionPlate['labels'],
  };
}

interface PlateCardProps {
  summary: SectionPlateSummary;
  accentColor: string;
  mastery: PlateMasteryInfo;
  overridePlate?: SectionPlate;
  overrideImageUrl?: string;
  onSelect: (plateId: string) => void;
}

function PlateCard({
  summary,
  accentColor,
  mastery,
  overridePlate,
  overrideImageUrl,
  onSelect,
}: PlateCardProps) {
  const cardRef = useRef<HTMLButtonElement>(null);
  const [resolvedThumb, setResolvedThumb] = useState<string | null>(() => {
    if (overrideImageUrl) return overrideImageUrl;
    if (overridePlate) return resolvePlateImageUrl(overridePlate);
    const cached = getCachedSectionPlate(summary.plateId, summary.localOnly);
    return cached ? resolvePlateImageUrl(cached) : null;
  });
  const [thumbFailed, setThumbFailed] = useState<boolean>(false);

  useEffect(() => {
    if (overrideImageUrl) {
      setResolvedThumb(overrideImageUrl);
      setThumbFailed(false);
      return;
    }
    if (overridePlate) {
      setResolvedThumb(resolvePlateImageUrl(overridePlate));
      setThumbFailed(false);
      return;
    }

    const cached = getCachedSectionPlate(summary.plateId, summary.localOnly);
    if (cached) {
      setResolvedThumb(resolvePlateImageUrl(cached));
      setThumbFailed(false);
      return;
    }

    const node = cardRef.current;
    if (!node) return;

    let cancelled = false;
    let requested = false;

    const triggerLoad = () => {
      if (requested || cancelled) return;
      requested = true;
      void loadSectionPlate({ plateId: summary.plateId, localOnly: summary.localOnly })
        .then((loaded) => {
          if (cancelled) return;
          setResolvedThumb(resolvePlateImageUrl(loaded));
          setThumbFailed(false);
        })
        .catch(() => {
          if (!cancelled) {
            setThumbFailed(true);
          }
        });
    };

    if (typeof IntersectionObserver === 'undefined') {
      triggerLoad();
      return () => {
        cancelled = true;
      };
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          triggerLoad();
        }
      },
      { rootMargin: '220px 0px' }
    );

    observer.observe(node);

    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [summary.plateId, summary.localOnly, overridePlate, overrideImageUrl]);

  const status = getSummaryStatus(summary);
  const labelCount = summary.labelCount ?? 0;
  const testableCount = Math.max(summary.boxedCount ?? 0, summary.pinnedCount ?? 0);
  const shortSource = shortenSourceFile(summary.sourceFile);

  return (
    <button
      ref={cardRef}
      type="button"
      onClick={() => onSelect(summary.plateId)}
      className="group flex flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#0f1623] text-left transition hover:border-[#7DD1FF]/60 hover:bg-[#131d2e] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7DD1FF]"
    >
      {/* Thumbnail Preview */}
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#0b0f17]">
        {resolvedThumb && !thumbFailed ? (
          <img
            src={resolvedThumb}
            alt={summary.title}
            loading="lazy"
            decoding="async"
            onError={() => setThumbFailed(true)}
            className="h-full w-full object-contain p-1.5 transition duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-slate-600">
            <ImageIcon className="h-7 w-7 opacity-60" />
            <span className="text-[10px] font-medium tracking-wide text-slate-500">
              {thumbFailed ? 'Chưa tải được ảnh' : 'Đang chờ xem trước'}
            </span>
          </div>
        )}

        <span
          className="absolute left-2 top-2 h-2 w-2 rounded-full ring-2 ring-[#0b0f17]"
          style={{ backgroundColor: accentColor }}
        />

        <div className="absolute right-2 top-2">
          {status === 'ready' && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-950/85 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 backdrop-blur-xs">
              <CheckCircle2 className="h-3 w-3" />
              Sẵn sàng Test ({testableCount})
            </span>
          )}
          {status === 'draft-labels' && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-950/85 px-2 py-0.5 text-[10px] font-semibold text-amber-200 backdrop-blur-xs">
              <Tag className="h-3 w-3" />
              {labelCount} nhãn chờ gắn hộp
            </span>
          )}
          {status === 'empty' && (
            <span className="inline-flex items-center rounded-full border border-slate-700/80 bg-slate-900/85 px-2 py-0.5 text-[10px] font-medium text-slate-400 backdrop-blur-xs">
              Chưa có nhãn
            </span>
          )}
        </div>
      </div>

      {/* Card Content */}
      <div className="flex flex-1 flex-col justify-between gap-2 p-3">
        <div className="space-y-1">
          <h3
            title={summary.title}
            className="line-clamp-2 text-xs font-semibold leading-snug text-slate-100 group-hover:text-[#7DD1FF]"
          >
            {summary.title}
          </h3>
          {shortSource && (
            <p title={summary.sourceFile} className="truncate text-[11px] text-slate-400">
              {shortSource}
            </p>
          )}
        </div>

        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="truncate font-mono text-[10px] text-slate-500">{summary.plateId}</span>
            {mastery.hasProgress && (
              <span className="shrink-0 font-semibold text-[#7DD1FF]">
                Thành thạo {mastery.percent}%
              </span>
            )}
          </div>
          {mastery.hasProgress && (
            <div className="h-1 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-[#7DD1FF] transition-all"
                style={{ width: `${mastery.percent}%` }}
              />
            </div>
          )}
        </div>
      </div>
    </button>
  );
}

export function Atlas2DApp({ plateId, highlightLabelId = null }: Atlas2DAppProps) {
  const localImageInputRef = useRef<HTMLInputElement>(null);
  const localJsonInputRef = useRef<HTMLInputElement>(null);
  const blobUrlsRef = useRef<Set<string>>(new Set());

  const [sectionIndex, setSectionIndex] = useState<SectionIndex | null>(null);
  const [indexLoading, setIndexLoading] = useState<boolean>(true);
  const [indexError, setIndexError] = useState<string | null>(null);
  const [indexReloadTick, setIndexReloadTick] = useState<number>(0);

  const [labelsIndex, setLabelsIndex] = useState<SectionLabelsIndex | null>(null);
  const [labelsIndexLoading, setLabelsIndexLoading] = useState<boolean>(false);
  const [labelsIndexError, setLabelsIndexError] = useState<string | null>(null);
  const [savedFilters] = useState(() => loadAtlas2DFilterPrefs());
  const [visitStore, setVisitStore] = useState<VisitHistoryStore>(() => loadVisitHistory());
  const [searchScope, setSearchScope] = useState<'plates' | 'labels'>(
    savedFilters.searchScope === 'labels' ? 'labels' : 'plates',
  );

  const [selectedGroup, setSelectedGroup] = useState<SectionAtlasGroup | 'ALL'>(() => {
    const g = savedFilters.selectedGroup;
    return g && g !== 'ALL' && SECTION_ATLAS_GROUPS.some((item) => item.id === g)
      ? (g as SectionAtlasGroup)
      : 'ALL';
  });
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedSourceFile, setSelectedSourceFile] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(() => {
    const s = savedFilters.statusFilter;
    return s === 'ready' || s === 'draft-labels' || s === 'empty' ? s : 'all';
  });

  useEffect(() => {
    saveAtlas2DFilterPrefs({ selectedGroup, statusFilter, searchScope });
  }, [selectedGroup, statusFilter, searchScope]);

  const [customPlates, setCustomPlates] = useState<Record<string, CustomPlateEntry>>({});
  const [editedPlates, setEditedPlates] = useState<Record<string, SectionPlate>>({});
  const [adHocPlateId, setAdHocPlateId] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);

  const [loadedPlate, setLoadedPlate] = useState<SectionPlate | null>(null);
  const [plateLoading, setPlateLoading] = useState<boolean>(false);
  const [plateError, setPlateError] = useState<string | null>(null);
  const [plateReloadTick, setPlateReloadTick] = useState<number>(0);

  const [progressStore, setProgressStore] = useState<SectionProgressStore>(() => loadSectionProgress());

  const normalizedRoutePlateId = useMemo(() => safeDecodePlateId(plateId), [plateId]);
  const activePlateId = normalizedRoutePlateId ?? adHocPlateId;

  useEffect(() => {
    if (!loadedPlate || loadedPlate.localOnly) return;
    const next = recordRecentVisit({
      id: `plate2d:${loadedPlate.plateId}`,
      kind: 'plate2d',
      title: loadedPlate.title,
      href: `#/atlas-2d/${encodeURIComponent(loadedPlate.plateId)}`,
    });
    setVisitStore(next);
  }, [loadedPlate]);

  useEffect(() => {
    if (!activePlateId) {
      setVisitStore(loadVisitHistory());
    }
  }, [activePlateId]);

  useEffect(() => {
    const urls = blobUrlsRef.current;
    return () => {
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
      urls.clear();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setIndexLoading(true);
    setIndexError(null);

    void loadSectionIndex()
      .then((data) => {
        if (cancelled) return;
        setSectionIndex(data);
        setIndexLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : 'Không thể tải danh mục ảnh 2D.';
        setIndexError(message);
        setIndexLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [indexReloadTick]);

  useEffect(() => {
    setProgressStore(loadSectionProgress());
  }, [activePlateId]);

  useEffect(() => {
    const handleFocus = () => {
      setProgressStore(loadSectionProgress());
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, []);

  useEffect(() => {
    if (normalizedRoutePlateId && adHocPlateId && normalizedRoutePlateId !== adHocPlateId) {
      setAdHocPlateId(null);
    }
  }, [normalizedRoutePlateId, adHocPlateId]);

  const navigateToList = useCallback(() => {
    setAdHocPlateId(null);
    setProgressStore(loadSectionProgress());
    if (window.location.hash !== '#/atlas-2d') {
      window.location.hash = '#/atlas-2d';
    }
  }, []);

  const navigateToPlate = useCallback((targetPlateId: string) => {
    setUploadNotice(null);
    const nextHash = `#/atlas-2d/${encodeURIComponent(targetPlateId)}`;
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
  }, []);

  const allSummaries = useMemo<SectionPlateSummary[]>(() => {
    const baseList = sectionIndex?.plates ?? [];
    const seenIds = new Set<string>();
    const merged: SectionPlateSummary[] = [];

    for (const item of baseList) {
      seenIds.add(item.plateId);
      const edited = editedPlates[item.plateId];
      if (edited) {
        merged.push({
          ...item,
          ...buildSummaryFromPlate(edited),
          atlasGroup: resolvePlateAtlasGroup(edited),
        });
      } else {
        merged.push({
          ...item,
          atlasGroup: resolvePlateAtlasGroup(item),
        });
      }
    }

    for (const custom of Object.values(customPlates)) {
      if (seenIds.has(custom.plate.plateId)) continue;
      const latest = editedPlates[custom.plate.plateId] ?? custom.plate;
      merged.unshift(buildSummaryFromPlate(latest));
    }

    return merged;
  }, [sectionIndex, editedPlates, customPlates]);

  const summaryById = useMemo(() => {
    const map = new Map<string, SectionPlateSummary>();
    for (const item of allSummaries) {
      map.set(item.plateId, item);
    }
    return map;
  }, [allSummaries]);

  const sortedGroups = useMemo(
    () => [...SECTION_ATLAS_GROUPS].sort((a, b) => a.order - b.order),
    []
  );

  const groupCounts = useMemo(() => {
    const counts: Record<SectionAtlasGroup, number> = {
      gi_organs: 0,
      glands_hepatobiliary: 0,
      vascular: 0,
      oral_pharynx_peritoneum: 0,
      histology: 0,
      embryology: 0,
      radiology: 0,
      lab_models: 0,
      other_systems: 0,
    };
    for (const item of allSummaries) {
      const grp = resolvePlateAtlasGroup(item);
      counts[grp] += 1;
    }
    return counts;
  }, [allSummaries]);

  const sourceFileOptions = useMemo(() => {
    const set = new Set<string>();
    for (const item of allSummaries) {
      if (item.sourceFile && item.sourceFile.trim()) {
        set.add(item.sourceFile.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [allSummaries]);

  const masteryByPlateId = useMemo(() => {
    const map = new Map<string, PlateMasteryInfo>();
    const platesProgress = progressStore.plates ?? {};
    for (const item of allSummaries) {
      map.set(item.plateId, readPlateMasteryInfo(item, platesProgress[item.plateId]));
    }
    return map;
  }, [allSummaries, progressStore]);

  const quickStats = useMemo(() => {
    let withLabels = 0;
    let readyForTest = 0;
    let masteredPlates = 0;

    for (const item of allSummaries) {
      const status = getSummaryStatus(item);
      if ((item.labelCount ?? 0) > 0) withLabels += 1;
      if (status === 'ready') readyForTest += 1;
      const m = masteryByPlateId.get(item.plateId);
      if (m && m.hasProgress && m.percent >= 80) {
        masteredPlates += 1;
      }
    }

    return {
      total: allSummaries.length,
      withLabels,
      readyForTest,
      masteredPlates,
    };
  }, [allSummaries, masteryByPlateId]);

  const filteredSummaries = useMemo(() => {
    const normQuery = normalizeAnswer(searchQuery.trim());
    const rawQueryLower = searchQuery.trim().toLowerCase();

    return allSummaries.filter((item) => {
      if (selectedGroup !== 'ALL' && resolvePlateAtlasGroup(item) !== selectedGroup) {
        return false;
      }
      if (selectedSourceFile !== 'ALL' && (item.sourceFile?.trim() ?? '') !== selectedSourceFile) {
        return false;
      }
      if (statusFilter !== 'all' && getSummaryStatus(item) !== statusFilter) {
        return false;
      }
      if (normQuery || rawQueryLower) {
        const haystackRaw = `${item.title} ${item.plateId} ${item.sourceFile ?? ''}`;
        const matchesNorm = normQuery ? normalizeAnswer(haystackRaw).includes(normQuery) : false;
        const matchesRaw = rawQueryLower ? haystackRaw.toLowerCase().includes(rawQueryLower) : false;
        if (!matchesNorm && !matchesRaw) return false;
      }
      return true;
    });
  }, [allSummaries, selectedGroup, selectedSourceFile, statusFilter, searchQuery]);

  const groupedFilteredSections = useMemo(() => {
    const byGroup = new Map<SectionAtlasGroup, SectionPlateSummary[]>();
    for (const group of sortedGroups) {
      byGroup.set(group.id, []);
    }
    for (const item of filteredSummaries) {
      const grp = resolvePlateAtlasGroup(item);
      byGroup.get(grp)?.push(item);
    }

    return sortedGroups
      .map((group) => ({
        group,
        items: byGroup.get(group.id) ?? [],
      }))
      .filter((entry) => entry.items.length > 0);
  }, [sortedGroups, filteredSummaries]);

  useEffect(() => {
    if (!activePlateId) {
      setLoadedPlate(null);
      setPlateLoading(false);
      setPlateError(null);
      return;
    }

    const edited = editedPlates[activePlateId];
    if (edited) {
      setLoadedPlate(edited);
      setPlateLoading(false);
      setPlateError(null);
      return;
    }

    const custom = customPlates[activePlateId];
    if (custom) {
      setLoadedPlate(custom.plate);
      setPlateLoading(false);
      setPlateError(null);
      return;
    }

    const summary = summaryById.get(activePlateId);
    if (!summary) {
      if (indexLoading) {
        setPlateLoading(true);
        return;
      }
      setLoadedPlate(null);
      setPlateLoading(false);
      setPlateError(`Không tìm thấy tấm ảnh có mã "${activePlateId}" trong danh mục Atlas 2D.`);
      return;
    }

    let cancelled = false;
    setPlateLoading(true);
    setPlateError(null);

    void loadSectionPlate({ plateId: summary.plateId, localOnly: summary.localOnly })
      .then((plateData) => {
        if (cancelled) return;
        setLoadedPlate(plateData);
        setPlateLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : 'Không thể tải dữ liệu tấm ảnh.';
        setPlateError(message);
        setPlateLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activePlateId, editedPlates, customPlates, summaryById, indexLoading, plateReloadTick]);

  const activeGroupNavigation = useMemo(() => {
    if (!activePlateId) return null;
    const currentSummary = summaryById.get(activePlateId);
    const groupId: SectionAtlasGroup = currentSummary
      ? resolvePlateAtlasGroup(currentSummary)
      : loadedPlate
        ? resolvePlateAtlasGroup(loadedPlate)
        : 'other_systems';

    const groupMeta = getAtlasGroupMeta(groupId);
    const siblings = allSummaries.filter((item) => resolvePlateAtlasGroup(item) === groupId);
    const index = siblings.findIndex((item) => item.plateId === activePlateId);

    return {
      groupMeta,
      siblings,
      index,
      prevId: index > 0 ? siblings[index - 1]?.plateId ?? null : null,
      nextId: index >= 0 && index < siblings.length - 1 ? siblings[index + 1]?.plateId ?? null : null,
    };
  }, [activePlateId, summaryById, loadedPlate, allSummaries]);

  const fallbackLabelTexts = useMemo<string[]>(() => {
    if (!activePlateId || !activeGroupNavigation) return [];
    const seen = new Set<string>();
    const results: string[] = [];

    for (const sibling of activeGroupNavigation.siblings) {
      if (sibling.plateId === activePlateId) continue;
      if (results.length >= 15) break;

      const cached =
        editedPlates[sibling.plateId] ??
        customPlates[sibling.plateId]?.plate ??
        getCachedSectionPlate(sibling.plateId, sibling.localOnly);
      if (!cached) continue;

      for (const lbl of cached.labels) {
        if (results.length >= 15) break;
        const text = lbl.text.trim();
        if (!text) continue;
        const key = normalizeAnswer(text) || text.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        results.push(text);
      }
    }

    return results;
  }, [activePlateId, activeGroupNavigation, editedPlates, customPlates]);

  const handlePlateChange = useCallback((nextPlate: SectionPlate) => {
    setEditedPlates((prev) => ({
      ...prev,
      [nextPlate.plateId]: nextPlate,
    }));
    setLoadedPlate(nextPlate);
  }, []);

  const handleLocalImagePicked = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      const objectUrl = URL.createObjectURL(file);
      blobUrlsRef.current.add(objectUrl);

      const dims = await readImageDimensions(objectUrl);
      const tempId = `local_${Date.now().toString(36)}`;
      const cleanTitle = file.name.replace(/\.[^.]+$/, '').trim() || 'Ảnh cục bộ';

      const tempPlate: SectionPlate = {
        plateId: tempId,
        title: cleanTitle,
        image: objectUrl,
        width: dims.width,
        height: dims.height,
        fmaIds: [],
        category: 'anatomy' as SectionPlate['category'],
        atlasGroup: 'other_systems',
        localOnly: true,
        attribution: `Ảnh cục bộ: ${file.name}`,
        sourceFile: file.name,
        labels: [],
      };

      setCustomPlates((prev) => ({
        ...prev,
        [tempId]: {
          plate: tempPlate,
          imageUrl: objectUrl,
          initialMode: 'editor',
        },
      }));
      setAdHocPlateId(tempId);
      setUploadNotice(null);
      navigateToPlate(tempId);
    },
    [navigateToPlate]
  );

  const handleJsonPlatePicked = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsedRaw: unknown = JSON.parse(String(reader.result ?? ''));
          const validPlate = parseUploadedPlateJson(parsedRaw);
          if (!validPlate) {
            setUploadNotice({
              kind: 'error',
              text: 'File JSON không đúng cấu trúc SectionPlate (cần có plateId, title, image và mảng labels).',
            });
            return;
          }

          const hasTestable = validPlate.labels.some((lbl) => isLabelTestable(lbl));
          const initialMode: WorkspaceInitialMode = hasTestable ? 'nameit' : 'editor';

          setCustomPlates((prev) => ({
            ...prev,
            [validPlate.plateId]: {
              plate: validPlate,
              initialMode,
            },
          }));
          setAdHocPlateId(validPlate.plateId);
          setUploadNotice(null);
          navigateToPlate(validPlate.plateId);
        } catch {
          setUploadNotice({
            kind: 'error',
            text: `Không thể đọc JSON từ "${file.name}". Vui lòng kiểm tra cú pháp file.`,
          });
        }
      };
      reader.readAsText(file);
    },
    [navigateToPlate]
  );

  const hasActiveFilters =
    selectedGroup !== 'ALL' ||
    searchQuery.trim().length > 0 ||
    selectedSourceFile !== 'ALL' ||
    statusFilter !== 'all';

  const resetAllFilters = useCallback(() => {
    setSelectedGroup('ALL');
    setSearchQuery('');
    setSelectedSourceFile('ALL');
    setStatusFilter('all');
  }, []);

  // Lazily fetch compact labels_index.json once user enters label-search mode
  useEffect(() => {
    if (searchScope !== 'labels' || labelsIndex) return;
    let cancelled = false;
    setLabelsIndexLoading(true);
    setLabelsIndexError(null);
    loadSectionLabelsIndex()
      .then((data) => {
        if (cancelled) return;
        setLabelsIndex(data);
        setLabelsIndexLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLabelsIndexError(
          err instanceof Error ? err.message : 'Không tải được chỉ mục chi tiết nhãn.'
        );
        setLabelsIndexLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [searchScope, labelsIndex]);

  // Ranked global search across all 2D labels + user-uploaded plates in memory
  const labelSearchResults = useMemo(() => {
    if (searchScope !== 'labels') {
      return { total: 0, items: [] as Array<SectionLabelSearchEntry & { plateTitle: string; group: SectionAtlasGroup }> };
    }
    const q = normalizeAnswer(searchQuery);
    const pool: SectionLabelSearchEntry[] = [];
    const overriddenPlateIds = new Set<string>([
      ...Object.keys(editedPlates),
      ...Object.keys(customPlates),
    ]);
    if (labelsIndex) {
      for (const row of labelsIndex.labels) {
        if (!overriddenPlateIds.has(row.p)) pool.push(row);
      }
    }
    for (const p of Object.values(editedPlates)) {
      for (const l of p.labels) {
        pool.push({
          p: p.plateId,
          id: l.id,
          t: l.text,
          ok: isLabelTestable(l) ? 1 : 0,
          s: l.synonyms,
          sg: l.sourceGroup,
          f: l.fmaId ?? undefined,
        });
      }
    }
    for (const entry of Object.values(customPlates)) {
      if (editedPlates[entry.plate.plateId]) continue;
      for (const l of entry.plate.labels) {
        pool.push({
          p: entry.plate.plateId,
          id: l.id,
          t: l.text,
          ok: isLabelTestable(l) ? 1 : 0,
          s: l.synonyms,
          sg: l.sourceGroup,
          f: l.fmaId ?? undefined,
        });
      }
    }

    const scored: Array<{
      item: SectionLabelSearchEntry & { plateTitle: string; group: SectionAtlasGroup };
      rank: number;
      len: number;
    }> = [];
    for (const row of pool) {
      const summary = summaryById.get(row.p);
      if (!summary) continue;
      const group = resolvePlateAtlasGroup(summary);
      if (selectedGroup !== 'ALL' && group !== selectedGroup) continue;
      if (selectedSourceFile !== 'ALL' && summary.sourceFile !== selectedSourceFile) continue;
      if (statusFilter === 'ready' && row.ok !== 1) continue;
      if (statusFilter === 'draft-labels' && row.ok === 1) continue;

      const textNorm = normalizeAnswer(row.t);
      if (!q) {
        scored.push({ item: { ...row, plateTitle: summary.title, group }, rank: 0, len: textNorm.length });
        continue;
      }
      const synNorm = (row.s ?? []).map(normalizeAnswer).join(' ');
      const sgNorm = normalizeAnswer(row.sg ?? '');
      const fNorm = normalizeAnswer(row.f ?? '');
      const hay = `${textNorm} ${synNorm} ${sgNorm} ${fNorm}`;
      if (!hay.includes(q)) continue;
      let rank = 4;
      if (textNorm === q) rank = 0;
      else if (textNorm.startsWith(q)) rank = 1;
      else if (textNorm.split(/\s+/).some((w) => w === q)) rank = 2;
      else if (textNorm.includes(q)) rank = 3;
      scored.push({
        item: { ...row, plateTitle: summary.title, group },
        rank,
        len: textNorm.length,
      });
    }
    if (q) {
      scored.sort((a, b) => a.rank - b.rank || a.len - b.len || a.item.t.localeCompare(b.item.t, 'vi'));
    }
    return {
      total: scored.length,
      items: scored.slice(0, 80).map((s) => s.item),
    };
  }, [searchScope, searchQuery, labelsIndex, editedPlates, customPlates, summaryById, selectedGroup, selectedSourceFile, statusFilter]);

  const activeCustomEntry = activePlateId ? customPlates[activePlateId] : undefined;
  const activeInitialMode: WorkspaceInitialMode = highlightLabelId
    ? 'study'
    : activeCustomEntry
      ? activeCustomEntry.initialMode
      : loadedPlate && loadedPlate.labels.some((lbl) => isLabelTestable(lbl))
        ? 'nameit'
        : 'study';

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#0b0f17] text-slate-100">
      <header className="flex shrink-0 items-center justify-between gap-1.5 border-b border-slate-800 bg-[#0f1623] px-2.5 py-2 sm:flex-wrap sm:gap-2 sm:px-4 sm:py-2.5">
        <div className="flex items-center gap-1.5 sm:flex-wrap sm:gap-2">
          <a
            href="#/atlas"
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-700 bg-[#0b0f17] px-2 py-1.5 text-xs font-medium text-slate-200 transition hover:border-[#7DD1FF]/60 hover:text-[#7DD1FF] sm:gap-1.5 sm:px-2.5"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">3D Organ Atlas</span>
            <span className="sm:hidden">3D</span>
          </a>

          <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-[#7DD1FF]/45 bg-[#7DD1FF]/15 px-2 py-1.5 text-xs font-semibold text-[#7DD1FF] sm:gap-1.5 sm:px-2.5">
            <Layers className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Atlas 2D (đang mở)</span>
            <span className="sm:hidden">Atlas 2D</span>
          </span>

          <a
            href="#/hub/tieu-hoa"
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-700 bg-[#0b0f17] px-2 py-1.5 text-xs font-medium text-slate-200 transition hover:border-[#7DD1FF]/60 hover:text-[#7DD1FF] sm:gap-1.5 sm:px-2.5"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#7DD1FF]" />
            <span className="hidden sm:inline">Module (4)</span>
            <span className="sm:hidden">Hub</span>
          </a>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400">
          {!activePlateId && !indexLoading && sectionIndex && (
            <span className="hidden sm:inline">
              {filteredSummaries.length}/{quickStats.total} ảnh đang hiển thị
            </span>
          )}
        </div>
      </header>

      <input
        ref={localImageInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => {
          void handleLocalImagePicked(e);
        }}
        className="hidden"
      />
      <input
        ref={localJsonInputRef}
        type="file"
        accept="application/json,.json"
        onChange={handleJsonPlatePicked}
        className="hidden"
      />

      {activePlateId ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="flex shrink-0 items-center justify-between gap-1.5 border-b border-slate-800 bg-[#0b0f17] px-2.5 py-1 text-xs sm:flex-wrap sm:gap-2 sm:px-4 sm:py-1.5">
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={navigateToList}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-800 bg-[#0f1623] px-2 py-1 text-slate-300 transition hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Thư viện Atlas 2D</span>
                <span className="sm:hidden">Thư viện</span>
              </button>

              {activeGroupNavigation && (
                <>
                  <span className="hidden text-slate-600 sm:inline">/</span>
                  <span className="hidden items-center gap-1.5 truncate text-slate-300 sm:inline-flex">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: activeGroupNavigation.groupMeta.accent }}
                    />
                    <span className="truncate font-medium">
                      {activeGroupNavigation.groupMeta.shortLabel}
                    </span>
                  </span>
                  {activeGroupNavigation.index >= 0 && (
                    <span className="shrink-0 rounded bg-slate-800/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-400 sm:text-[11px]">
                      {activeGroupNavigation.index + 1}/{activeGroupNavigation.siblings.length}
                      <span className="hidden sm:inline"> trong nhóm</span>
                    </span>
                  )}
                </>
              )}
            </div>

            {activeGroupNavigation && activeGroupNavigation.siblings.length > 1 && (
              <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
                <button
                  type="button"
                  disabled={!activeGroupNavigation.prevId}
                  aria-label="Ảnh trước"
                  onClick={() => {
                    if (activeGroupNavigation.prevId) {
                      navigateToPlate(activeGroupNavigation.prevId);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#0f1623] px-2 py-1 text-xs font-medium text-slate-200 transition hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF] disabled:cursor-not-allowed disabled:opacity-40 sm:px-2.5"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Ảnh trước</span>
                </button>
                <button
                  type="button"
                  disabled={!activeGroupNavigation.nextId}
                  aria-label="Ảnh sau"
                  onClick={() => {
                    if (activeGroupNavigation.nextId) {
                      navigateToPlate(activeGroupNavigation.nextId);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#0f1623] px-2 py-1 text-xs font-medium text-slate-200 transition hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF] disabled:cursor-not-allowed disabled:opacity-40 sm:px-2.5"
                >
                  <span className="hidden sm:inline">Ảnh sau</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-hidden">
            {plateLoading ? (
              <div className="flex h-full flex-col items-center justify-center gap-3 text-slate-400">
                <Loader2 className="h-7 w-7 animate-spin text-[#7DD1FF]" />
                <p className="text-sm">Đang tải dữ liệu tấm ảnh 2D...</p>
              </div>
            ) : plateError || !loadedPlate ? (
              <div className="flex h-full items-center justify-center p-6">
                <div className="max-w-md space-y-3 rounded-2xl border border-rose-500/35 bg-[#0f1623] p-5 text-center">
                  <AlertCircle className="mx-auto h-8 w-8 text-rose-400" />
                  <h2 className="text-base font-semibold text-slate-100">
                    Không thể mở tấm ảnh
                  </h2>
                  <p className="text-xs leading-relaxed text-slate-300">
                    {plateError ?? 'Dữ liệu tấm ảnh không khả dụng.'}
                  </p>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setPlateReloadTick((n) => n + 1)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#7DD1FF] px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-300"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Thử lại
                    </button>
                    <button
                      type="button"
                      onClick={navigateToList}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0b0f17] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-600"
                    >
                      Về danh sách
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <PlateNameItWorkspace
                key={loadedPlate.plateId}
                plate={loadedPlate}
                imageUrl={activeCustomEntry?.imageUrl}
                fallbackLabelTexts={fallbackLabelTexts}
                onPlateChange={handlePlateChange}
                onBack={navigateToList}
                initialMode={activeInitialMode}
                initialHighlightLabelId={highlightLabelId}
              />
            )}
          </div>
        </div>
      ) : (
        <main className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-7xl space-y-5 px-4 py-5">
            <section className="flex flex-col gap-4 rounded-2xl border border-slate-800 bg-[#0f1623] p-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-2">
                <div className="space-y-1">
                  <h1 className="text-lg font-bold tracking-tight text-slate-100">
                    Thư viện Atlas 2D &amp; Luyện tập Name-It
                  </h1>
                  <p className="text-xs text-slate-400">
                    Học giải phẫu, mô học, phôi thai và CĐHA qua hình ảnh 2D độc lập (tiến độ lưu riêng).
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`#/atlas-2d/quiz${selectedGroup !== 'ALL' ? `?group=${encodeURIComponent(selectedGroup)}` : ''}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-amber-500/15 transition hover:bg-amber-300"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Bổ sung 2D · Chạy Name It liên tục
                    {selectedGroup !== 'ALL' ? ' (nhóm đang lọc)' : ''}
                  </a>
                  <a
                    href="#/atlas-2d/masking"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-teal-400/50 bg-teal-500/15 px-3.5 py-2 text-xs font-bold text-teal-200 transition hover:bg-teal-500/25"
                  >
                    <Layers className="h-3.5 w-3.5 text-teal-300" />
                    Masking Studio · Mô hình lab (22)
                  </a>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-800 bg-[#0b0f17] px-3 py-2">
                  <div className="text-[11px] text-slate-400">Tổng số ảnh</div>
                  <div className="mt-0.5 text-base font-bold text-slate-100">
                    {quickStats.total}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#0b0f17] px-3 py-2">
                  <div className="text-[11px] text-slate-400">Đã có nhãn</div>
                  <div className="mt-0.5 text-base font-bold text-amber-300">
                    {quickStats.withLabels}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#0b0f17] px-3 py-2">
                  <div className="text-[11px] text-slate-400">Sẵn sàng Test</div>
                  <div className="mt-0.5 text-base font-bold text-emerald-400">
                    {quickStats.readyForTest}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#0b0f17] px-3 py-2">
                  <div className="text-[11px] text-slate-400">Đã thuộc</div>
                  <div className="mt-0.5 text-base font-bold text-[#7DD1FF]">
                    {quickStats.masteredPlates}
                  </div>
                </div>
              </div>
            </section>

            <RecentVisitsBar
              store={visitStore}
              onClear={() => setVisitStore(clearRecentVisits())}
            />

            {uploadNotice && (
              <div
                className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                  uploadNotice.kind === 'error'
                    ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                    : 'border-sky-500/40 bg-sky-500/10 text-sky-200'
                }`}
              >
                <span className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  {uploadNotice.text}
                </span>
                <button
                  type="button"
                  onClick={() => setUploadNotice(null)}
                  className="rounded p-0.5 hover:bg-slate-800"
                  aria-label="Đóng thông báo"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <section className="space-y-3 rounded-2xl border border-slate-800 bg-[#0f1623] p-3 sm:p-4">
              <div className="no-scrollbar flex flex-nowrap gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
                <button
                  type="button"
                  onClick={() => setSelectedGroup('ALL')}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition ${
                    selectedGroup === 'ALL'
                      ? 'border-[#7DD1FF] bg-[#7DD1FF] text-slate-950'
                      : 'border-slate-800 bg-[#0b0f17] text-slate-300 hover:border-slate-700 hover:text-slate-100'
                  }`}
                >
                  <span>Tất cả</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                      selectedGroup === 'ALL'
                        ? 'bg-slate-950/20 text-slate-950'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {quickStats.total}
                  </span>
                </button>

                {sortedGroups.map((group) => {
                  const isActive = selectedGroup === group.id;
                  const count = groupCounts[group.id];
                  return (
                    <button
                      key={group.id}
                      type="button"
                      onClick={() => setSelectedGroup(group.id)}
                      title={group.description}
                      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition ${
                        isActive
                          ? 'border-[#7DD1FF] bg-[#7DD1FF]/20 text-[#7DD1FF]'
                          : 'border-slate-800 bg-[#0b0f17] text-slate-300 hover:border-slate-700 hover:text-slate-100'
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: group.accent }}
                      />
                      <span>{group.shortLabel}</span>
                      <span className="rounded-full bg-slate-800/90 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-2">
                <div className="inline-flex shrink-0 items-center rounded-lg border border-slate-700 bg-[#0b0f17] p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setSearchScope('plates')}
                    className={`rounded-md px-2.5 py-1 transition ${
                      searchScope === 'plates'
                        ? 'bg-[#7DD1FF] text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Tìm ảnh
                  </button>
                  <button
                    type="button"
                    onClick={() => setSearchScope('labels')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition ${
                      searchScope === 'labels'
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-amber-200 hover:text-white'
                    }`}
                    title={`Tìm trực tiếp tên chi tiết giải phẫu trong tất cả ${quickStats.total} ảnh 2D và nhảy thẳng tới soi sáng vị trí đó`}
                  >
                    <Sparkles className="h-3 w-3" />
                    Tìm chi tiết nhãn
                    {labelsIndex ? ` (${labelsIndex.count})` : ''}
                  </button>
                </div>

                <div className="relative w-full min-w-0 sm:min-w-[220px] sm:flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      searchScope === 'labels'
                        ? 'Gõ chi tiết cần soi (vd: tinh mach cua, tuy, co hoanh)…'
                        : 'Tìm tên ảnh, plateId hoặc nguồn (gõ không dấu)...'
                    }
                    className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] py-1.5 pl-8 pr-8 text-xs text-slate-100 placeholder-slate-500 focus:border-[#7DD1FF] focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Xóa từ khóa"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <select
                  aria-label="Lọc theo nguồn tài liệu"
                  value={selectedSourceFile}
                  onChange={(e) => setSelectedSourceFile(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-2.5 py-1.5 text-xs text-slate-200 focus:border-[#7DD1FF] focus:outline-none sm:w-auto sm:max-w-[220px]"
                >
                  <option value="ALL">Tất cả nguồn tài liệu</option>
                  {sourceFileOptions.map((src) => (
                    <option key={src} value={src} title={shortenSourceFile(src)}>
                      {formatSourceOptionLabel(src)}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Lọc theo trạng thái nhãn"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                  className="rounded-lg border border-slate-700 bg-[#0b0f17] px-2.5 py-1.5 text-xs text-slate-200 focus:border-[#7DD1FF] focus:outline-none"
                >
                  <option value="all">Mọi trạng thái</option>
                  <option value="ready">Sẵn sàng Test</option>
                  <option value="draft-labels">Có nhãn chờ gắn hộp</option>
                  <option value="empty">Chưa có nhãn</option>
                </select>

                <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
                  <button
                    type="button"
                    onClick={() => localImageInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#7DD1FF] px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-300"
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    + Nạp ảnh cục bộ
                  </button>
                  <button
                    type="button"
                    onClick={() => localJsonInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0b0f17] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF]"
                  >
                    <FileJson className="h-3.5 w-3.5" />
                    + Nạp JSON plate
                  </button>
                </div>
              </div>
            </section>

            {searchScope === 'labels' ? (
              <section className="space-y-3 rounded-2xl border border-amber-400/35 bg-[#0f1623] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
                  <div>
                    <h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-100">
                      <Sparkles className="h-4 w-4 text-amber-400" />
                      {searchQuery.trim()
                        ? `Kết quả tìm chi tiết nhãn (${labelSearchResults.total} khớp${labelSearchResults.total > 80 ? ', hiện 80 đầu' : ''})`
                        : `Tất cả chú giải / chi tiết nhãn (${labelSearchResults.total}${labelSearchResults.total > 80 ? ', hiện 80 đầu — gõ từ khóa để lọc nhanh' : ''})`}
                    </h2>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Bấm vào bất kỳ chi tiết nào để mở thẳng tấm ảnh và soi sáng đúng vị trí đó.
                    </p>
                  </div>
                </div>

                {labelsIndexLoading ? (
                  <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-400">
                    <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
                    Đang nạp chỉ mục chú giải 2D...
                  </div>
                ) : labelsIndexError ? (
                  <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 text-xs text-rose-200">
                    {labelsIndexError}
                  </div>
                ) : labelSearchResults.items.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-400">
                    Không tìm thấy chi tiết nhãn nào khớp &ldquo;{searchQuery}&rdquo;.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {labelSearchResults.items.map((item) => {
                      const grpMeta = getAtlasGroupMeta(item.group);
                      return (
                        <button
                          key={`${item.p}::${item.id}`}
                          type="button"
                          onClick={() => {
                            if (typeof window !== 'undefined') {
                              window.location.hash = `#/atlas-2d/${encodeURIComponent(item.p)}?highlight=${encodeURIComponent(item.id)}`;
                            }
                          }}
                          className="group flex items-start gap-2.5 rounded-xl border border-slate-800 bg-[#0b0f17] p-3 text-left transition hover:border-amber-400/70 hover:bg-[#131d2e]"
                        >
                          <span
                            className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: grpMeta.accent }}
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="text-xs font-bold leading-snug text-slate-100 group-hover:text-amber-200">
                              {item.t}
                            </div>
                            <div className="truncate text-[11px] text-slate-400">
                              {item.plateTitle}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                              <span
                                className={`rounded px-1.5 py-0.5 font-semibold ${
                                  item.ok === 1
                                    ? 'bg-emerald-500/15 text-emerald-300'
                                    : 'bg-amber-500/15 text-amber-300'
                                }`}
                              >
                                {item.ok === 1 ? 'Soi được vị trí' : 'Chỉ chú giải'}
                              </span>
                              {item.sg && (
                                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
                                  {item.sg}
                                </span>
                              )}
                              {item.s && item.s.length > 0 && (
                                <span className="truncate text-slate-500">
                                  {item.s.slice(0, 2).join(', ')}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            ) : indexLoading ? (
              <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-slate-800 bg-[#0f1623] py-16 text-slate-400">
                <Loader2 className="h-7 w-7 animate-spin text-[#7DD1FF]" />
                <p className="text-sm">Đang tải danh mục Atlas 2D...</p>
              </div>
            ) : indexError ? (
              <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-rose-500/35 bg-[#0f1623] py-12 text-center">
                <AlertCircle className="h-8 w-8 text-rose-400" />
                <p className="text-sm text-rose-200">{indexError}</p>
                <button
                  type="button"
                  onClick={() => setIndexReloadTick((n) => n + 1)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#7DD1FF] px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-300"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Thử lại
                </button>
              </div>
            ) : groupedFilteredSections.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-slate-800 bg-[#0f1623] py-14 text-center">
                <p className="text-sm font-medium text-slate-200">
                  Không có tấm ảnh nào khớp bộ lọc hiện tại.
                </p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0b0f17] px-3 py-1.5 text-xs font-medium text-[#7DD1FF] hover:border-[#7DD1FF]/50"
                  >
                    Đặt lại bộ lọc
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-7 pb-8">
                {groupedFilteredSections.map(({ group, items }) => (
                  <section key={group.id} className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="h-4 w-1.5 rounded-full"
                          style={{ backgroundColor: group.accent }}
                        />
                        <div>
                          <h2 className="text-sm font-bold text-slate-100">
                            {group.label}
                          </h2>
                          <p className="text-[11px] text-slate-400">{group.description}</p>
                        </div>
                      </div>
                      <span
                        className="rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold"
                        style={{
                          borderColor: `${group.accent}55`,
                          backgroundColor: `${group.accent}18`,
                          color: group.accent,
                        }}
                      >
                        {items.length} ảnh
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                      {items.map((summary) => (
                        <PlateCard
                          key={summary.plateId}
                          summary={summary}
                          accentColor={group.accent}
                          mastery={
                            masteryByPlateId.get(summary.plateId) ?? {
                              percent: 0,
                              masteredCount: 0,
                              hasProgress: false,
                            }
                          }
                          overridePlate={
                            editedPlates[summary.plateId] ?? customPlates[summary.plateId]?.plate
                          }
                          overrideImageUrl={customPlates[summary.plateId]?.imageUrl}
                          onSelect={navigateToPlate}
                        />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>
        </main>
      )}
    </div>
  );
}

export default Atlas2DApp;
