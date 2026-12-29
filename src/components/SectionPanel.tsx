// File: src/components/SectionPanel.tsx
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type SyntheticEvent,
} from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Box,
  Check,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileJson,
  Image as ImageIcon,
  Layers,
  Maximize2,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  NormalizedBox,
  NormalizedPoint,
  SectionCategory,
  SectionIndex,
  SectionLabel,
  SectionLabelAttemptInput,
  SectionPlate,
  SectionPlateSummary,
  SectionStudyMode,
} from '../types/sections';
import {
  clampNormalizedBox,
  isValidNormalizedBox,
  loadSectionPlate,
  matchPlatesForOrgan,
  normalizeBoxFromPoints,
  resolveDeepDiveGlbUrl,
  resolvePlateImageUrl,
} from '../utils/sectionsLoader';
import {
  getPlateMasterySummary,
  getPlateProgress,
  recordSectionLabelAttempt,
  recordSectionSessionResult,
  resetPlateProgress,
} from '../utils/sectionStorage';
import {
  MASK_SCOPE_OPTIONS,
  MASK_THEME_OPTIONS,
  getMaskColors,
  isDarkBackgroundPlate,
  isRecognizableLandmarkLabel,
  loadMaskScope,
  loadMaskTheme,
  saveMaskScope,
  saveMaskTheme,
  shouldCoverBox,
  type MaskScopeMode,
  type MaskThemeId,
} from '../utils/maskStyle';

export interface SectionPanelProps {
  organId: string;
  organParentId?: string | null;
  organNameVi: string;
  sectionIndex: SectionIndex | null;
  indexLoading: boolean;
  indexError: string | null;
  onRetryIndex?: () => void;
  onOpenDeepDive?: (plate: SectionPlate) => void;
}

type OcclusionSubMode = 'hide-all-test-one' | 'click-to-reveal';

interface DragState {
  startPoint: NormalizedPoint;
  currentPoint: NormalizedPoint;
  startClientX: number;
  startClientY: number;
  movedEnough: boolean;
}

const MIN_DRAG_PIXELS = 6;

const CATEGORY_LABELS: Record<string, string> = {
  anatomy: 'Giải phẫu',
  histology: 'Mô học',
  embryology: 'Phôi thai',
  radiology: 'CĐHA',
  clinical: 'Lâm sàng',
};

function getCategoryLabel(category: SectionCategory): string {
  return CATEGORY_LABELS[category] ?? category;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

function stopInputKeyPropagation(e: ReactKeyboardEvent<HTMLElement>): void {
  e.stopPropagation();
}

function sanitizePlateId(rawName: string): string {
  const base = rawName
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return base.length > 0 ? `local_${base}` : `local_plate_${Date.now()}`;
}

function generateNextLabelId(plate: SectionPlate): string {
  const existingIds = new Set(plate.labels.map((label) => label.id));
  let index = plate.labels.length + 1;
  while (existingIds.has(`${plate.plateId}_l${index}`)) {
    index += 1;
  }
  return `${plate.plateId}_l${index}`;
}

function parseUploadedPlateJson(raw: unknown): SectionPlate | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.plateId !== 'string' ||
    obj.plateId.trim().length === 0 ||
    typeof obj.title !== 'string' ||
    obj.title.trim().length === 0 ||
    !Array.isArray(obj.labels)
  ) {
    return null;
  }

  const parsedLabels: SectionLabel[] = [];
  for (let i = 0; i < obj.labels.length; i += 1) {
    const rawLabel = obj.labels[i];
    if (!rawLabel || typeof rawLabel !== 'object' || Array.isArray(rawLabel)) {
      return null;
    }
    const lObj = rawLabel as Record<string, unknown>;
    if (typeof lObj.id !== 'string' || typeof lObj.text !== 'string') {
      return null;
    }
    let normalizedBox: NormalizedBox | null = null;
    if (lObj.box !== null && lObj.box !== undefined) {
      if (!isValidNormalizedBox(lObj.box)) {
        return null;
      }
      normalizedBox = clampNormalizedBox(lObj.box);
    }
    parsedLabels.push({
      id: lObj.id,
      text: lObj.text,
      box: normalizedBox,
      source: typeof lObj.source === 'string' ? lObj.source : undefined,
      note: typeof lObj.note === 'string' ? lObj.note : undefined,
      fmaId:
        typeof lObj.fmaId === 'string' || lObj.fmaId === null
          ? lObj.fmaId
          : undefined,
      synonyms: Array.isArray(lObj.synonyms)
        ? lObj.synonyms.filter((s): s is string => typeof s === 'string')
        : undefined,
    });
  }

  const fmaIds = Array.isArray(obj.fmaIds)
    ? obj.fmaIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    : [];

  return {
    plateId: obj.plateId.trim(),
    title: obj.title.trim(),
    image: typeof obj.image === 'string' ? obj.image : '',
    width: typeof obj.width === 'number' && Number.isFinite(obj.width) && obj.width > 0 ? obj.width : 0,
    height: typeof obj.height === 'number' && Number.isFinite(obj.height) && obj.height > 0 ? obj.height : 0,
    fmaIds,
    system: typeof obj.system === 'string' ? obj.system : undefined,
    category: typeof obj.category === 'string' && obj.category.trim() ? obj.category : 'anatomy',
    localOnly: true,
    license: typeof obj.license === 'string' ? obj.license : 'user-provided',
    attribution: typeof obj.attribution === 'string' ? obj.attribution : undefined,
    sourceFile: typeof obj.sourceFile === 'string' ? obj.sourceFile : undefined,
    sourcePage: typeof obj.sourcePage === 'number' ? obj.sourcePage : undefined,
    deepDiveGlb:
      typeof obj.deepDiveGlb === 'string' || obj.deepDiveGlb === null
        ? obj.deepDiveGlb
        : undefined,
    labels: parsedLabels,
  };
}

function isPointInsideBox(point: NormalizedPoint, box: NormalizedBox): boolean {
  return (
    point.x >= box.x &&
    point.x <= box.x + box.w &&
    point.y >= box.y &&
    point.y <= box.y + box.h
  );
}

export default function SectionPanel({
  organId,
  organParentId = null,
  organNameVi,
  sectionIndex,
  indexLoading,
  indexError,
  onRetryIndex,
  onOpenDeepDive,
}: SectionPanelProps) {
  const [mode, setMode] = useState<SectionStudyMode>('study');
  const [isExpanded, setIsExpanded] = useState(false);
  const [showStudyOverlay, setShowStudyOverlay] = useState(true);
  const [maskTheme, setMaskTheme] = useState<MaskThemeId>(() => loadMaskTheme());
  const [maskScope, setMaskScope] = useState<MaskScopeMode>(() => loadMaskScope());
  const [plateBucket, setPlateBucket] = useState<'anatomy' | 'radiology'>('anatomy');

  const [selectedPlateId, setSelectedPlateId] = useState<string | null>(null);
  const [loadedPlate, setLoadedPlate] = useState<SectionPlate | null>(null);
  const [plateLoading, setPlateLoading] = useState(false);
  const [plateError, setPlateError] = useState<string | null>(null);

  // User local plates (imported via file input) & in-memory Editor overrides
  const [customPlatesById, setCustomPlatesById] = useState<Record<string, SectionPlate>>({});
  const [editedPlatesById, setEditedPlatesById] = useState<Record<string, SectionPlate>>({});
  const [previewImageUrls, setPreviewImageUrls] = useState<Record<string, string>>({});
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [deepDiveNotice, setDeepDiveNotice] = useState<string | null>(null);

  // Study / Editor selection
  const [selectedLabelId, setSelectedLabelId] = useState<string | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);

  // Occlusion quiz state
  const [occlusionSubMode, setOcclusionSubMode] =
    useState<OcclusionSubMode>('hide-all-test-one');
  const [quizQueue, setQuizQueue] = useState<string[]>([]);
  const [quizIndex, setQuizIndex] = useState(0);
  const [isCardRevealed, setIsCardRevealed] = useState(false);
  const [sessionResults, setSessionResults] = useState<SectionLabelAttemptInput[]>([]);
  const [sessionFinished, setSessionFinished] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set());
  const [progressVersion, setProgressVersion] = useState(0);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const objectUrlsRef = useRef<Map<string, string>>(new Map());

  // Revoke all created blob URLs on unmount
  useEffect(() => {
    const urlMap = objectUrlsRef.current;
    return () => {
      for (const blobUrl of urlMap.values()) {
        URL.revokeObjectURL(blobUrl);
      }
      urlMap.clear();
    };
  }, []);

  const registerPlateObjectUrl = useCallback((plateId: string, file: File): string => {
    const prevUrl = objectUrlsRef.current.get(plateId);
    if (prevUrl) {
      URL.revokeObjectURL(prevUrl);
    }
    const nextUrl = URL.createObjectURL(file);
    objectUrlsRef.current.set(plateId, nextUrl);
    setPreviewImageUrls((prev) => ({ ...prev, [plateId]: nextUrl }));
    return nextUrl;
  }, []);

  // Match plates from index for current organ (with parentId fallback)
  const matchedResult = useMemo(() => {
    if (!sectionIndex) {
      return { plates: [] as SectionPlateSummary[], matchedFmaId: null, usedFallback: false };
    }
    return matchPlatesForOrgan(sectionIndex.plates, organId, organParentId);
  }, [sectionIndex, organId, organParentId]);

  // Combine built-in matched summaries with any locally uploaded plates for this session
  const availableSummaries = useMemo<SectionPlateSummary[]>(() => {
    const list: SectionPlateSummary[] = [...matchedResult.plates];
    const seen = new Set(list.map((p) => p.plateId));
    for (const custom of Object.values(customPlatesById)) {
      if (seen.has(custom.plateId)) {
        continue;
      }
      const normalizedOrgan = organId.trim().toUpperCase();
      const belongsToOrgan =
        custom.fmaIds.length === 0 ||
        custom.fmaIds.some((id) => id.trim().toUpperCase() === normalizedOrgan);
      if (belongsToOrgan) {
        seen.add(custom.plateId);
        list.push({
          plateId: custom.plateId,
          title: custom.title,
          fmaIds: custom.fmaIds,
          system: custom.system,
          category: custom.category,
          localOnly: true,
          license: custom.license,
          hasDeepDiveGlb: Boolean(custom.deepDiveGlb),
        });
      }
    }
    return list;
  }, [matchedResult.plates, customPlatesById, organId]);

  // Separate Anatomy/Histology/Embryology plates from Radiology (CĐHA) plates in 3D InfoCard
  const anatomySummaries = useMemo(
    () => availableSummaries.filter((s) => s.category !== 'radiology'),
    [availableSummaries],
  );
  const radiologySummaries = useMemo(
    () => availableSummaries.filter((s) => s.category === 'radiology'),
    [availableSummaries],
  );
  const activeBucketSummaries = useMemo(() => {
    if (plateBucket === 'radiology' && radiologySummaries.length > 0) {
      return radiologySummaries;
    }
    return anatomySummaries.length > 0 ? anatomySummaries : radiologySummaries;
  }, [plateBucket, anatomySummaries, radiologySummaries]);

  // Reset bucket to anatomy whenever switching organ (if anatomy plates exist)
  useEffect(() => {
    setPlateBucket(anatomySummaries.length > 0 ? 'anatomy' : 'radiology');
  }, [organId, anatomySummaries.length]);

  // Clear transient notices only when switching organ (not when uploading updates availableSummaries)
  useEffect(() => {
    setUploadError(null);
    setUploadNotice(null);
    setDeepDiveNotice(null);
  }, [organId]);

  // Auto-select first matching plate within active bucket when organ or bucket changes
  useEffect(() => {
    setSelectedPlateId((prev) => {
      if (prev && activeBucketSummaries.some((s) => s.plateId === prev)) {
        return prev;
      }
      return activeBucketSummaries[0]?.plateId ?? null;
    });
  }, [organId, activeBucketSummaries]);

  const selectedSummary = useMemo(
    () => activeBucketSummaries.find((s) => s.plateId === selectedPlateId) ?? null,
    [activeBucketSummaries, selectedPlateId],
  );

  // Lazy-load active plate JSON when selectedSummary changes
  useEffect(() => {
    if (!selectedSummary) {
      setLoadedPlate(null);
      setPlateError(null);
      setPlateLoading(false);
      return;
    }

    const customPlate = customPlatesById[selectedSummary.plateId];
    if (customPlate) {
      setLoadedPlate(customPlate);
      setPlateError(null);
      setPlateLoading(false);
      return;
    }

    let cancelled = false;
    setPlateLoading(true);
    setPlateError(null);

    loadSectionPlate(selectedSummary)
      .then((plate) => {
        if (!cancelled) {
          setLoadedPlate(plate);
          setPlateLoading(false);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          const message =
            error instanceof Error ? error.message : 'Không thể tải dữ liệu tấm mặt cắt.';
          setPlateError(message);
          setLoadedPlate(null);
          setPlateLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedSummary, customPlatesById]);

  const activePlate = useMemo<SectionPlate | null>(() => {
    if (!selectedPlateId) {
      return null;
    }
    if (editedPlatesById[selectedPlateId]) {
      return editedPlatesById[selectedPlateId];
    }
    if (customPlatesById[selectedPlateId]) {
      return customPlatesById[selectedPlateId];
    }
    if (loadedPlate && loadedPlate.plateId === selectedPlateId) {
      return loadedPlate;
    }
    return null;
  }, [selectedPlateId, editedPlatesById, customPlatesById, loadedPlate]);

  const hasUnsavedEdits = Boolean(
    activePlate && editedPlatesById[activePlate.plateId],
  );

  const resolvedImageUrl = useMemo(() => {
    if (!activePlate) {
      return '';
    }
    const localPreview = previewImageUrls[activePlate.plateId];
    if (localPreview) {
      return localPreview;
    }
    if (!activePlate.image.trim()) {
      return '';
    }
    return resolvePlateImageUrl(activePlate);
  }, [activePlate, previewImageUrls]);

  const deepDiveGlbUrl = useMemo(
    () => (activePlate ? resolveDeepDiveGlbUrl(activePlate) : null),
    [activePlate],
  );

  const testableLabels = useMemo(
    () => (activePlate ? activePlate.labels.filter((label) => label.box !== null) : []),
    [activePlate],
  );

  const unboxedLabels = useMemo(
    () => (activePlate ? activePlate.labels.filter((label) => label.box === null) : []),
    [activePlate],
  );

  const masterySummary = useMemo(() => {
    if (!activePlate) {
      return null;
    }
    // Depend on progressVersion so mastery recalculates after localStorage writes
    void progressVersion;
    return getPlateMasterySummary(activePlate);
  }, [activePlate, progressVersion]);

  // Reset occlusion session & label selection when active plate changes
  const resetOcclusionSession = useCallback(
    (labelIds: string[]) => {
      setQuizQueue(labelIds);
      setQuizIndex(0);
      setIsCardRevealed(false);
      setSessionResults([]);
      setSessionFinished(false);
      setRevealedIds(new Set());
      if (labelIds.length > 0) {
        setSelectedLabelId(labelIds[0]);
      }
    },
    [],
  );

  useEffect(() => {
    if (!activePlate) {
      setSelectedLabelId(null);
      resetOcclusionSession([]);
      return;
    }
    const testableIds = activePlate.labels
      .filter((label) => label.box !== null)
      .map((label) => label.id);
    resetOcclusionSession(testableIds);

    // Pre-select first unboxed label in Editor mode, or first boxed label otherwise
    if (mode === 'editor') {
      const firstUnboxed = activePlate.labels.find((l) => l.box === null);
      setSelectedLabelId(firstUnboxed?.id ?? activePlate.labels[0]?.id ?? null);
    } else {
      setSelectedLabelId(testableIds[0] ?? activePlate.labels[0]?.id ?? null);
    }
  }, [activePlate?.plateId, resetOcclusionSession]);

  // Keep quizQueue synchronized when user returns from Editor after adding/removing boxes
  useEffect(() => {
    if (mode !== 'occlusion') {
      return;
    }
    const testableIds = testableLabels.map((l) => l.id);
    const sameQueue =
      quizQueue.length === testableIds.length &&
      quizQueue.every((id) => testableIds.includes(id));
    if (!sameQueue && !sessionFinished) {
      resetOcclusionSession(testableIds);
    }
  }, [mode, testableLabels, quizQueue, sessionFinished, resetOcclusionSession]);

  // Auto-select first box: null label when switching to Editor if nothing is selected
  const handleSwitchMode = useCallback(
    (nextMode: SectionStudyMode) => {
      setMode(nextMode);
      setDragState(null);
      if (!activePlate) {
        return;
      }
      if (nextMode === 'editor') {
        const current = activePlate.labels.find((l) => l.id === selectedLabelId);
        if (!current) {
          const firstDraft = activePlate.labels.find((l) => l.box === null);
          setSelectedLabelId(firstDraft?.id ?? activePlate.labels[0]?.id ?? null);
        }
      } else if (nextMode === 'occlusion') {
        const testableIds = activePlate.labels
          .filter((l) => l.box !== null)
          .map((l) => l.id);
        resetOcclusionSession(testableIds);
      }
    },
    [activePlate, selectedLabelId, resetOcclusionSession],
  );

  // Helper to mutate active plate inside editedPlatesById
  const updateActivePlate = useCallback(
    (updater: (current: SectionPlate) => SectionPlate) => {
      if (!activePlate) {
        return;
      }
      const next = updater(activePlate);
      setEditedPlatesById((prev) => ({
        ...prev,
        [next.plateId]: next,
      }));
    },
    [activePlate],
  );

  const handleRevertEdits = useCallback(() => {
    if (!activePlate) {
      return;
    }
    setEditedPlatesById((prev) => {
      const next = { ...prev };
      delete next[activePlate.plateId];
      return next;
    });
    setUploadNotice('Đã khôi phục dữ liệu gốc của tấm mặt cắt.');
  }, [activePlate]);

  // Occlusion grading logic
  const currentQuizLabelId =
    occlusionSubMode === 'hide-all-test-one'
      ? quizQueue[quizIndex] ?? null
      : selectedLabelId;

  const currentQuizLabel = useMemo(
    () =>
      activePlate && currentQuizLabelId
        ? activePlate.labels.find((l) => l.id === currentQuizLabelId) ?? null
        : null,
    [activePlate, currentQuizLabelId],
  );

  const handleGradeOcclusion = useCallback(
    (isCorrect: boolean) => {
      if (!activePlate || !currentQuizLabel || currentQuizLabel.box === null) {
        return;
      }

      if (occlusionSubMode === 'click-to-reveal') {
        recordSectionLabelAttempt(activePlate.plateId, currentQuizLabel.id, isCorrect);
        setProgressVersion((v) => v + 1);
        setRevealedIds((prev) => {
          const next = new Set(prev);
          next.add(currentQuizLabel.id);
          return next;
        });
        // Advance selection to next unrevealed testable label if available
        const nextUnrevealed = testableLabels.find(
          (l) => l.id !== currentQuizLabel.id && !revealedIds.has(l.id),
        );
        if (nextUnrevealed) {
          setSelectedLabelId(nextUnrevealed.id);
        }
        return;
      }

      // Hide All, Test One mode
      if (sessionFinished) {
        return;
      }

      const nextResults: SectionLabelAttemptInput[] = [
        ...sessionResults,
        { labelId: currentQuizLabel.id, isCorrect },
      ];
      const isLastCard = quizIndex + 1 >= quizQueue.length;

      if (isLastCard) {
        recordSectionSessionResult(activePlate.plateId, nextResults);
        setProgressVersion((v) => v + 1);
        setSessionResults(nextResults);
        setSessionFinished(true);
        setIsCardRevealed(false);
      } else {
        // Persist immediately so reloading mid-session still preserves progress
        recordSectionLabelAttempt(activePlate.plateId, currentQuizLabel.id, isCorrect);
        setProgressVersion((v) => v + 1);
        setSessionResults(nextResults);
        setQuizIndex((idx) => idx + 1);
        setIsCardRevealed(false);
      }
    },
    [
      activePlate,
      currentQuizLabel,
      occlusionSubMode,
      testableLabels,
      revealedIds,
      sessionFinished,
      sessionResults,
      quizIndex,
      quizQueue.length,
    ],
  );

  const handleResetProgress = useCallback(() => {
    if (!activePlate) {
      return;
    }
    resetPlateProgress(activePlate.plateId);
    setProgressVersion((v) => v + 1);
    resetOcclusionSession(testableLabels.map((l) => l.id));
  }, [activePlate, resetOcclusionSession, testableLabels]);

  // Keyboard shortcuts: Escape closes modal; Space / 1 / 2 in Occlusion mode
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }
      if (isEditableTarget(e.target)) {
        return;
      }

      if (e.key === 'Escape' && isExpanded) {
        e.preventDefault();
        e.stopPropagation();
        setIsExpanded(false);
        return;
      }

      if (mode !== 'occlusion' || testableLabels.length === 0) {
        return;
      }

      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        if (occlusionSubMode === 'hide-all-test-one') {
          if (!sessionFinished && currentQuizLabel) {
            setIsCardRevealed((prev) => !prev);
          }
        } else if (currentQuizLabel) {
          setRevealedIds((prev) => {
            const next = new Set(prev);
            if (next.has(currentQuizLabel.id)) {
              next.delete(currentQuizLabel.id);
            } else {
              next.add(currentQuizLabel.id);
            }
            return next;
          });
        }
        return;
      }

      const canGrade =
        occlusionSubMode === 'hide-all-test-one'
          ? !sessionFinished && isCardRevealed && Boolean(currentQuizLabel)
          : Boolean(currentQuizLabel && revealedIds.has(currentQuizLabel.id));

      if (e.key === '1' && canGrade) {
        e.preventDefault();
        e.stopPropagation();
        handleGradeOcclusion(true);
        return;
      }

      if (e.key === '2' && canGrade) {
        e.preventDefault();
        e.stopPropagation();
        handleGradeOcclusion(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [
    isExpanded,
    mode,
    testableLabels.length,
    occlusionSubMode,
    sessionFinished,
    currentQuizLabel,
    isCardRevealed,
    revealedIds,
    handleGradeOcclusion,
  ]);

  // Editor pointer drawing handlers
  const getNormalizedPointer = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>): NormalizedPoint | null => {
      const stage = stageRef.current;
      if (!stage) {
        return null;
      }
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return null;
      }
      return {
        x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
        y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
      };
    },
    [],
  );

  const handleStagePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (mode !== 'editor' || !activePlate || !resolvedImageUrl) {
        return;
      }
      if (e.button !== 0 && e.pointerType === 'mouse') {
        return;
      }
      const point = getNormalizedPointer(e);
      if (!point) {
        return;
      }
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure on synthetic/unsupported pointers
      }
      setDragState({
        startPoint: point,
        currentPoint: point,
        startClientX: e.clientX,
        startClientY: e.clientY,
        movedEnough: false,
      });
    },
    [mode, activePlate, resolvedImageUrl, getNormalizedPointer],
  );

  const handleStagePointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (!dragState) {
        return;
      }
      const point = getNormalizedPointer(e);
      if (!point) {
        return;
      }
      const distPx = Math.hypot(
        e.clientX - dragState.startClientX,
        e.clientY - dragState.startClientY,
      );
      setDragState((prev) =>
        prev
          ? {
              ...prev,
              currentPoint: point,
              movedEnough: prev.movedEnough || distPx >= MIN_DRAG_PIXELS,
            }
          : null,
      );
    },
    [dragState, getNormalizedPointer],
  );

  const handleStagePointerUp = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (!dragState || !activePlate) {
        return;
      }
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }

      const endPoint = getNormalizedPointer(e) ?? dragState.currentPoint;
      const distPx = Math.hypot(
        e.clientX - dragState.startClientX,
        e.clientY - dragState.startClientY,
      );
      const isValidDrag = dragState.movedEnough || distPx >= MIN_DRAG_PIXELS;

      if (!isValidDrag) {
        // Treat as tap/click to select an existing box under pointer
        const hit = [...activePlate.labels]
          .reverse()
          .find((label) => label.box !== null && isPointInsideBox(endPoint, label.box));
        if (hit) {
          setSelectedLabelId(hit.id);
        }
        setDragState(null);
        return;
      }

      const nextBox = normalizeBoxFromPoints(dragState.startPoint, endPoint);
      const targetLabel = activePlate.labels.find((l) => l.id === selectedLabelId);

      if (targetLabel) {
        updateActivePlate((plate) => ({
          ...plate,
          labels: plate.labels.map((label) =>
            label.id === targetLabel.id ? { ...label, box: nextBox } : label,
          ),
        }));
      } else {
        const newId = generateNextLabelId(activePlate);
        const newLabel: SectionLabel = {
          id: newId,
          text: `Nhãn ${activePlate.labels.length + 1}`,
          box: nextBox,
          fmaId: organId,
        };
        updateActivePlate((plate) => ({
          ...plate,
          labels: [...plate.labels, newLabel],
        }));
        setSelectedLabelId(newId);
      }

      setDragState(null);
    },
    [
      dragState,
      activePlate,
      getNormalizedPointer,
      selectedLabelId,
      updateActivePlate,
      organId,
    ],
  );

  const handleStagePointerCancel = useCallback(() => {
    setDragState(null);
  }, []);

  const dragPreviewBox = useMemo<NormalizedBox | null>(() => {
    if (!dragState || !dragState.movedEnough) {
      return null;
    }
    return normalizeBoxFromPoints(dragState.startPoint, dragState.currentPoint);
  }, [dragState]);

  // Editor label CRUD actions
  const handleAddNewLabel = useCallback(() => {
    if (!activePlate) {
      return;
    }
    const newId = generateNextLabelId(activePlate);
    const nextLabel: SectionLabel = {
      id: newId,
      text: `Nhãn mới ${activePlate.labels.length + 1}`,
      box: null,
      fmaId: organId,
    };
    updateActivePlate((plate) => ({
      ...plate,
      labels: [...plate.labels, nextLabel],
    }));
    setSelectedLabelId(newId);
  }, [activePlate, organId, updateActivePlate]);

  const handleUpdateSelectedLabel = useCallback(
    (patch: Partial<Pick<SectionLabel, 'text' | 'note' | 'fmaId' | 'box'>>) => {
      if (!selectedLabelId) {
        return;
      }
      updateActivePlate((plate) => ({
        ...plate,
        labels: plate.labels.map((label) =>
          label.id === selectedLabelId ? { ...label, ...patch } : label,
        ),
      }));
    },
    [selectedLabelId, updateActivePlate],
  );

  const handleDeleteSelectedLabel = useCallback(() => {
    if (!activePlate || !selectedLabelId) {
      return;
    }
    const remaining = activePlate.labels.filter((l) => l.id !== selectedLabelId);
    updateActivePlate((plate) => ({
      ...plate,
      labels: remaining,
    }));
    const nextDraft = remaining.find((l) => l.box === null);
    setSelectedLabelId(nextDraft?.id ?? remaining[0]?.id ?? null);
  }, [activePlate, selectedLabelId, updateActivePlate]);

  const handleExportJson = useCallback(() => {
    if (!activePlate) {
      return;
    }
    const sanitizedPlate: SectionPlate = {
      ...activePlate,
      labels: activePlate.labels.map((label) => ({
        ...label,
        box: label.box ? clampNormalizedBox(label.box) : null,
      })),
    };
    const jsonText = JSON.stringify(sanitizedPlate, null, 2);
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const downloadUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = downloadUrl;
    link.download = `${activePlate.plateId}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => {
      URL.revokeObjectURL(downloadUrl);
    }, 1000);
    setUploadNotice(`Đã xuất ${activePlate.plateId}.json (${sanitizedPlate.labels.length} nhãn).`);
  }, [activePlate]);

  // Local image & JSON file import handlers
  const handleImageFileChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) {
        return;
      }
      setUploadError(null);

      // If active plate is a local JSON plate missing its image preview, attach directly to it
      const shouldAttachToActive =
        Boolean(activePlate && activePlate.localOnly && !resolvedImageUrl);

      if (shouldAttachToActive && activePlate) {
        registerPlateObjectUrl(activePlate.plateId, file);
        const targetImagePath =
          activePlate.image.trim().length > 0
            ? activePlate.image
            : `sections/local/images/${file.name}`;
        updateActivePlate((plate) => ({
          ...plate,
          image: targetImagePath,
        }));
        setUploadNotice(`Đã ghép ảnh cục bộ "${file.name}" vào tấm ${activePlate.plateId}.`);
        return;
      }

      const newPlateId = sanitizePlateId(file.name);
      registerPlateObjectUrl(newPlateId, file);

      const cleanTitle = file.name.replace(/\.[^.]+$/, '');
      const newPlate: SectionPlate = {
        plateId: newPlateId,
        title: `${cleanTitle} (Cục bộ)`,
        image: `sections/local/images/${file.name}`,
        width: 0,
        height: 0,
        fmaIds: [organId],
        category: 'anatomy',
        localOnly: true,
        license: 'user-provided',
        attribution: `Ảnh nạp cục bộ: ${file.name}`,
        labels: [],
      };

      setCustomPlatesById((prev) => ({
        ...prev,
        [newPlateId]: newPlate,
      }));
      setSelectedPlateId(newPlateId);
      setMode('editor');
      setUploadNotice(`Đã nạp ảnh cục bộ "${file.name}". Kéo trên ảnh để tạo ô che.`);
    },
    [activePlate, resolvedImageUrl, registerPlateObjectUrl, updateActivePlate, organId],
  );

  const handleJsonFileChange = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) {
        return;
      }
      setUploadError(null);

      try {
        const text = await file.text();
        const raw: unknown = JSON.parse(text);
        const parsed = parseUploadedPlateJson(raw);
        if (!parsed) {
          setUploadError(
            'File JSON không đúng schema SectionPlate (cần plateId, title, labels hợp lệ).',
          );
          return;
        }

        const plateWithOrgan: SectionPlate = {
          ...parsed,
          fmaIds: parsed.fmaIds.length > 0 ? parsed.fmaIds : [organId],
          localOnly: true,
        };

        // If user currently has a local preview image on an empty local plate, reuse its preview URL
        if (
          activePlate &&
          activePlate.localOnly &&
          activePlate.labels.length === 0 &&
          previewImageUrls[activePlate.plateId] &&
          !previewImageUrls[plateWithOrgan.plateId]
        ) {
          const existingPreview = previewImageUrls[activePlate.plateId];
          setPreviewImageUrls((prev) => ({
            ...prev,
            [plateWithOrgan.plateId]: existingPreview,
          }));
        }

        setCustomPlatesById((prev) => ({
          ...prev,
          [plateWithOrgan.plateId]: plateWithOrgan,
        }));
        setEditedPlatesById((prev) => {
          const next = { ...prev };
          delete next[plateWithOrgan.plateId];
          return next;
        });
        setSelectedPlateId(plateWithOrgan.plateId);
        setUploadNotice(
          `Đã nạp "${file.name}" (${plateWithOrgan.labels.length} nhãn).`,
        );
      } catch {
        setUploadError('Không thể đọc file JSON. Vui lòng kiểm tra cú pháp.');
      }
    },
    [organId, activePlate, previewImageUrls],
  );

  const handleImageLoad = useCallback(
    (e: SyntheticEvent<HTMLImageElement>) => {
      if (!activePlate || !activePlate.localOnly) {
        return;
      }
      const img = e.currentTarget;
      if (
        img.naturalWidth > 0 &&
        img.naturalHeight > 0 &&
        (activePlate.width === 0 || activePlate.height === 0)
      ) {
        const updated: SectionPlate = {
          ...activePlate,
          width: img.naturalWidth,
          height: img.naturalHeight,
        };
        setCustomPlatesById((prev) =>
          prev[activePlate.plateId]
            ? { ...prev, [activePlate.plateId]: updated }
            : prev,
        );
        setEditedPlatesById((prev) =>
          prev[activePlate.plateId]
            ? { ...prev, [activePlate.plateId]: updated }
            : prev,
        );
      }
    },
    [activePlate],
  );

  const handleOpenDeepDiveClick = useCallback(() => {
    if (!activePlate || !deepDiveGlbUrl) {
      return;
    }
    if (onOpenDeepDive) {
      onOpenDeepDive(activePlate);
    } else {
      setDeepDiveNotice('Mô hình cắt sâu 3D đã sẵn sàng kết nối (Cụm 3).');
    }
  }, [activePlate, deepDiveGlbUrl, onOpenDeepDive]);

  const selectedLabel = useMemo(
    () =>
      activePlate && selectedLabelId
        ? activePlate.labels.find((l) => l.id === selectedLabelId) ?? null
        : null,
    [activePlate, selectedLabelId],
  );

  const handleBoxClick = useCallback(
    (label: SectionLabel) => {
      setSelectedLabelId(label.id);
      if (mode === 'occlusion') {
        if (occlusionSubMode === 'hide-all-test-one') {
          if (!sessionFinished && currentQuizLabel?.id === label.id) {
            setIsCardRevealed((prev) => !prev);
          }
        } else {
          setRevealedIds((prev) => {
            const next = new Set(prev);
            if (next.has(label.id)) {
              next.delete(label.id);
            } else {
              next.add(label.id);
            }
            return next;
          });
        }
      }
    },
    [mode, occlusionSubMode, sessionFinished, currentQuizLabel],
  );

  // Reusable workspace renderer (used both inline inside InfoCard and inside fullscreen Modal)
  const renderWorkspace = (expanded: boolean) => {
    const showSvgBoxes =
      Boolean(activePlate) &&
      (mode !== 'study' || showStudyOverlay);

    const sessionCorrectCount = sessionResults.filter((r) => r.isCorrect).length;
    const sessionMissedIds = sessionResults
      .filter((r) => !r.isCorrect)
      .map((r) => r.labelId);

    const stageBlock = (
      <div className="space-y-2">
        {resolvedImageUrl ? (
          <div
            ref={stageRef}
            className={`relative inline-block w-full select-none overflow-hidden rounded-lg border border-slate-700/80 bg-slate-950 ${
              mode === 'editor' ? 'cursor-crosshair touch-none' : ''
            }`}
            onPointerDown={mode === 'editor' ? handleStagePointerDown : undefined}
            onPointerMove={mode === 'editor' ? handleStagePointerMove : undefined}
            onPointerUp={mode === 'editor' ? handleStagePointerUp : undefined}
            onPointerCancel={mode === 'editor' ? handleStagePointerCancel : undefined}
          >
            <img
              src={resolvedImageUrl}
              alt={activePlate?.title ?? organNameVi}
              draggable={false}
              onLoad={handleImageLoad}
              className="block h-auto w-full select-none"
            />

            {/* SVG overlay aligned 1:1 with the rendered image */}
            {showSvgBoxes && activePlate && (
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-0 h-full w-full"
                aria-label="Lớp phủ ô che mặt cắt"
              >
                {activePlate.labels.map((label) => {
                  if (!label.box) {
                    return null;
                  }
                  const { x, y, w, h } = label.box;
                  const isSelected = label.id === selectedLabelId;
                  const isActiveTarget =
                    mode === 'occlusion' &&
                    occlusionSubMode === 'hide-all-test-one' &&
                    !sessionFinished &&
                    currentQuizLabel?.id === label.id;
                  const isRevealed =
                    mode === 'occlusion'
                      ? occlusionSubMode === 'hide-all-test-one'
                        ? (isActiveTarget && isCardRevealed) ||
                          sessionResults.some((r) => r.labelId === label.id)
                        : revealedIds.has(label.id)
                      : true;

                  let fill = 'rgba(125, 209, 255, 0.16)';
                  let stroke = '#7DD1FF';
                  let strokeWidth = isSelected ? 2.5 : 1.5;

                  const allowedByScope =
                    mode === 'occlusion' && occlusionSubMode === 'hide-all-test-one'
                      ? shouldCoverBox(maskScope, {
                          isActive: isActiveTarget,
                          isLandmark: isRecognizableLandmarkLabel(label.text),
                        })
                      : true;

                  if (mode === 'occlusion') {
                    const maskColors = getMaskColors(maskTheme, {
                      isActive: isActiveTarget && !isCardRevealed,
                      isSelected,
                      isDarkBackground: isDarkBackgroundPlate(activePlate),
                    });
                    if (isActiveTarget && !isCardRevealed) {
                      fill = maskColors.fill;
                      stroke = maskColors.stroke;
                      strokeWidth = 2.4;
                    } else if (isActiveTarget && isCardRevealed) {
                      fill = 'rgba(16, 185, 129, 0.25)';
                      stroke = '#34D399';
                      strokeWidth = 2.6;
                    } else if (!isRevealed && allowedByScope) {
                      fill = maskColors.fill;
                      stroke = maskColors.stroke;
                      strokeWidth = isSelected ? 2.0 : 1.1;
                    } else if (!allowedByScope) {
                      fill = 'transparent';
                      stroke = 'transparent';
                      strokeWidth = 0;
                    } else {
                      fill = 'rgba(16, 185, 129, 0.18)';
                      stroke = '#34D399';
                      strokeWidth = 1.6;
                    }
                  } else if (mode === 'editor') {
                    fill = isSelected
                      ? 'rgba(125, 209, 255, 0.30)'
                      : 'rgba(148, 163, 184, 0.18)';
                    stroke = isSelected ? '#7DD1FF' : '#94A3B8';
                    strokeWidth = isSelected ? 2.5 : 1.5;
                  } else if (isSelected) {
                    fill = 'rgba(125, 209, 255, 0.30)';
                    stroke = '#38BDF8';
                  }

                  return (
                    <rect
                      key={label.id}
                      x={x * 100}
                      y={y * 100}
                      width={w * 100}
                      height={h * 100}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={strokeWidth}
                      vectorEffect="non-scaling-stroke"
                      className={
                        mode === 'editor'
                          ? 'pointer-events-none'
                          : 'pointer-events-auto cursor-pointer transition-opacity'
                      }
                      onClick={
                        mode === 'editor' ? undefined : () => handleBoxClick(label)
                      }
                    />
                  );
                })}

                {dragPreviewBox && (
                  <rect
                    x={dragPreviewBox.x * 100}
                    y={dragPreviewBox.y * 100}
                    width={dragPreviewBox.w * 100}
                    height={dragPreviewBox.h * 100}
                    fill="rgba(125, 209, 255, 0.25)"
                    stroke="#7DD1FF"
                    strokeWidth={2}
                    strokeDasharray="4 2"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
              </svg>
            )}

            {/* Accessible >=40x40px touch targets & crisp unstretched index badges */}
            {showSvgBoxes && activePlate && mode !== 'editor' && (
              <div className="pointer-events-none absolute inset-0">
                {activePlate.labels.map((label, idx) => {
                  if (!label.box) {
                    return null;
                  }
                  const centerX = (label.box.x + label.box.w / 2) * 100;
                  const centerY = (label.box.y + label.box.h / 2) * 100;
                  const isActiveTarget =
                    mode === 'occlusion' &&
                    occlusionSubMode === 'hide-all-test-one' &&
                    !sessionFinished &&
                    currentQuizLabel?.id === label.id;
                  const isSelected = label.id === selectedLabelId;

                  return (
                    <button
                      key={`hit_${label.id}`}
                      type="button"
                      onClick={() => handleBoxClick(label)}
                      style={{ left: `${centerX}%`, top: `${centerY}%` }}
                      aria-label={
                        mode === 'occlusion'
                          ? `Ô che số ${idx + 1}`
                          : label.text
                      }
                      className="pointer-events-auto absolute flex min-h-[40px] min-w-[40px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7DD1FF]"
                    >
                      <span
                        className={`flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 text-[10px] font-bold shadow ${
                          isActiveTarget
                            ? 'bg-amber-400 text-slate-950 ring-2 ring-amber-200'
                            : isSelected
                              ? 'bg-[#7DD1FF] text-slate-950'
                              : 'bg-slate-950/85 text-slate-100 ring-1 ring-slate-600/80'
                        }`}
                      >
                        {isActiveTarget && !isCardRevealed ? '?' : idx + 1}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-700 bg-slate-950/60 px-3 py-6 text-center">
            <ImageIcon className="h-6 w-6 text-slate-500" />
            <p className="text-[11px] text-slate-300">
              Tấm mặt cắt chưa có ảnh hiển thị.
            </p>
            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[#7DD1FF]/40 bg-[#7DD1FF]/10 px-3 py-1.5 text-[11px] font-semibold text-[#7DD1FF] transition hover:bg-[#7DD1FF]/20"
            >
              <Upload className="h-3.5 w-3.5" /> Nạp ảnh cục bộ
            </button>
          </div>
        )}

        {/* Attribution & Deep Dive GLB */}
        {activePlate && (
          <div className="space-y-1.5 rounded-lg border border-slate-800/90 bg-slate-950/60 p-2 text-[11px]">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="font-medium text-slate-300">
                {activePlate.attribution ??
                  (activePlate.sourceFile
                    ? `${activePlate.sourceFile}${
                        activePlate.sourcePage ? ` · tr. ${activePlate.sourcePage}` : ''
                      }`
                    : 'Nguồn mặt cắt giải phẫu')}
              </span>
              {activePlate.license && (
                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                  {activePlate.license}
                </span>
              )}
            </div>

            {deepDiveGlbUrl && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={handleOpenDeepDiveClick}
                  className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-md border border-[#7DD1FF]/40 bg-[#7DD1FF]/12 px-2.5 py-1.5 text-[11px] font-semibold text-[#7DD1FF] transition hover:bg-[#7DD1FF]/22"
                >
                  <Box className="h-3.5 w-3.5" /> Mở mô hình cắt sâu 3D
                </button>
                {deepDiveNotice && (
                  <p className="mt-1 text-[10px] text-amber-300">{deepDiveNotice}</p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );

    const sideControlsBlock = activePlate && (
      <div className="space-y-2.5">
        {/* MODE: STUDY */}
        {mode === 'study' && (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-300">
                Nhãn ({testableLabels.length} có ô / {activePlate.labels.length} tổng)
              </span>
              {testableLabels.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowStudyOverlay((v) => !v)}
                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-300 transition hover:border-slate-500 hover:text-white"
                >
                  {showStudyOverlay ? (
                    <>
                      <EyeOff className="h-3 w-3" /> Ẩn ô
                    </>
                  ) : (
                    <>
                      <Eye className="h-3 w-3" /> Hiện ô
                    </>
                  )}
                </button>
              )}
            </div>

            {selectedLabel && (
              <div className="rounded-lg border border-[#7DD1FF]/40 bg-[#1E2024]/90 p-2.5 text-[11px]">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold text-[#7DD1FF]">{selectedLabel.text}</p>
                  {selectedLabel.box === null && (
                    <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                      Chưa đặt ô
                    </span>
                  )}
                </div>
                {selectedLabel.note && (
                  <p className="mt-1 text-slate-200">{selectedLabel.note}</p>
                )}
                {selectedLabel.source && (
                  <p className="mt-1 text-[10px] text-slate-400">
                    Nguồn: {selectedLabel.source}
                  </p>
                )}
                {selectedLabel.fmaId && (
                  <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                    FMA: {selectedLabel.fmaId}
                  </p>
                )}
              </div>
            )}

            {activePlate.labels.length === 0 ? (
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 text-[11px] text-slate-300">
                <p>
                  Hình này có chú thích in sẵn trực tiếp trên ảnh. Bạn có thể chuyển sang{' '}
                  <strong className="text-[#7DD1FF]">Editor</strong> để tự thêm ô che mới
                  nếu muốn tự kiểm tra.
                </p>
                <button
                  type="button"
                  onClick={() => handleSwitchMode('editor')}
                  className="mt-2 inline-flex min-h-[36px] items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition hover:border-[#7DD1FF]/60 hover:text-[#7DD1FF]"
                >
                  <Edit3 className="h-3.5 w-3.5" /> Mở Editor thêm ô che
                </button>
              </div>
            ) : (
              <>
                {testableLabels.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      Nhãn đã đặt ô che ({testableLabels.length})
                    </p>
                    <div
                      className={`space-y-1 overflow-y-auto pr-0.5 ${
                        expanded ? 'max-h-[260px]' : 'max-h-[140px]'
                      }`}
                    >
                      {activePlate.labels.map((label, idx) => {
                        if (!label.box) {
                          return null;
                        }
                        const isSelected = label.id === selectedLabelId;
                        return (
                          <button
                            key={label.id}
                            type="button"
                            onClick={() => setSelectedLabelId(label.id)}
                            className={`flex w-full items-center gap-2 rounded-md border px-2 py-1.5 text-left text-[11px] transition ${
                              isSelected
                                ? 'border-[#7DD1FF]/70 bg-[#7DD1FF]/15 text-white'
                                : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700 hover:text-white'
                            }`}
                          >
                            <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-slate-800 text-[10px] font-bold text-[#7DD1FF]">
                              {idx + 1}
                            </span>
                            <span className="truncate">{label.text}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {unboxedLabels.length > 0 && (
                  <div className="space-y-1.5 rounded-lg border border-slate-800 bg-slate-950/60 p-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-300/90">
                        Chú thích chưa đặt ô ({unboxedLabels.length})
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedLabelId(unboxedLabels[0].id);
                          setMode('editor');
                        }}
                        className="text-[10px] font-semibold text-[#7DD1FF] hover:underline"
                      >
                        Gắn trong Editor →
                      </button>
                    </div>
                    <ul
                      className={`space-y-1 overflow-y-auto pr-0.5 text-[11px] text-slate-300 ${
                        expanded ? 'max-h-[240px]' : 'max-h-[130px]'
                      }`}
                    >
                      {unboxedLabels.map((label) => (
                        <li key={label.id}>
                          <button
                            type="button"
                            onClick={() => setSelectedLabelId(label.id)}
                            className={`w-full rounded px-1.5 py-1 text-left transition ${
                              selectedLabelId === label.id
                                ? 'bg-slate-800 text-[#7DD1FF]'
                                : 'hover:bg-slate-900'
                            }`}
                          >
                            {label.text}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {/* MODE: OCCLUSION */}
        {mode === 'occlusion' && (
          <>
            {testableLabels.length === 0 ? (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] text-amber-100">
                <p className="font-semibold">
                  Tấm mặt cắt chưa có ô che nào để luyện tập.
                </p>
                <p className="mt-1 text-amber-200/80">
                  {activePlate.labels.length > 0
                    ? `Hiện có ${activePlate.labels.length} nhãn chưa gán tọa độ. Hãy mở Editor và kéo vẽ ô che trên ảnh.`
                    : 'Hình có chú thích in sẵn. Hãy mở Editor để tự kéo vẽ các ô che cần kiểm tra.'}
                </p>
                <button
                  type="button"
                  onClick={() => handleSwitchMode('editor')}
                  className="mt-2.5 inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-[#7DD1FF] px-3 py-1.5 text-[11px] font-bold text-slate-950 transition hover:bg-sky-300"
                >
                  <Edit3 className="h-3.5 w-3.5" /> Sang Editor gắn ô che
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {/* Sub-mode switcher */}
                <div className="grid grid-cols-2 gap-1 rounded-md border border-slate-800 bg-slate-950/70 p-0.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() => {
                      setOcclusionSubMode('hide-all-test-one');
                      resetOcclusionSession(testableLabels.map((l) => l.id));
                    }}
                    className={`rounded px-2 py-1 font-semibold transition ${
                      occlusionSubMode === 'hide-all-test-one'
                        ? 'bg-[#1E2024] text-[#7DD1FF]'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Hide All, Test One
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOcclusionSubMode('click-to-reveal');
                      setRevealedIds(new Set());
                      setSelectedLabelId(testableLabels[0]?.id ?? null);
                    }}
                    className={`rounded px-2 py-1 font-semibold transition ${
                      occlusionSubMode === 'click-to-reveal'
                        ? 'bg-[#1E2024] text-[#7DD1FF]'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Click-to-Reveal
                  </button>
                </div>

                {/* Mastery stats */}
                {masterySummary && (
                  <div className="flex items-center justify-between rounded-md border border-slate-800 bg-slate-950/60 px-2.5 py-1.5 text-[10px] text-slate-300">
                    <span>
                      Đã nhớ:{' '}
                      <strong className="text-emerald-400">
                        {masterySummary.masteredLabels}/{masterySummary.testableLabels}
                      </strong>
                      {masterySummary.completedSessions > 0 && (
                        <> · Tốt nhất {Math.round(masterySummary.bestAccuracy * 100)}%</>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={handleResetProgress}
                      title="Đặt lại tiến độ tấm này"
                      className="inline-flex items-center gap-1 text-slate-400 hover:text-rose-300"
                    >
                      <RotateCcw className="h-3 w-3" /> Đặt lại
                    </button>
                  </div>
                )}

                {occlusionSubMode === 'hide-all-test-one' ? (
                  sessionFinished ? (
                    <div className="space-y-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-[11px]">
                      <p className="font-bold text-emerald-300">
                        Hoàn thành phiên ôn tập!
                      </p>
                      <p className="text-slate-200">
                        Kết quả:{' '}
                        <strong>
                          {sessionCorrectCount}/{sessionResults.length}
                        </strong>{' '}
                        (
                        {sessionResults.length > 0
                          ? Math.round((sessionCorrectCount / sessionResults.length) * 100)
                          : 0}
                        %)
                      </p>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            resetOcclusionSession(testableLabels.map((l) => l.id))
                          }
                          className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-md bg-[#7DD1FF] px-2.5 py-1.5 text-[11px] font-bold text-slate-950 transition hover:bg-sky-300"
                        >
                          <RefreshCw className="h-3.5 w-3.5" /> Làm lại tất cả
                        </button>
                        {sessionMissedIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => resetOcclusionSession(sessionMissedIds)}
                            className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-md border border-amber-400/50 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-500/25"
                          >
                            Ôn câu sai ({sessionMissedIds.length})
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2 rounded-lg border border-slate-700/80 bg-[#1E2024]/90 p-2.5 text-[11px]">
                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span>
                          Thẻ <strong className="text-slate-200">{quizIndex + 1}</strong> /{' '}
                          {quizQueue.length}
                        </span>
                        <span>Phím: Space · 1 (Nhớ) · 2 (Ôn lại)</span>
                      </div>

                      {!isCardRevealed ? (
                        <div className="space-y-2">
                          <p className="text-slate-200">
                            Cấu trúc tại ô màu vàng đánh dấu <strong>?</strong> là gì?
                          </p>
                          <button
                            type="button"
                            onClick={() => setIsCardRevealed(true)}
                            className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-md bg-[#7DD1FF] px-3 py-2 text-[11px] font-bold text-slate-950 transition hover:bg-sky-300"
                          >
                            <Eye className="h-3.5 w-3.5" /> Lật đáp án (Space)
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-2">
                            <p className="font-bold text-emerald-200">
                              {currentQuizLabel?.text}
                            </p>
                            {currentQuizLabel?.note && (
                              <p className="mt-1 text-[10px] text-slate-200">
                                {currentQuizLabel.note}
                              </p>
                            )}
                            {currentQuizLabel?.source && (
                              <p className="mt-0.5 text-[10px] text-slate-400">
                                {currentQuizLabel.source}
                              </p>
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleGradeOcclusion(true)}
                              className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-md border border-emerald-500/50 bg-emerald-500/20 px-2 py-1.5 text-[11px] font-bold text-emerald-200 transition hover:bg-emerald-500/30"
                            >
                              <Check className="h-3.5 w-3.5" /> Nhớ (1)
                            </button>
                            <button
                              type="button"
                              onClick={() => handleGradeOcclusion(false)}
                              className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-md border border-amber-500/50 bg-amber-500/20 px-2 py-1.5 text-[11px] font-bold text-amber-200 transition hover:bg-amber-500/30"
                            >
                              <RotateCcw className="h-3.5 w-3.5" /> Ôn lại (2)
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                ) : (
                  <div className="space-y-2 rounded-lg border border-slate-700/80 bg-[#1E2024]/90 p-2.5 text-[11px]">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[10px] text-slate-400">
                        Bấm vào từng ô che trên ảnh để lật
                      </span>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedIds(new Set(testableLabels.map((l) => l.id)))
                          }
                          className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300 hover:text-white"
                        >
                          Hiện hết
                        </button>
                        <button
                          type="button"
                          onClick={() => setRevealedIds(new Set())}
                          className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300 hover:text-white"
                        >
                          Che hết
                        </button>
                      </div>
                    </div>

                    {currentQuizLabel && currentQuizLabel.box !== null ? (
                      revealedIds.has(currentQuizLabel.id) ? (
                        <div className="space-y-2">
                          <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-2">
                            <p className="font-bold text-emerald-200">
                              {currentQuizLabel.text}
                            </p>
                            {currentQuizLabel.note && (
                              <p className="mt-1 text-[10px] text-slate-200">
                                {currentQuizLabel.note}
                              </p>
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleGradeOcclusion(true)}
                              className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-md border border-emerald-500/50 bg-emerald-500/20 px-2 py-1.5 text-[11px] font-bold text-emerald-200 transition hover:bg-emerald-500/30"
                            >
                              <Check className="h-3.5 w-3.5" /> Nhớ (1)
                            </button>
                            <button
                              type="button"
                              onClick={() => handleGradeOcclusion(false)}
                              className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-md border border-amber-500/50 bg-amber-500/20 px-2 py-1.5 text-[11px] font-bold text-amber-200 transition hover:bg-amber-500/30"
                            >
                              <RotateCcw className="h-3.5 w-3.5" /> Ôn lại (2)
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedIds((prev) => {
                              const next = new Set(prev);
                              next.add(currentQuizLabel.id);
                              return next;
                            })
                          }
                          className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-md bg-[#7DD1FF] px-3 py-1.5 text-[11px] font-bold text-slate-950 transition hover:bg-sky-300"
                        >
                          <Eye className="h-3.5 w-3.5" /> Lật ô đang chọn (Space)
                        </button>
                      )
                    ) : (
                      <p className="text-[11px] text-slate-400">
                        Chọn một ô che trên ảnh để bắt đầu.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* MODE: EDITOR */}
        {mode === 'editor' && (
          <div className="space-y-2.5">
            <div className="rounded-lg border border-[#7DD1FF]/35 bg-[#7DD1FF]/10 p-2 text-[11px] text-sky-100">
              {selectedLabel ? (
                <p>
                  Đang chọn:{' '}
                  <strong className="text-[#7DD1FF]">{selectedLabel.text}</strong> — kéo
                  chuột/chạm trực tiếp trên ảnh để{' '}
                  {selectedLabel.box ? 'vẽ lại' : 'gắn'} ô che.
                </p>
              ) : (
                <p>
                  Kéo chuột/chạm trên ảnh để tạo nhanh nhãn mới, hoặc chọn nhãn bên dưới.
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleAddNewLabel}
                className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-100 transition hover:border-[#7DD1FF]/60 hover:text-[#7DD1FF]"
              >
                <Plus className="h-3.5 w-3.5" /> Thêm nhãn
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-md bg-[#7DD1FF] px-2 py-1 text-[11px] font-bold text-slate-950 transition hover:bg-sky-300"
              >
                <Download className="h-3.5 w-3.5" /> Export JSON
              </button>
              {hasUnsavedEdits && !activePlate.localOnly && (
                <button
                  type="button"
                  onClick={handleRevertEdits}
                  title="Hoàn tác chỉnh sửa về bản gốc"
                  className="inline-flex min-h-[36px] items-center justify-center rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 hover:border-amber-400/60 hover:text-amber-300"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            {hasUnsavedEdits && (
              <p className="rounded-md border border-amber-500/35 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-200">
                Có thay đổi chưa xuất JSON — bấm <strong>Export JSON</strong> để lưu lại trước khi tải lại trang.
              </p>
            )}

            {/* Selected label editor form */}
            {selectedLabel && (
              <div className="space-y-2 rounded-lg border border-slate-700/80 bg-[#1E2024]/90 p-2.5 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] text-slate-400">
                    {selectedLabel.id}
                  </span>
                  <div className="flex items-center gap-1">
                    {selectedLabel.box && (
                      <button
                        type="button"
                        onClick={() => handleUpdateSelectedLabel({ box: null })}
                        className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-amber-300 hover:border-amber-400/60"
                      >
                        Xóa ô che
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleDeleteSelectedLabel}
                      className="inline-flex items-center gap-0.5 rounded border border-rose-500/40 bg-rose-500/10 px-1.5 py-0.5 text-[10px] text-rose-300 hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3 w-3" /> Xóa nhãn
                    </button>
                  </div>
                </div>

                <label className="block space-y-1">
                  <span className="text-[10px] font-semibold text-slate-400">
                    Tên nhãn
                  </span>
                  <input
                    type="text"
                    value={selectedLabel.text}
                    onKeyDown={stopInputKeyPropagation}
                    onChange={(e) => handleUpdateSelectedLabel({ text: e.target.value })}
                    className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[10px] font-semibold text-slate-400">
                    Ghi chú (tùy chọn)
                  </span>
                  <textarea
                    rows={2}
                    value={selectedLabel.note ?? ''}
                    onKeyDown={stopInputKeyPropagation}
                    onChange={(e) =>
                      handleUpdateSelectedLabel({
                        note: e.target.value.length > 0 ? e.target.value : undefined,
                      })
                    }
                    placeholder="Nhập ghi chú giải phẫu..."
                    className="w-full resize-none rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[10px] font-semibold text-slate-400">
                    FMA ID (tùy chọn)
                  </span>
                  <input
                    type="text"
                    value={selectedLabel.fmaId ?? ''}
                    onKeyDown={stopInputKeyPropagation}
                    onChange={(e) =>
                      handleUpdateSelectedLabel({
                        fmaId: e.target.value.trim().length > 0 ? e.target.value.trim() : null,
                      })
                    }
                    placeholder="VD: FMA7148"
                    className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
                  />
                </label>

                {selectedLabel.box && (
                  <p className="font-mono text-[10px] text-emerald-300/90">
                    box: x={selectedLabel.box.x}, y={selectedLabel.box.y}, w=
                    {selectedLabel.box.w}, h={selectedLabel.box.h}
                  </p>
                )}
              </div>
            )}

            {/* Label list for rapid box assignment */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span>
                  Danh sách nhãn ({testableLabels.length}/{activePlate.labels.length} đã có ô)
                </span>
                {unboxedLabels.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextDraft =
                        unboxedLabels.find((l) => l.id !== selectedLabelId) ??
                        unboxedLabels[0];
                      setSelectedLabelId(nextDraft.id);
                    }}
                    className="font-semibold text-[#7DD1FF] hover:underline"
                  >
                    Nhãn chưa ô tiếp →
                  </button>
                )}
              </div>
              <div
                className={`space-y-1 overflow-y-auto pr-0.5 ${
                  expanded ? 'max-h-[260px]' : 'max-h-[150px]'
                }`}
              >
                {activePlate.labels.map((label, idx) => {
                  const isSelected = label.id === selectedLabelId;
                  const hasBox = label.box !== null;
                  return (
                    <button
                      key={label.id}
                      type="button"
                      onClick={() => setSelectedLabelId(label.id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-left text-[11px] transition ${
                        isSelected
                          ? 'border-[#7DD1FF] bg-[#7DD1FF]/15 text-white'
                          : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <span className="truncate">
                        {idx + 1}. {label.text}
                      </span>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold ${
                          hasBox
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {hasBox ? 'Đã có ô' : 'Chưa có ô'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    );

    return (
      <div className="space-y-2.5">
        {/* Top bar: Mode tabs + Expand / Atlas 2D actions (stacked cleanly when inside narrow InfoCard) */}
        <div
          className={`flex gap-1.5 ${
            expanded
              ? 'sticky top-0 z-10 -mx-4 -mt-4 items-center border-b border-slate-800/80 bg-[#0f1623]/95 px-4 py-2.5 backdrop-blur'
              : 'flex-col'
          }`}
        >
          <div className="grid flex-1 grid-cols-3 gap-1 rounded-lg border border-slate-800 bg-slate-950/70 p-0.5">
            {(
              [
                { id: 'study', label: 'Học', icon: Eye },
                { id: 'occlusion', label: 'Che nhãn', icon: EyeOff },
                { id: 'editor', label: 'Editor', icon: Edit3 },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSwitchMode(tab.id)}
                  className={`flex min-h-[30px] items-center justify-center gap-1 whitespace-nowrap rounded-md px-1.5 py-1 text-[11px] font-semibold transition ${
                    active
                      ? 'bg-[#1E2024] text-[#7DD1FF] shadow'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Icon className="h-3 w-3 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {!expanded && (
            <div className="flex items-center justify-between gap-1.5">
              {activePlate && !activePlate.localOnly ? (
                <a
                  href={`#/atlas-2d/${encodeURIComponent(activePlate.plateId)}`}
                  title="Mở tấm ảnh này trong Atlas 2D (Test Name It & Editor)"
                  className="inline-flex min-h-[30px] flex-1 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 text-[11px] font-semibold text-emerald-200 transition hover:border-emerald-300 hover:bg-emerald-500/20"
                >
                  Mở Atlas 2D →
                </a>
              ) : (
                <span className="flex-1" />
              )}
              <button
                type="button"
                onClick={() => setIsExpanded(true)}
                title="Phóng to toàn màn hình"
                className="inline-flex min-h-[30px] shrink-0 items-center justify-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 text-[11px] font-medium text-slate-200 transition hover:border-[#7DD1FF]/60 hover:text-[#7DD1FF]"
              >
                <Maximize2 className="h-3 w-3" />
                <span>Phóng to</span>
              </button>
            </div>
          )}
        </div>

        {/* Fallback note when matched by parentId */}
        {matchedResult.usedFallback && matchedResult.matchedFmaId && (
          <p className="rounded-md border border-slate-800 bg-slate-950/70 px-2 py-1 text-[10px] text-slate-300">
            Hiển thị mặt cắt theo cơ quan cha (
            <span className="font-mono text-[#7DD1FF]">
              {matchedResult.matchedFmaId}
            </span>
            ).
          </p>
        )}

        {/* Separate Anatomy vs Radiology (CĐHA) toggle when organ has both */}
        {anatomySummaries.length > 0 && radiologySummaries.length > 0 && (
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-800 bg-slate-950/70 p-0.5">
            <button
              type="button"
              onClick={() => setPlateBucket('anatomy')}
              className={`rounded-md px-2 py-1 text-[10.5px] font-semibold transition ${
                plateBucket === 'anatomy'
                  ? 'bg-[#1E2024] text-[#7DD1FF] shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Giải phẫu ({anatomySummaries.length})
            </button>
            <button
              type="button"
              onClick={() => setPlateBucket('radiology')}
              className={`rounded-md px-2 py-1 text-[10.5px] font-semibold transition ${
                plateBucket === 'radiology'
                  ? 'bg-[#1E2024] text-amber-300 shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              CĐHA riêng ({radiologySummaries.length})
            </button>
          </div>
        )}

        {/* Mask color theme & scope switchers in Occlusion mode */}
        {mode === 'occlusion' && (
          <div className="space-y-1 rounded-lg border border-slate-800 bg-slate-950/70 px-2 py-1.5">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="text-[10px] font-medium text-slate-400">Chế độ che:</span>
              <div className="flex flex-wrap items-center gap-1">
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
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="text-[10px] font-medium text-slate-400">Màu ô che:</span>
              <div className="flex flex-wrap items-center gap-1">
                {MASK_THEME_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setMaskTheme(opt.id);
                      saveMaskTheme(opt.id);
                    }}
                    className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium transition ${
                      maskTheme === opt.id
                        ? 'bg-slate-700 text-white ring-1 ring-[#7DD1FF]/70'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-sm border border-slate-500/60"
                      style={{ backgroundColor: opt.swatch }}
                    />
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Plate selector when multiple plates match */}
        {activeBucketSummaries.length > 1 && (
          <div className="space-y-1">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              {plateBucket === 'radiology'
                ? `Chọn ảnh CĐHA (${activeBucketSummaries.length})`
                : `Chọn tấm mặt cắt (${activeBucketSummaries.length})`}
            </p>
            <div className="flex flex-wrap gap-1">
              {activeBucketSummaries.map((summary) => {
                const isSelected = summary.plateId === selectedPlateId;
                void progressVersion;
                const stored = getPlateProgress(summary.plateId);
                const masteredCount = stored
                  ? Object.values(stored.labels).filter((l) => l.mastered).length
                  : 0;
                return (
                  <button
                    key={summary.plateId}
                    type="button"
                    onClick={() => setSelectedPlateId(summary.plateId)}
                    className={`flex max-w-full items-center gap-1.5 rounded-md border px-2 py-1 text-left text-[10px] transition ${
                      isSelected
                        ? 'border-[#7DD1FF] bg-[#7DD1FF]/15 text-white'
                        : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <span className="truncate font-medium">{summary.title}</span>
                    <span className="shrink-0 rounded bg-slate-800 px-1 py-0.5 text-[9px] text-slate-400">
                      {getCategoryLabel(summary.category)}
                    </span>
                    {masteredCount > 0 && (
                      <span className="shrink-0 rounded bg-emerald-500/20 px-1 py-0.5 text-[9px] font-semibold text-emerald-300">
                        ✓{masteredCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Single plate title & category badge */}
        {activePlate && (
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="min-w-0">
              <h4 className="truncate text-[12px] font-semibold text-slate-100">
                {activePlate.title}
              </h4>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                {getCategoryLabel(activePlate.category)}
              </span>
              {masterySummary && masterySummary.testableLabels > 0 && (
                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                  {masterySummary.masteredLabels}/{masterySummary.testableLabels}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Main stage + controls (2-column split in expanded modal, stacked in InfoCard) */}
        {plateLoading ? (
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4 text-center text-[11px] text-slate-400">
            Đang tải tấm mặt cắt...
          </div>
        ) : plateError ? (
          <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-[11px] text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{plateError}</span>
          </div>
        ) : activePlate ? (
          <div
            className={
              expanded
                ? 'grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start'
                : 'space-y-2.5'
            }
          >
            {stageBlock}
            {sideControlsBlock}
          </div>
        ) : null}

        {/* Local import toolbar (always accessible to load extra local image/JSON) */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 pt-2">
          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1 rounded-md border border-slate-700/80 bg-slate-900/80 px-2 py-1 text-[10px] font-semibold text-slate-300 transition hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF]"
          >
            <Upload className="h-3 w-3" /> Nạp ảnh cục bộ
          </button>
          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1 rounded-md border border-slate-700/80 bg-slate-900/80 px-2 py-1 text-[10px] font-semibold text-slate-300 transition hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF]"
          >
            <FileJson className="h-3 w-3" /> Nạp JSON
          </button>
        </div>

        {uploadNotice && (
          <p className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[10px] text-emerald-200">
            {uploadNotice}
          </p>
        )}
        {uploadError && (
          <p className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[10px] text-rose-200">
            {uploadError}
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="mt-2.5 space-y-2.5">
      {/* Hidden local file inputs */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        onChange={handleImageFileChange}
        className="hidden"
      />
      <input
        ref={jsonInputRef}
        type="file"
        accept="application/json,.json"
        onChange={handleJsonFileChange}
        className="hidden"
      />

      {indexLoading ? (
        <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4 text-center text-[11px] text-slate-400">
          Đang tải danh mục mặt cắt 2D...
        </div>
      ) : indexError ? (
        <div className="space-y-2 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-[11px] text-rose-200">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{indexError}</span>
          </div>
          {onRetryIndex && (
            <button
              type="button"
              onClick={onRetryIndex}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-100 hover:bg-rose-500/30"
            >
              <RefreshCw className="h-3 w-3" /> Thử lại
            </button>
          )}
        </div>
      ) : availableSummaries.length === 0 ? (
        /* Empty state */
        <div className="space-y-2.5 rounded-lg border border-dashed border-slate-700/90 bg-slate-950/60 p-3 text-center">
          <Layers className="mx-auto h-6 w-6 text-slate-500" />
          <div className="space-y-1">
            <p className="text-[12px] font-semibold text-slate-200">
              Chưa có mặt cắt 2D cho {organNameVi}
            </p>
            <p className="text-[11px] text-slate-400">
              Bạn có thể nạp ảnh mặt cắt từ máy hoặc file JSON cục bộ để tự vẽ ô che và
              ôn tập Image Occlusion.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-md bg-[#7DD1FF] px-2.5 py-1.5 text-[11px] font-bold text-slate-950 transition hover:bg-sky-300"
            >
              <Upload className="h-3.5 w-3.5" /> Nạp ảnh
            </button>
            <button
              type="button"
              onClick={() => jsonInputRef.current?.click()}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:border-[#7DD1FF]/60 hover:text-[#7DD1FF]"
            >
              <FileJson className="h-3.5 w-3.5" /> Nạp JSON
            </button>
          </div>
          {uploadError && (
            <p className="text-[10px] text-rose-300">{uploadError}</p>
          )}
        </div>
      ) : (
        renderWorkspace(false)
      )}

      {/* Fullscreen Lightbox Modal (portaled to document.body) */}
      {isExpanded &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Mặt cắt 2D - ${organNameVi}`}
            className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/90 p-3 backdrop-blur-sm sm:p-6"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setIsExpanded(false);
              }
            }}
          >
            <div className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-slate-700/90 bg-[#0f1623] shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-100">
                    Mặt cắt 2D · {organNameVi}
                  </p>
                  <p className="font-mono text-[10px] text-slate-400">{organId}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsExpanded(false)}
                  aria-label="Đóng chế độ phóng to"
                  className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 transition hover:border-slate-500 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="overflow-y-auto p-4">{renderWorkspace(true)}</div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
