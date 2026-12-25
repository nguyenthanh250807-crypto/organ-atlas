import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bone,
  Download,
  Eye,
  Layers,
  Menu,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import Viewport3D from './components/Viewport3D';
import InfoCard from './components/InfoCard';
import TestPrompt from './components/TestPrompt';
import McqPrompt from './components/McqPrompt';
import type { LiveQuizFormat } from './components/QuizFormatBar';
import ResultsModal from './components/ResultsModal';
import type {
  FocusRequest,
  LookPreset,
  McqKind,
  OrganItem,
  ProgressStore,
  QuizStatus,
  ScopeMode,
  StudyMode,
  SystemMeta,
  SystemPayload,
} from './types/anatomy';
import { normalizeAnswer } from './utils/matching';
import {
  loadProgressStore,
  mergeImportedProgressJson,
  recordQuizResult,
  triggerDownloadProgressJson,
} from './utils/storage';
import { speakOrgan, stopSpeaking } from './utils/voice';

const BASE = import.meta.env.BASE_URL;

const REGION_LABELS: Record<string, string> = {
  all: 'Tất cả vùng',
  overview: 'Tổng quan hệ',
  mouth_pharynx: 'Miệng – Tuyến nước bọt – Hầu',
  upper_gi: 'Thực quản & Dạ dày',
  hepatobiliary_pancreas: 'Gan – Mật – Tụy – Lách',
  small_intestine: 'Ruột non',
  large_intestine: 'Ruột già & Trực tràng',
  peritoneum: 'Phúc mạc & Mạc treo',
  upper_urinary: 'Đường tiết niệu trên',
  lower_urinary: 'Đường tiết niệu dưới',
  adrenal: 'Tuyến thượng thận',
  male: 'Sinh dục nam',
  general: 'Cấu trúc chung',
};

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export default function App() {
  const [systems, setSystems] = useState<SystemMeta[]>([]);
  const [payloadCache, setPayloadCache] = useState<Record<string, SystemPayload>>({});
  const [activeSystemId, setActiveSystemId] = useState<string>('alimentary');
  const [overlaySystemIds, setOverlaySystemIds] = useState<string[]>([]);
  const [showBones, setShowBones] = useState<boolean>(false);

  const [mode, setMode] = useState<StudyMode>('study');
  const [mcqKind, setMcqKind] = useState<McqKind>('name');
  const [scope, setScope] = useState<ScopeMode>('core');
  const [regionFilter, setRegionFilter] = useState<string>('all');
  const [hintsOn, setHintsOn] = useState<boolean>(false);
  const [voiceOn, setVoiceOn] = useState<boolean>(false);
  const [xray, setXray] = useState<boolean>(false);
  const [peelInside, setPeelInside] = useState<boolean>(false);
  const [activeLook, setActiveLook] = useState<LookPreset>('front');

  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [mobileLeftOpen, setMobileLeftOpen] = useState<boolean>(false);
  const [mobileRightOpen, setMobileRightOpen] = useState<boolean>(false);

  // Quiz state
  const [quizPoolIds, setQuizPoolIds] = useState<string[]>([]);
  const [quizQueueIds, setQuizQueueIds] = useState<string[]>([]);
  const [quizStatuses, setQuizStatuses] = useState<Record<string, QuizStatus>>({});
  const [quizMissedIds, setQuizMissedIds] = useState<string[]>([]);
  const [quizIsMissesRun, setQuizIsMissesRun] = useState<boolean>(false);
  const [quizStreak, setQuizStreak] = useState<number>(0);
  const [quizBestStreak, setQuizBestStreak] = useState<number>(0);
  const [quizTimerSec, setQuizTimerSec] = useState<number>(0);
  const [quizInput, setQuizInput] = useState<string>('');
  const [quizFeedback, setQuizFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [resultsOpen, setResultsOpen] = useState<boolean>(false);
  const [lastIsNewBest, setLastIsNewBest] = useState<boolean>(false);

  // Progress persistence
  const [progressStore, setProgressStore] = useState<ProgressStore>(() => loadProgressStore());
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fetchingRef = useRef<Set<string>>(new Set());

  const showToast = useCallback((msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  // Load systems metadata
  useEffect(() => {
    fetch(`${BASE}data/systems.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<SystemMeta[]>;
      })
      .then((list) => {
        setSystems(list);
      })
      .catch((err: unknown) => setError(`Không tải được systems.json: ${String(err)}`));
  }, []);

  const ensureSystemLoaded = useCallback(
    (sysId: string) => {
      if (payloadCache[sysId] || fetchingRef.current.has(sysId)) return;
      fetchingRef.current.add(sysId);
      fetch(`${BASE}data/${sysId}.json`)
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.json() as Promise<SystemPayload>;
        })
        .then((data) => {
          setPayloadCache((prev) => ({ ...prev, [sysId]: data }));
        })
        .catch((err: unknown) => {
          setError(`Không tải được ${sysId}.json: ${String(err)}`);
        })
        .finally(() => {
          fetchingRef.current.delete(sysId);
        });
    },
    [payloadCache],
  );

  useEffect(() => {
    ensureSystemLoaded(activeSystemId);
    for (const ovId of overlaySystemIds) {
      ensureSystemLoaded(ovId);
    }
    if (showBones) {
      ensureSystemLoaded('skeletal');
    }
  }, [activeSystemId, overlaySystemIds, showBones, ensureSystemLoaded]);

  const activePayload = payloadCache[activeSystemId] ?? null;
  const bonesPayload = payloadCache['skeletal'] ?? null;

  const loadedSystems = useMemo(() => {
    const ids = [activeSystemId, ...overlaySystemIds.filter((id) => id !== activeSystemId)];
    return ids.map((id) => payloadCache[id]).filter((x): x is SystemPayload => Boolean(x));
  }, [activeSystemId, overlaySystemIds, payloadCache]);

  const activeScopeItems = useMemo(() => {
    if (!activePayload) return [];
    return activePayload.items.filter((it) => (scope === 'core' ? it.isCore : true));
  }, [activePayload, scope]);

  const regions = useMemo(() => {
    const map = new Map<string, number>();
    for (const it of activeScopeItems) {
      map.set(it.region, (map.get(it.region) ?? 0) + 1);
    }
    return Array.from(map.entries()).map(([id, count]) => ({
      id,
      label: REGION_LABELS[id] ?? id,
      count,
    }));
  }, [activeScopeItems]);

  const filteredPool = useMemo(() => {
    if (regionFilter === 'all') return activeScopeItems;
    return activeScopeItems.filter((it) => it.region === regionFilter);
  }, [activeScopeItems, regionFilter]);

  const verifiedDescCount = useMemo(() => {
    if (!activePayload) return 0;
    const descs = new Set<string>();
    for (const it of activePayload.items) {
      if (it.descriptionSource && it.description.trim()) {
        descs.add(it.description.trim());
      }
    }
    return descs.size;
  }, [activePayload]);
  const canUseFunctionMcq = verifiedDescCount >= 4;

  const allLoadedItems = useMemo(() => {
    return loadedSystems.flatMap((s) => s.items);
  }, [loadedSystems]);

  const selectedItem = useMemo(() => {
    if (!selectedItemId) return filteredPool[0] ?? activeScopeItems[0] ?? null;
    return (
      allLoadedItems.find((it) => it.id === selectedItemId) ??
      filteredPool[0] ??
      activeScopeItems[0] ??
      null
    );
  }, [selectedItemId, allLoadedItems, filteredPool, activeScopeItems]);

  // Select default item & frame active system when first loaded or switched
  const lastFocusedSystemRef = useRef<string | null>(null);
  useEffect(() => {
    if (!activePayload) return;
    if (lastFocusedSystemRef.current !== activeSystemId) {
      lastFocusedSystemRef.current = activeSystemId;
      const first = activePayload.items.find((x) => x.isCore) ?? activePayload.items[0] ?? null;
      setSelectedItemId(first?.id ?? null);
      setFocusRequest({ nonce: Date.now(), files: activePayload.uniqueElementFiles, reset: true });
    }
  }, [activePayload, activeSystemId]);

  const currentTargetId = mode !== 'study' ? (quizQueueIds[0] ?? null) : null;
  const currentTargetItem = useMemo(() => {
    if (!currentTargetId || !activePayload) return null;
    return activePayload.items.find((x) => x.id === currentTargetId) ?? null;
  }, [currentTargetId, activePayload]);

  // Quiz timer
  useEffect(() => {
    if (mode === 'study' || !currentTargetId) return;
    const id = window.setInterval(() => setQuizTimerSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [mode, currentTargetId]);

  const flyToFiles = useCallback((files?: string[], look?: LookPreset, reset?: boolean) => {
    setFocusRequest({ nonce: Date.now() + Math.random(), files, look, reset });
  }, []);

  const startQuiz = useCallback(
    (
      targetMode: StudyMode,
      poolSource: OrganItem[],
      missesOnly: boolean,
      pinFirstItemId?: string,
      overrideMcqKind?: McqKind,
    ) => {
      const effectiveKind = overrideMcqKind ?? mcqKind;
      let effectivePool = poolSource;

      if (targetMode === 'mcq' && effectiveKind === 'function' && !missesOnly) {
        const verifiedInPool = poolSource.filter((x) => x.descriptionSource !== null);
        if (verifiedInPool.length > 0) {
          effectivePool = verifiedInPool;
        } else {
          const verifiedInSystem =
            activePayload?.items.filter((x) => x.descriptionSource !== null) ?? [];
          if (verifiedInSystem.length >= 4) {
            effectivePool = verifiedInSystem;
          } else {
            showToast('Hệ này chưa đủ 4 mục có mô tả tiếng Việt — chuyển sang MCQ 2 (Tên).');
            setMcqKind('name');
          }
        }
      }

      if (effectivePool.length === 0) {
        showToast('Không có mục nào trong vùng/phạm vi đang chọn để kiểm tra.');
        return;
      }

      if (overrideMcqKind) setMcqKind(overrideMcqKind);
      setMode(targetMode);
      setResultsOpen(false);
      setQuizIsMissesRun(missesOnly);
      setQuizPoolIds(effectivePool.map((x) => x.id));

      let shuffled: string[];
      if (pinFirstItemId && effectivePool.some((x) => x.id === pinFirstItemId)) {
        const rest = effectivePool.filter((x) => x.id !== pinFirstItemId);
        shuffled = [pinFirstItemId, ...shuffle(rest).map((x) => x.id)];
      } else {
        shuffled = shuffle(effectivePool).map((x) => x.id);
      }

      setQuizQueueIds(shuffled);
      setQuizStatuses({});
      setQuizMissedIds([]);
      setQuizStreak(0);
      setQuizBestStreak(0);
      setQuizTimerSec(0);
      setQuizInput('');
      setQuizFeedback(null);

      const first = effectivePool.find((x) => x.id === shuffled[0]);
      if (first) {
        flyToFiles(first.elementFiles);
      }
    },
    [mcqKind, activePayload, flyToFiles, showToast],
  );

  const handleSetMode = useCallback(
    (nextMode: StudyMode) => {
      if (nextMode === 'study') {
        setMode('study');
        setQuizQueueIds([]);
        setQuizStatuses({});
        setQuizFeedback(null);
        setResultsOpen(false);
      } else {
        startQuiz(nextMode, filteredPool, false);
      }
    },
    [filteredPool, startQuiz],
  );

  const handleLiveFormatSwitch = useCallback(
    (target: LiveQuizFormat) => {
      if (target === 'mcq-function' && !canUseFunctionMcq) {
        showToast('Hệ này chưa đủ 4 mục có mô tả tiếng Việt kiểm chứng.');
        return;
      }
      setQuizInput('');
      setQuizFeedback(null);
      if (target === 'nameit') {
        setMode((prev) => (prev === 'practice' ? 'practice' : 'test'));
      } else if (target === 'mcq-name') {
        setMode('mcq');
        setMcqKind('name');
      } else {
        setMode('mcq');
        setMcqKind('function');
      }
    },
    [canUseFunctionMcq, showToast],
  );

  const handleQuickPracticeFromCard = useCallback(
    (format: LiveQuizFormat) => {
      if (!selectedItem) return;
      const basePool = filteredPool.some((x) => x.id === selectedItem.id)
        ? filteredPool
        : activeScopeItems.some((x) => x.id === selectedItem.id)
          ? activeScopeItems
          : (activePayload?.items ?? [selectedItem]);

      if (format === 'nameit') {
        startQuiz('test', basePool, false, selectedItem.id);
      } else if (format === 'mcq-name') {
        startQuiz('mcq', basePool, false, selectedItem.id, 'name');
      } else {
        if (!canUseFunctionMcq) {
          showToast('Hệ này chưa đủ 4 mục có mô tả tiếng Việt kiểm chứng.');
          return;
        }
        startQuiz('mcq', basePool, false, selectedItem.id, 'function');
      }
    },
    [selectedItem, filteredPool, activeScopeItems, activePayload, canUseFunctionMcq, startQuiz, showToast],
  );

  const handleSelectRegion = useCallback(
    (regId: string) => {
      setRegionFilter(regId);
      const nextPool =
        regId === 'all' ? activeScopeItems : activeScopeItems.filter((it) => it.region === regId);

      if (mode === 'study') {
        if (nextPool.length > 0) {
          setSelectedItemId(nextPool[0].id);
        }
        const files =
          regId === 'all'
            ? activePayload?.uniqueElementFiles
            : nextPool.flatMap((x) => x.elementFiles);
        flyToFiles(files);
      } else {
        startQuiz(mode, nextPool, false);
      }
    },
    [activeScopeItems, activePayload, mode, flyToFiles, startQuiz],
  );

  const advanceQuizWithResult = useCallback(
    (isOk: boolean, skipped = false) => {
      if (!currentTargetItem) return;
      const correctLabel = currentTargetItem.nameVi
        ? `${currentTargetItem.nameVi} (${currentTargetItem.nameEn})`
        : currentTargetItem.nameEn;

      const nextStatuses: Record<string, QuizStatus> = {
        ...quizStatuses,
        [currentTargetItem.id]: isOk ? 'correct' : 'wrong',
      };
      const nextMissed = isOk ? quizMissedIds : [...quizMissedIds, currentTargetItem.id];
      const nextStreak = isOk ? quizStreak + 1 : 0;
      const nextBestStreak = Math.max(quizBestStreak, nextStreak);
      const nextQueue = quizQueueIds.slice(1);

      setQuizStatuses(nextStatuses);
      setQuizMissedIds(nextMissed);
      setQuizStreak(nextStreak);
      setQuizBestStreak(nextBestStreak);
      setQuizQueueIds(nextQueue);
      setQuizInput('');
      setQuizFeedback({
        ok: isOk,
        text: isOk
          ? `Chính xác! ${correctLabel}`
          : `${skipped ? 'Đã bỏ qua' : 'Chưa đúng'} → Đáp án: ${correctLabel}`,
      });

      if (voiceOn) {
        speakOrgan(currentTargetItem, true);
      }

      if (nextQueue.length === 0) {
        const total = quizPoolIds.length;
        const correct = total - nextMissed.length;
        const accuracy = total > 0 ? Math.round((correct / total) * 100) : 0;
        if (!quizIsMissesRun) {
          const { store, isNewBest } = recordQuizResult(
            activeSystemId,
            {
              timestamp: new Date().toISOString(),
              scope,
              region: regionFilter,
              correct,
              total,
              accuracy,
              timeSec: quizTimerSec,
              bestStreak: nextBestStreak,
              missedIds: nextMissed,
            },
            progressStore,
          );
          setProgressStore(store);
          setLastIsNewBest(isNewBest);
        } else {
          setLastIsNewBest(false);
        }
        setResultsOpen(true);
      } else {
        const nextItem = activePayload?.items.find((x) => x.id === nextQueue[0]);
        if (nextItem) flyToFiles(nextItem.elementFiles);
      }
    },
    [
      currentTargetItem,
      quizStatuses,
      quizMissedIds,
      quizStreak,
      quizBestStreak,
      quizQueueIds,
      quizPoolIds.length,
      quizIsMissesRun,
      activeSystemId,
      scope,
      regionFilter,
      quizTimerSec,
      progressStore,
      voiceOn,
      activePayload,
      flyToFiles,
    ],
  );

  const handleSelectOrgan = useCallback(
    (item: OrganItem) => {
      // Allow clicking organs in Study mode or after quiz finished
      if (mode !== 'study' && currentTargetId !== null) return;
      setSelectedItemId(item.id);
      if (item.system !== activeSystemId && payloadCache[item.system]) {
        setActiveSystemId(item.system);
        setRegionFilter('all');
      }
      if (voiceOn) speakOrgan(item, true);
    },
    [mode, currentTargetId, activeSystemId, payloadCache, voiceOn],
  );

  const stepSelected = useCallback(
    (dir: number) => {
      if (filteredPool.length === 0) return;
      const curIdx = Math.max(
        0,
        filteredPool.findIndex((x) => x.id === selectedItem?.id),
      );
      const next = filteredPool[(curIdx + dir + filteredPool.length) % filteredPool.length];
      setSelectedItemId(next.id);
      flyToFiles(next.elementFiles);
      if (voiceOn) speakOrgan(next, true);
    },
    [filteredPool, selectedItem, flyToFiles, voiceOn],
  );

  const handleResetView = useCallback(() => {
    setActiveLook('front');
    flyToFiles(activePayload?.uniqueElementFiles, 'front', true);
  }, [activePayload, flyToFiles]);

  const handleToggleOverlay = (sysId: string) => {
    setOverlaySystemIds((prev) =>
      prev.includes(sysId) ? prev.filter((x) => x !== sysId) : [...prev, sysId],
    );
  };

  const handlePrimarySystemChange = (sysId: string) => {
    setActiveSystemId(sysId);
    setRegionFilter('all');
    setMode('study');
    setQuizQueueIds([]);
    setQuizStatuses({});
    setQuizFeedback(null);
    setResultsOpen(false);
    setOverlaySystemIds((prev) => prev.filter((x) => x !== sysId));
    setMobileLeftOpen(false);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const merged = mergeImportedProgressJson(text, progressStore);
      setProgressStore(merged);
      showToast('Đã nhập và gộp tiến độ thành công.');
    } catch (err) {
      showToast(`Lỗi nhập file: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  // Global keyboard shortcuts (disabled when typing inside inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        handleResetView();
      } else if (e.key === '0') {
        e.preventDefault();
        handleSelectRegion('all');
      } else if (/^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        if (regions[idx]) {
          e.preventDefault();
          handleSelectRegion(regions[idx].id);
        }
      } else if (e.key === 'ArrowLeft' && mode === 'study') {
        e.preventDefault();
        stepSelected(-1);
      } else if (e.key === 'ArrowRight' && mode === 'study') {
        e.preventDefault();
        stepSelected(1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [regions, mode, handleResetView, handleSelectRegion, stepSelected]);

  const searchResults = useMemo(() => {
    const q = normalizeAnswer(searchQuery);
    if (!q) return [];
    return allLoadedItems
      .filter((it) =>
        normalizeAnswer(
          `${it.id} ${it.nameVi ?? ''} ${it.nameEn} ${it.nameLatin ?? ''} ${it.hint ?? ''}`,
        ).includes(q),
      )
      .slice(0, 18);
  }, [searchQuery, allLoadedItems]);

  const activeMeta = systems.find((s) => s.id === activeSystemId);
  const activeProgress = progressStore.systems[activeSystemId];

  const selectedIndexText = useMemo(() => {
    if (!selectedItem || filteredPool.length === 0) return '0 / 0';
    const idx = filteredPool.findIndex((x) => x.id === selectedItem.id);
    return idx >= 0 ? `${idx + 1} / ${filteredPool.length}` : 'Inspect';
  }, [selectedItem, filteredPool]);

  const leftSidebarContent = (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-3.5">
      <div>
        <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
          <span className="flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5" />
            Hệ cơ quan
          </span>
          <span className="text-[10px] font-normal normal-case text-slate-500">Chồng thêm ☑️</span>
        </div>
        <div className="space-y-1">
          {systems
            .filter((s) => !s.isReferenceBones)
            .map((sys) => {
              const isPrimary = sys.id === activeSystemId;
              const isOverlay = overlaySystemIds.includes(sys.id);
              const isLoaded = Boolean(payloadCache[sys.id]);
              return (
                <div
                  key={sys.id}
                  className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 transition ${
                    isPrimary
                      ? 'border-sky-400/70 bg-sky-500/15'
                      : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handlePrimarySystemChange(sys.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center gap-2 text-xs font-medium text-slate-100">
                      <span
                        className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: sys.color }}
                      />
                      <span className="truncate">{sys.nameVi}</span>
                      {sys.priority === 1 && (
                        <span className="rounded bg-amber-500/20 px-1 text-[9px] font-bold text-amber-300">
                          VI
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[10px] text-slate-400">
                      {sys.coreCount} core · {sys.objCount} obj · {sys.sizeMB.toFixed(1)} MB
                      {isLoaded ? ' · ✓' : ''}
                    </div>
                  </button>
                  {!isPrimary && (
                    <input
                      type="checkbox"
                      checked={isOverlay}
                      onChange={() => handleToggleOverlay(sys.id)}
                      title={`Chồng thêm ${sys.nameVi} lên cảnh 3D`}
                      className="h-3.5 w-3.5 shrink-0 accent-sky-400"
                    />
                  )}
                </div>
              );
            })}
        </div>
      </div>

      <div>
        <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Vùng giải phẫu (0–9)
        </div>
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => handleSelectRegion('all')}
            className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs ${
              regionFilter === 'all'
                ? 'border-sky-400 bg-sky-500/15 text-sky-100'
                : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700'
            }`}
          >
            <span>Tất cả vùng</span>
            <span className="text-[11px] text-slate-400">{activeScopeItems.length} · [0]</span>
          </button>
          {regions.map((reg, idx) => (
            <button
              key={reg.id}
              type="button"
              onClick={() => handleSelectRegion(reg.id)}
              className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs ${
                regionFilter === reg.id
                  ? 'border-sky-400 bg-sky-500/15 text-sky-100'
                  : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700'
              }`}
            >
              <span className="truncate">{reg.label}</span>
              <span className="shrink-0 pl-2 text-[11px] text-slate-400">
                {reg.count} {idx < 9 ? `· [${idx + 1}]` : ''}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Nhìn từ (Look from)
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {(['front', 'back', 'left', 'right'] as LookPreset[]).map((look) => (
            <button
              key={look}
              type="button"
              onClick={() => {
                setActiveLook(look);
                flyToFiles(
                  regionFilter === 'all'
                    ? activePayload?.uniqueElementFiles
                    : filteredPool.flatMap((x) => x.elementFiles),
                  look,
                );
              }}
              className={`rounded-lg border px-2 py-1.5 text-xs font-medium capitalize ${
                activeLook === look
                  ? 'border-sky-400 bg-sky-500/15 text-sky-100'
                  : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700'
              }`}
            >
              {look === 'front'
                ? 'Trước'
                : look === 'back'
                  ? 'Sau'
                  : look === 'left'
                    ? 'Trái'
                    : 'Phải'}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Công cụ 3D
        </div>
        <ToggleRow
          label="X-ray (xuyên thấu)"
          active={xray}
          icon={<Eye className="h-3.5 w-3.5" />}
          onClick={() => setXray((v) => !v)}
        />
        <ToggleRow
          label="Peel inside (ẩn lớp nông)"
          active={peelInside}
          icon={<Layers className="h-3.5 w-3.5" />}
          onClick={() => setPeelInside((v) => !v)}
        />
        <ToggleRow
          label="Bones (khung xương mờ)"
          active={showBones}
          icon={<Bone className="h-3.5 w-3.5" />}
          onClick={() => setShowBones((v) => !v)}
        />
        <ToggleRow
          label="Phát âm (Voice)"
          active={voiceOn}
          icon={voiceOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
          onClick={() => {
            if (voiceOn) stopSpeaking();
            setVoiceOn((v) => !v);
          }}
        />
        <button
          type="button"
          onClick={handleResetView}
          className="flex w-full items-center justify-between rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1.5 text-xs text-slate-200 hover:border-sky-400"
        >
          <span className="flex items-center gap-1.5">
            <RotateCcw className="h-3.5 w-3.5" />
            Reset view
          </span>
          <span className="font-mono text-[10px] text-slate-400">R</span>
        </button>
      </div>
    </div>
  );

  const rightSidebarContent = (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-3.5">
      <div>
        <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Chế độ học (Mode)
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              { id: 'study', label: 'Study' },
              { id: 'practice', label: 'Practice' },
              { id: 'test', label: 'Name It' },
              { id: 'mcq', label: 'MCQ 2' },
            ] as { id: StudyMode; label: string }[]
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                handleSetMode(m.id);
                setMobileRightOpen(false);
              }}
              className={`rounded-lg border px-2 py-1.5 text-xs font-semibold ${
                mode === m.id
                  ? 'border-[#7DD1FF] bg-[#7DD1FF]/15 text-[#7DD1FF]'
                  : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {mode === 'mcq' && (
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setMcqKind('name')}
              className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
                mcqKind === 'name'
                  ? 'border-[#7DD1FF] bg-[#272B33] text-[#7DD1FF]'
                  : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700'
              }`}
            >
              Hỏi Tên
            </button>
            <button
              type="button"
              disabled={!canUseFunctionMcq}
              title={
                canUseFunctionMcq
                  ? 'Hỏi chức năng / đặc điểm giải phẫu theo MCQ 2'
                  : 'Hệ này chưa đủ 4 mục có mô tả tiếng Việt kiểm chứng'
              }
              onClick={() => setMcqKind('function')}
              className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
                mcqKind === 'function'
                  ? 'border-[#7DD1FF] bg-[#272B33] text-[#7DD1FF]'
                  : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700'
              } disabled:cursor-not-allowed disabled:opacity-40`}
            >
              Hỏi Chức năng
            </button>
          </div>
        )}
      </div>

      <div>
        <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Phạm vi &amp; Gợi ý
        </div>
        <div className="mb-2 grid grid-cols-2 gap-1.5">
          {(['core', 'all'] as ScopeMode[]).map((sc) => (
            <button
              key={sc}
              type="button"
              onClick={() => {
                setScope(sc);
                setRegionFilter('all');
                if (mode !== 'study') {
                  const nextPool =
                    activePayload?.items.filter((x) => (sc === 'core' ? x.isCore : true)) ?? [];
                  startQuiz(mode, nextPool, false);
                }
              }}
              className={`rounded-lg border px-2 py-1.5 text-xs font-medium ${
                scope === sc
                  ? 'border-sky-400 bg-sky-500/20 text-sky-100'
                  : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700'
              }`}
            >
              {sc === 'core'
                ? `Core (${activeMeta?.coreCount ?? 0})`
                : `All (${activeMeta?.conceptCount ?? 0})`}
            </button>
          ))}
        </div>
        <ToggleRow
          label="Hints (gợi ý)"
          active={hintsOn}
          onClick={() => setHintsOn((v) => !v)}
        />
      </div>

      <div>
        <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Tìm cơ quan (Find)
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            disabled={(mode === 'test' || mode === 'mcq') && currentTargetId !== null}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              (mode === 'test' || mode === 'mcq') && currentTargetId !== null
                ? 'Tạm khóa khi đang kiểm tra'
                : 'VD: gan, tụy, bladder...'
            }
            className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] py-1.5 pl-8 pr-2.5 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-sky-400 disabled:opacity-50"
          />
        </div>
        {searchResults.length > 0 && !((mode === 'test' || mode === 'mcq') && currentTargetId !== null) && (
          <div className="mt-1.5 max-h-40 space-y-1 overflow-y-auto pr-0.5">
            {searchResults.map((it) => (
              <button
                key={`${it.system}-${it.id}`}
                type="button"
                onClick={() => {
                  if (mode !== 'study') handleSetMode('study');
                  if (it.system !== activeSystemId) {
                    setActiveSystemId(it.system);
                    setRegionFilter('all');
                  }
                  setSelectedItemId(it.id);
                  flyToFiles(it.elementFiles);
                  if (voiceOn) speakOrgan(it, true);
                  setMobileRightOpen(false);
                }}
                className="w-full rounded-md border border-slate-800 bg-slate-900/80 px-2.5 py-1.5 text-left text-[11px] hover:border-sky-400"
              >
                <div className="font-medium text-slate-100">{it.nameVi ?? it.nameEn}</div>
                <div className="text-[10px] text-slate-400">
                  {it.nameEn} · {it.id}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-800 bg-[#0b0f17] p-3 text-xs">
        <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Tiến độ ({activeMeta?.nameVi ?? activeSystemId})
        </div>
        <div className="space-y-1 text-slate-300">
          <div className="flex justify-between">
            <span className="text-slate-400">Kỷ lục chính xác</span>
            <span className="font-bold text-sky-300">
              {activeProgress ? `${activeProgress.bestAccuracy}%` : '–'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Streak cao nhất</span>
            <span className="font-bold text-emerald-300">
              {activeProgress ? activeProgress.bestStreak : '–'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Số lượt làm</span>
            <span className="font-bold text-slate-200">{activeProgress?.runsCount ?? 0}</span>
          </div>
        </div>
        <div className="mt-2.5 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => {
              triggerDownloadProgressJson(progressStore);
              showToast('Đã xuất file tiến độ (.json).');
            }}
            className="flex items-center justify-center gap-1 rounded-md border border-slate-700 bg-slate-800/80 px-2 py-1.5 text-[11px] text-slate-200 hover:border-sky-400"
          >
            <Download className="h-3 w-3" />
            Xuất JSON
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center justify-center gap-1 rounded-md border border-slate-700 bg-slate-800/80 px-2 py-1.5 text-[11px] text-slate-200 hover:border-sky-400"
          >
            <Upload className="h-3 w-3" />
            Nhập JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFile}
            className="hidden"
          />
        </div>
      </div>

      <button
        type="button"
        onClick={() => {
          if (mode === 'study') handleResetView();
          else startQuiz(mode, filteredPool, false);
        }}
        className="w-full rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-100 hover:border-sky-400"
      >
        Làm lại lượt học (Restart)
      </button>

      <div className="mt-auto border-t border-slate-800 pt-2.5 text-[10px] leading-relaxed text-slate-500">
        3D model: BodyParts3D, © The Database Center for Life Science (CC BY 4.0) · Nomenclature:
        TA2 / Z-Anatomy (CC BY-SA 4.0).
      </div>
    </div>
  );

  const quizDone = quizPoolIds.length - quizQueueIds.length;
  const quizCorrectCount = quizPoolIds.length - quizMissedIds.length;
  const quizAccuracy =
    quizPoolIds.length > 0 ? Math.round((quizCorrectCount / quizPoolIds.length) * 100) : 0;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0b0f17] text-slate-100">
      {/* TopBar */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-slate-800 bg-[#0f1623] px-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileLeftOpen(true)}
            className="rounded-lg border border-slate-700 p-1.5 text-slate-300 lg:hidden"
            aria-label="Mở bảng hệ cơ quan"
          >
            <Menu className="h-4 w-4" />
          </button>
          <span className="text-sm font-extrabold tracking-wide text-slate-100">
            3D ORGAN ATLAS
          </span>
          <span className="hidden rounded-full border border-sky-400/30 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold text-sky-300 sm:inline">
            BodyParts3D + TA2
          </span>
        </div>

        <div className="min-w-0 truncate text-center text-xs text-slate-300">
          <span className="font-bold uppercase text-sky-300">{mode}</span>
          {' · '}
          <span className="font-medium text-slate-100">
            {activeMeta?.nameVi ?? activeSystemId}
          </span>
          {regionFilter !== 'all' ? ` · ${REGION_LABELS[regionFilter] ?? regionFilter}` : ''}
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-300 sm:inline">
            {mode === 'study' ? selectedIndexText : `${quizDone}/${quizPoolIds.length}`}
          </span>
          <button
            type="button"
            onClick={() => setMobileRightOpen(true)}
            className="rounded-lg border border-slate-700 p-1.5 text-slate-300 lg:hidden"
            aria-label="Mở bảng chế độ học"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        </div>
      </header>

      {error && (
        <div className="border-b border-rose-500/40 bg-rose-950/80 px-4 py-1.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      {statusNotice && (
        <div className="pointer-events-none fixed left-1/2 top-14 z-50 -translate-x-1/2 rounded-full border border-sky-400/50 bg-slate-950/92 px-4 py-1.5 text-xs font-medium text-sky-200 shadow-lg">
          {statusNotice}
        </div>
      )}

      {/* Main 3-column layout */}
      <div className="relative grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[260px_1fr_275px]">
        <aside className="hidden min-h-0 border-r border-slate-800 bg-[#111827] lg:block">
          {leftSidebarContent}
        </aside>

        <section className="relative min-h-0 flex-1">
          <Viewport3D
            loadedSystems={loadedSystems}
            bonesPayload={bonesPayload}
            showBones={showBones}
            activeSystemId={activeSystemId}
            scope={scope}
            regionFilter={regionFilter}
            mode={mode}
            selectedItem={selectedItem}
            currentTargetId={currentTargetId}
            quizStatuses={quizStatuses}
            xray={xray}
            peelInside={peelInside}
            focusRequest={focusRequest}
            onSelectOrgan={handleSelectOrgan}
          />

          {(mode === 'study' || currentTargetId === null) && (
            <InfoCard
              item={selectedItem}
              hintsOn={hintsOn}
              indexText={selectedIndexText}
              canPracticeFunction={canUseFunctionMcq}
              onPrev={() => stepSelected(-1)}
              onNext={() => stepSelected(1)}
              onZoom={() => selectedItem && flyToFiles(selectedItem.elementFiles)}
              onQuickPractice={handleQuickPracticeFromCard}
            />
          )}

          {(mode === 'test' || mode === 'practice') && currentTargetItem && (
            <TestPrompt
              mode={mode}
              mcqKind={mcqKind}
              canUseFunctionMcq={canUseFunctionMcq}
              isMissesRun={quizIsMissesRun}
              targetItem={currentTargetItem}
              answeredCount={quizDone}
              totalCount={quizPoolIds.length}
              streak={quizStreak}
              timerSec={quizTimerSec}
              hintsOn={hintsOn}
              inputValue={quizInput}
              feedback={quizFeedback}
              onInputChange={setQuizInput}
              onCompleteCorrect={() => advanceQuizWithResult(true, false)}
              onSubmitWrong={() => advanceQuizWithResult(false, false)}
              onSkip={() => advanceQuizWithResult(false, true)}
              onSwitchFormat={handleLiveFormatSwitch}
            />
          )}

          {mode === 'mcq' && currentTargetItem && activePayload && (
            <McqPrompt
              mode={mode}
              mcqKind={mcqKind}
              canUseFunctionMcq={canUseFunctionMcq}
              isMissesRun={quizIsMissesRun}
              targetItem={currentTargetItem}
              systemItems={activePayload.items}
              answeredCount={quizDone}
              totalCount={quizPoolIds.length}
              streak={quizStreak}
              timerSec={quizTimerSec}
              onCompleteMcq={(isRight) => advanceQuizWithResult(isRight, false)}
              onSkip={() => advanceQuizWithResult(false, true)}
              onSwitchFormat={handleLiveFormatSwitch}
            />
          )}
        </section>

        <aside className="hidden min-h-0 border-l border-slate-800 bg-[#111827] lg:block">
          {rightSidebarContent}
        </aside>
      </div>

      {/* Mobile Left Drawer */}
      {mobileLeftOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="w-72 max-w-[85vw] border-r border-slate-700 bg-[#111827] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-3.5 py-2.5">
              <span className="text-xs font-bold uppercase text-slate-300">Hệ &amp; Góc nhìn</span>
              <button
                type="button"
                onClick={() => setMobileLeftOpen(false)}
                className="rounded p-1 text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="h-[calc(100%-41px)]">{leftSidebarContent}</div>
          </div>
          <div
            className="flex-1 bg-slate-950/60"
            onClick={() => setMobileLeftOpen(false)}
          />
        </div>
      )}

      {/* Mobile Right Drawer */}
      {mobileRightOpen && (
        <div className="fixed inset-0 z-40 flex justify-end lg:hidden">
          <div
            className="flex-1 bg-slate-950/60"
            onClick={() => setMobileRightOpen(false)}
          />
          <div className="w-72 max-w-[85vw] border-l border-slate-700 bg-[#111827] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-3.5 py-2.5">
              <span className="text-xs font-bold uppercase text-slate-300">Chế độ &amp; Tiến độ</span>
              <button
                type="button"
                onClick={() => setMobileRightOpen(false)}
                className="rounded p-1 text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="h-[calc(100%-41px)]">{rightSidebarContent}</div>
          </div>
        </div>
      )}

      <ResultsModal
        open={resultsOpen}
        systemName={`${activeMeta?.nameVi ?? activeSystemId} (${scope.toUpperCase()})`}
        correct={quizCorrectCount}
        total={quizPoolIds.length}
        accuracy={quizAccuracy}
        timeSec={quizTimerSec}
        bestStreak={quizBestStreak}
        missedCount={quizMissedIds.length}
        isNewBest={lastIsNewBest}
        onPracticeMisses={() => {
          const missPool = activePayload?.items.filter((x) => quizMissedIds.includes(x.id)) ?? [];
          startQuiz(mode, missPool, true);
        }}
        onGoAgain={() => startQuiz(mode, filteredPool, false)}
        onClose={() => setResultsOpen(false)}
      />
    </div>
  );
}

function ToggleRow({
  label,
  active,
  icon,
  onClick,
}: {
  label: string;
  active: boolean;
  icon?: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs transition ${
        active
          ? 'border-sky-400 bg-sky-500/15 text-sky-100'
          : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700'
      }`}
    >
      <span className="flex items-center gap-1.5 truncate">
        {icon}
        <span className="truncate">{label}</span>
      </span>
      <span className={`text-[10px] font-bold ${active ? 'text-sky-300' : 'text-slate-500'}`}>
        {active ? 'BẬT' : 'TẮT'}
      </span>
    </button>
  );
}
