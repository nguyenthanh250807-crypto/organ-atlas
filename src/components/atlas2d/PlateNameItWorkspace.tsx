// File: src/components/atlas2d/PlateNameItWorkspace.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Crosshair,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Flame,
  HelpCircle,
  Keyboard,
  Lightbulb,
  ListChecks,
  ListFilter,
  Lock,
  MapPin,
  Maximize2,
  Play,
  Plus,
  RotateCcw,
  Search,
  Shuffle,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Trophy,
  Upload,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { QuizDockMode } from '../../types/anatomy';
import type {
  NormalizedBox,
  NormalizedPoint,
  SectionLabel,
  SectionPlate,
  SectionPlateMasterySummary,
  SectionProgressStore,
} from '../../types/sections';
import { useQuizPanelLayout } from '../../hooks/useQuizPanelLayout';
import QuizPanelShell from '../QuizPanelShell';
import { buildWordSlots, evaluateSlotProgress } from '../../utils/letterSlots';
import { normalizeAnswer } from '../../utils/matching';
import { loadMcqWriteExpPref, saveMcqWriteExpPref } from '../../utils/mcq';
import { loadNameItSetupPref, saveNameItSetupPref } from '../../utils/nameItSetupPref';
import {
  MASK_SCOPE_OPTIONS,
  MASK_THEME_OPTIONS,
  getMaskColors,
  isDarkBackgroundPlate,
  isRecognizableLandmarkLabel,
  loadEasyFirstPref,
  loadMaskScope,
  loadMaskTheme,
  saveEasyFirstPref,
  saveMaskScope,
  saveMaskTheme,
  shouldCoverBox,
  type MaskScopeMode,
  type MaskThemeId,
} from '../../utils/maskStyle';
import {
  clampNormalizedBox,
  clampNormalizedPoint,
  isLabelTestable,
  normalizeBoxFromPoints,
  resolvePlateImageUrl,
} from '../../utils/sectionsLoader';
import {
  getPlateMasterySummary,
  loadSectionProgress,
  recordSectionLabelAttempt,
  resetPlateProgress,
  saveSectionProgress,
} from '../../utils/sectionStorage';

export type WorkspaceMode = 'study' | 'nameit' | 'mcq-name' | 'mcq-fn' | 'editor';

export interface PlateNameItWorkspaceProps {
  plate: SectionPlate;
  /** URL ảnh đã resolve (nếu null/rỗng sẽ tự gọi resolvePlateImageUrl(plate)) */
  imageUrl?: string;
  /** Nhãn dự phòng từ các plate cùng nhóm (chỉ dùng tạo nhiễu MCQ khi plate có < 4 nhãn) */
  fallbackLabelTexts?: string[];
  /** Callback tùy chọn khi người dùng sửa nhãn trong Editor (để cha cập nhật in-memory) */
  onPlateChange?: (nextPlate: SectionPlate) => void;
  /** Nút quay lại (hiển thị khi chạy trong Atlas2DApp) */
  onBack?: () => void;
  /** Tùy chọn chế độ mở ban đầu */
  initialMode?: WorkspaceMode;
  /** Tùy chọn labelId cần soi sáng ngay khi mở ảnh (từ tìm kiếm chi tiết toàn cục) */
  initialHighlightLabelId?: string | null;
  /** Hiển thị gọn (dùng khi nhúng modal) */
  compact?: boolean;
}

type QuestionOutcome = 'correct' | 'wrong';
type EditorTool = 'box' | 'pin';

interface McqOption {
  id: string;
  label: string;
  isCorrect: boolean;
}

interface NormalizedCharSlot {
  targetChar: string;
  baseChar: string;
  isWordStart: boolean;
  typedChar: string;
  isActive: boolean;
}

interface ParsedMasteryMetrics {
  mastered: number;
  total: number;
  percent: number;
  bestAccuracy: number | null;
}

const MEDICAL_HONESTY_MESSAGE = '[Không có thông tin trong tài liệu / Chưa đủ dữ liệu xác thực]';

const MODE_TABS: ReadonlyArray<{
  id: WorkspaceMode;
  label: string;
  shortLabel: string;
}> = [
  { id: 'study', label: 'Xem', shortLabel: 'Xem' },
  { id: 'nameit', label: 'Điền tên (Ô chữ)', shortLabel: 'Ô chữ' },
  { id: 'mcq-name', label: 'MCQ 2 · Tên', shortLabel: 'MCQ Tên' },
  { id: 'mcq-fn', label: 'MCQ 2 · Chức năng', shortLabel: 'Chức năng' },
  { id: 'editor', label: 'Sửa nhãn', shortLabel: 'Sửa' },
];

function isTestMode(mode: WorkspaceMode): boolean {
  return mode === 'nameit' || mode === 'mcq-name' || mode === 'mcq-fn';
}

function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.dataset.nameitInput === 'true') return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function clonePlate(plate: SectionPlate): SectionPlate {
  return {
    ...plate,
    fmaIds: [...plate.fmaIds],
    labels: plate.labels.map((label) => ({
      ...label,
      box: label.box ? { ...label.box } : null,
      pin: label.pin ? { ...label.pin } : null,
      synonyms: label.synonyms ? [...label.synonyms] : undefined,
    })),
  };
}

function formatTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function extractWordChars(word: unknown): NormalizedCharSlot[] {
  if (Array.isArray(word)) {
    return word as NormalizedCharSlot[];
  }
  if (word && typeof word === 'object') {
    const obj = word as Record<string, unknown>;
    for (const key of ['chars', 'slots', 'letters', 'items']) {
      if (Array.isArray(obj[key])) {
        return obj[key] as NormalizedCharSlot[];
      }
    }
  }
  return [];
}

function readMasteryMetrics(
  summary: SectionPlateMasterySummary,
  fallbackTotal: number
): ParsedMasteryMetrics {
  const raw = summary as unknown as Record<string, unknown>;

  const readNumber = (keys: string[], fallback: number): number => {
    for (const key of keys) {
      const value = raw[key];
      if (typeof value === 'number' && Number.isFinite(value)) {
        return value;
      }
    }
    return fallback;
  };

  const readOptionalNumber = (keys: string[]): number | null => {
    for (const key of keys) {
      const value = raw[key];
      if (typeof value === 'number' && Number.isFinite(value)) {
        return value;
      }
    }
    return null;
  };

  const total = readNumber(['totalLabels', 'totalCount', 'total', 'labelCount'], fallbackTotal);
  const mastered = readNumber(['masteredLabels', 'masteredCount', 'mastered', 'knownCount'], 0);
  const rawPercent = readOptionalNumber(['masteryPercent', 'percent', 'masteryPct', 'accuracyPercent', 'ratio']);
  const percent =
    rawPercent !== null
      ? rawPercent > 0 && rawPercent <= 1 && !('masteryPercent' in raw) && !('percent' in raw)
        ? Math.round(rawPercent * 100)
        : Math.round(rawPercent)
      : total > 0
        ? Math.round((mastered / total) * 100)
        : 0;
  const bestAccuracy = readOptionalNumber(['bestAccuracy', 'bestScorePercent', 'bestPercent', 'bestScore']);

  return {
    mastered,
    total,
    percent: Math.max(0, Math.min(100, percent)),
    bestAccuracy: bestAccuracy !== null ? Math.round(bestAccuracy <= 1 && bestAccuracy > 0 ? bestAccuracy * 100 : bestAccuracy) : null,
  };
}

function buildAcceptedAnswers(label: SectionLabel): {
  displayTarget: string;
  acceptedNormalized: string[];
} {
  const rawText = label.text.trim();
  const withoutNumberPrefix = rawText.replace(/^\d+[.)]\s+/, '').trim();
  const baseText = withoutNumberPrefix.length > 0 ? withoutNumberPrefix : rawText;
  const withoutParens = baseText.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  const displayTarget = withoutParens.length > 0 ? withoutParens : baseText;

  const candidates = new Set<string>();
  const addCandidate = (value: string | undefined) => {
    if (!value) return;
    const normalized = normalizeAnswer(value);
    if (normalized) {
      candidates.add(normalized);
    }
  };

  addCandidate(rawText);
  addCandidate(baseText);
  addCandidate(withoutParens);

  const parenMatches = baseText.matchAll(/\(([^)]+)\)/g);
  for (const match of parenMatches) {
    const inside = match[1];
    if (inside) {
      addCandidate(inside);
      for (const part of inside.split(/[;/,]/)) {
        addCandidate(part);
      }
    }
  }

  if (Array.isArray(label.synonyms)) {
    for (const syn of label.synonyms) {
      addCandidate(syn);
    }
  }

  return {
    displayTarget,
    acceptedNormalized: Array.from(candidates),
  };
}

function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededShuffle<T>(items: ReadonlyArray<T>, seedKey: string): T[] {
  const arr = [...items];
  let state = hashSeed(seedKey) || 1;
  for (let i = arr.length - 1; i > 0; i -= 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function downloadJsonFile(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function sanitizePlateForExport(plate: SectionPlate): SectionPlate {
  const cleanedLabels: SectionLabel[] = plate.labels.map((label, idx) => {
    const cleanBox = label.box ? clampNormalizedBox(label.box) : null;
    const cleanPin = label.pin ? clampNormalizedPoint(label.pin) : null;
    const cleanSynonyms = (label.synonyms ?? [])
      .map((item) => item.trim())
      .filter((item) => item.length > 0);

    const next: SectionLabel = {
      id: label.id.trim() || `lbl_${plate.plateId}_${idx + 1}`,
      text: label.text.trim() || `Nhãn ${idx + 1}`,
      box: cleanBox,
    };

    if (cleanPin) next.pin = cleanPin;
    if (typeof label.core === 'boolean') next.core = label.core;
    if (label.hint && label.hint.trim()) next.hint = label.hint.trim();
    if (label.sourceGroup && label.sourceGroup.trim()) next.sourceGroup = label.sourceGroup.trim();
    if (label.source && label.source.trim()) next.source = label.source.trim();
    if (label.note && label.note.trim()) next.note = label.note.trim();
    if (label.fmaId !== undefined) {
      const trimmedFma = label.fmaId ? label.fmaId.trim() : '';
      next.fmaId = trimmedFma ? trimmedFma : null;
    }
    if (cleanSynonyms.length > 0) next.synonyms = cleanSynonyms;

    return next;
  });

  const exported: SectionPlate = {
    plateId: plate.plateId,
    title: plate.title,
    image: plate.image,
    width: plate.width,
    height: plate.height,
    fmaIds: [...plate.fmaIds],
    category: plate.category,
    localOnly: plate.localOnly,
    labels: cleanedLabels,
  };

  if (plate.system) exported.system = plate.system;
  if (plate.atlasGroup) exported.atlasGroup = plate.atlasGroup;
  if (plate.license) exported.license = plate.license;
  if (plate.attribution) exported.attribution = plate.attribution;
  if (plate.sourceFile) exported.sourceFile = plate.sourceFile;
  if (typeof plate.sourcePage === 'number') exported.sourcePage = plate.sourcePage;
  if (plate.deepDiveGlb !== undefined) exported.deepDiveGlb = plate.deepDiveGlb;

  return exported;
}

export function PlateNameItWorkspace({
  plate,
  imageUrl,
  fallbackLabelTexts = [],
  onPlateChange,
  onBack,
  initialMode = 'nameit',
  initialHighlightLabelId = null,
  compact = false,
}: PlateNameItWorkspaceProps) {
  const workspaceRef = useRef<HTMLDivElement>(null);
  const stageSvgRef = useRef<SVGSVGElement>(null);
  const hiddenInputRef = useRef<HTMLInputElement>(null);
  const localImageInputRef = useRef<HTMLInputElement>(null);
  const progressImportInputRef = useRef<HTMLInputElement>(null);
  const advanceTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const panelLayout = useQuizPanelLayout();
  const [isNarrowViewport, setIsNarrowViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  // Working copy of plate (editable in Editor mode)
  const [workingPlate, setWorkingPlate] = useState<SectionPlate>(() => clonePlate(plate));
  const [localImageUrl, setLocalImageUrl] = useState<string | null>(null);
  const localImageUrlRef = useRef<string | null>(null);

  // Mode & stage toggles
  const [mode, setMode] = useState<WorkspaceMode>(initialMode);
  const [hideLabels, setHideLabels] = useState<boolean>(isTestMode(initialMode));
  const [maskTheme, setMaskTheme] = useState<MaskThemeId>(() => loadMaskTheme());
  const [maskScope, setMaskScope] = useState<MaskScopeMode>(() => loadMaskScope());
  const [easyFirst, setEasyFirst] = useState<boolean>(() => loadEasyFirstPref());
  const [showAllPins, setShowAllPins] = useState<boolean>(false);
  const [zoomModalOpen, setZoomModalOpen] = useState<boolean>(false);
  const [zoomScale, setZoomScale] = useState<number>(1);
  const [autoFocusTarget, setAutoFocusTarget] = useState<boolean>(true);
  const [mobileToolbarOpen, setMobileToolbarOpen] = useState<boolean>(false);
  const [statusToast, setStatusToast] = useState<string | null>(null);

  // Study selection & In-plate Label Search / Spotlight
  const [selectedStudyLabelId, setSelectedStudyLabelId] = useState<string | null>(
    () =>
      initialHighlightLabelId && plate.labels.some((l) => l.id === initialHighlightLabelId)
        ? initialHighlightLabelId
        : (plate.labels[0]?.id ?? null)
  );
  const [studyRevealedIds, setStudyRevealedIds] = useState<Record<string, boolean>>({});
  const [studySearchQuery, setStudySearchQuery] = useState<string>('');
  const [studySpotlightOn, setStudySpotlightOn] = useState<boolean>(() => Boolean(initialHighlightLabelId));
  const [studyZoomToLabel, setStudyZoomToLabel] = useState<boolean>(() => Boolean(initialHighlightLabelId));
  const [studyMatchCursor, setStudyMatchCursor] = useState<number>(0);

  // Quiz filters & settings
  const [coreOnly, setCoreOnly] = useState<boolean>(false);
  const [selectedSourceGroup, setSelectedSourceGroup] = useState<string>('ALL');
  const [hintsEnabled, setHintsEnabled] = useState<boolean>(true);
  const [writeExpEnabled, setWriteExpEnabled] = useState<boolean>(() => loadMcqWriteExpPref());
  const [setupEnabled, setSetupEnabled] = useState<boolean>(() => loadNameItSetupPref());
  const [nameItSetupOpen, setNameItSetupOpen] = useState<boolean>(
    () => initialMode === 'nameit' && loadNameItSetupPref()
  );
  const [setupLimit, setSetupLimit] = useState<number | 'all'>('all');
  const [setupOrderIds, setSetupOrderIds] = useState<string[]>([]);
  const [setupCheckedIds, setSetupCheckedIds] = useState<Set<string>>(() => new Set());

  // Quiz session state
  const [sessionSeed, setSessionSeed] = useState<number>(1);
  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [sessionOutcomes, setSessionOutcomes] = useState<Record<string, QuestionOutcome>>({});
  const [streak, setStreak] = useState<number>(0);
  const [bestStreak, setBestStreak] = useState<number>(0);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [sessionCompleted, setSessionCompleted] = useState<boolean>(false);

  // Name-It input state
  const [typedInput, setTypedInput] = useState<string>('');
  const [nameItFeedback, setNameItFeedback] = useState<{
    kind: 'correct' | 'skipped' | 'mismatch';
    message: string;
  } | null>(null);

  // MCQ current question state
  const [mcqSelectedOptionId, setMcqSelectedOptionId] = useState<string | null>(null);
  const [mcqAwaitingNext, setMcqAwaitingNext] = useState<boolean>(false);

  // Editor state
  const [editorTool, setEditorTool] = useState<EditorTool>('box');
  const [editorLabelId, setEditorLabelId] = useState<string | null>(plate.labels[0]?.id ?? null);
  const [dragStart, setDragStart] = useState<NormalizedPoint | null>(null);
  const [dragCurrent, setDragCurrent] = useState<NormalizedPoint | null>(null);

  // Mastery summary state
  const [masterySummary, setMasterySummary] = useState<SectionPlateMasterySummary>(() =>
    getPlateMasterySummary(plate)
  );

  const showToast = useCallback((message: string) => {
    setStatusToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setStatusToast(null);
      toastTimerRef.current = null;
    }, 2800);
  }, []);

  const clearAdvanceTimer = useCallback(() => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  }, []);

  const refreshMastery = useCallback((targetPlate: SectionPlate) => {
    setMasterySummary(getPlateMasterySummary(targetPlate));
  }, []);

  // Viewport resize listener for responsive QuizPanelShell docking
  useEffect(() => {
    const handleResize = () => {
      setIsNarrowViewport(window.innerWidth < 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Cleanup timers and object URLs on unmount
  useEffect(() => {
    return () => {
      clearAdvanceTimer();
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (localImageUrlRef.current) {
        URL.revokeObjectURL(localImageUrlRef.current);
        localImageUrlRef.current = null;
      }
    };
  }, [clearAdvanceTimer]);

  // Sync when plate prop changes
  useEffect(() => {
    clearAdvanceTimer();
    const cloned = clonePlate(plate);
    setWorkingPlate(cloned);
    const hasHighlight =
      initialHighlightLabelId && cloned.labels.some((l) => l.id === initialHighlightLabelId);
    setSelectedStudyLabelId(hasHighlight ? initialHighlightLabelId : (cloned.labels[0]?.id ?? null));
    setStudyRevealedIds({});
    setStudySearchQuery('');
    setStudySpotlightOn(Boolean(hasHighlight));
    setStudyZoomToLabel(Boolean(hasHighlight));
    setStudyMatchCursor(0);
    if (hasHighlight) {
      setMode('study');
      setHideLabels(false);
    }
    setEditorLabelId(cloned.labels[0]?.id ?? null);
    setCoreOnly(false);
    setSelectedSourceGroup('ALL');
    setSessionSeed((s) => s + 1);
    setTypedInput('');
    setNameItFeedback(null);
    setMcqSelectedOptionId(null);
    setMcqAwaitingNext(false);
    setDragStart(null);
    setDragCurrent(null);
    refreshMastery(cloned);

    if (localImageUrlRef.current) {
      URL.revokeObjectURL(localImageUrlRef.current);
      localImageUrlRef.current = null;
      setLocalImageUrl(null);
    }
  }, [plate, clearAdvanceTimer, refreshMastery]);

  const effectiveDockMode: QuizDockMode = compact
    ? 'bottom'
    : isNarrowViewport && panelLayout.dockMode === 'side'
      ? 'bottom'
      : panelLayout.dockMode;

  const resolvedImageSrc = useMemo(() => {
    if (localImageUrl) return localImageUrl;
    if (imageUrl && imageUrl.trim().length > 0) return imageUrl;
    return resolvePlateImageUrl(workingPlate);
  }, [localImageUrl, imageUrl, workingPlate]);

  const related3DHref = useMemo(() => {
    if (!workingPlate.fmaIds || workingPlate.fmaIds.length === 0) return null;
    const firstFma = workingPlate.fmaIds[0];
    if (!firstFma) return null;
    const params = new URLSearchParams();
    if (workingPlate.system) {
      params.set('system', workingPlate.system);
    }
    params.set('fma', firstFma);
    return `#/atlas?${params.toString()}`;
  }, [workingPlate.fmaIds, workingPlate.system]);

  const labelMap = useMemo(() => {
    const map = new Map<string, SectionLabel>();
    for (const label of workingPlate.labels) {
      map.set(label.id, label);
    }
    return map;
  }, [workingPlate.labels]);

  const allTestableLabels = useMemo(
    () => workingPlate.labels.filter((label) => isLabelTestable(label)),
    [workingPlate.labels]
  );

  const hasCoreTestableLabels = useMemo(
    () => allTestableLabels.some((label) => label.core === true),
    [allTestableLabels]
  );

  const sourceGroups = useMemo(() => {
    const groups = new Set<string>();
    for (const label of workingPlate.labels) {
      if (label.sourceGroup && label.sourceGroup.trim()) {
        groups.add(label.sourceGroup.trim());
      }
    }
    return Array.from(groups);
  }, [workingPlate.labels]);

  // Distinct functional notes check for medical truthfulness in MCQ 2 · Chức năng
  const fnDistinctNoteCount = useMemo(() => {
    const uniqueNotes = new Set<string>();
    for (const label of workingPlate.labels) {
      const trimmed = label.note?.trim();
      if (trimmed) {
        const key = normalizeAnswer(trimmed) || trimmed.toLowerCase();
        uniqueNotes.add(key);
      }
    }
    return uniqueNotes.size;
  }, [workingPlate.labels]);

  const isMcqFnUnlocked = useMemo(() => {
    if (fnDistinctNoteCount < 4) return false;
    return allTestableLabels.some((label) => Boolean(label.note && label.note.trim().length > 0));
  }, [fnDistinctNoteCount, allTestableLabels]);

  // Filtered testable pool for active test mode
  const filteredPool = useMemo(() => {
    return allTestableLabels.filter((label) => {
      if (coreOnly && hasCoreTestableLabels && label.core !== true) return false;
      if (selectedSourceGroup !== 'ALL' && (label.sourceGroup?.trim() ?? '') !== selectedSourceGroup) {
        return false;
      }
      if (mode === 'mcq-fn' && !(label.note && label.note.trim().length > 0)) {
        return false;
      }
      return true;
    });
  }, [allTestableLabels, coreOnly, hasCoreTestableLabels, selectedSourceGroup, mode]);

  // Rebuild queue whenever filter/mode/seed/plate changes
  useEffect(() => {
    clearAdvanceTimer();
    const shuffled = seededShuffle(
      filteredPool.map((item) => item.id),
      `${workingPlate.plateId}:${mode}:${sessionSeed}:${coreOnly}:${selectedSourceGroup}`
    );
    setQueueIds(shuffled);
    setCurrentIndex(0);
    setSessionOutcomes({});
    setStreak(0);
    setBestStreak(0);
    setElapsedSeconds(0);
    setSessionCompleted(false);
    setTypedInput('');
    setNameItFeedback(null);
    setMcqSelectedOptionId(null);
    setMcqAwaitingNext(false);
  }, [filteredPool, workingPlate.plateId, mode, sessionSeed, coreOnly, selectedSourceGroup, clearAdvanceTimer]);

  const currentQuestionLabel = useMemo(() => {
    if (!isTestMode(mode) || sessionCompleted) return null;
    const id = queueIds[currentIndex];
    return id ? labelMap.get(id) ?? null : null;
  }, [mode, sessionCompleted, queueIds, currentIndex, labelMap]);

  const correctCount = useMemo(
    () => Object.values(sessionOutcomes).filter((outcome) => outcome === 'correct').length,
    [sessionOutcomes]
  );

  const wrongIds = useMemo(
    () => queueIds.filter((id) => sessionOutcomes[id] === 'wrong'),
    [queueIds, sessionOutcomes]
  );

  // Sync setup preview order & default checked items whenever filteredPool changes
  useEffect(() => {
    const orderedPool = easyFirst
      ? [
          ...filteredPool.filter((l) => isRecognizableLandmarkLabel(l.text) || l.core === true),
          ...filteredPool.filter((l) => !(isRecognizableLandmarkLabel(l.text) || l.core === true)),
        ]
      : filteredPool;
    const ids = orderedPool.map((item) => item.id);
    setSetupOrderIds(ids);
    const take = setupLimit === 'all' ? ids.length : Math.min(setupLimit, ids.length);
    setSetupCheckedIds(new Set(ids.slice(0, take)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workingPlate.plateId, coreOnly, selectedSourceGroup, filteredPool.length, easyFirst]);

  const orderedSetupLabels = useMemo(() => {
    const list: SectionLabel[] = [];
    for (const id of setupOrderIds) {
      const lbl = labelMap.get(id);
      if (lbl && filteredPool.some((f) => f.id === id)) {
        list.push(lbl);
      }
    }
    return list.length > 0 ? list : filteredPool;
  }, [setupOrderIds, labelMap, filteredPool]);

  const checkedSetupIds = useMemo(
    () => orderedSetupLabels.map((l) => l.id).filter((id) => setupCheckedIds.has(id)),
    [orderedSetupLabels, setupCheckedIds]
  );

  const toggleSetupEnabled = useCallback(() => {
    setSetupEnabled((prev) => {
      const next = !prev;
      saveNameItSetupPref(next);
      return next;
    });
  }, []);

  const applySetupLimit = useCallback(
    (limit: number | 'all', reshuffle = false) => {
      setSetupLimit(limit);
      const base = reshuffle
        ? seededShuffle(
            filteredPool.map((l) => l.id),
            `${workingPlate.plateId}:pick:${Date.now()}`
          )
        : setupOrderIds.length > 0
          ? setupOrderIds
          : filteredPool.map((l) => l.id);
      if (reshuffle) setSetupOrderIds(base);
      const take = limit === 'all' ? base.length : Math.min(Math.max(1, limit), base.length);
      setSetupCheckedIds(new Set(base.slice(0, take)));
    },
    [filteredPool, setupOrderIds, workingPlate.plateId]
  );

  const startNameItFromSetup = useCallback(() => {
    if (checkedSetupIds.length === 0) return;
    clearAdvanceTimer();
    const shuffled = seededShuffle(checkedSetupIds, `${workingPlate.plateId}:custom:${Date.now()}`);
    setQueueIds(shuffled);
    setCurrentIndex(0);
    setSessionOutcomes({});
    setStreak(0);
    setBestStreak(0);
    setElapsedSeconds(0);
    setSessionCompleted(false);
    setTypedInput('');
    setNameItFeedback(null);
    setMcqSelectedOptionId(null);
    setMcqAwaitingNext(false);
    setNameItSetupOpen(false);
  }, [checkedSetupIds, clearAdvanceTimer, workingPlate.plateId]);

  // Running quiz timer
  useEffect(() => {
    if (!isTestMode(mode) || sessionCompleted || queueIds.length === 0) return;
    if (mode === 'nameit' && nameItSetupOpen) return;
    if (mode === 'mcq-fn' && !isMcqFnUnlocked) return;
    const intervalId = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [mode, sessionCompleted, queueIds.length, isMcqFnUnlocked, nameItSetupOpen]);

  // Switch mode helper (enforces hideLabels default on test modes)
  const handleModeChange = useCallback(
    (nextMode: WorkspaceMode) => {
      clearAdvanceTimer();
      setMode(nextMode);
      if (isTestMode(nextMode)) {
        setHideLabels(true);
        if (nextMode === 'nameit' && setupEnabled) {
          setNameItSetupOpen(true);
        }
      } else {
        setHideLabels(false);
      }
    },
    [clearAdvanceTimer, setupEnabled]
  );

  // Move to next unanswered question or complete session
  const advanceQuestion = useCallback(
    (latestOutcomes?: Record<string, QuestionOutcome>) => {
      clearAdvanceTimer();
      const outcomes = latestOutcomes ?? sessionOutcomes;
      setTypedInput('');
      setNameItFeedback(null);
      setMcqSelectedOptionId(null);
      setMcqAwaitingNext(false);

      if (queueIds.length === 0) {
        setSessionCompleted(true);
        return;
      }

      // Look forward from currentIndex + 1, then wrap around for any unanswered
      for (let offset = 1; offset <= queueIds.length; offset += 1) {
        const idx = (currentIndex + offset) % queueIds.length;
        const candidateId = queueIds[idx];
        if (candidateId && !outcomes[candidateId]) {
          setCurrentIndex(idx);
          return;
        }
      }

      setSessionCompleted(true);
    },
    [clearAdvanceTimer, sessionOutcomes, queueIds, currentIndex]
  );

  const restartSession = useCallback(
    (onlyIds?: string[]) => {
      clearAdvanceTimer();
      if (onlyIds && onlyIds.length > 0) {
        const shuffled = seededShuffle(onlyIds, `${workingPlate.plateId}:retry:${Date.now()}`);
        setQueueIds(shuffled);
        setCurrentIndex(0);
        setSessionOutcomes({});
        setStreak(0);
        setBestStreak(0);
        setElapsedSeconds(0);
        setSessionCompleted(false);
        setTypedInput('');
        setNameItFeedback(null);
        setMcqSelectedOptionId(null);
        setMcqAwaitingNext(false);
      } else {
        setSessionSeed((prev) => prev + 1);
      }
    },
    [clearAdvanceTimer, workingPlate.plateId]
  );

  // Name-It target & slot progress
  const activeNameItTarget = useMemo(() => {
    if (!currentQuestionLabel) return null;
    const accepted = buildAcceptedAnswers(currentQuestionLabel);
    const baseSlots = buildWordSlots(accepted.displayTarget);
    return {
      ...accepted,
      baseTotalLetters: baseSlots.totalLetters,
    };
  }, [currentQuestionLabel]);

  const activeSlotProgress = useMemo(() => {
    if (!activeNameItTarget) return null;
    return evaluateSlotProgress(typedInput, activeNameItTarget.displayTarget);
  }, [activeNameItTarget, typedInput]);

  // Auto-focus hidden input in Name-It mode when question changes
  useEffect(() => {
    if (mode === 'nameit' && !nameItSetupOpen && currentQuestionLabel && !sessionCompleted && !zoomModalOpen) {
      hiddenInputRef.current?.focus();
    }
  }, [mode, nameItSetupOpen, currentQuestionLabel, sessionCompleted, zoomModalOpen]);

  const completeNameItCorrect = useCallback(
    (label: SectionLabel) => {
      recordSectionLabelAttempt(workingPlate.plateId, label.id, true);
      refreshMastery(workingPlate);
      const nextOutcomes: Record<string, QuestionOutcome> = {
        ...sessionOutcomes,
        [label.id]: 'correct',
      };
      setSessionOutcomes(nextOutcomes);
      setStreak((prev) => {
        const nextStreak = prev + 1;
        setBestStreak((best) => Math.max(best, nextStreak));
        return nextStreak;
      });
      setNameItFeedback({
        kind: 'correct',
        message: `Chính xác: ${label.text}`,
      });
      clearAdvanceTimer();
      advanceTimerRef.current = window.setTimeout(() => {
        advanceQuestion(nextOutcomes);
      }, 480);
    },
    [workingPlate, refreshMastery, sessionOutcomes, clearAdvanceTimer, advanceQuestion]
  );

  const handleNameItInputChange = useCallback(
    (value: string) => {
      if (!currentQuestionLabel || !activeNameItTarget) return;
      if (nameItFeedback?.kind === 'correct' || nameItFeedback?.kind === 'skipped') return;

      setTypedInput(value);
      if (nameItFeedback?.kind === 'mismatch') {
        setNameItFeedback(null);
      }

      const progress = evaluateSlotProgress(value, activeNameItTarget.displayTarget);
      const normalizedTyped = normalizeAnswer(value);
      const matchesAccepted =
        normalizedTyped.length > 0 && activeNameItTarget.acceptedNormalized.includes(normalizedTyped);

      if (progress.isAllCorrect || matchesAccepted) {
        completeNameItCorrect(currentQuestionLabel);
      }
    },
    [currentQuestionLabel, activeNameItTarget, nameItFeedback, completeNameItCorrect]
  );

  const handleNameItSkip = useCallback(() => {
    if (!currentQuestionLabel) return;
    if (nameItFeedback?.kind === 'skipped') {
      advanceQuestion();
      return;
    }
    if (nameItFeedback?.kind === 'correct') return;

    recordSectionLabelAttempt(workingPlate.plateId, currentQuestionLabel.id, false);
    refreshMastery(workingPlate);
    const nextOutcomes: Record<string, QuestionOutcome> = {
      ...sessionOutcomes,
      [currentQuestionLabel.id]: 'wrong',
    };
    setSessionOutcomes(nextOutcomes);
    setStreak(0);
    setNameItFeedback({
      kind: 'skipped',
      message: `Đáp án: ${currentQuestionLabel.text}`,
    });
  }, [currentQuestionLabel, nameItFeedback, advanceQuestion, workingPlate, refreshMastery, sessionOutcomes]);

  const handleNameItClear = useCallback(() => {
    if (nameItFeedback?.kind === 'correct' || nameItFeedback?.kind === 'skipped') return;
    setTypedInput('');
    setNameItFeedback(null);
    hiddenInputRef.current?.focus();
  }, [nameItFeedback]);

  const handleNameItKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        handleNameItClear();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        if (nameItFeedback?.kind === 'skipped') {
          advanceQuestion();
          return;
        }
        if (nameItFeedback?.kind === 'correct') return;
        if (typedInput.trim().length === 0) {
          handleNameItSkip();
        } else {
          setNameItFeedback({
            kind: 'mismatch',
            message: 'Chưa khớp — kiểm tra lại chính tả hoặc bấm Bỏ qua.',
          });
        }
      }
    },
    [handleNameItClear, nameItFeedback, advanceQuestion, typedInput, handleNameItSkip]
  );

  // Build stable MCQ options (A-D) for current question
  const mcqBuild = useMemo<{
    options: McqOption[];
    insufficientReason: string | null;
  }>(() => {
    if (!currentQuestionLabel || (mode !== 'mcq-name' && mode !== 'mcq-fn')) {
      return { options: [], insufficientReason: null };
    }

    const questionSeed = `${workingPlate.plateId}:${mode}:${sessionSeed}:${currentQuestionLabel.id}`;

    if (mode === 'mcq-name') {
      const correctText = currentQuestionLabel.text.trim();
      const correctNorm = normalizeAnswer(correctText) || correctText.toLowerCase();
      const usedNorms = new Set<string>([correctNorm]);
      const distractors: string[] = [];

      const sameGroupPool = seededShuffle(
        workingPlate.labels.filter(
          (item) =>
            item.id !== currentQuestionLabel.id &&
            Boolean(currentQuestionLabel.sourceGroup) &&
            item.sourceGroup === currentQuestionLabel.sourceGroup
        ),
        `${questionSeed}:sameGroup`
      );
      const otherGroupPool = seededShuffle(
        workingPlate.labels.filter(
          (item) =>
            item.id !== currentQuestionLabel.id &&
            (!currentQuestionLabel.sourceGroup || item.sourceGroup !== currentQuestionLabel.sourceGroup)
        ),
        `${questionSeed}:otherGroup`
      );

      const pushUnique = (text: string) => {
        const trimmed = text.trim();
        if (!trimmed) return;
        const norm = normalizeAnswer(trimmed) || trimmed.toLowerCase();
        if (usedNorms.has(norm)) return;
        usedNorms.add(norm);
        distractors.push(trimmed);
      };

      for (const item of sameGroupPool) {
        if (distractors.length >= 3) break;
        pushUnique(item.text);
      }
      for (const item of otherGroupPool) {
        if (distractors.length >= 3) break;
        pushUnique(item.text);
      }
      if (distractors.length < 3 && fallbackLabelTexts.length > 0) {
        const shuffledFallback = seededShuffle(fallbackLabelTexts, `${questionSeed}:fallback`);
        let addedFromFallback = 0;
        for (const text of shuffledFallback) {
          if (distractors.length >= 3 || addedFromFallback >= 3) break;
          const prevLen = distractors.length;
          pushUnique(text);
          if (distractors.length > prevLen) {
            addedFromFallback += 1;
          }
        }
      }

      if (distractors.length < 3) {
        return {
          options: [],
          insufficientReason: `Cần tối thiểu 4 tên nhãn khác nhau để tạo câu hỏi MCQ 4 phương án (hiện chỉ có ${distractors.length + 1}/4 nhãn). Hãy chuyển sang chế độ Điền tên hoặc thêm nhãn trong Sửa nhãn.`,
        };
      }

      const combined: McqOption[] = [
        { id: 'opt_correct', label: correctText, isCorrect: true },
        ...distractors.slice(0, 3).map((text, idx) => ({
          id: `opt_dist_${idx}`,
          label: text,
          isCorrect: false,
        })),
      ];

      return {
        options: seededShuffle(combined, `${questionSeed}:options`),
        insufficientReason: null,
      };
    }

    // mode === 'mcq-fn'
    if (!isMcqFnUnlocked) {
      return {
        options: [],
        insufficientReason: MEDICAL_HONESTY_MESSAGE,
      };
    }

    const correctNote = currentQuestionLabel.note?.trim() ?? '';
    if (!correctNote) {
      return {
        options: [],
        insufficientReason: MEDICAL_HONESTY_MESSAGE,
      };
    }

    const correctNorm = normalizeAnswer(correctNote) || correctNote.toLowerCase();
    const usedNorms = new Set<string>([correctNorm]);
    const distractors: string[] = [];

    const sameGroupNotes = seededShuffle(
      workingPlate.labels.filter(
        (item) =>
          item.id !== currentQuestionLabel.id &&
          Boolean(item.note && item.note.trim()) &&
          Boolean(currentQuestionLabel.sourceGroup) &&
          item.sourceGroup === currentQuestionLabel.sourceGroup
      ),
      `${questionSeed}:fnSameGroup`
    );
    const otherGroupNotes = seededShuffle(
      workingPlate.labels.filter(
        (item) =>
          item.id !== currentQuestionLabel.id &&
          Boolean(item.note && item.note.trim()) &&
          (!currentQuestionLabel.sourceGroup || item.sourceGroup !== currentQuestionLabel.sourceGroup)
      ),
      `${questionSeed}:fnOtherGroup`
    );

    for (const item of [...sameGroupNotes, ...otherGroupNotes]) {
      if (distractors.length >= 3) break;
      const noteText = item.note?.trim() ?? '';
      if (!noteText) continue;
      const norm = normalizeAnswer(noteText) || noteText.toLowerCase();
      if (usedNorms.has(norm)) continue;
      usedNorms.add(norm);
      distractors.push(noteText);
    }

    if (distractors.length < 3) {
      return {
        options: [],
        insufficientReason: MEDICAL_HONESTY_MESSAGE,
      };
    }

    const combined: McqOption[] = [
      { id: 'opt_correct', label: correctNote, isCorrect: true },
      ...distractors.slice(0, 3).map((text, idx) => ({
        id: `opt_fn_dist_${idx}`,
        label: text,
        isCorrect: false,
      })),
    ];

    return {
      options: seededShuffle(combined, `${questionSeed}:fnOptions`),
      insufficientReason: null,
    };
  }, [currentQuestionLabel, mode, workingPlate.plateId, workingPlate.labels, sessionSeed, fallbackLabelTexts, isMcqFnUnlocked]);

  const handleToggleWriteExp = useCallback(() => {
    setWriteExpEnabled((prev) => {
      const next = !prev;
      saveMcqWriteExpPref(next);
      return next;
    });
  }, []);

  const handleSelectMcqOption = useCallback(
    (option: McqOption) => {
      if (!currentQuestionLabel || mcqSelectedOptionId !== null) return;

      setMcqSelectedOptionId(option.id);
      recordSectionLabelAttempt(workingPlate.plateId, currentQuestionLabel.id, option.isCorrect);
      refreshMastery(workingPlate);

      const nextOutcomes: Record<string, QuestionOutcome> = {
        ...sessionOutcomes,
        [currentQuestionLabel.id]: option.isCorrect ? 'correct' : 'wrong',
      };
      setSessionOutcomes(nextOutcomes);

      if (option.isCorrect) {
        setStreak((prev) => {
          const nextStreak = prev + 1;
          setBestStreak((best) => Math.max(best, nextStreak));
          return nextStreak;
        });
        if (!writeExpEnabled) {
          clearAdvanceTimer();
          advanceTimerRef.current = window.setTimeout(() => {
            advanceQuestion(nextOutcomes);
          }, 350);
        } else {
          setMcqAwaitingNext(true);
        }
      } else {
        setStreak(0);
        setMcqAwaitingNext(true);
      }
    },
    [
      currentQuestionLabel,
      mcqSelectedOptionId,
      workingPlate,
      refreshMastery,
      sessionOutcomes,
      writeExpEnabled,
      clearAdvanceTimer,
      advanceQuestion,
    ]
  );

  // Global keyboard shortcuts (strictly guarded against INPUT/TEXTAREA/SELECT/contentEditable)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && zoomModalOpen) {
        e.preventDefault();
        setZoomModalOpen(false);
        return;
      }

      if (zoomModalOpen) return;
      if (isEditableEventTarget(e.target)) return;

      // In Name-It mode: Enter/Space advances after skip; Ctrl+A clears; any plain key auto-focuses input (3D-like type-anywhere!)
      if (mode === 'nameit') {
        if ((e.key === 'Enter' || e.key === ' ') && nameItFeedback?.kind === 'skipped') {
          e.preventDefault();
          advanceQuestion();
          return;
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && !sessionCompleted) {
          e.preventDefault();
          handleNameItClear();
          return;
        }
        if (
          !sessionCompleted &&
          currentQuestionLabel &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          e.key.length === 1 &&
          e.key !== ' '
        ) {
          hiddenInputRef.current?.focus();
        }
        return;
      }

      if (mode === 'mcq-name' || mode === 'mcq-fn') {
        if ((e.key === 'Enter' || e.key === ' ') && mcqAwaitingNext) {
          e.preventDefault();
          advanceQuestion();
          return;
        }
        if (mcqSelectedOptionId === null && mcqBuild.options.length === 4) {
          const keyMap: Record<string, number> = {
            '1': 0,
            '2': 1,
            '3': 2,
            '4': 3,
            a: 0,
            b: 1,
            c: 2,
            d: 3,
          };
          const optionIndex = keyMap[e.key.toLowerCase()];
          if (optionIndex !== undefined && mcqBuild.options[optionIndex]) {
            e.preventDefault();
            handleSelectMcqOption(mcqBuild.options[optionIndex]);
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    zoomModalOpen,
    mode,
    nameItFeedback,
    advanceQuestion,
    mcqAwaitingNext,
    mcqSelectedOptionId,
    mcqBuild.options,
    handleSelectMcqOption,
    sessionCompleted,
    currentQuestionLabel,
    handleNameItClear,
  ]);

  // Editor mutation helpers
  const commitPlateUpdate = useCallback(
    (updater: (prev: SectionPlate) => SectionPlate) => {
      setWorkingPlate((prev) => {
        const next = updater(prev);
        onPlateChange?.(next);
        refreshMastery(next);
        return next;
      });
    },
    [onPlateChange, refreshMastery]
  );

  const selectedEditorLabel = useMemo(
    () => (editorLabelId ? labelMap.get(editorLabelId) ?? null : null),
    [editorLabelId, labelMap]
  );

  const handleAddEditorLabel = useCallback(
    (initialOverrides?: Partial<SectionLabel>): string => {
      const nextIndex = workingPlate.labels.length + 1;
      const newId = `lbl_${workingPlate.plateId}_${Date.now().toString(36)}_${nextIndex}`;
      const created: SectionLabel = {
        id: newId,
        text: `Nhãn mới ${nextIndex}`,
        box: null,
        pin: null,
        core: false,
        ...initialOverrides,
      };
      commitPlateUpdate((prev) => ({
        ...prev,
        labels: [...prev.labels, created],
      }));
      setEditorLabelId(newId);
      setSelectedStudyLabelId(newId);
      return newId;
    },
    [workingPlate.labels.length, workingPlate.plateId, commitPlateUpdate]
  );

  const handleUpdateEditorLabel = useCallback(
    (labelId: string, patch: Partial<SectionLabel>) => {
      commitPlateUpdate((prev) => ({
        ...prev,
        labels: prev.labels.map((item) => (item.id === labelId ? { ...item, ...patch } : item)),
      }));
    },
    [commitPlateUpdate]
  );

  const handleDeleteEditorLabel = useCallback(
    (labelId: string) => {
      commitPlateUpdate((prev) => {
        const nextLabels = prev.labels.filter((item) => item.id !== labelId);
        return { ...prev, labels: nextLabels };
      });
      setEditorLabelId((prevId) => {
        if (prevId !== labelId) return prevId;
        const remaining = workingPlate.labels.filter((item) => item.id !== labelId);
        return remaining[0]?.id ?? null;
      });
    },
    [commitPlateUpdate, workingPlate.labels]
  );

  const handleRestoreOriginalPlate = useCallback(() => {
    const restored = clonePlate(plate);
    setWorkingPlate(restored);
    onPlateChange?.(restored);
    refreshMastery(restored);
    setEditorLabelId(restored.labels[0]?.id ?? null);
    setSelectedStudyLabelId(restored.labels[0]?.id ?? null);
    if (localImageUrlRef.current) {
      URL.revokeObjectURL(localImageUrlRef.current);
      localImageUrlRef.current = null;
      setLocalImageUrl(null);
    }
    showToast('Đã khôi phục dữ liệu tấm ảnh gốc.');
  }, [plate, onPlateChange, refreshMastery, showToast]);

  const handleLocalImageUpload = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      if (localImageUrlRef.current) {
        URL.revokeObjectURL(localImageUrlRef.current);
      }
      const nextUrl = URL.createObjectURL(file);
      localImageUrlRef.current = nextUrl;
      setLocalImageUrl(nextUrl);
      showToast(`Đã nạp ảnh cục bộ: ${file.name}`);
    },
    [showToast]
  );

  const handleExportPlateJson = useCallback(() => {
    const clean = sanitizePlateForExport(workingPlate);
    downloadJsonFile(`${clean.plateId}.json`, clean);
    showToast(`Đã xuất ${clean.plateId}.json`);
  }, [workingPlate, showToast]);

  // Progress export / import / reset
  const handleExportProgress = useCallback(() => {
    const store = loadSectionProgress();
    downloadJsonFile('organ-atlas-2d-progress.json', store);
    showToast('Đã xuất file JSON tiến độ 2D.');
  }, [showToast]);

  const handleImportProgress = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed: unknown = JSON.parse(String(reader.result ?? ''));
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            showToast('File tiến độ không hợp lệ.');
            return;
          }
          const ok = saveSectionProgress(parsed as SectionProgressStore);
          if (ok) {
            refreshMastery(workingPlate);
            showToast('Đã nhập tiến độ 2D thành công.');
          } else {
            showToast('Không thể lưu tiến độ vào trình duyệt.');
          }
        } catch {
          showToast('Lỗi đọc JSON tiến độ.');
        }
      };
      reader.readAsText(file);
    },
    [refreshMastery, workingPlate, showToast]
  );

  const handleResetSavedMastery = useCallback(() => {
    resetPlateProgress(workingPlate.plateId);
    refreshMastery(workingPlate);
    restartSession();
    showToast('Đã đặt lại tiến độ thành thạo của tấm ảnh này.');
  }, [workingPlate, refreshMastery, restartSession, showToast]);

  // SVG pointer handlers for Editor mode (box drag / pin click)
  const getNormalizedPointFromClient = useCallback(
    (clientX: number, clientY: number): NormalizedPoint | null => {
      const svg = stageSvgRef.current;
      if (!svg) return null;
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      return clampNormalizedPoint({
        x: (clientX - rect.left) / rect.width,
        y: (clientY - rect.top) / rect.height,
      });
    },
    []
  );

  const handleStagePointerDown = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (mode !== 'editor') return;
      if (e.button !== 0) return;
      const point = getNormalizedPointFromClient(e.clientX, e.clientY);
      if (!point) return;

      if (editorTool === 'pin') {
        e.preventDefault();
        if (editorLabelId && labelMap.has(editorLabelId)) {
          handleUpdateEditorLabel(editorLabelId, { pin: point });
        } else {
          handleAddEditorLabel({ pin: point });
        }
        return;
      }

      // editorTool === 'box'
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unsupported
      }
      setDragStart(point);
      setDragCurrent(point);
    },
    [mode, editorTool, getNormalizedPointFromClient, editorLabelId, labelMap, handleUpdateEditorLabel, handleAddEditorLabel]
  );

  const handleStagePointerMove = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (mode !== 'editor' || editorTool !== 'box' || !dragStart) return;
      const point = getNormalizedPointFromClient(e.clientX, e.clientY);
      if (point) {
        setDragCurrent(point);
      }
    },
    [mode, editorTool, dragStart, getNormalizedPointFromClient]
  );

  const handleStagePointerUp = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (mode !== 'editor' || editorTool !== 'box' || !dragStart) return;
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore pointer release error
      }
      const endPoint = getNormalizedPointFromClient(e.clientX, e.clientY) ?? dragCurrent ?? dragStart;
      const dx = Math.abs(endPoint.x - dragStart.x);
      const dy = Math.abs(endPoint.y - dragStart.y);

      setDragStart(null);
      setDragCurrent(null);

      if (dx < 0.008 && dy < 0.008) {
        return;
      }

      const nextBox = clampNormalizedBox(normalizeBoxFromPoints(dragStart, endPoint));
      if (editorLabelId && labelMap.has(editorLabelId)) {
        handleUpdateEditorLabel(editorLabelId, { box: nextBox });
      } else {
        handleAddEditorLabel({ box: nextBox });
      }
    },
    [
      mode,
      editorTool,
      dragStart,
      dragCurrent,
      getNormalizedPointFromClient,
      editorLabelId,
      labelMap,
      handleUpdateEditorLabel,
      handleAddEditorLabel,
    ]
  );

  const previewDragBox: NormalizedBox | null = useMemo(() => {
    if (!dragStart || !dragCurrent) return null;
    if (Math.abs(dragCurrent.x - dragStart.x) < 0.004 && Math.abs(dragCurrent.y - dragStart.y) < 0.004) {
      return null;
    }
    return clampNormalizedBox(normalizeBoxFromPoints(dragStart, dragCurrent));
  }, [dragStart, dragCurrent]);

  // Clicking a label hotspot (box or pin) on the stage
  const handleHotspotClick = useCallback(
    (label: SectionLabel) => {
      if (mode === 'editor') {
        setEditorLabelId(label.id);
        return;
      }
      if (mode === 'study') {
        setSelectedStudyLabelId(label.id);
        if (hideLabels) {
          setStudyRevealedIds((prev) => ({
            ...prev,
            [label.id]: !prev[label.id],
          }));
        }
        return;
      }
      if (isTestMode(mode) && showAllPins && !sessionCompleted) {
        const idx = queueIds.indexOf(label.id);
        if (idx !== -1 && !sessionOutcomes[label.id]) {
          clearAdvanceTimer();
          setCurrentIndex(idx);
          setTypedInput('');
          setNameItFeedback(null);
          setMcqSelectedOptionId(null);
          setMcqAwaitingNext(false);
        }
      }
    },
    [mode, hideLabels, showAllPins, sessionCompleted, queueIds, sessionOutcomes, clearAdvanceTimer]
  );

  const masteryMetrics = useMemo(
    () => readMasteryMetrics(masterySummary, workingPlate.labels.length),
    [masterySummary, workingPlate.labels.length]
  );

  const selectedStudyLabel = useMemo(
    () => (selectedStudyLabelId ? labelMap.get(selectedStudyLabelId) ?? null : null),
    [selectedStudyLabelId, labelMap]
  );

  // Instant accent-insensitive search across all labels of the current plate
  const studyMatchingLabels = useMemo<SectionLabel[]>(() => {
    const q = normalizeAnswer(studySearchQuery);
    if (!q) return workingPlate.labels;
    const scored: Array<{ lbl: SectionLabel; rank: number; len: number }> = [];
    for (const lbl of workingPlate.labels) {
      const textNorm = normalizeAnswer(lbl.text);
      const synNorm = (lbl.synonyms ?? []).map((s) => normalizeAnswer(s)).join(' ');
      const grpNorm = normalizeAnswer(lbl.sourceGroup ?? '');
      const fmaNorm = normalizeAnswer(lbl.fmaId ?? '');
      const haystack = `${textNorm} ${synNorm} ${grpNorm} ${fmaNorm}`;
      if (!haystack.includes(q)) continue;
      let rank = 4;
      if (textNorm === q) rank = 0;
      else if (textNorm.startsWith(q)) rank = 1;
      else if (textNorm.split(/\s+/).some((w) => w === q)) rank = 2;
      else if (textNorm.includes(q)) rank = 3;
      scored.push({ lbl, rank, len: textNorm.length });
    }
    scored.sort((a, b) => a.rank - b.rank || a.len - b.len);
    return scored.map((s) => s.lbl);
  }, [workingPlate.labels, studySearchQuery]);

  // Apply explicit highlight deep-link if it changes without remounting
  useEffect(() => {
    if (!initialHighlightLabelId) return;
    if (!workingPlate.labels.some((l) => l.id === initialHighlightLabelId)) return;
    setMode('study');
    setHideLabels(false);
    setSelectedStudyLabelId(initialHighlightLabelId);
    setStudySpotlightOn(true);
    setStudyZoomToLabel(true);
  }, [initialHighlightLabelId, workingPlate.labels]);

  const stepStudyMatch = useCallback(
    (delta: number) => {
      if (studyMatchingLabels.length === 0) return;
      const nextIdx =
        (studyMatchCursor + delta + studyMatchingLabels.length) % studyMatchingLabels.length;
      setStudyMatchCursor(nextIdx);
      setSelectedStudyLabelId(studyMatchingLabels[nextIdx].id);
      setStudySpotlightOn(true);
    },
    [studyMatchingLabels, studyMatchCursor]
  );

  // Reusable Stage Canvas Renderer (used in main view AND Zoom Modal)
  const activeFocusOrigin = useMemo<{ x: number; y: number } | null>(() => {
    if (mode === 'study' && studyZoomToLabel && studySpotlightOn && selectedStudyLabel) {
      if (selectedStudyLabel.pin) {
        return { x: selectedStudyLabel.pin.x, y: selectedStudyLabel.pin.y };
      }
      if (selectedStudyLabel.box) {
        return {
          x: selectedStudyLabel.box.x + selectedStudyLabel.box.w / 2,
          y: selectedStudyLabel.box.y + selectedStudyLabel.box.h / 2,
        };
      }
      return null;
    }
    if (
      !autoFocusTarget ||
      !isTestMode(mode) ||
      (mode === 'nameit' && nameItSetupOpen) ||
      !currentQuestionLabel ||
      sessionCompleted
    ) {
      return null;
    }
    if (currentQuestionLabel.pin) {
      return { x: currentQuestionLabel.pin.x, y: currentQuestionLabel.pin.y };
    }
    if (currentQuestionLabel.box) {
      return {
        x: currentQuestionLabel.box.x + currentQuestionLabel.box.w / 2,
        y: currentQuestionLabel.box.y + currentQuestionLabel.box.h / 2,
      };
    }
    return null;
  }, [
    mode,
    studyZoomToLabel,
    studySpotlightOn,
    selectedStudyLabel,
    autoFocusTarget,
    nameItSetupOpen,
    currentQuestionLabel,
    sessionCompleted,
  ]);

  const renderStageCanvas = (isModal: boolean) => {
    const imgClasses = isModal
      ? 'block h-auto w-auto max-w-none select-none rounded-lg'
      : 'block h-auto w-auto max-h-full max-w-full object-contain select-none rounded-lg';

    const imgStyle: React.CSSProperties | undefined = isModal
      ? {
          maxHeight: `${Math.round(82 * zoomScale)}vh`,
          maxWidth: `${Math.round(90 * zoomScale)}vw`,
        }
      : undefined;

    const stageZoomStyle: React.CSSProperties | undefined =
      !isModal && activeFocusOrigin
        ? {
            transformOrigin: `${Math.round(activeFocusOrigin.x * 1000) / 10}% ${Math.round(activeFocusOrigin.y * 1000) / 10}%`,
            transform: 'scale(1.65)',
          }
        : undefined;

    return (
      <div
        className="relative inline-block leading-none transition-transform duration-300 ease-out will-change-transform"
        style={stageZoomStyle}
      >
        <img
          src={resolvedImageSrc}
          alt={workingPlate.title}
          draggable={false}
          className={imgClasses}
          style={imgStyle}
        />

        {/* SVG overlay for 100% opaque cover boxes & editor drawing */}
        <svg
          ref={!isModal ? stageSvgRef : undefined}
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          onPointerDown={!isModal ? handleStagePointerDown : undefined}
          onPointerMove={!isModal ? handleStagePointerMove : undefined}
          onPointerUp={!isModal ? handleStagePointerUp : undefined}
          className={`absolute inset-0 h-full w-full ${
            !isModal && mode === 'editor'
              ? editorTool === 'box'
                ? 'cursor-crosshair'
                : 'cursor-cell'
              : ''
          }`}
        >
          {workingPlate.labels.map((label) => {
            if (!label.box) return null;

            const isActiveQuestion =
              isTestMode(mode) && currentQuestionLabel?.id === label.id && !sessionCompleted;
            const outcome = sessionOutcomes[label.id];
            const isStudySelected = mode === 'study' && selectedStudyLabelId === label.id;
            const isEditorSelected = mode === 'editor' && editorLabelId === label.id;

            const isRevealedInTest =
              isTestMode(mode) &&
              (outcome === 'correct' ||
                outcome === 'wrong' ||
                (isActiveQuestion &&
                  (nameItFeedback?.kind === 'correct' ||
                    nameItFeedback?.kind === 'skipped' ||
                    mcqSelectedOptionId !== null)));

            const isLandmark = isRecognizableLandmarkLabel(label.text);
            const allowedByScope = isTestMode(mode)
              ? shouldCoverBox(maskScope, { isActive: isActiveQuestion, isLandmark })
              : true;

            const isCovered =
              hideLabels &&
              allowedByScope &&
              mode !== 'editor' &&
              !(mode === 'study' && studyRevealedIds[label.id]) &&
              !isRevealedInTest;

            let fill = 'transparent';
            let fillOpacity = 0;
            let stroke = '#475569';
            let strokeWidth = 1.2;
            let strokeDasharray: string | undefined;

            if (isCovered) {
              // 100% solid opaque cover — zero text leak, gentle eye-friendly palette
              const colors = getMaskColors(maskTheme, {
                isActive: isActiveQuestion,
                isSelected: isStudySelected,
                isDarkBackground: isDarkBackgroundPlate(workingPlate),
              });
              fill = colors.fill;
              fillOpacity = 1;
              stroke = colors.stroke;
              strokeWidth = isActiveQuestion ? 2.4 : isStudySelected ? 2.0 : 1.1;
            } else if (isTestMode(mode)) {
              if (outcome === 'correct') {
                fill = '#22c55e';
                fillOpacity = 0.16;
                stroke = '#22c55e';
                strokeWidth = 2;
              } else if (outcome === 'wrong') {
                fill = '#f59e0b';
                fillOpacity = 0.18;
                stroke = '#f59e0b';
                strokeWidth = 2;
              } else if (isActiveQuestion) {
                fill = '#ef4444';
                fillOpacity = 0.18;
                stroke = '#ef4444';
                strokeWidth = 2.6;
              } else if (showAllPins) {
                fill = '#7DD1FF';
                fillOpacity = 0.08;
                stroke = '#7DD1FF';
                strokeWidth = 1.2;
              } else {
                fill = 'transparent';
                fillOpacity = 0;
                stroke = 'transparent';
                strokeWidth = 0;
              }
            } else if (mode === 'editor') {
              fill = isEditorSelected ? '#7DD1FF' : '#38bdf8';
              fillOpacity = isEditorSelected ? 0.24 : 0.12;
              stroke = isEditorSelected ? '#7DD1FF' : '#64748b';
              strokeWidth = isEditorSelected ? 2.4 : 1.4;
              strokeDasharray = isEditorSelected ? undefined : '2 1.5';
            } else {
              // Study mode with hideLabels === false
              if (isStudySelected) {
                fill = '#7DD1FF';
                fillOpacity = 0.2;
                stroke = '#7DD1FF';
                strokeWidth = 2.2;
              } else if (showAllPins) {
                fill = '#7DD1FF';
                fillOpacity = 0.08;
                stroke = '#64748b';
                strokeWidth = 1.2;
              } else {
                fill = '#7DD1FF';
                fillOpacity = 0.03;
                stroke = '#334155';
                strokeWidth = 0.9;
              }
            }

            const clickable =
              !isModal &&
              (mode === 'study' ||
                (mode === 'editor' && editorTool === 'box' && !dragStart) ||
                (isTestMode(mode) && showAllPins && !outcome));

            return (
              <g key={`box_${label.id}`}>
                <rect
                  x={label.box.x * 100}
                  y={label.box.y * 100}
                  width={label.box.w * 100}
                  height={label.box.h * 100}
                  rx={0.45}
                  ry={0.45}
                  fill={fill}
                  fillOpacity={fillOpacity}
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                  strokeDasharray={strokeDasharray}
                  vectorEffect="non-scaling-stroke"
                  onClick={(e) => {
                    if (!clickable) return;
                    if (mode === 'editor') return;
                    e.stopPropagation();
                    handleHotspotClick(label);
                  }}
                  className={clickable && mode !== 'editor' ? 'cursor-pointer transition-opacity' : ''}
                >
                  {!isCovered && <title>{label.text}</title>}
                </rect>

                {isActiveQuestion && !isRevealedInTest && (
                  <rect
                    x={label.box.x * 100}
                    y={label.box.y * 100}
                    width={label.box.w * 100}
                    height={label.box.h * 100}
                    rx={0.45}
                    ry={0.45}
                    fill="none"
                    stroke="#ef4444"
                    strokeWidth={3.5}
                    vectorEffect="non-scaling-stroke"
                    className="pointer-events-none animate-pulse"
                  />
                )}
              </g>
            );
          })}

          {!isModal && mode === 'editor' && previewDragBox && (
            <rect
              x={previewDragBox.x * 100}
              y={previewDragBox.y * 100}
              width={previewDragBox.w * 100}
              height={previewDragBox.h * 100}
              rx={0.4}
              ry={0.4}
              fill="#7DD1FF"
              fillOpacity={0.22}
              stroke="#7DD1FF"
              strokeWidth={2.2}
              strokeDasharray="3 2"
              vectorEffect="non-scaling-stroke"
              className="pointer-events-none"
            />
          )}
        </svg>

        {/* Spotlight dimming mask in Study mode so the searched/selected detail pops immediately */}
        {mode === 'study' &&
          studySpotlightOn &&
          selectedStudyLabel &&
          (selectedStudyLabel.box || selectedStudyLabel.pin) && (
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 h-full w-full"
            >
              <defs>
                <mask id={isModal ? 'study-spot-modal' : 'study-spot-stage'}>
                  <rect x={0} y={0} width={100} height={100} fill="white" />
                  {selectedStudyLabel.box && (
                    <rect
                      x={Math.max(0, selectedStudyLabel.box.x * 100 - 0.8)}
                      y={Math.max(0, selectedStudyLabel.box.y * 100 - 0.6)}
                      width={selectedStudyLabel.box.w * 100 + 1.6}
                      height={selectedStudyLabel.box.h * 100 + 1.2}
                      rx={0.9}
                      ry={0.9}
                      fill="black"
                    />
                  )}
                  {selectedStudyLabel.pin && (
                    <ellipse
                      cx={selectedStudyLabel.pin.x * 100}
                      cy={selectedStudyLabel.pin.y * 100}
                      rx={3.6}
                      ry={3.6}
                      fill="black"
                    />
                  )}
                </mask>
              </defs>
              <rect
                x={0}
                y={0}
                width={100}
                height={100}
                fill="#090e17"
                fillOpacity={0.58}
                mask={`url(#${isModal ? 'study-spot-modal' : 'study-spot-stage'})`}
              />
              {selectedStudyLabel.box && (
                <rect
                  x={selectedStudyLabel.box.x * 100}
                  y={selectedStudyLabel.box.y * 100}
                  width={selectedStudyLabel.box.w * 100}
                  height={selectedStudyLabel.box.h * 100}
                  rx={0.6}
                  ry={0.6}
                  fill="none"
                  stroke="#fbbf24"
                  strokeWidth={3.2}
                  vectorEffect="non-scaling-stroke"
                  className="animate-pulse"
                />
              )}
            </svg>
          )}

        {/* Crisp circular pin overlay (immune to SVG aspect-ratio distortion) */}
        <div className="pointer-events-none absolute inset-0">
          {workingPlate.labels.map((label) => {
            if (!label.pin) return null;

            const isActiveQuestion =
              isTestMode(mode) && currentQuestionLabel?.id === label.id && !sessionCompleted;
            const outcome = sessionOutcomes[label.id];
            const isStudySelected = mode === 'study' && selectedStudyLabelId === label.id;
            const isEditorSelected = mode === 'editor' && editorLabelId === label.id;

            const shouldShowPin =
              mode === 'editor' ||
              showAllPins ||
              isActiveQuestion ||
              outcome !== undefined ||
              isStudySelected;

            if (!shouldShowPin) return null;

            let dotColor = 'bg-[#ef4444] border-white';
            if (isTestMode(mode)) {
              if (outcome === 'correct') {
                dotColor = 'bg-[#22c55e] border-white';
              } else if (outcome === 'wrong') {
                dotColor = 'bg-[#f59e0b] border-white';
              } else if (isActiveQuestion) {
                dotColor = 'bg-[#ef4444] border-white';
              } else {
                dotColor = 'bg-slate-200/90 border-slate-900';
              }
            } else if (mode === 'editor') {
              dotColor = isEditorSelected
                ? 'bg-[#7DD1FF] border-slate-950 ring-2 ring-[#7DD1FF]/60'
                : 'bg-[#ef4444] border-white';
            } else if (isStudySelected) {
              dotColor = studySpotlightOn
                ? 'bg-amber-400 border-slate-950 ring-4 ring-amber-300/70'
                : 'bg-[#7DD1FF] border-slate-950 ring-2 ring-[#7DD1FF]/60';
            }

            const canClickPin =
              !isModal &&
              (mode === 'study' ||
                (mode === 'editor' && editorTool !== 'box') ||
                (isTestMode(mode) && showAllPins && !outcome));

            const showPinTitle = !isTestMode(mode) || outcome !== undefined;

            return (
              <button
                key={`pin_${label.id}`}
                type="button"
                title={showPinTitle ? label.text : 'Cấu trúc cần xác định'}
                aria-label={showPinTitle ? label.text : 'Ghim cấu trúc'}
                onClick={(e) => {
                  if (!canClickPin) return;
                  e.stopPropagation();
                  handleHotspotClick(label);
                }}
                style={{
                  left: `${label.pin.x * 100}%`,
                  top: `${label.pin.y * 100}%`,
                }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 ${
                  canClickPin ? 'pointer-events-auto cursor-pointer' : 'pointer-events-none'
                } flex h-5 w-5 items-center justify-center rounded-full focus:outline-none`}
              >
                {((isActiveQuestion && !outcome) || (isStudySelected && studySpotlightOn)) && (
                  <span
                    className={`absolute inline-flex h-6 w-6 animate-ping rounded-full ${
                      isStudySelected && studySpotlightOn ? 'bg-amber-400/80' : 'bg-[#ef4444]/75'
                    }`}
                  />
                )}
                <span
                  className={`relative block h-3.5 w-3.5 rounded-full border-2 shadow-md transition-transform hover:scale-125 ${dotColor}`}
                />
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  // Shared banner when plate has no testable labels (no box and no pin)
  const renderUntestableBanner = () => (
    <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-100">
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
        <div className="space-y-2.5">
          <p className="font-medium leading-snug">
            {workingPlate.labels.length > 0
              ? `Tấm này có ${workingPlate.labels.length} nhãn nhưng chưa gắn hộp che/ghim tọa độ.`
              : 'Tấm này chưa có nhãn nào được gắn hộp che/ghim tọa độ.'}
          </p>
          <p className="text-xs text-amber-200/80">
            Chỉ kiểm tra các nhãn đã có hộp che hoặc ghim vị trí trên ảnh để tránh hỏi mù.
          </p>
          <button
            type="button"
            onClick={() => handleModeChange('editor')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#7DD1FF] px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-300"
          >
            <Edit3 className="h-3.5 w-3.5" />
            Mở Sửa nhãn (Editor) →
          </button>
        </div>
      </div>
    </div>
  );

  // Shared quiz top filter/status bar
  const renderQuizMetaBar = () => (
    <div className="space-y-2 rounded-xl border border-slate-800 bg-[#0b0f17] p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1 font-mono text-slate-200">
            <Clock className="h-3.5 w-3.5 text-[#7DD1FF]" />
            {formatTimer(elapsedSeconds)}
          </span>
          <span className="inline-flex items-center gap-1 font-semibold text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {correctCount}/{queueIds.length}
          </span>
          <span className="inline-flex items-center gap-1 font-semibold text-amber-400">
            <Flame className="h-3.5 w-3.5" />
            {streak}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="inline-flex rounded-lg border border-slate-800 bg-[#0f1623] p-0.5">
            <button
              type="button"
              disabled={!hasCoreTestableLabels}
              onClick={() => setCoreOnly(true)}
              title={hasCoreTestableLabels ? 'Chỉ hỏi nhãn trọng tâm (Core)' : 'Tấm này chưa đánh dấu nhãn Core'}
              className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                coreOnly && hasCoreTestableLabels
                  ? 'bg-[#7DD1FF] text-slate-950'
                  : 'text-slate-400 hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-40'
              }`}
            >
              Core
            </button>
            <button
              type="button"
              onClick={() => setCoreOnly(false)}
              className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                !coreOnly || !hasCoreTestableLabels
                  ? 'bg-[#7DD1FF] text-slate-950'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              All
            </button>
          </div>

          {mode === 'nameit' && (
            <>
              <button
                type="button"
                onClick={toggleSetupEnabled}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                  setupEnabled
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
                title="Bật/tắt bước chọn số câu và xem trước danh sách trước khi làm Name It"
              >
                <ListFilter className="h-3 w-3" />
                Chọn trước: {setupEnabled ? 'BẬT' : 'TẮT'}
              </button>
              {!nameItSetupOpen && (
                <button
                  type="button"
                  onClick={() => setNameItSetupOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#7DD1FF]/50 bg-[#7DD1FF]/10 px-2 py-1 text-[11px] font-medium text-[#7DD1FF] hover:bg-[#7DD1FF]/20"
                >
                  <ListChecks className="h-3 w-3" />
                  Chọn list
                </button>
              )}
              <button
                type="button"
                onClick={() => setHintsEnabled((prev) => !prev)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                  hintsEnabled
                    ? 'border-sky-500/50 bg-sky-500/15 text-[#7DD1FF]'
                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
              >
                <Lightbulb className="h-3 w-3" />
                Hints: {hintsEnabled ? 'BẬT' : 'TẮT'}
              </button>
            </>
          )}
        </div>
      </div>

      {sourceGroups.length >= 2 && (
        <div className="flex flex-wrap items-center gap-1 border-t border-slate-800/80 pt-1">
          <span className="mr-1 text-[11px] text-slate-400">Nhóm:</span>
          <button
            type="button"
            onClick={() => setSelectedSourceGroup('ALL')}
            className={`rounded-md px-2 py-0.5 text-[11px] transition ${
              selectedSourceGroup === 'ALL'
                ? 'border border-[#7DD1FF]/40 bg-[#7DD1FF]/20 text-[#7DD1FF]'
                : 'border border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
            }`}
          >
            Tất cả
          </button>
          {sourceGroups.map((group) => (
            <button
              key={group}
              type="button"
              onClick={() => setSelectedSourceGroup(group)}
              className={`rounded-md px-2 py-0.5 text-[11px] transition ${
                selectedSourceGroup === group
                  ? 'border border-[#7DD1FF]/40 bg-[#7DD1FF]/20 text-[#7DD1FF]'
                  : 'border border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
            >
              {group}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  // Completed quiz session summary
  const renderSessionCompleted = () => {
    const accuracy = queueIds.length > 0 ? Math.round((correctCount / queueIds.length) * 100) : 0;
    return (
      <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-amber-400" />
            <h3 className="text-sm font-semibold text-slate-100">Hoàn thành lượt kiểm tra</h3>
          </div>
          <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-xs font-bold text-emerald-300">
            {accuracy}%
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center text-xs">
          <div className="rounded-lg border border-slate-800 bg-[#0b0f17] p-2">
            <div className="text-slate-400">Đúng</div>
            <div className="mt-0.5 font-semibold text-emerald-400">
              {correctCount}/{queueIds.length}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#0b0f17] p-2">
            <div className="text-slate-400">Thời gian</div>
            <div className="mt-0.5 font-mono font-semibold text-slate-100">
              {formatTimer(elapsedSeconds)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#0b0f17] p-2">
            <div className="text-slate-400">Chuỗi dài nhất</div>
            <div className="mt-0.5 font-semibold text-amber-400">{bestStreak}</div>
          </div>
        </div>

        {wrongIds.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-amber-300">
              Cần ôn lại ({wrongIds.length}):
            </div>
            <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
              {wrongIds.map((id) => {
                const lbl = labelMap.get(id);
                if (!lbl) return null;
                return (
                  <span
                    key={id}
                    className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-200"
                  >
                    {lbl.text}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {wrongIds.length > 0 && (
            <button
              type="button"
              onClick={() => restartSession(wrongIds)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Ôn lại câu sai ({wrongIds.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => restartSession()}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#7DD1FF] px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Làm lại toàn bộ
          </button>
        </div>
      </div>
    );
  };

  // Tab 1: Study Mode
  const renderStudyTab = () => {
    if (workingPlate.labels.length === 0) {
      return (
        <div className="space-y-3 rounded-xl border border-slate-800 bg-[#0b0f17] p-4 text-sm text-slate-300">
          <p>Tấm ảnh này chưa có nhãn nào trong dữ liệu.</p>
          <button
            type="button"
            onClick={() => handleModeChange('editor')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#7DD1FF] px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-300"
          >
            <Plus className="h-3.5 w-3.5" />
            Mở Sửa nhãn (Editor) →
          </button>
        </div>
      );
    }

    const hasQuery = studySearchQuery.trim().length > 0;
    return (
      <div className="space-y-3">
        {/* In-plate label search & spotlight control */}
        <div className="space-y-2 rounded-xl border border-slate-800 bg-[#0b0f17] p-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1 font-semibold text-amber-200">
              <Sparkles className="h-3.5 w-3.5 text-amber-400" />
              Tìm &amp; soi chi tiết trong ảnh
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setStudySpotlightOn((v) => !v)}
                className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition ${
                  studySpotlightOn
                    ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
                title="Làm mờ nền xung quanh để soi nổi bật chi tiết đang chọn"
              >
                Soi: {studySpotlightOn ? 'BẬT' : 'TẮT'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setStudyZoomToLabel((v) => !v);
                  if (!studyZoomToLabel) setStudySpotlightOn(true);
                }}
                className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition ${
                  studyZoomToLabel
                    ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200'
                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
                title="Phóng to thẳng vào vị trí nhãn đang soi"
              >
                Zoom: {studyZoomToLabel ? 'BẬT' : 'TẮT'}
              </button>
            </div>
          </div>

          <div className="relative flex items-center gap-1">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
              <input
                type="text"
                value={studySearchQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  setStudySearchQuery(val);
                  setStudyMatchCursor(0);
                  const q = normalizeAnswer(val);
                  if (q) {
                    const hit = workingPlate.labels.find((lbl) => {
                      const hay = `${normalizeAnswer(lbl.text)} ${(lbl.synonyms ?? []).map(normalizeAnswer).join(' ')} ${normalizeAnswer(lbl.sourceGroup ?? '')} ${normalizeAnswer(lbl.fmaId ?? '')}`;
                      return hay.includes(q);
                    });
                    if (hit) {
                      setSelectedStudyLabelId(hit.id);
                      setStudySpotlightOn(true);
                    }
                  }
                }}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    stepStudyMatch(1);
                  } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    stepStudyMatch(1);
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    stepStudyMatch(-1);
                  } else if (e.key === 'Escape') {
                    setStudySearchQuery('');
                    setStudyMatchCursor(0);
                  }
                }}
                placeholder="Gõ tên chi tiết (không dấu, vd: tinh mach)…"
                className="w-full rounded-lg border border-slate-700 bg-[#0f1623] py-1.5 pl-8 pr-7 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400/80 focus:outline-none"
              />
              {hasQuery && (
                <button
                  type="button"
                  aria-label="Xóa tìm kiếm nhãn"
                  onClick={() => {
                    setStudySearchQuery('');
                    setStudyMatchCursor(0);
                  }}
                  className="absolute right-2 top-1.5 text-slate-400 hover:text-slate-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {hasQuery && studyMatchingLabels.length > 0 && (
              <div className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => stepStudyMatch(-1)}
                  title="Kết quả trước (↑)"
                  className="rounded border border-slate-700 bg-[#0f1623] p-1 text-slate-300 hover:border-amber-400/60 hover:text-amber-200"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <span className="min-w-[2.2rem] text-center font-mono text-[10px] text-amber-300">
                  {Math.min(studyMatchCursor + 1, studyMatchingLabels.length)}/{studyMatchingLabels.length}
                </span>
                <button
                  type="button"
                  onClick={() => stepStudyMatch(1)}
                  title="Kết quả tiếp (↓ / Enter)"
                  className="rounded border border-slate-700 bg-[#0f1623] p-1 text-slate-300 hover:border-amber-400/60 hover:text-amber-200"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {hasQuery && studyMatchingLabels.length === 0 && (
            <p className="text-[11px] text-amber-300/90">
              Không tìm thấy chi tiết khớp &ldquo;{studySearchQuery}&rdquo; trong ảnh này.
            </p>
          )}
        </div>

        {selectedStudyLabel && (
          <div className="space-y-2 rounded-xl border border-amber-400/40 bg-[#0b0f17] p-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-slate-100">
                  {selectedStudyLabel.text}
                </div>
                <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
                  {selectedStudyLabel.core && (
                    <span className="rounded bg-sky-500/20 px-1.5 py-0.5 font-medium text-[#7DD1FF]">
                      Core
                    </span>
                  )}
                  {selectedStudyLabel.sourceGroup && (
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
                      {selectedStudyLabel.sourceGroup}
                    </span>
                  )}
                  {selectedStudyLabel.fmaId && (
                    <a
                      href={`#/atlas?fma=${encodeURIComponent(selectedStudyLabel.fmaId)}`}
                      className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-500/10 px-1.5 py-0.5 font-mono text-[#7DD1FF] hover:bg-sky-500/20"
                      title="Mở đúng cấu trúc này trên mô hình 3D"
                    >
                      {selectedStudyLabel.fmaId} →
                    </a>
                  )}
                  {!isLabelTestable(selectedStudyLabel) && (
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-300">
                      Chưa gắn tọa độ
                    </span>
                  )}
                </div>
              </div>
              {hideLabels && selectedStudyLabel.box && (
                <button
                  type="button"
                  onClick={() =>
                    setStudyRevealedIds((prev) => ({
                      ...prev,
                      [selectedStudyLabel.id]: !prev[selectedStudyLabel.id],
                    }))
                  }
                  className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 hover:border-[#7DD1FF]/50"
                >
                  {studyRevealedIds[selectedStudyLabel.id] ? 'Che lại' : 'Mở hộp'}
                </button>
              )}
            </div>

            {selectedStudyLabel.synonyms && selectedStudyLabel.synonyms.length > 0 && (
              <div className="text-xs text-slate-300">
                <span className="text-slate-400">Đồng nghĩa: </span>
                {selectedStudyLabel.synonyms.join(' · ')}
              </div>
            )}

            {selectedStudyLabel.hint && (
              <div className="text-xs text-sky-200/90">
                <span className="text-slate-400">Gợi ý: </span>
                {selectedStudyLabel.hint}
              </div>
            )}

            {selectedStudyLabel.note && (
              <div className="rounded-lg border border-slate-800 bg-[#0f1623] p-2 text-xs leading-relaxed text-slate-200">
                {selectedStudyLabel.note}
              </div>
            )}

            {selectedStudyLabel.source && (
              <div className="break-words text-[11px] text-slate-400 [overflow-wrap:anywhere]">
                Nguồn: <span className="text-slate-300">{selectedStudyLabel.source}</span>
              </div>
            )}
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="inline-flex items-center gap-1">
              <BookOpen className="h-3.5 w-3.5" />
              {hasQuery
                ? `Kết quả chú giải (${studyMatchingLabels.length}/${workingPlate.labels.length})`
                : `Chú giải / Nhãn (${workingPlate.labels.length})`}
            </span>
            <span>{allTestableLabels.length} có tọa độ</span>
          </div>

          <div className="flex max-h-64 flex-wrap gap-1.5 overflow-y-auto pr-1">
            {studyMatchingLabels.map((label, idx) => {
              const isSelected = label.id === selectedStudyLabelId;
              const testable = isLabelTestable(label);
              return (
                <button
                  key={label.id}
                  type="button"
                  onClick={() => {
                    setSelectedStudyLabelId(label.id);
                    setStudyMatchCursor(idx);
                    setStudySpotlightOn(true);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-left text-xs transition ${
                    isSelected
                      ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                      : 'border-slate-800 bg-[#0b0f17] text-slate-200 hover:border-slate-700'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      testable ? 'bg-emerald-400' : 'bg-amber-400/70'
                    }`}
                  />
                  <span>{label.text}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  // Tab 2: Name-It (Letter Slots)
  const renderNameItTab = () => {
    if (allTestableLabels.length === 0) return renderUntestableBanner();
    if (nameItSetupOpen) {
      return (
        <div className="space-y-3">
          {renderQuizMetaBar()}
          <div className="space-y-3 rounded-xl border border-slate-800 bg-[#0b0f17] p-3">
            <div>
              <h3 className="text-xs font-bold text-slate-100">
                Chọn số chi tiết & xem danh sách trước khi làm
              </h3>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Tick/bỏ tick từng nhãn muốn kiểm tra trên ảnh này. Tắt nút <strong className="text-slate-200">Chọn trước</strong> ở trên để vào thẳng lần sau.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {([5, 10, 15, 'all'] as const).map((sz) => (
                <button
                  key={String(sz)}
                  type="button"
                  onClick={() => applySetupLimit(sz, false)}
                  className={`rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                    setupLimit === sz
                      ? 'border-[#7DD1FF] bg-[#7DD1FF]/20 text-[#7DD1FF]'
                      : 'border-slate-700 bg-[#0f1623] text-slate-300 hover:border-slate-500'
                  }`}
                >
                  {sz === 'all' ? `Tất cả (${filteredPool.length})` : `${sz} nhãn`}
                </button>
              ))}
              <button
                type="button"
                onClick={() =>
                  applySetupLimit(
                    setupLimit === 'all' ? 'all' : checkedSetupIds.length || 5,
                    true
                  )
                }
                className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#0f1623] px-2 py-1 text-[11px] text-slate-200 hover:border-[#7DD1FF]"
              >
                <Shuffle className="h-3 w-3" />
                Đổi mẫu
              </button>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="range"
                min={1}
                max={Math.max(1, filteredPool.length)}
                value={Math.min(Math.max(1, checkedSetupIds.length || 1), Math.max(1, filteredPool.length))}
                onChange={(e) => applySetupLimit(Number(e.target.value), false)}
                className="h-1.5 flex-1 cursor-pointer accent-[#7DD1FF]"
              />
              <span className="w-12 text-right font-mono text-[11px] text-[#7DD1FF]">
                {checkedSetupIds.length}/{filteredPool.length}
              </span>
            </div>

            <button
              type="button"
              disabled={checkedSetupIds.length === 0}
              onClick={startNameItFromSetup}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#7DD1FF] px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-sky-300 disabled:opacity-40"
            >
              <Play className="h-3.5 w-3.5" />
              Bắt đầu Name It ({checkedSetupIds.length} chi tiết)
            </button>

            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-slate-300">
                Danh sách sẽ kiểm tra
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setSetupCheckedIds(new Set(orderedSetupLabels.map((l) => l.id)))}
                  className="text-[#7DD1FF] hover:underline"
                >
                  Chọn hết
                </button>
                <span className="text-slate-600">·</span>
                <button
                  type="button"
                  onClick={() => setSetupCheckedIds(new Set())}
                  className="text-slate-400 hover:text-amber-300 hover:underline"
                >
                  Bỏ hết
                </button>
              </div>
            </div>

            <div className="max-h-48 space-y-1 overflow-y-auto pr-1">
              {orderedSetupLabels.map((lbl) => {
                const checked = setupCheckedIds.has(lbl.id);
                return (
                  <button
                    key={lbl.id}
                    type="button"
                    onClick={() =>
                      setSetupCheckedIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(lbl.id)) next.delete(lbl.id);
                        else next.add(lbl.id);
                        return next;
                      })
                    }
                    className={`flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-[11px] transition ${
                      checked
                        ? 'border-[#7DD1FF]/45 bg-[#7DD1FF]/10 text-slate-100'
                        : 'border-slate-800 bg-[#0f1623] text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <span
                      className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
                        checked
                          ? 'border-[#7DD1FF] bg-[#7DD1FF] text-slate-950'
                          : 'border-slate-600'
                      }`}
                    >
                      {checked && <Check className="h-2.5 w-2.5" />}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{lbl.text}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      );
    }
    if (sessionCompleted) return renderSessionCompleted();
    if (!currentQuestionLabel || !activeNameItTarget || !activeSlotProgress) {
      return (
        <div className="rounded-xl border border-slate-800 bg-[#0b0f17] p-4 text-xs text-slate-300">
          Không có nhãn phù hợp bộ lọc hiện tại. Hãy chọn lại <strong className="text-slate-100">All</strong> hoặc <strong className="text-slate-100">Tất cả</strong> nhóm.
        </div>
      );
    }

    const totalWords = activeSlotProgress.wordCount;

    return (
      <div className="space-y-3">
        {renderQuizMetaBar()}

        <div className="space-y-2.5 rounded-xl border border-slate-800 bg-[#0b0f17] p-3">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>
              <span className="font-bold tracking-wider text-red-400">NAME IT</span>
              {' · '}
              Câu {Math.min(currentIndex + 1, queueIds.length)}/{queueIds.length}
            </span>
            <span className="font-mono text-[#7DD1FF]">
              {totalWords} từ · {activeNameItTarget.baseTotalLetters} chữ
            </span>
          </div>

          {hintsEnabled && currentQuestionLabel.hint && (
            <div className="flex items-start gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-200">
              <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>{currentQuestionLabel.hint}</span>
            </div>
          )}

          {/* FA-Quiz / 3D Name It style underline letter slots */}
          <div
            onClick={() => hiddenInputRef.current?.focus()}
            className="relative min-h-[68px] cursor-text rounded-lg border border-[#3A404D] bg-[#14171D] px-3 py-3 transition focus-within:border-[#7DD1FF]/70"
          >
            <input
              ref={hiddenInputRef}
              data-nameit-input="true"
              type="text"
              value={typedInput}
              disabled={nameItFeedback?.kind === 'correct'}
              onChange={(e) => handleNameItInputChange(e.target.value)}
              onKeyDown={handleNameItKeyDown}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              maxLength={Math.max(activeSlotProgress.totalLetters + 32, 80)}
              aria-label="Nhập tên cấu trúc giải phẫu"
              className="absolute inset-0 h-full w-full cursor-text opacity-0"
            />

            <div className="pointer-events-none flex flex-wrap items-center justify-center gap-x-4 gap-y-2 py-1">
              {activeSlotProgress.words.map((word, wordIdx) => {
                const chars = extractWordChars(word);
                return (
                  <div key={`w_${wordIdx}`} className="flex items-center gap-1">
                    {chars.map((slot, charIdx) => {
                      if (nameItFeedback?.kind === 'correct') {
                        return (
                          <span
                            key={`c_${wordIdx}_${charIdx}`}
                            className="flex h-8 w-5 items-center justify-center border-b-2 border-emerald-400 text-base font-bold text-emerald-400 drop-shadow-[0_0_8px_rgba(52,211,153,0.45)]"
                          >
                            {slot.targetChar}
                          </span>
                        );
                      }

                      const hasTyped = Boolean(slot.typedChar);
                      const showGhostHint = !hasTyped && hintsEnabled && slot.isWordStart;
                      const displayedChar = hasTyped
                        ? slot.typedChar
                        : showGhostHint
                          ? slot.targetChar
                          : '';

                      return (
                        <span
                          key={`c_${wordIdx}_${charIdx}`}
                          className={`flex h-8 w-5 items-center justify-center border-b-2 text-base font-semibold transition-colors ${
                            slot.isActive
                              ? 'border-l-2 border-l-[#7DD1FF] border-b-[#7DD1FF] bg-[#7DD1FF]/10 text-slate-100'
                              : hasTyped
                                ? 'border-b-[#7DD1FF] text-slate-100'
                                : 'border-b-slate-500/80'
                          } ${showGhostHint ? 'text-slate-400/75' : ''}`}
                        >
                          {displayedChar || '\u00A0'}
                        </span>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-slate-400">
              <span className="inline-flex min-w-0 items-center gap-1">
                <Keyboard className="h-3 w-3 shrink-0" />
                <span className="truncate">
                  {typedInput
                    ? `Đang gõ: "${typedInput.length > 26 ? `${typedInput.slice(0, 26)}…` : typedInput}"`
                    : 'Gõ trực tiếp không cần dấu…'}
                </span>
              </span>
              <span
                className={`shrink-0 font-mono ${
                  activeSlotProgress.filledCount >= activeSlotProgress.totalLetters &&
                  !activeSlotProgress.isAllCorrect &&
                  nameItFeedback?.kind !== 'correct' &&
                  nameItFeedback?.kind !== 'skipped'
                    ? 'font-semibold text-rose-400'
                    : ''
                }`}
              >
                {activeSlotProgress.filledCount}/{activeSlotProgress.totalLetters}
              </span>
            </div>
          </div>

          <div className="text-[11px] text-slate-400">
            <kbd className="rounded bg-[#272B33] px-1 py-0.5 font-mono text-[10px] text-slate-200">
              Enter
            </kbd>{' '}
            để bỏ qua ·{' '}
            <kbd className="rounded bg-[#272B33] px-1 py-0.5 font-mono text-[10px] text-slate-200">
              Ctrl+A
            </kbd>{' '}
            để gõ lại
          </div>

          {!nameItFeedback &&
            activeSlotProgress.filledCount >= activeSlotProgress.totalLetters &&
            !activeSlotProgress.isAllCorrect && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-[11px] font-medium text-rose-200">
                Chưa khớp đáp án — thử sửa lại hoặc bấm <span className="font-semibold">Bỏ qua (Enter)</span>.
              </div>
            )}

          {nameItFeedback && (
            <div
              className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                nameItFeedback.kind === 'correct'
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                  : nameItFeedback.kind === 'skipped'
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                    : 'border-rose-500/40 bg-rose-500/15 text-rose-200'
              }`}
            >
              <span className="font-medium">{nameItFeedback.message}</span>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleNameItClear}
              disabled={nameItFeedback?.kind === 'correct' || nameItFeedback?.kind === 'skipped'}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800 disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Gõ lại (Ctrl+A)
            </button>
            <button
              type="button"
              onClick={handleNameItSkip}
              disabled={nameItFeedback?.kind === 'correct'}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs font-medium text-amber-200 transition hover:bg-amber-500/20 disabled:opacity-40"
            >
              <SkipForward className="h-3.5 w-3.5" />
              {nameItFeedback?.kind === 'skipped' ? 'Câu tiếp theo →' : 'Bỏ qua (Enter)'}
            </button>
          </div>
        </div>
      </div>
    );
  };

  // Tab 3 & Tab 4: MCQ 2 (Name & Function)
  const renderMcqTab = (variant: 'name' | 'fn') => {
    if (allTestableLabels.length === 0) return renderUntestableBanner();

    if (variant === 'fn' && !isMcqFnUnlocked) {
      return (
        <div className="space-y-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-100">
          <div className="flex items-start gap-2.5">
            <Lock className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
            <div className="space-y-2">
              <div className="font-semibold text-amber-200">
                MCQ 2 · Chức năng đang tạm khóa
              </div>
              <p className="rounded-lg border border-amber-500/30 bg-[#0b0f17] px-2.5 py-2 font-mono text-xs text-amber-100">
                {MEDICAL_HONESTY_MESSAGE}
              </p>
              <p className="text-xs text-amber-200/85">
                Cần tối thiểu <strong>4 nhãn</strong> có ghi chú chức năng (<code className="text-amber-100">note</code>) khác nhau trên tấm ảnh này (hiện có <strong>{fnDistinctNoteCount}/4</strong>).
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleModeChange('mcq-name')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#7DD1FF] px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-300"
                >
                  Chuyển sang MCQ 2 · Tên
                </button>
                <button
                  type="button"
                  onClick={() => handleModeChange('editor')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-600"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Bổ sung ghi chú
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (sessionCompleted) return renderSessionCompleted();
    if (!currentQuestionLabel) {
      return (
        <div className="rounded-xl border border-slate-800 bg-[#0b0f17] p-4 text-xs text-slate-300">
          Không có câu hỏi phù hợp bộ lọc hiện tại.
        </div>
      );
    }

    const optionLetters = ['A', 'B', 'C', 'D'];

    return (
      <div className="space-y-3">
        {renderQuizMetaBar()}

        <div className="space-y-3 rounded-xl border border-slate-800 bg-[#0b0f17] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-slate-400">
              Câu {Math.min(currentIndex + 1, queueIds.length)} / {queueIds.length}
            </span>
            <button
              type="button"
              onClick={handleToggleWriteExp}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                writeExpEnabled
                  ? 'border-sky-500/50 bg-sky-500/15 text-[#7DD1FF]'
                  : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
            >
              <HelpCircle className="h-3 w-3" />
              Ghi giải thích: {writeExpEnabled ? 'BẬT' : 'TẮT'}
            </button>
          </div>

          <div className="text-sm font-medium text-slate-100">
            {variant === 'name'
              ? 'Cấu trúc đang tô đỏ / gắn ghim trên ảnh là gì?'
              : 'Ghi chú / chức năng nào sau đây tương ứng với cấu trúc đang tô đỏ / gắn ghim trên ảnh?'}
          </div>

          {mcqBuild.insufficientReason ? (
            <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200">
              {mcqBuild.insufficientReason}
            </div>
          ) : (
            <div className="space-y-2">
              {mcqBuild.options.map((opt, idx) => {
                const isPicked = mcqSelectedOptionId === opt.id;
                const answered = mcqSelectedOptionId !== null;

                let btnClass =
                  'border-slate-800 bg-[#0f1623] text-slate-200 hover:border-[#7DD1FF]/60 hover:bg-slate-900';
                if (answered) {
                  if (opt.isCorrect) {
                    btnClass = 'border-emerald-500 bg-emerald-500/15 text-emerald-100';
                  } else if (isPicked) {
                    btnClass = 'border-amber-500 bg-amber-500/15 text-amber-100';
                  } else {
                    btnClass = 'border-slate-800/70 bg-[#0f1623]/60 text-slate-500';
                  }
                }

                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={answered}
                    onClick={() => handleSelectMcqOption(opt)}
                    className={`flex w-full items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs transition ${btnClass}`}
                  >
                    <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-current/30 font-mono text-[11px] font-bold">
                      {optionLetters[idx] ?? idx + 1}
                    </span>
                    <span className="flex-1 leading-relaxed">{opt.label}</span>
                    {answered && opt.isCorrect && (
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    )}
                    {answered && isPicked && !opt.isCorrect && (
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {mcqSelectedOptionId !== null && (writeExpEnabled || mcqAwaitingNext) && (
            <div className="space-y-1.5 rounded-xl border border-slate-700/80 bg-[#0f1623] p-2.5 text-xs">
              <div className="font-semibold text-[#7DD1FF]">{currentQuestionLabel.text}</div>
              {currentQuestionLabel.synonyms && currentQuestionLabel.synonyms.length > 0 && (
                <div className="text-[11px] text-slate-300">
                  <span className="text-slate-400">Đồng nghĩa: </span>
                  {currentQuestionLabel.synonyms.join(' · ')}
                </div>
              )}
              <div className="text-[11px] leading-snug text-slate-200">
                {currentQuestionLabel.note?.trim()
                  ? currentQuestionLabel.note
                  : MEDICAL_HONESTY_MESSAGE}
              </div>
              {currentQuestionLabel.source && (
                <div className="truncate text-[10px] text-slate-400" title={currentQuestionLabel.source}>
                  Nguồn: {currentQuestionLabel.source}
                </div>
              )}
              <button
                type="button"
                onClick={() => advanceQuestion()}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#7DD1FF] px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-300"
              >
                Câu tiếp theo →
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  // Tab 5: Editor
  const renderEditorTab = () => (
    <div className="space-y-3">
      <div className="space-y-2 rounded-xl border border-slate-800 bg-[#0b0f17] p-2.5">
        <div className="text-[11px] font-medium text-slate-400">
          Công cụ trực tiếp trên ảnh:
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setEditorTool('box')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition ${
              editorTool === 'box'
                ? 'border-[#7DD1FF] bg-[#7DD1FF]/15 text-[#7DD1FF]'
                : 'border-slate-800 bg-[#0f1623] text-slate-300 hover:border-slate-700'
            }`}
          >
            <Square className="h-3.5 w-3.5" />
            Vẽ hộp che (box)
          </button>
          <button
            type="button"
            onClick={() => setEditorTool('pin')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition ${
              editorTool === 'pin'
                ? 'border-[#ef4444] bg-rose-500/15 text-rose-300'
                : 'border-slate-800 bg-[#0f1623] text-slate-300 hover:border-slate-700'
            }`}
          >
            <MapPin className="h-3.5 w-3.5" />
            Đặt ghim đỏ (pin)
          </button>
        </div>
        <p className="text-[11px] text-slate-400">
          {editorTool === 'box'
            ? 'Kéo chuột trên ảnh để tạo hoặc ghi đè hộp che cho nhãn đang chọn.'
            : 'Click 1 điểm trên ảnh để gắn ghim đỏ (pin) cho nhãn đang chọn.'}
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => handleAddEditorLabel()}
          className="inline-flex items-center gap-1 rounded-lg bg-[#7DD1FF] px-2.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-300"
        >
          <Plus className="h-3.5 w-3.5" />
          Thêm nhãn
        </button>
        <button
          type="button"
          onClick={() => localImageInputRef.current?.click()}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 hover:border-slate-600"
        >
          <Upload className="h-3.5 w-3.5" />
          Nạp ảnh cục bộ
        </button>
        <input
          ref={localImageInputRef}
          type="file"
          accept="image/*"
          onChange={handleLocalImageUpload}
          className="hidden"
        />
        <button
          type="button"
          onClick={handleRestoreOriginalPlate}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 hover:border-slate-600"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Khôi phục gốc
        </button>
        <button
          type="button"
          onClick={handleExportPlateJson}
          className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
        >
          <Download className="h-3.5 w-3.5" />
          Export JSON
        </button>
      </div>

      <div className="space-y-1.5">
        <div className="text-[11px] font-medium text-slate-400">
          Nhãn trên tấm ảnh ({workingPlate.labels.length})
        </div>
        {workingPlate.labels.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-700 bg-[#0b0f17] p-3 text-center text-xs text-slate-400">
            Chưa có nhãn. Bấm <strong>Thêm nhãn</strong> hoặc vẽ hộp / đặt ghim trực tiếp trên ảnh.
          </div>
        ) : (
          <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
            {workingPlate.labels.map((label, idx) => {
              const isSelected = label.id === editorLabelId;
              return (
                <button
                  key={label.id}
                  type="button"
                  onClick={() => setEditorLabelId(label.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
                    isSelected
                      ? 'border-[#7DD1FF] bg-[#7DD1FF]/15 text-slate-100'
                      : 'border-slate-800 bg-[#0b0f17] text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <span className="truncate">
                    <span className="mr-1.5 font-mono text-[10px] text-slate-500">{idx + 1}.</span>
                    {label.text || '(Chưa đặt tên)'}
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-[10px]">
                    <span
                      className={`rounded px-1 py-0.5 ${
                        label.box ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-500'
                      }`}
                    >
                      box
                    </span>
                    <span
                      className={`rounded px-1 py-0.5 ${
                        label.pin ? 'bg-rose-500/20 text-rose-300' : 'bg-slate-800 text-slate-500'
                      }`}
                    >
                      pin
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {selectedEditorLabel && (
        <div className="space-y-2.5 rounded-xl border border-slate-800 bg-[#0b0f17] p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-800 pb-2">
            <span className="font-mono text-[11px] text-slate-400">{selectedEditorLabel.id}</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={!selectedEditorLabel.box}
                onClick={() => handleUpdateEditorLabel(selectedEditorLabel.id, { box: null })}
                className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300 hover:border-amber-500/50 hover:text-amber-300 disabled:opacity-35"
              >
                Xóa box
              </button>
              <button
                type="button"
                disabled={!selectedEditorLabel.pin}
                onClick={() => handleUpdateEditorLabel(selectedEditorLabel.id, { pin: null })}
                className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300 hover:border-amber-500/50 hover:text-amber-300 disabled:opacity-35"
              >
                Xóa pin
              </button>
              <button
                type="button"
                onClick={() => handleDeleteEditorLabel(selectedEditorLabel.id)}
                className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-[11px] text-rose-300 hover:bg-rose-500/20"
              >
                <Trash2 className="h-3 w-3" />
                Xóa nhãn
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block space-y-1">
              <span className="text-[11px] text-slate-400">Tên cấu trúc (text)</span>
              <input
                type="text"
                value={selectedEditorLabel.text}
                onChange={(e) =>
                  handleUpdateEditorLabel(selectedEditorLabel.id, { text: e.target.value })
                }
                className="w-full rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-1.5 text-xs text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] text-slate-400">Từ đồng nghĩa (phân tách bằng dấu phẩy)</span>
              <input
                type="text"
                value={(selectedEditorLabel.synonyms ?? []).join(', ')}
                onChange={(e) => {
                  const parts = e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter((s) => s.length > 0);
                  handleUpdateEditorLabel(selectedEditorLabel.id, {
                    synonyms: parts.length > 0 ? parts : undefined,
                  });
                }}
                placeholder="VD: Duodenum, Hành tá tràng"
                className="w-full rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-1.5 text-xs text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-400">Nhóm (sourceGroup)</span>
                <input
                  type="text"
                  value={selectedEditorLabel.sourceGroup ?? ''}
                  onChange={(e) =>
                    handleUpdateEditorLabel(selectedEditorLabel.id, {
                      sourceGroup: e.target.value || undefined,
                    })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-1.5 text-xs text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] text-slate-400">FMA ID</span>
                <input
                  type="text"
                  value={selectedEditorLabel.fmaId ?? ''}
                  onChange={(e) =>
                    handleUpdateEditorLabel(selectedEditorLabel.id, {
                      fmaId: e.target.value.trim() ? e.target.value : null,
                    })
                  }
                  placeholder="VD: FMA:7206"
                  className="w-full rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-[11px] text-slate-400">Gợi ý (hint)</span>
              <input
                type="text"
                value={selectedEditorLabel.hint ?? ''}
                onChange={(e) =>
                  handleUpdateEditorLabel(selectedEditorLabel.id, {
                    hint: e.target.value || undefined,
                  })
                }
                className="w-full rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-1.5 text-xs text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] text-slate-400">Ghi chú / Chức năng (note)</span>
              <textarea
                rows={2}
                value={selectedEditorLabel.note ?? ''}
                onChange={(e) =>
                  handleUpdateEditorLabel(selectedEditorLabel.id, {
                    note: e.target.value || undefined,
                  })
                }
                className="w-full rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-1.5 text-xs text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
              />
            </label>

            <label className="flex cursor-pointer items-center gap-2 pt-0.5 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={Boolean(selectedEditorLabel.core)}
                onChange={(e) =>
                  handleUpdateEditorLabel(selectedEditorLabel.id, { core: e.target.checked })
                }
                className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-900 accent-[#7DD1FF]"
              />
              <span>Nhãn trọng tâm (Core)</span>
            </label>
          </div>
        </div>
      )}
    </div>
  );

  // Panel Footer: Color Legend + Mastery + Progress Import/Export + Restart
  const renderPanelFooter = () => (
    <div className="mt-auto space-y-2.5 border-t border-slate-800 pt-3 text-[11px] text-slate-400">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-[#ef4444]" />
            Đang hỏi
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-[#22c55e]" />
            Đúng
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-[#f59e0b]" />
            Sai
          </span>
        </div>
        <span className="font-medium text-slate-200">
          Thành thạo: <strong className="text-[#7DD1FF]">{masteryMetrics.percent}%</strong>
          {masteryMetrics.bestAccuracy !== null && ` · Kỷ lục ${masteryMetrics.bestAccuracy}%`}
        </span>
      </div>

      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className="h-full rounded-full bg-[#7DD1FF] transition-all"
          style={{ width: `${masteryMetrics.percent}%` }}
        />
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={handleExportProgress}
          title="Xuất JSON tiến độ"
          className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-[#0b0f17] px-2 py-1 text-[11px] text-slate-300 hover:border-slate-700 hover:text-slate-100"
        >
          <Download className="h-3 w-3" />
          Xuất
        </button>
        <button
          type="button"
          onClick={() => progressImportInputRef.current?.click()}
          title="Nhập JSON tiến độ"
          className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-[#0b0f17] px-2 py-1 text-[11px] text-slate-300 hover:border-slate-700 hover:text-slate-100"
        >
          <Upload className="h-3 w-3" />
          Nhập
        </button>
        <input
          ref={progressImportInputRef}
          type="file"
          accept="application/json,.json"
          onChange={handleImportProgress}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => restartSession()}
          className="ml-auto inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-200 hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF]"
        >
          <RotateCcw className="h-3 w-3" />
          Làm lại
        </button>
        <button
          type="button"
          onClick={handleResetSavedMastery}
          title="Đặt lại tiến độ lưu của tấm này"
          className="inline-flex items-center rounded-md border border-slate-800 bg-[#0b0f17] p-1 text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      </div>
    </div>
  );

  const layoutDirectionClass = effectiveDockMode === 'side' ? 'flex-row' : 'flex-col';

  return (
    <div
      ref={workspaceRef}
      className={`relative flex h-full w-full overflow-hidden bg-[#0b0f17] text-slate-100 ${layoutDirectionClass}`}
    >
      {/* LEFT / MAIN 2D STAGE */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex shrink-0 flex-col gap-1.5 border-b border-slate-800 bg-[#0f1623] px-2.5 py-1.5 sm:px-3 md:flex-row md:flex-wrap md:items-center md:justify-between md:gap-2">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              {onBack && (
                <button
                  type="button"
                  onClick={onBack}
                  className="hidden shrink-0 items-center gap-1 rounded-lg border border-slate-700 bg-[#0b0f17] px-2 py-1 text-xs text-slate-200 transition hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF] md:inline-flex"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Quay lại
                </button>
              )}
              <h2 className="truncate text-xs font-semibold text-slate-100 sm:text-sm" title={workingPlate.title}>
                {workingPlate.title}
              </h2>
            </div>

            {/* Compact mobile quick actions (always 1 single line!) */}
            <div className="flex shrink-0 items-center gap-1 md:hidden">
              <button
                type="button"
                onClick={() => setHideLabels((prev) => !prev)}
                aria-label="Bật/tắt ẩn nhãn"
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition ${
                  hideLabels
                    ? 'border-[#7DD1FF]/50 bg-[#7DD1FF]/15 text-[#7DD1FF]'
                    : 'border-slate-700 bg-[#0b0f17] text-slate-300'
                }`}
              >
                {hideLabels ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                <span>{hideLabels ? 'Che' : 'Hiện'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoomScale(1);
                  setZoomModalOpen(true);
                }}
                aria-label="Phóng to ảnh"
                className="inline-flex items-center rounded-md border border-slate-700 bg-[#0b0f17] p-1.5 text-slate-200"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setMobileToolbarOpen((v) => !v)}
                aria-label="Tùy chọn hiển thị"
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition ${
                  mobileToolbarOpen
                    ? 'border-teal-400/60 bg-teal-500/20 text-teal-200'
                    : 'border-slate-700 bg-[#0b0f17] text-slate-300'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div
            className={`${mobileToolbarOpen ? 'flex' : 'hidden'} flex-wrap items-center gap-1.5 md:flex`}
          >
            <button
              type="button"
              onClick={() => setHideLabels((prev) => !prev)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                hideLabels
                  ? 'border-[#7DD1FF]/50 bg-[#7DD1FF]/15 text-[#7DD1FF]'
                  : 'border-slate-700 bg-[#0b0f17] text-slate-300 hover:border-slate-600'
              }`}
            >
              {hideLabels ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              Ẩn nhãn khi học: {hideLabels ? 'BẬT' : 'TẮT'}
            </button>

            {hideLabels && (
              <>
                <div
                  className="inline-flex items-center gap-0.5 rounded-lg border border-slate-700/80 bg-[#0b0f17] px-1.5 py-1"
                  title="Chọn che toàn bộ hay giữ hiện các mốc dễ nhận biết"
                >
                  {MASK_SCOPE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setMaskScope(opt.id);
                        saveMaskScope(opt.id);
                      }}
                      title={opt.title}
                      className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition ${
                        maskScope === opt.id
                          ? 'bg-[#7DD1FF]/20 text-[#7DD1FF] ring-1 ring-[#7DD1FF]/60'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-[#0b0f17] px-1.5 py-1"
                  title="Đổi màu ô che nhãn cho dịu mắt"
                >
                  <span className="px-0.5 text-[10px] text-slate-400">Màu che:</span>
                  {MASK_THEME_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setMaskTheme(opt.id);
                        saveMaskTheme(opt.id);
                      }}
                      title={opt.label}
                      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium transition ${
                        maskTheme === opt.id
                          ? 'bg-slate-700/90 text-white ring-1 ring-[#7DD1FF]/70'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-sm border border-slate-500/60"
                        style={{ backgroundColor: opt.swatch }}
                      />
                      <span className="hidden xl:inline">{opt.label}</span>
                    </button>
                  ))}
                </div>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                setEasyFirst((prev) => {
                  const next = !prev;
                  saveEasyFirstPref(next);
                  return next;
                });
              }}
              title="Ưu tiên hỏi các chi tiết dễ nhận biết / mốc chính trước"
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition ${
                easyFirst
                  ? 'border-sky-400/50 bg-sky-500/15 text-sky-200'
                  : 'border-slate-700 bg-[#0b0f17] text-slate-300 hover:border-slate-600'
              }`}
            >
              Dễ trước: {easyFirst ? 'BẬT' : 'TẮT'}
            </button>

            <button
              type="button"
              onClick={() => setShowAllPins((prev) => !prev)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                showAllPins
                  ? 'border-rose-400/50 bg-rose-500/15 text-rose-200'
                  : 'border-slate-700 bg-[#0b0f17] text-slate-300 hover:border-slate-600'
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" />
              Hiện hết ghim: {showAllPins ? 'BẬT' : 'TẮT'}
            </button>

            <button
              type="button"
              onClick={() => setAutoFocusTarget((prev) => !prev)}
              title="Tự động phóng to vào ô / ghim đang hỏi (giống camera 3D)"
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                autoFocusTarget
                  ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                  : 'border-slate-700 bg-[#0b0f17] text-slate-300 hover:border-slate-600'
              }`}
            >
              <ZoomIn className="h-3.5 w-3.5" />
              Tự soi: {autoFocusTarget ? 'BẬT' : 'TẮT'}
            </button>

            <button
              type="button"
              onClick={() => {
                setZoomScale(1);
                setZoomModalOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#0b0f17] px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF]"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              Phóng to
            </button>

            {related3DHref && (
              <a
                href={related3DHref}
                className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-xs font-medium text-[#7DD1FF] transition hover:bg-sky-500/20"
              >
                Xem 3D liên quan
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        </header>

        <div
          onClick={() => {
            if (mode === 'nameit' && !nameItSetupOpen && !sessionCompleted && !zoomModalOpen) {
              hiddenInputRef.current?.focus();
            }
          }}
          className={`relative flex min-h-0 flex-1 items-center justify-center bg-[#0b0f17] p-2 ${
            activeFocusOrigin ? 'overflow-hidden' : 'overflow-auto'
          }`}
        >
          {renderStageCanvas(false)}

          {statusToast && (
            <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-[#7DD1FF]/40 bg-[#0f1623]/95 px-3.5 py-1.5 text-xs font-medium text-[#7DD1FF] shadow-lg">
              {statusToast}
            </div>
          )}
        </div>

        <footer className="hidden shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-[#0f1623] px-3 py-1.5 text-[11px] text-slate-400 sm:flex">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            {workingPlate.attribution && (
              <span className="truncate" title={workingPlate.attribution}>
                Nguồn: <span className="text-slate-300">{workingPlate.attribution}</span>
              </span>
            )}
            {workingPlate.license && (
              <span className="rounded bg-slate-800/90 px-1.5 py-0.5 text-[10px] text-slate-300">
                {workingPlate.license}
              </span>
            )}
            {workingPlate.sourceFile && (
              <span className="truncate text-slate-500">
                {workingPlate.sourceFile}
                {typeof workingPlate.sourcePage === 'number' ? ` · tr. ${workingPlate.sourcePage}` : ''}
              </span>
            )}
          </div>
          <div className="shrink-0 font-mono text-[10px] text-slate-500">
            {workingPlate.width}×{workingPlate.height} · {workingPlate.labels.length} nhãn
          </div>
        </footer>
      </div>

      {/* RIGHT / DOCKABLE CONTROL PANEL */}
      <QuizPanelShell
        dockMode={panelLayout.dockMode}
        effectiveDockMode={effectiveDockMode}
        collapsed={panelLayout.collapsed}
        sideWidth={panelLayout.sideWidth}
        bottomHeight={panelLayout.bottomHeight}
        floatRect={panelLayout.floatRect}
        containerRef={workspaceRef}
        title="Test 2D · Name It"
        compactSummary={`${correctCount}/${queueIds.length}`}
        onChangeDockMode={panelLayout.setDockMode}
        onToggleCollapsed={panelLayout.toggleCollapsed}
        onResizeSide={panelLayout.setSideWidth}
        onResizeBottom={panelLayout.setBottomHeight}
        onChangeFloatRect={panelLayout.setFloatRect}
        onResetLayout={panelLayout.resetPanelLayout}
        onExitToStudy={() => handleModeChange('study')}
      >
        <div className="flex flex-col gap-2.5 lg:h-full lg:gap-3">
          <div className="flex items-center gap-0.5 rounded-xl border border-slate-800 bg-[#0b0f17] p-1">
            {MODE_TABS.map((tab) => {
              const active = mode === tab.id;
              const lockedFn = tab.id === 'mcq-fn' && !isMcqFnUnlocked;
              return (
                <button
                  key={tab.id}
                  type="button"
                  title={tab.label}
                  onClick={() => handleModeChange(tab.id)}
                  className={`inline-flex shrink-0 flex-auto items-center justify-center gap-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-[11px] font-semibold transition ${
                    active
                      ? 'bg-[#7DD1FF] text-slate-950'
                      : 'text-slate-200/85 hover:bg-slate-800/70 hover:text-white'
                  }`}
                >
                  {lockedFn && <Lock className="h-2.5 w-2.5 shrink-0 opacity-75" />}
                  <span>{tab.shortLabel}</span>
                </button>
              );
            })}
          </div>

          <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-0.5">
            {mode === 'study' && renderStudyTab()}
            {mode === 'nameit' && renderNameItTab()}
            {mode === 'mcq-name' && renderMcqTab('name')}
            {mode === 'mcq-fn' && renderMcqTab('fn')}
            {mode === 'editor' && renderEditorTab()}
          </div>

          {renderPanelFooter()}
        </div>
      </QuizPanelShell>

      {/* FULLSCREEN ZOOM MODAL (Portal) */}
      {zoomModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Phóng to: ${workingPlate.title}`}
            onClick={() => setZoomModalOpen(false)}
            className="fixed inset-0 z-50 flex flex-col bg-slate-950/92 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex items-center justify-between gap-2 border-b border-slate-800 bg-[#0f1623] px-4 py-2"
            >
              <div className="truncate text-sm font-semibold text-slate-100">
                {workingPlate.title}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setHideLabels((prev) => !prev)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#0b0f17] px-2.5 py-1 text-xs text-slate-200 hover:border-[#7DD1FF]/50"
                >
                  {hideLabels ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  Ẩn nhãn: {hideLabels ? 'BẬT' : 'TẮT'}
                </button>
                <button
                  type="button"
                  onClick={() => setZoomScale((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
                  className="rounded-lg border border-slate-700 bg-[#0b0f17] p-1.5 text-slate-200 hover:border-[#7DD1FF]/50"
                  aria-label="Thu nhỏ"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>
                <span className="min-w-[3.2rem] text-center font-mono text-xs text-slate-300">
                  {Math.round(zoomScale * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoomScale((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                  className="rounded-lg border border-slate-700 bg-[#0b0f17] p-1.5 text-slate-200 hover:border-[#7DD1FF]/50"
                  aria-label="Phóng to hơn"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoomModalOpen(false)}
                  className="ml-1 inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-100 hover:bg-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                  Đóng (Esc)
                </button>
              </div>
            </div>

            <div
              onClick={(e) => e.stopPropagation()}
              className="flex flex-1 items-center justify-center overflow-auto p-4"
            >
              {renderStageCanvas(true)}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

export default PlateNameItWorkspace;