import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileJson,
  ImagePlus,
  Loader2,
  MapPin,
  MousePointer2,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import type {
  NormalizedBox,
  NormalizedPoint,
  SectionIndex,
  SectionLabel,
  SectionPlate,
  SectionPlateSummary,
} from '../../types/sections';
import {
  clampNormalizedBox,
  clampNormalizedPoint,
  loadSectionIndex,
  loadSectionPlate,
  normalizeBoxFromPoints,
  resolvePlateImageUrl,
} from '../../utils/sectionsLoader';
import {
  MASK_SCOPE_OPTIONS,
  MASK_THEME_OPTIONS,
  getMaskColors,
  isRecognizableLandmarkLabel,
  loadMaskScope,
  loadMaskTheme,
  saveMaskScope,
  saveMaskTheme,
  shouldCoverBox,
  type MaskScopeMode,
  type MaskThemeId,
} from '../../utils/maskStyle';
import { resolvePlateAtlasGroup } from '../../utils/sectionGroups';
import { normalizeAnswer } from '../../utils/matching';
import {
  LAB_MODEL_DIGESTIVE_CHECKLIST,
  type LabChecklistItem,
} from '../../data/labModelChecklist';
import { recordRecentVisit } from '../../utils/visitHistory';

type StudioTool = 'select' | 'box' | 'pin';
type ListFilter = 'all' | 'box' | 'pin' | 'draft';
type RightTab = 'labels' | 'checklist';

const DRAFTS_STORAGE_KEY = 'organ_atlas_lab_mask_drafts_v1';

export interface ModelMaskingStudioProps {
  initialPlateId?: string | null;
}

function loadDrafts(): Record<string, SectionPlate> {
  try {
    const raw = window.localStorage.getItem(DRAFTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, SectionPlate>) : {};
  } catch {
    return {};
  }
}

function saveDrafts(drafts: Record<string, SectionPlate>): void {
  try {
    window.localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(drafts));
  } catch {
    // Ignore storage quota issues
  }
}

function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2) + '\n'], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ModelMaskingStudio({ initialPlateId = null }: ModelMaskingStudioProps) {
  const [index, setIndex] = useState<SectionIndex | null>(null);
  const [loadingIndex, setLoadingIndex] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [drafts, setDrafts] = useState<Record<string, SectionPlate>>(() => loadDrafts());
  const [customImages, setCustomImages] = useState<Record<string, string>>({});
  const objectUrlsRef = useRef<string[]>([]);

  const [selectedPlateId, setSelectedPlateId] = useState<string | null>(initialPlateId);
  const [basePlate, setBasePlate] = useState<SectionPlate | null>(null);
  const [loadingPlate, setLoadingPlate] = useState(false);

  const [listFilter, setListFilter] = useState<ListFilter>('all');
  const [listSearch, setListSearch] = useState('');
  const [rightTab, setRightTab] = useState<RightTab>('labels');
  const [mobilePane, setMobilePane] = useState<'list' | 'stage' | 'panel'>('stage');
  const [checklistSearch, setChecklistSearch] = useState('');

  const [tool, setTool] = useState<StudioTool>('select');
  const [selectedLabelId, setSelectedLabelId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

  const [previewMask, setPreviewMask] = useState(false);
  const [maskTheme, setMaskTheme] = useState<MaskThemeId>(() => loadMaskTheme());
  const [maskScope, setMaskScope] = useState<MaskScopeMode>(() => loadMaskScope());
  const [toast, setToast] = useState<string | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragStart, setDragStart] = useState<NormalizedPoint | null>(null);
  const [dragNow, setDragNow] = useState<NormalizedPoint | null>(null);
  const [movingPinId, setMovingPinId] = useState<string | null>(null);

  const flashToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      for (const u of objectUrlsRef.current) URL.revokeObjectURL(u);
      objectUrlsRef.current = [];
    };
  }, []);

  useEffect(() => {
    saveDrafts(drafts);
  }, [drafts]);

  useEffect(() => {
    let cancelled = false;
    setLoadingIndex(true);
    loadSectionIndex()
      .then((idx) => {
        if (cancelled) return;
        setIndex(idx);
        setLoadingIndex(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setErrorMsg(err instanceof Error ? err.message : 'Không tải được index.json');
        setLoadingIndex(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const labSummaries = useMemo<SectionPlateSummary[]>(() => {
    const builtIn = (index?.plates ?? []).filter(
      (s) => resolvePlateAtlasGroup(s) === 'lab_models',
    );
    const seen = new Set(builtIn.map((s) => s.plateId));
    const extras: SectionPlateSummary[] = [];
    for (const d of Object.values(drafts)) {
      if (!seen.has(d.plateId) && d.atlasGroup === 'lab_models') {
        extras.push({
          plateId: d.plateId,
          title: d.title,
          fmaIds: d.fmaIds,
          system: d.system,
          category: d.category,
          atlasGroup: 'lab_models',
          labelCount: d.labels.length,
          boxedCount: d.labels.filter((l) => l.box).length,
          pinnedCount: d.labels.filter((l) => l.pin).length,
          localOnly: d.localOnly,
        });
      }
    }
    return [...builtIn, ...extras];
  }, [index, drafts]);

  useEffect(() => {
    if (selectedPlateId && labSummaries.some((s) => s.plateId === selectedPlateId)) return;
    if (labSummaries.length > 0) {
      setSelectedPlateId(labSummaries[0].plateId);
    }
  }, [labSummaries, selectedPlateId]);

  useEffect(() => {
    if (!selectedPlateId) {
      setBasePlate(null);
      return;
    }
    const summary = labSummaries.find((s) => s.plateId === selectedPlateId);
    if (!summary || customImages[selectedPlateId]) {
      setBasePlate(drafts[selectedPlateId] ?? null);
      setLoadingPlate(false);
      return;
    }
    let cancelled = false;
    setLoadingPlate(true);
    loadSectionPlate(summary)
      .then((p) => {
        if (cancelled) return;
        setBasePlate(p);
        setSelectedLabelId((prev) =>
          p.labels.some((l) => l.id === prev) ? prev : (p.labels[0]?.id ?? null),
        );
        setLoadingPlate(false);
      })
      .catch(() => {
        if (!cancelled) {
          setBasePlate(drafts[selectedPlateId] ?? null);
          setLoadingPlate(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedPlateId, labSummaries, customImages]); // eslint-disable-line react-hooks/exhaustive-deps

  const activePlate = useMemo<SectionPlate | null>(() => {
    if (!selectedPlateId) return null;
    return drafts[selectedPlateId] ?? basePlate;
  }, [selectedPlateId, drafts, basePlate]);

  useEffect(() => {
    if (!activePlate || activePlate.localOnly) return;
    recordRecentVisit({
      id: `masking:${activePlate.plateId}`,
      kind: 'masking',
      title: activePlate.title,
      href: `#/atlas-2d/masking?plate=${encodeURIComponent(activePlate.plateId)}`,
    });
  }, [activePlate?.plateId]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeImageUrl = useMemo(() => {
    if (!activePlate) return '';
    return customImages[activePlate.plateId] ?? resolvePlateImageUrl(activePlate);
  }, [activePlate, customImages]);

  const hasDraft = Boolean(activePlate && drafts[activePlate.plateId]);

  const updateActivePlate = useCallback(
    (updater: (prev: SectionPlate) => SectionPlate) => {
      if (!activePlate) return;
      const next = updater(activePlate);
      setDrafts((prev) => ({ ...prev, [next.plateId]: next }));
    },
    [activePlate],
  );

  const selectedLabel = useMemo<SectionLabel | null>(
    () => activePlate?.labels.find((l) => l.id === selectedLabelId) ?? null,
    [activePlate, selectedLabelId],
  );

  const filteredSummaries = useMemo(() => {
    const q = normalizeAnswer(listSearch);
    return labSummaries.filter((s) => {
      const effective = drafts[s.plateId];
      const boxed = effective ? effective.labels.filter((l) => l.box).length : (s.boxedCount ?? 0);
      const pinned = effective ? effective.labels.filter((l) => l.pin).length : (s.pinnedCount ?? 0);
      const total = effective ? effective.labels.length : (s.labelCount ?? 0);
      if (listFilter === 'box' && boxed === 0) return false;
      if (listFilter === 'pin' && pinned === 0) return false;
      if (listFilter === 'draft' && !(total > 0 && boxed === 0 && pinned === 0)) return false;
      if (q && !normalizeAnswer(`${s.title} ${s.plateId}`).includes(q)) return false;
      return true;
    });
  }, [labSummaries, drafts, listFilter, listSearch]);

  const filteredChecklist = useMemo(() => {
    const q = normalizeAnswer(checklistSearch);
    if (!q) return LAB_MODEL_DIGESTIVE_CHECKLIST;
    return LAB_MODEL_DIGESTIVE_CHECKLIST.filter((item) =>
      normalizeAnswer(`${item.text} ${item.sourceGroup} ${(item.synonyms ?? []).join(' ')}`).includes(q),
    );
  }, [checklistSearch]);

  const toNormalizedPoint = useCallback((clientX: number, clientY: number): NormalizedPoint | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return clampNormalizedPoint({
      x: (clientX - rect.left) / rect.width,
      y: (clientY - rect.top) / rect.height,
    });
  }, []);

  const handleAddLabelFromChecklist = useCallback(
    (item: LabChecklistItem) => {
      if (!activePlate) return;
      const newId = `${activePlate.plateId}_l${Date.now().toString(36)}`;
      const created: SectionLabel = {
        id: newId,
        text: item.text,
        box: null,
        pin: null,
        core: true,
        sourceGroup: item.sourceGroup,
        synonyms: item.synonyms,
        note: item.note,
      };
      updateActivePlate((prev) => ({ ...prev, labels: [...prev.labels, created] }));
      setSelectedLabelId(newId);
      setRightTab('labels');
      flashToast(`Đã thêm nhãn "${item.text}" — kéo Box hoặc bấm đặt Pin lên ảnh.`);
    },
    [activePlate, updateActivePlate, flashToast],
  );

  const handleAddBlankLabel = useCallback(() => {
    if (!activePlate) return;
    const nextIdx = activePlate.labels.length + 1;
    const newId = `${activePlate.plateId}_l${Date.now().toString(36)}`;
    const created: SectionLabel = {
      id: newId,
      text: `Nhãn mới ${nextIdx}`,
      box: null,
      pin: null,
      core: false,
      sourceGroup: 'Tiêu hóa',
    };
    updateActivePlate((prev) => ({ ...prev, labels: [...prev.labels, created] }));
    setSelectedLabelId(newId);
    setRightTab('labels');
  }, [activePlate, updateActivePlate]);

  const handleUpdateLabel = useCallback(
    (labelId: string, patch: Partial<SectionLabel>) => {
      updateActivePlate((prev) => ({
        ...prev,
        labels: prev.labels.map((l) => (l.id === labelId ? { ...l, ...patch } : l)),
      }));
    },
    [updateActivePlate],
  );

  const handleDeleteLabel = useCallback(
    (labelId: string) => {
      updateActivePlate((prev) => ({
        ...prev,
        labels: prev.labels.filter((l) => l.id !== labelId),
      }));
      if (selectedLabelId === labelId) setSelectedLabelId(null);
    },
    [updateActivePlate, selectedLabelId],
  );

  const handleStagePointerDown = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (!activePlate || previewMask) return;
      const pt = toNormalizedPoint(e.clientX, e.clientY);
      if (!pt) return;

      if (tool === 'pin') {
        if (!selectedLabelId) {
          flashToast('Chọn hoặc tạo 1 nhãn trước khi chấm Pin.');
          return;
        }
        handleUpdateLabel(selectedLabelId, { pin: pt });
        flashToast('Đã đặt Pin lên ảnh.');
        return;
      }

      if (tool === 'box') {
        if (!selectedLabelId) {
          flashToast('Chọn hoặc tạo 1 nhãn trước khi kéo Box che chữ.');
          return;
        }
        setDragStart(pt);
        setDragNow(pt);
        e.currentTarget.setPointerCapture(e.pointerId);
      }
    },
    [activePlate, previewMask, toNormalizedPoint, tool, selectedLabelId, handleUpdateLabel, flashToast],
  );

  const handleStagePointerMove = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      const pt = toNormalizedPoint(e.clientX, e.clientY);
      if (!pt) return;
      if (movingPinId) {
        handleUpdateLabel(movingPinId, { pin: pt });
        return;
      }
      if (dragStart) {
        setDragNow(pt);
      }
    },
    [toNormalizedPoint, movingPinId, dragStart, handleUpdateLabel],
  );

  const handleStagePointerUp = useCallback(() => {
    if (movingPinId) {
      setMovingPinId(null);
      return;
    }
    if (dragStart && dragNow && selectedLabelId) {
      const rawBox: NormalizedBox = normalizeBoxFromPoints(dragStart, dragNow);
      if (rawBox.w >= 0.015 && rawBox.h >= 0.012) {
        handleUpdateLabel(selectedLabelId, { box: clampNormalizedBox(rawBox) });
        flashToast('Đã lưu Box che chữ.');
      }
    }
    setDragStart(null);
    setDragNow(null);
  }, [movingPinId, dragStart, dragNow, selectedLabelId, handleUpdateLabel, flashToast]);

  const handleUploadNewPhoto = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      const url = URL.createObjectURL(file);
      objectUrlsRef.current.push(url);
      const slug = file.name
        .replace(/\.[^.]+$/, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .slice(0, 28);
      const pid = `lab_m_custom_${slug}_${Date.now().toString(36).slice(-4)}`;
      const img = new window.Image();
      img.onload = () => {
        const plate: SectionPlate = {
          plateId: pid,
          title: `Mô hình mới · ${file.name.replace(/\.[^.]+$/, '')}`,
          image: `sections/images/${pid}.jpg`,
          width: img.naturalWidth || 1200,
          height: img.naturalHeight || 900,
          fmaIds: ['FMA7152'],
          system: 'alimentary',
          category: 'anatomy',
          atlasGroup: 'lab_models',
          localOnly: true,
          license: 'user-provided',
          sourceFile: file.name,
          labels: [],
        };
        setCustomImages((prev) => ({ ...prev, [pid]: url }));
        setDrafts((prev) => ({ ...prev, [pid]: plate }));
        setSelectedPlateId(pid);
        setRightTab('checklist');
        flashToast('Đã nạp ảnh cục bộ — chọn nhãn từ Checklist 5-PDF bên phải.');
      };
      img.src = url;
    },
    [flashToast],
  );

  const handleResetActiveDraft = useCallback(() => {
    if (!activePlate) return;
    setDrafts((prev) => {
      const copy = { ...prev };
      delete copy[activePlate.plateId];
      return copy;
    });
    flashToast('Đã khôi phục dữ liệu gốc của ảnh này.');
  }, [activePlate, flashToast]);

  const handleExportMaskedPng = useCallback(async () => {
    if (!activePlate || !activeImageUrl) return;
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Không tải được ảnh'));
      img.src = activeImageUrl;
    }).catch(() => {
      flashToast('Không thể xuất PNG cho ảnh này.');
    });
    if (!img.naturalWidth) return;

    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, 0, 0);

    activePlate.labels.forEach((lbl, idx) => {
      const isLandmark = isRecognizableLandmarkLabel(lbl.text);
      const isAct = lbl.id === selectedLabelId;
      if (lbl.box && shouldCoverBox(maskScope, { isActive: isAct, isLandmark })) {
        const colors = getMaskColors(maskTheme, { isActive: isAct });
        const bx = lbl.box.x * canvas.width;
        const by = lbl.box.y * canvas.height;
        const bw = lbl.box.w * canvas.width;
        const bh = lbl.box.h * canvas.height;
        ctx.fillStyle = colors.fill;
        ctx.strokeStyle = colors.stroke;
        ctx.lineWidth = Math.max(2, canvas.width * 0.0025);
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeRect(bx, by, bw, bh);
      }
      if (lbl.pin) {
        const px = lbl.pin.x * canvas.width;
        const py = lbl.pin.y * canvas.height;
        const r = Math.max(12, canvas.width * 0.015);
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fillStyle = isAct ? '#ef4444' : '#0284c7';
        ctx.fill();
        ctx.lineWidth = Math.max(2, r * 0.16);
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = `bold ${Math.round(r * 1.05)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(idx + 1), px, py + 1);
      }
    });

    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `${activePlate.plateId}_masked.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    flashToast('Đã tải ảnh PNG đã che mờ.');
  }, [activePlate, activeImageUrl, maskScope, maskTheme, selectedLabelId, flashToast]);

  const draftBox = dragStart && dragNow ? normalizeBoxFromPoints(dragStart, dragNow) : null;

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[#0b0f17] text-slate-100">
      {/* Header */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0f1623] px-3 py-2 sm:px-4 sm:py-2.5">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <a
            href="#/atlas-2d"
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-700 bg-[#0b0f17] px-2 py-1.5 text-xs font-medium text-slate-200 hover:border-[#7DD1FF]/60 sm:gap-1.5 sm:px-2.5"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Atlas 2D</span>
          </a>
          <div className="min-w-0">
            <h1 className="flex items-center gap-1.5 truncate text-xs font-bold text-slate-100 sm:gap-2 sm:text-sm">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-teal-400 sm:h-4 sm:w-4" />
              <span className="truncate">Masking Studio · Mô hình lab</span>
            </h1>
            <p className="hidden text-[11px] text-slate-400 sm:block">
              Che chữ bằng Box dịu (ảnh có chữ) · Chấm Pin định vị (mô hình trơn) · Tự lưu nháp trên trình duyệt
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleUploadNewPhoto}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0b0f17] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-teal-400/60"
          >
            <ImagePlus className="h-3.5 w-3.5 text-teal-400" />
            Nạp ảnh mới
          </button>
          <button
            type="button"
            onClick={() => downloadJson('lab_models_drafts_all.json', drafts)}
            disabled={Object.keys(drafts).length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0b0f17] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-400/60 disabled:opacity-40"
          >
            <FileJson className="h-3.5 w-3.5 text-sky-400" />
            Xuất tất cả nháp ({Object.keys(drafts).length})
          </button>
          {activePlate && !activePlate.localOnly && (
            <a
              href={`#/atlas-2d/${encodeURIComponent(activePlate.plateId)}`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-teal-300"
            >
              Mở luyện Name It →
            </a>
          )}
        </div>
      </header>

      {/* Mobile 3-pane tab switcher (< lg) */}
      <div className="grid shrink-0 grid-cols-3 border-b border-slate-800 bg-[#0f1623] text-xs font-semibold lg:hidden">
        {(
          [
            ['list', `Ảnh (${labSummaries.length})`],
            ['stage', 'Vẽ Mask'],
            ['panel', `Nhãn (${activePlate?.labels.length ?? 0})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setMobilePane(id)}
            className={`py-2.5 text-center transition ${
              mobilePane === id
                ? 'border-b-2 border-teal-400 bg-teal-500/10 text-teal-200'
                : 'text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Main 3-column workbench */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[270px_1fr_320px]">
        {/* Left: Plate list */}
        <aside
          className={`${mobilePane === 'list' ? 'flex' : 'hidden'} min-h-0 flex-col border-b border-slate-800 bg-[#0f1623]/70 lg:flex lg:border-b-0 lg:border-r`}
        >
          <div className="space-y-2 border-b border-slate-800 p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={listSearch}
                onChange={(e) => setListSearch(e.target.value)}
                placeholder="Tìm ảnh mô hình..."
                className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] py-1.5 pl-8 pr-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#7DD1FF] focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {(
                [
                  ['all', 'Tất cả'],
                  ['box', 'Box'],
                  ['pin', 'Pin'],
                  ['draft', 'Draft'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setListFilter(id)}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                    listFilter === id
                      ? 'bg-teal-400/20 text-teal-200 ring-1 ring-teal-400/50'
                      : 'bg-[#0b0f17] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-1">
            {loadingIndex ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                Đang tải danh sách...
              </div>
            ) : errorMsg ? (
              <p className="p-3 text-xs text-rose-300">{errorMsg}</p>
            ) : (
              filteredSummaries.map((s) => {
                const eff = drafts[s.plateId];
                const boxed = eff ? eff.labels.filter((l) => l.box).length : (s.boxedCount ?? 0);
                const pinned = eff ? eff.labels.filter((l) => l.pin).length : (s.pinnedCount ?? 0);
                const active = s.plateId === selectedPlateId;
                return (
                  <button
                    key={s.plateId}
                    type="button"
                    onClick={() => {
                      setSelectedPlateId(s.plateId);
                      setMobilePane('stage');
                    }}
                    className={`w-full rounded-lg border px-2.5 py-2 text-left transition ${
                      active
                        ? 'border-teal-400/70 bg-teal-500/10'
                        : 'border-slate-800/80 bg-[#0b0f17]/70 hover:border-slate-700'
                    }`}
                  >
                    <div className="line-clamp-2 text-[11px] font-semibold text-slate-100">
                      {s.title}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                      {boxed > 0 && (
                        <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-sky-300">
                          Box {boxed}
                        </span>
                      )}
                      {pinned > 0 && (
                        <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-rose-300">
                          Pin {pinned}
                        </span>
                      )}
                      {boxed === 0 && pinned === 0 && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-300">
                          Draft
                        </span>
                      )}
                      {eff && (
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">
                          Đã sửa
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Center: Masking Stage */}
        <section
          className={`${mobilePane === 'stage' ? 'flex' : 'hidden'} min-h-0 flex-col bg-[#080c12] lg:flex`}
        >
          {/* Stage Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0f1623] px-3 py-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['select', MousePointer2, 'Chọn / Kéo Pin'],
                  ['box', Square, 'Vẽ Box che chữ'],
                  ['pin', MapPin, 'Chấm Pin'],
                ] as const
              ).map(([id, Icon, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTool(id)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                    tool === id
                      ? 'bg-[#7DD1FF] text-slate-950'
                      : 'border border-slate-700 bg-[#0b0f17] text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPreviewMask((p) => !p)}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                  previewMask
                    ? 'bg-amber-400 text-slate-950'
                    : 'border border-slate-700 bg-[#0b0f17] text-slate-300 hover:border-amber-400/50'
                }`}
              >
                {previewMask ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {previewMask ? 'Đang che thử' : 'Xem trước kiểu thi'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Soft Mask Palette */}
              <div className="flex items-center gap-1 rounded-lg border border-slate-700 bg-[#0b0f17] px-1.5 py-1">
                {MASK_THEME_OPTIONS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    title={t.label}
                    onClick={() => {
                      setMaskTheme(t.id);
                      saveMaskTheme(t.id);
                    }}
                    className={`h-4 w-4 rounded-sm border transition ${
                      maskTheme === t.id ? 'scale-110 border-[#7DD1FF] ring-1 ring-[#7DD1FF]' : 'border-slate-600'
                    }`}
                    style={{ backgroundColor: t.swatch }}
                  />
                ))}
              </div>
              {previewMask && (
                <select
                  value={maskScope}
                  onChange={(e) => {
                    const next = e.target.value as MaskScopeMode;
                    setMaskScope(next);
                    saveMaskScope(next);
                  }}
                  className="rounded-lg border border-slate-700 bg-[#0b0f17] px-2 py-1 text-[11px] text-slate-200"
                >
                  {MASK_SCOPE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              )}
              <div className="flex items-center gap-1 text-[11px] text-slate-400">
                <span>Zoom</span>
                <input
                  type="range"
                  min={1}
                  max={2.4}
                  step={0.1}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="w-20 accent-[#7DD1FF]"
                />
                <span className="w-9 text-right">{Math.round(zoom * 100)}%</span>
              </div>
            </div>
          </div>

          {/* Canvas / SVG Stage */}
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-4">
            {loadingPlate || !activePlate ? (
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                Đang tải ảnh mô hình...
              </div>
            ) : (
              <div
                className="relative inline-block overflow-hidden rounded-xl border border-slate-700 bg-slate-950 shadow-2xl"
                style={{ width: `${Math.round(zoom * 100)}%`, maxWidth: `${Math.round(zoom * 780)}px` }}
              >
                <img
                  src={activeImageUrl}
                  alt={activePlate.title}
                  className="block h-auto w-full select-none"
                  draggable={false}
                />
                <svg
                  ref={svgRef}
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  onPointerDown={handleStagePointerDown}
                  onPointerMove={handleStagePointerMove}
                  onPointerUp={handleStagePointerUp}
                  className={`absolute inset-0 h-full w-full ${
                    tool === 'box' || tool === 'pin' ? 'cursor-crosshair touch-none' : 'cursor-default'
                  }`}
                >
                  {activePlate.labels.map((lbl, idx) => {
                    const isSel = lbl.id === selectedLabelId;
                    const isLandmark = isRecognizableLandmarkLabel(lbl.text);
                    const cover = previewMask
                      ? shouldCoverBox(maskScope, { isActive: isSel, isLandmark })
                      : true;
                    const colors = getMaskColors(maskTheme, { isActive: isSel, isSelected: isSel });

                    return (
                      <g key={lbl.id}>
                        {lbl.box && cover && (
                          <g
                            onPointerDown={(e) => {
                              if (tool === 'select') {
                                e.stopPropagation();
                                setSelectedLabelId(lbl.id);
                              }
                            }}
                            style={{ cursor: tool === 'select' ? 'pointer' : undefined }}
                          >
                            <rect
                              x={lbl.box.x * 100}
                              y={lbl.box.y * 100}
                              width={lbl.box.w * 100}
                              height={lbl.box.h * 100}
                              rx={0.5}
                              fill={colors.fill}
                              fillOpacity={previewMask ? 1 : 0.72}
                              stroke={isSel ? '#0284c7' : colors.stroke}
                              strokeWidth={isSel ? 0.5 : 0.25}
                            />
                            {!previewMask && (
                              <text
                                x={lbl.box.x * 100 + 0.5}
                                y={lbl.box.y * 100 + Math.min(lbl.box.h * 100 * 0.72, 2.2)}
                                fontSize={Math.min(Math.max(lbl.box.h * 60, 1.3), 2.3)}
                                fontWeight="700"
                                fill="#0f172a"
                              >
                                {idx + 1}
                              </text>
                            )}
                          </g>
                        )}
                        {lbl.pin && (() => {
                          const aspect =
                            activePlate.width > 0 && activePlate.height > 0
                              ? activePlate.height / activePlate.width
                              : 1;
                          const ry = isSel ? 2.2 : 1.75;
                          const rx = ry * aspect;
                          return (
                            <g
                              onPointerDown={(e) => {
                                if (tool === 'select') {
                                  e.stopPropagation();
                                  setSelectedLabelId(lbl.id);
                                  setMovingPinId(lbl.id);
                                }
                              }}
                              style={{ cursor: tool === 'select' ? 'grab' : undefined }}
                            >
                              <ellipse
                                cx={lbl.pin.x * 100}
                                cy={lbl.pin.y * 100}
                                rx={rx}
                                ry={ry}
                                fill={isSel ? '#ef4444' : '#0284c7'}
                                stroke="#ffffff"
                                strokeWidth={0.35}
                              />
                              <text
                                x={lbl.pin.x * 100}
                                y={lbl.pin.y * 100 + 0.65}
                                fontSize={1.65}
                                fontWeight="700"
                                fill="#ffffff"
                                textAnchor="middle"
                                transform={`translate(${lbl.pin.x * 100}, ${lbl.pin.y * 100}) scale(${aspect}, 1) translate(${-lbl.pin.x * 100}, ${-lbl.pin.y * 100})`}
                              >
                                {idx + 1}
                              </text>
                            </g>
                          );
                        })()}
                      </g>
                    );
                  })}

                  {draftBox && draftBox.w > 0 && draftBox.h > 0 && (
                    <rect
                      x={draftBox.x * 100}
                      y={draftBox.y * 100}
                      width={draftBox.w * 100}
                      height={draftBox.h * 100}
                      fill="#7DD1FF"
                      fillOpacity={0.35}
                      stroke="#0284c7"
                      strokeWidth={0.4}
                      strokeDasharray="1,0.8"
                    />
                  )}
                </svg>
              </div>
            )}
          </div>

          {/* Stage Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-[#0f1623] px-3 py-2 text-[11px]">
            <div className="text-slate-400">
              {activePlate ? (
                <>
                  <span className="font-semibold text-slate-200">{activePlate.title}</span> ·{' '}
                  {activePlate.labels.length} nhãn
                </>
              ) : (
                'Chưa chọn ảnh'
              )}
              {toast && (
                <span className="ml-3 rounded bg-emerald-500/20 px-2 py-0.5 font-medium text-emerald-300">
                  {toast}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {hasDraft && (
                <button
                  type="button"
                  onClick={handleResetActiveDraft}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#0b0f17] px-2.5 py-1 text-slate-300 hover:border-rose-400/60"
                >
                  <RotateCcw className="h-3 w-3" />
                  Khôi phục gốc
                </button>
              )}
              <button
                type="button"
                onClick={handleExportMaskedPng}
                disabled={!activePlate}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#0b0f17] px-2.5 py-1 text-slate-200 hover:border-amber-400/60 disabled:opacity-40"
              >
                <Download className="h-3 w-3 text-amber-300" />
                Tải PNG đã che
              </button>
              <button
                type="button"
                onClick={() =>
                  activePlate && downloadJson(`${activePlate.plateId}.json`, activePlate)
                }
                disabled={!activePlate}
                className="inline-flex items-center gap-1 rounded-lg bg-[#7DD1FF] px-2.5 py-1 font-bold text-slate-950 hover:bg-sky-300 disabled:opacity-40"
              >
                <FileJson className="h-3 w-3" />
                Xuất JSON ảnh này
              </button>
            </div>
          </div>
        </section>

        {/* Right: Labels Inspector & 5-PDF Checklist Quick-Add */}
        <aside
          className={`${mobilePane === 'panel' ? 'flex' : 'hidden'} min-h-0 flex-col border-t border-slate-800 bg-[#0f1623]/70 lg:flex lg:border-l lg:border-t-0`}
        >
          <div className="grid grid-cols-2 border-b border-slate-800">
            <button
              type="button"
              onClick={() => setRightTab('labels')}
              className={`px-3 py-2.5 text-xs font-semibold transition ${
                rightTab === 'labels'
                  ? 'border-b-2 border-[#7DD1FF] text-[#7DD1FF]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Nhãn trên ảnh ({activePlate?.labels.length ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setRightTab('checklist')}
              className={`px-3 py-2.5 text-xs font-semibold transition ${
                rightTab === 'checklist'
                  ? 'border-b-2 border-teal-400 text-teal-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Checklist 5-PDF
            </button>
          </div>

          {rightTab === 'labels' ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
                <span className="text-[11px] text-slate-400">
                  Bấm 1 nhãn để sửa hoặc kéo/chấm trên ảnh
                </span>
                <button
                  type="button"
                  onClick={handleAddBlankLabel}
                  className="inline-flex items-center gap-1 rounded-md bg-teal-500/20 px-2 py-1 text-[11px] font-semibold text-teal-200 hover:bg-teal-500/30"
                >
                  <Plus className="h-3 w-3" />
                  Thêm nhãn
                </button>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-1">
                {activePlate?.labels.map((lbl, idx) => {
                  const sel = lbl.id === selectedLabelId;
                  return (
                    <div
                      key={lbl.id}
                      onClick={() => setSelectedLabelId(lbl.id)}
                      className={`cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs transition ${
                        sel
                          ? 'border-[#7DD1FF]/70 bg-sky-500/10'
                          : 'border-slate-800 bg-[#0b0f17]/70 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-100">
                          {idx + 1}. {lbl.text}
                        </span>
                        <span className="shrink-0 text-[10px] text-slate-400">
                          {lbl.box ? 'Box' : lbl.pin ? 'Pin' : 'Draft'}
                        </span>
                      </div>
                      {lbl.note && (
                        <p className="mt-0.5 line-clamp-1 text-[10px] text-amber-300/80">
                          {lbl.note}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              {selectedLabel && (
                <div className="space-y-2 border-t border-slate-800 bg-[#0b0f17] p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#7DD1FF]">Sửa nhãn đang chọn</span>
                    <button
                      type="button"
                      onClick={() => handleDeleteLabel(selectedLabel.id)}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-rose-300 hover:bg-rose-500/15"
                    >
                      <Trash2 className="h-3 w-3" />
                      Xóa
                    </button>
                  </div>
                  <input
                    type="text"
                    value={selectedLabel.text}
                    onChange={(e) => handleUpdateLabel(selectedLabel.id, { text: e.target.value })}
                    className="w-full rounded border border-slate-700 bg-[#0f1623] px-2 py-1 text-xs text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
                    placeholder="Tên giải phẫu..."
                  />
                  <input
                    type="text"
                    value={selectedLabel.sourceGroup ?? ''}
                    onChange={(e) =>
                      handleUpdateLabel(selectedLabel.id, { sourceGroup: e.target.value })
                    }
                    className="w-full rounded border border-slate-700 bg-[#0f1623] px-2 py-1 text-[11px] text-slate-200 focus:border-[#7DD1FF] focus:outline-none"
                    placeholder="Nhóm (VD: Gan – Mật, Tá tụy...)"
                  />
                  <textarea
                    rows={2}
                    value={selectedLabel.note ?? ''}
                    onChange={(e) => handleUpdateLabel(selectedLabel.id, { note: e.target.value })}
                    className="w-full rounded border border-slate-700 bg-[#0f1623] px-2 py-1 text-[11px] text-slate-200 focus:border-[#7DD1FF] focus:outline-none"
                    placeholder="Ghi chú nguồn / số in trên mô hình..."
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <label className="inline-flex items-center gap-1.5 text-slate-300">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedLabel.core)}
                        onChange={(e) =>
                          handleUpdateLabel(selectedLabel.id, { core: e.target.checked })
                        }
                        className="accent-teal-400"
                      />
                      Nhãn Core
                    </label>
                    <div className="flex gap-1.5">
                      {selectedLabel.box && (
                        <button
                          type="button"
                          onClick={() => handleUpdateLabel(selectedLabel.id, { box: null })}
                          className="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-300 hover:border-rose-400"
                        >
                          Bỏ Box
                        </button>
                      )}
                      {selectedLabel.pin && (
                        <button
                          type="button"
                          onClick={() => handleUpdateLabel(selectedLabel.id, { pin: null })}
                          className="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-300 hover:border-rose-400"
                        >
                          Bỏ Pin
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="border-b border-slate-800 p-2.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={checklistSearch}
                    onChange={(e) => setChecklistSearch(e.target.value)}
                    placeholder="Lọc chi tiết tiêu hóa..."
                    className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] py-1.5 pl-8 pr-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-teal-400 focus:outline-none"
                  />
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-1">
                {filteredChecklist.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleAddLabelFromChecklist(item)}
                    className="flex w-full items-start justify-between gap-2 rounded-lg border border-slate-800 bg-[#0b0f17]/70 px-2.5 py-2 text-left transition hover:border-teal-400/60"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-slate-100">
                        {item.text}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px]">
                        <span className="text-slate-400">{item.sourceGroup}</span>
                        {item.previouslyMissing2D && (
                          <span className="rounded bg-amber-500/20 px-1 py-0.5 font-semibold text-amber-300">
                            Thiếu 2D cũ
                          </span>
                        )}
                        {item.inFivePdf ? (
                          <span className="inline-flex items-center gap-0.5 text-emerald-400">
                            <CheckCircle2 className="h-2.5 w-2.5" />
                            5-PDF
                          </span>
                        ) : (
                          <span className="text-slate-500">Ngoài 5-PDF</span>
                        )}
                      </div>
                    </div>
                    <Plus className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-400" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
