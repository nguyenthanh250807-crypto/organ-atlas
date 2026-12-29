import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bone,
  BookOpen,
  Database,
  Download,
  Eye,
  EyeOff,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  Maximize2,
  Menu,
  Minimize2,
  Minus,
  Move,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Scan,
  Search,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import Viewport3D from './components/Viewport3D';
import InfoCard from './components/InfoCard';
import OrganFocusPanel from './components/OrganFocusPanel';
import TestPrompt from './components/TestPrompt';
import McqPrompt from './components/McqPrompt';
import QuizPanelShell from './components/QuizPanelShell';
import Reference3DModal from './components/Reference3DModal';
import GuideModal from './components/GuideModal';
import SourceCreditsModal from './components/SourceCreditsModal';
import type { LiveQuizFormat } from './components/QuizFormatBar';
import ResultsModal from './components/ResultsModal';
import { useQuizPanelLayout } from './hooks/useQuizPanelLayout';
import type {
  AtlasUrlState,
  FocusRequest,
  LayerLevel,
  LookPreset,
  McqKind,
  MuscleTagId,
  OrganBundle,
  OrganBundleLayerId,
  OrganBundlesPayload,
  OrganItem,
  ProgressStore,
  QuizStatus,
  ScopeMode,
  SearchIndexEntry,
  StudyMode,
  SystemMeta,
  SystemPayload,
  TransformTool,
  ViewportCameraHandle,
} from './types/anatomy';
import { serializeAtlasUrlHash } from './utils/atlasUrlState';
import { normalizeAnswer } from './utils/matching';
import { loadProgressStore, recordQuizResult } from './utils/storage';
import {
  importCombinedBackupJson,
  triggerDownloadCombinedBackup,
} from './utils/moduleStorage';
import { speakOrgan, stopSpeaking } from './utils/voice';
import { loadEasyFirstPref, saveEasyFirstPref } from './utils/maskStyle';
import { recordRecentVisit } from './utils/visitHistory';

const BASE = import.meta.env.BASE_URL;
const SHOW_EN_KEY = 'organ_atlas_show_english_v1';
const DISTINCT_COLORS_KEY = 'organ_atlas_distinct_colors_v1';

const MUSCLE_TAG_META: { id: MuscleTagId; label: string; hint?: string }[] = [
  {
    id: 'abdominal_wall',
    label: 'Thành bụng',
    hint: 'Cơ chéo bụng ngoài (FJ1452/FJ1452M). BodyParts3D 4.0 gốc chưa có mesh cơ thẳng bụng.',
  },
  { id: 'diaphragm', label: 'Cơ hoành' },
  { id: 'resp_neck', label: 'Hô hấp – Cổ' },
  { id: 'trunk_other', label: 'Thân – Lưng' },
  { id: 'upper_limb', label: 'Chi trên' },
  { id: 'lower_limb', label: 'Chi dưới' },
];

const DEFAULT_MUSCLE_TAGS: Record<MuscleTagId, boolean> = {
  abdominal_wall: false,
  diaphragm: true,
  resp_neck: true,
  trunk_other: true,
  upper_limb: true,
  lower_limb: true,
};

const DEFAULT_BUNDLE_LAYERS: Record<OrganBundleLayerId, boolean> = {
  parenchyma: true,
  arterial: true,
  venous: true,
  peritoneum: true,
  nervous: true,
};

function loadDistinctColors(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return true;
    const raw = window.localStorage.getItem(DISTINCT_COLORS_KEY);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

const NINE_EXPANDED_SYSTEMS = [
  'skeletal',
  'muscular',
  'arterial',
  'venous',
  'nervous',
  'respiratory',
  'alimentary',
  'urinary',
  'connective',
];

const QUICK_START_ORGANS = [
  { label: 'Tim', id: 'FMA7088' },
  { label: 'Não', id: 'FMA50801' },
  { label: 'Gan', id: 'FMA7197' },
  { label: 'Dạ dày', id: 'FMA7148' },
  { label: 'Lách', id: 'FMA7196' },
  { label: 'Tụy', id: 'FMA7198' },
  { label: 'Bàng quang', id: 'FMA15900' },
  { label: 'Khí quản', id: 'FMA7394' },
];

const REGION_LABELS: Record<string, string> = {
  all: 'Tất cả vùng',
  overview: 'Tổng quan hệ',
  mouth_pharynx: 'Miệng – Tuyến nước bọt – Hầu',
  upper_gi: 'Thực quản & Dạ dày',
  hepatobiliary_pancreas: 'Gan – Mật – Tụy – Lách',
  small_intestine: 'Ruột non',
  large_intestine: 'Ruột già & Trực tràng',
  peritoneum: 'Phúc mạc & Mạc treo',
  biliary_pancreatic_ducts: 'Cây đường mật & Ống tụy',
  liver_segments: 'Phân thùy & Mạch gan',
  gi_vessels_walls: 'Mạch mạc treo & Thành ống',
  diaphragm_fascia: 'Cơ hoành & Hệ mạc sâu',
  diaphragm_primary_resp: 'Cơ hoành & Cơ hô hấp chính',
  accessory_resp_muscles: 'Cơ hô hấp phụ',
  abdominal_posterior_wall: 'Thành bụng – Thắt lưng – Mạc sâu',
  posterior_wall: 'Cơ thành bụng sau – chậu',
  pelvic_floor: 'Sàn chậu – Đáy chậu',
  larynx_neck: 'Thanh quản & Cơ dưới móng',
  thorax_resp: 'Ngực & Cơ hô hấp',
  head_neck: 'Đầu – Cổ',
  trunk_back: 'Thân mình & Lưng sâu',
  upper_limb: 'Chi trên',
  lower_limb: 'Chi dưới',
  thorax: 'Ngực & Trung thất',
  abdomen_pelvis: 'Bụng – Chậu',
  nose_larynx: 'Mũi – Thanh quản',
  trachea_bronchi: 'Khí quản – Cây phế quản',
  right_lung: 'Phổi phải',
  left_lung: 'Phổi trái',
  heart_chambers_valves: 'Buồng tim & Van tim',
  coronary_vessels: 'Hệ mạch vành',
  pulmonary_circulation: 'Tuần hoàn phổi',
  aorta_systemic_arteries: 'ĐM chủ & Nhánh hệ thống',
  venae_cavae_veins: 'Hệ TM chủ & TM lớn',
  skull_hyoid: 'Sọ – Mặt – Xương móng',
  vertebral_column: 'Cột sống',
  thoracic_cage: 'Lồng ngực – Sườn – Ức',
  shoulder_upper_limb: 'Đai vai & Chi trên',
  pelvis_lower_limb: 'Khung chậu & Chi dưới',
  hand_bones: 'Xương bàn & ngón tay',
  foot_bones: 'Xương bàn & ngón chân',
  teeth: 'Răng vĩnh viễn',
  brain_cerebrum: 'Đại não',
  diencephalon_brainstem_cerebellum: 'Gian não – Thân não – Tiểu não',
  spinal_cord_meninges: 'Tủy gai & Màng não tủy',
  cranial_peripheral_nerves: 'Thần kinh sọ & Ngoại biên',
  upper_urinary: 'Đường tiết niệu trên',
  lower_urinary: 'Đường tiết niệu dưới',
  intervertebral_discs: 'Đĩa gian đốt sống',
  ligaments: 'Dây chằng',
  membranes_fascia: 'Màng & Mạc giữ gân',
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

function loadShowEnglish(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return true;
    const raw = window.localStorage.getItem(SHOW_EN_KEY);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export default function App({
  urlState,
}: {
  urlState?: AtlasUrlState;
}) {
  const [systems, setSystems] = useState<SystemMeta[]>([]);
  const [payloadCache, setPayloadCache] = useState<Record<string, SystemPayload>>({});
  const [searchIndex, setSearchIndex] = useState<SearchIndexEntry[]>([]);
  const [bundles, setBundles] = useState<OrganBundle[]>([]);

  const initialSystems = urlState && urlState.systems.length > 0 ? urlState.systems : ['alimentary'];
  const [activeSystemId, setActiveSystemId] = useState<string>(initialSystems[0]);
  const [visibleSystemIds, setVisibleSystemIds] = useState<string[]>(initialSystems);
  const [leftTab, setLeftTab] = useState<'layers' | 'organs' | 'search'>('layers');

  const [enabledMuscleTags, setEnabledMuscleTags] =
    useState<Record<MuscleTagId, boolean>>(DEFAULT_MUSCLE_TAGS);
  const [distinctColors, setDistinctColors] = useState<boolean>(() => loadDistinctColors());
  const [deepSpotlight, setDeepSpotlight] = useState<boolean>(() => {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return true;
      const raw = window.localStorage.getItem('organ-atlas:deep-spotlight:v1');
      if (raw === '0' || raw === 'false') return false;
      return true;
    } catch {
      return true;
    }
  });
  const toggleDeepSpotlight = useCallback(() => {
    setDeepSpotlight((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('organ-atlas:deep-spotlight:v1', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);
  const [showPleura, setShowPleura] = useState<boolean>(true);
  const [showTeeth, setShowTeeth] = useState<boolean>(false);
  const [highlightedColorGroupId, setHighlightedColorGroupId] = useState<string | null>(null);
  const [quickHideMode, setQuickHideMode] = useState<boolean>(false);
  const [hiddenHistory, setHiddenHistory] = useState<string[]>([]);
  const [hiddenDrawerOpen, setHiddenDrawerOpen] = useState<boolean>(false);
  const [activeBundleId, setActiveBundleId] = useState<string | null>(null);
  const [enabledBundleLayers, setEnabledBundleLayers] =
    useState<Record<OrganBundleLayerId, boolean>>(DEFAULT_BUNDLE_LAYERS);

  const panelLayout = useQuizPanelLayout();
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : true,
  );
  const centerSectionRef = useRef<HTMLElement | null>(null);
  const appRootRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<ViewportCameraHandle | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 768px)');
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const [mode, setMode] = useState<StudyMode>('study');
  const [mcqKind, setMcqKind] = useState<McqKind>('name');
  const [scope, setScope] = useState<ScopeMode>('core');
  const [regionFilter, setRegionFilter] = useState<string>('all');
  const [layerFilter, setLayerFilter] = useState<'all' | 'superficial' | 'outer' | 'deep'>('all');
  const [easyFirst, setEasyFirst] = useState<boolean>(() => loadEasyFirstPref());
  const [hintsOn, setHintsOn] = useState<boolean>(false);
  const [showEnglish, setShowEnglish] = useState<boolean>(() => loadShowEnglish());
  const [voiceOn, setVoiceOn] = useState<boolean>(false);
  const [xray, setXray] = useState<boolean>(false);
  const [peelInside, setPeelInside] = useState<boolean>(false);
  const [isolatedItemId, setIsolatedItemId] = useState<string | null>(null);
  const [hiddenItemIds, setHiddenItemIds] = useState<string[]>([]);
  const [highlightedPieceFile, setHighlightedPieceFile] = useState<string | null>(null);
  const [modelOpacity, setModelOpacity] = useState<number>(1);
  const [explodeFactor, setExplodeFactor] = useState<number>(0);
  const [explodeBySystem, setExplodeBySystem] = useState<boolean>(false);
  const [autoRotate, setAutoRotate] = useState<boolean>(false);
  const [transformTool, setTransformTool] = useState<TransformTool>('rotate');
  const [activeLook, setActiveLook] = useState<LookPreset>(urlState?.view ?? 'front');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  const [refModalOpen, setRefModalOpen] = useState<boolean>(false);
  const [guideOpen, setGuideOpen] = useState<boolean>(false);
  const [creditsOpen, setCreditsOpen] = useState<boolean>(false);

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
    }, 3200);
  }, []);

  const toggleShowEnglish = (next: boolean) => {
    setShowEnglish(next);
    try {
      window.localStorage.setItem(SHOW_EN_KEY, next ? '1' : '0');
    } catch {
      // ignore
    }
  };

  const toggleDistinctColors = useCallback(() => {
    setDistinctColors((prev) => {
      const next = !prev;
      if (!next) setHighlightedColorGroupId(null);
      try {
        window.localStorage.setItem(DISTINCT_COLORS_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  // Track fullscreen changes
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await (appRootRef.current ?? document.documentElement).requestFullscreen();
      }
    } catch {
      showToast('Trình duyệt không cho phép chế độ toàn màn hình.');
    }
  };

  // Load systems metadata + global search index once
  useEffect(() => {
    fetch(`${BASE}data/systems.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<SystemMeta[]>;
      })
      .then((list) => setSystems(list))
      .catch((err: unknown) => setError(`Không tải được systems.json: ${String(err)}`));

    fetch(`${BASE}data/search_index.json`)
      .then((r) => (r.ok ? (r.json() as Promise<SearchIndexEntry[]>) : []))
      .then((idx) => setSearchIndex(idx))
      .catch(() => {});

    fetch(`${BASE}data/organ_bundles.json`)
      .then((r) => (r.ok ? (r.json() as Promise<OrganBundlesPayload>) : { version: 1, bundles: [] }))
      .then((doc) => setBundles(doc.bundles ?? []))
      .catch(() => {});
  }, []);

  const ensureSystemLoaded = useCallback(
    (sysId: string) => {
      if (!sysId || payloadCache[sysId] || fetchingRef.current.has(sysId)) return;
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

  // Sync URL state when hash changes
  const lastUrlKeyRef = useRef<string>('');
  useEffect(() => {
    if (!urlState) return;
    const key = JSON.stringify(urlState);
    if (lastUrlKeyRef.current === key) return;
    lastUrlKeyRef.current = key;
    if (urlState.systems.length > 0) {
      setVisibleSystemIds(urlState.systems);
      setActiveSystemId(urlState.systems[0]);
    }
    if (urlState.view) {
      setActiveLook(urlState.view);
    }
  }, [urlState]);

  useEffect(() => {
    ensureSystemLoaded(activeSystemId);
    for (const sid of visibleSystemIds) {
      ensureSystemLoaded(sid);
    }
  }, [activeSystemId, visibleSystemIds, ensureSystemLoaded]);

  const activePayload = payloadCache[activeSystemId] ?? null;

  const loadedSystems = useMemo(() => {
    const ids = visibleSystemIds.includes(activeSystemId)
      ? Array.from(new Set([activeSystemId, ...visibleSystemIds]))
      : [...visibleSystemIds];
    return ids.map((id) => payloadCache[id]).filter((x): x is SystemPayload => Boolean(x));
  }, [activeSystemId, visibleSystemIds, payloadCache]);

  const activeBundle = useMemo(
    () => (activeBundleId ? (bundles.find((b) => b.id === activeBundleId) ?? null) : null),
    [activeBundleId, bundles],
  );

  // Suppressed meshes (e.g., disabled muscular tag chips like 'Thành bụng' FJ1452/FJ1452M)
  const suppressedFiles = useMemo(() => {
    if (!visibleSystemIds.includes('muscular') || activeBundle) return [];
    const musc = payloadCache.muscular;
    const out = new Set<string>();
    if (!enabledMuscleTags.abdominal_wall) {
      out.add('FJ1452.obj');
      out.add('FJ1452M.obj');
    }
    if (!musc) return Array.from(out);
    const hasAnyEnabledTag = (it: OrganItem): boolean => {
      const tags = it.tags ?? [];
      if (tags.length === 0) return true;
      return tags.some((t) => enabledMuscleTags[t as MuscleTagId] !== false);
    };
    const fileAllowed = new Map<string, boolean>();
    for (const it of musc.items) {
      const ok = hasAnyEnabledTag(it);
      for (const fn of it.elementFiles) {
        if (ok) fileAllowed.set(fn, true);
        else if (!fileAllowed.has(fn)) fileAllowed.set(fn, false);
      }
    }
    for (const [fn, ok] of fileAllowed.entries()) {
      if (!ok) out.add(fn);
    }
    return Array.from(out);
  }, [visibleSystemIds, activeBundle, payloadCache.muscular, enabledMuscleTags]);

  // Active organ-focus bundle items & allowed mesh files
  const { bundleActiveItems, bundleAllowedFiles } = useMemo(() => {
    if (!activeBundle) {
      return { bundleActiveItems: [] as OrganItem[], bundleAllowedFiles: null as string[] | null };
    }
    const items: OrganItem[] = [];
    const files = new Set<string>();
    const seen = new Set<string>();
    const layerIds: OrganBundleLayerId[] = [
      'parenchyma',
      'arterial',
      'venous',
      'peritoneum',
      'nervous',
    ];
    for (const lk of layerIds) {
      if (!enabledBundleLayers[lk]) continue;
      for (const ref of activeBundle.layers[lk] ?? []) {
        if (seen.has(ref.id)) continue;
        const found = payloadCache[ref.sys]?.items.find((x) => x.id === ref.id);
        if (!found) continue;
        seen.add(ref.id);
        items.push(found);
        for (const fn of found.elementFiles) files.add(fn);
      }
    }
    return { bundleActiveItems: items, bundleAllowedFiles: Array.from(files) };
  }, [activeBundle, enabledBundleLayers, payloadCache]);

  const visiblePieceCount = useMemo(() => {
    if (bundleAllowedFiles !== null) {
      return bundleAllowedFiles.length;
    }
    const set = new Set<string>();
    const sup = new Set(suppressedFiles);
    const vis = new Set(visibleSystemIds);
    for (const s of loadedSystems) {
      if (!vis.has(s.id)) continue;
      for (const fn of s.uniqueElementFiles) {
        if (!sup.has(fn)) set.add(fn);
      }
    }
    return set.size;
  }, [bundleAllowedFiles, suppressedFiles, loadedSystems, visibleSystemIds]);

  const activeScopeItems = useMemo(() => {
    if (activeBundle) return bundleActiveItems;
    if (!activePayload) return [];
    return activePayload.items.filter((it) => {
      if (scope === 'core' && !it.isCore) return false;
      if (activeSystemId === 'muscular' && it.tags && it.tags.length > 0) {
        return it.tags.some((t) => enabledMuscleTags[t as MuscleTagId] !== false);
      }
      return true;
    });
  }, [activeBundle, bundleActiveItems, activePayload, scope, activeSystemId, enabledMuscleTags]);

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
    return activeScopeItems.filter((it) => {
      if (regionFilter !== 'all' && it.region !== regionFilter) return false;
      if (layerFilter === 'superficial' && it.layer !== 'superficial') return false;
      if (layerFilter === 'outer' && it.layer === 'deep') return false;
      if (layerFilter === 'deep' && it.layer !== 'deep') return false;
      return true;
    });
  }, [activeScopeItems, regionFilter, layerFilter]);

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

  const allLoadedItems = useMemo(() => loadedSystems.flatMap((s) => s.items), [loadedSystems]);

  const selectedItem = useMemo(() => {
    if (selectedItemId === null) return null;
    const hit = allLoadedItems.find((it) => it.id === selectedItemId) ?? null;
    if (!hit || !visibleSystemIds.includes(hit.system)) return null;
    return hit;
  }, [selectedItemId, allLoadedItems, visibleSystemIds]);

  // Remember viewed 3D organ in recent history (only in study mode so quiz answers are never spoiled)
  useEffect(() => {
    if (!selectedItem || mode !== 'study') return;
    const label = selectedItem.nameVi ?? selectedItem.nameEn ?? selectedItem.id;
    recordRecentVisit({
      id: `3d:${selectedItem.id}`,
      kind: '3d',
      title: label,
      href: `#/atlas?systems=${encodeURIComponent(selectedItem.system)}&fma=${encodeURIComponent(selectedItem.id)}`,
    });
  }, [selectedItem?.id, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Select default item & frame when switching primary system (no FMA deep-link active)
  const lastFocusedSystemRef = useRef<string | null>(null);
  const lastAppliedFmaRef = useRef<string | null>(null);

  // Invariant: keep activeSystemId, selectedItemId, isolatedItemId, and quiz state synced with visibleSystemIds
  useEffect(() => {
    if (visibleSystemIds.length === 0) {
      lastFocusedSystemRef.current = null;
      if (selectedItemId !== null) setSelectedItemId(null);
      if (highlightedPieceFile !== null) setHighlightedPieceFile(null);
      if (isolatedItemId !== null) setIsolatedItemId(null);
      if (mode !== 'study') {
        setMode('study');
        setQuizQueueIds([]);
        setQuizStatuses({});
        setQuizFeedback(null);
        setResultsOpen(false);
      }
      return;
    }

    if (!visibleSystemIds.includes(activeSystemId)) {
      setActiveSystemId(visibleSystemIds[0]);
      setRegionFilter('all');
      if (mode !== 'study') {
        setMode('study');
        setQuizQueueIds([]);
        setQuizStatuses({});
        setQuizFeedback(null);
        setResultsOpen(false);
      }
    }

    if (selectedItemId !== null) {
      const owner = Object.values(payloadCache)
        .flatMap((p) => p.items)
        .find((it) => it.id === selectedItemId);
      if (owner && !visibleSystemIds.includes(owner.system)) {
        setSelectedItemId(null);
        setHighlightedPieceFile(null);
      }
    }

    if (isolatedItemId !== null) {
      const isoOwner = Object.values(payloadCache)
        .flatMap((p) => p.items)
        .find((it) => it.id === isolatedItemId);
      if (isoOwner && !visibleSystemIds.includes(isoOwner.system)) {
        setIsolatedItemId(null);
      }
    }
  }, [
    visibleSystemIds,
    activeSystemId,
    selectedItemId,
    highlightedPieceFile,
    isolatedItemId,
    mode,
    payloadCache,
  ]);
  useEffect(() => {
    if (!activePayload) return;
    if (lastFocusedSystemRef.current !== activeSystemId) {
      lastFocusedSystemRef.current = activeSystemId;
      if (urlState?.fma) return;
      const first = activePayload.items.find((x) => x.isCore) ?? activePayload.items[0] ?? null;
      setSelectedItemId(first?.id ?? null);
      setFocusRequest({
        nonce: Date.now(),
        files: activePayload.uniqueElementFiles,
        look: urlState?.view ?? undefined,
        reset: true,
      });
    }
  }, [activePayload, activeSystemId, urlState?.fma, urlState?.view]);

  // Handle multi-system & legacy deep-link #/atlas?body=male&systems=...&view=...&fma=FMAxxxx
  const focusFmaId = urlState?.fma ?? null;
  const targetUrlSystems = urlState?.systems ?? [];
  useEffect(() => {
    if (!focusFmaId) {
      lastAppliedFmaRef.current = null;
      return;
    }
    const targetKey = `${targetUrlSystems.join(',')}:${focusFmaId}`;
    if (lastAppliedFmaRef.current === targetKey) return;

    // 1) Wait until explicitly listed systems are loaded if possible
    const candidateSysIds = targetUrlSystems.length > 0 ? targetUrlSystems : visibleSystemIds;
    const anyPending = candidateSysIds.some((sid) => !payloadCache[sid]);
    if (anyPending && searchIndex.length === 0) {
      for (const sid of candidateSysIds) ensureSystemLoaded(sid);
      return;
    }

    // 2) Search inside currently visible/URL-listed systems FIRST (preserves multi-system view like RASA)
    let foundSysId: string | null = null;
    let target: OrganItem | undefined;
    for (const sid of candidateSysIds) {
      const p = payloadCache[sid];
      if (!p) continue;
      const hit = p.items.find((it) => it.id === focusFmaId);
      if (hit) {
        foundSysId = sid;
        target = hit;
        break;
      }
    }

    // 3) Fallback: consult global search_index to discover owning system & load it
    if (!target) {
      const idxHit = searchIndex.find((e) => e.id === focusFmaId);
      if (idxHit) {
        const ownerSys = idxHit.sys;
        const p = payloadCache[ownerSys];
        if (!p) {
          ensureSystemLoaded(ownerSys);
          setVisibleSystemIds((prev) => (prev.includes(ownerSys) ? prev : [...prev, ownerSys]));
          return;
        }
        target = p.items.find((it) => it.id === focusFmaId);
        foundSysId = ownerSys;
      } else if (anyPending) {
        for (const sid of candidateSysIds) ensureSystemLoaded(sid);
        return;
      }
    }

    if (!target || !foundSysId) {
      if (anyPending || searchIndex.length === 0) return;
      lastAppliedFmaRef.current = targetKey;
      showToast(`Không tìm thấy mã ${focusFmaId} trong 12 hệ.`);
      return;
    }

    lastAppliedFmaRef.current = targetKey;
    lastFocusedSystemRef.current = foundSysId;
    setActiveSystemId(foundSysId);
    setVisibleSystemIds((prev) => (prev.includes(foundSysId!) ? prev : [...prev, foundSysId!]));
    if (!target.isCore) {
      setScope('all');
    }
    setIsolatedItemId(null);
    setHighlightedPieceFile(null);
    setHiddenItemIds((prev) => prev.filter((id) => id !== target!.id));
    setRegionFilter('all');
    setMode('study');
    setQuizQueueIds([]);
    setQuizStatuses({});
    setQuizFeedback(null);
    setSelectedItemId(target.id);
    setFocusRequest({
      nonce: Date.now(),
      files: target.elementFiles,
      look: urlState?.view ?? undefined,
    });
    showToast(`Đã định vị: ${target.nameVi ?? target.nameEn} (${target.id})`);
  }, [
    focusFmaId,
    targetUrlSystems,
    visibleSystemIds,
    payloadCache,
    searchIndex,
    urlState?.view,
    ensureSystemLoaded,
    showToast,
  ]);

  // Pending search selection (when user clicked a result from search_index whose system wasn't loaded yet)
  const [pendingSearchJump, setPendingSearchJump] = useState<{ sys: string; id: string } | null>(null);
  useEffect(() => {
    if (!pendingSearchJump) return;
    const payload = payloadCache[pendingSearchJump.sys];
    if (!payload) {
      ensureSystemLoaded(pendingSearchJump.sys);
      return;
    }
    const item = payload.items.find((x) => x.id === pendingSearchJump.id);
    setPendingSearchJump(null);
    if (!item) {
      showToast(`Không tìm thấy ${pendingSearchJump.id} trong hệ ${pendingSearchJump.sys}.`);
      return;
    }
    if (mode !== 'study') setMode('study');
    lastFocusedSystemRef.current = pendingSearchJump.sys;
    setActiveSystemId(pendingSearchJump.sys);
    setVisibleSystemIds((prev) =>
      prev.includes(pendingSearchJump.sys) ? prev : [...prev, pendingSearchJump.sys],
    );
    if (!item.isCore) setScope('all');
    setRegionFilter('all');
    setIsolatedItemId(null);
    setHighlightedPieceFile(null);
    setHiddenItemIds((prev) => prev.filter((id) => id !== item.id));
    setSelectedItemId(item.id);
    setFocusRequest({ nonce: Date.now() + Math.random(), files: item.elementFiles });
    if (voiceOn) speakOrgan(item, true);
    setMobileLeftOpen(false);
    setMobileRightOpen(false);
  }, [pendingSearchJump, payloadCache, ensureSystemLoaded, mode, voiceOn, showToast]);

  const jumpToSearchEntry = useCallback(
    (entry: { id: string; sys: string }) => {
      if ((mode === 'test' || mode === 'mcq') && quizQueueIds.length > 0) {
        showToast('Hãy hoàn thành hoặc thoát lượt kiểm tra trước khi tra cứu.');
        return;
      }
      setVisibleSystemIds((prev) => (prev.includes(entry.sys) ? prev : [...prev, entry.sys]));
      ensureSystemLoaded(entry.sys);
      setPendingSearchJump(entry);
    },
    [mode, quizQueueIds.length, ensureSystemLoaded, showToast],
  );

  const currentTargetId = mode !== 'study' ? (quizQueueIds[0] ?? null) : null;
  const currentTargetItem = useMemo(() => {
    if (!currentTargetId) return null;
    return (
      allLoadedItems.find((x) => x.id === currentTargetId) ??
      activePayload?.items.find((x) => x.id === currentTargetId) ??
      null
    );
  }, [currentTargetId, allLoadedItems, activePayload]);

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
      // Exclude coarse mega-containers (e.g. entire GI tract 136+ pieces) when specific single structures exist
      const specificItems = poolSource.filter((x) => x.elementFiles.length < 60);
      let effectivePool = specificItems.length >= 4 ? specificItems : poolSource;

      if (targetMode === 'mcq' && effectiveKind === 'function' && !missesOnly) {
        const verifiedInPool = poolSource.filter((x) => x.descriptionSource !== null);
        if (verifiedInPool.length >= 4) {
          effectivePool = verifiedInPool;
        } else {
          const verifiedInSystem =
            activePayload?.items.filter((x) => x.descriptionSource !== null) ?? [];
          if (verifiedInSystem.length >= 4) {
            effectivePool = verifiedInSystem;
          } else {
            showToast('Hệ này chưa đủ 4 mục có mô tả tiếng Việt kiểm chứng — chuyển sang MCQ 2 (Tên).');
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

      const orderQuizIds = (items: OrganItem[]): string[] => {
        if (!easyFirst) return shuffle(items).map((x) => x.id);
        // Visible outer/landmark organs first (superficial -> middle -> deep), shuffled within each tier
        const sup = shuffle(items.filter((x) => x.layer === 'superficial'));
        const mid = shuffle(items.filter((x) => x.layer === 'middle'));
        const deep = shuffle(items.filter((x) => x.layer === 'deep'));
        return [...sup, ...mid, ...deep].map((x) => x.id);
      };

      let shuffled: string[];
      if (pinFirstItemId && effectivePool.some((x) => x.id === pinFirstItemId)) {
        const rest = effectivePool.filter((x) => x.id !== pinFirstItemId);
        shuffled = [pinFirstItemId, ...orderQuizIds(rest)];
      } else {
        shuffled = orderQuizIds(effectivePool);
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
    [mcqKind, activePayload, flyToFiles, showToast, easyFirst],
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
        if (nextPool.length > 0) setSelectedItemId(nextPool[0].id);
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

      if (voiceOn) speakOrgan(currentTargetItem, true);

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
      if (mode !== 'study' && currentTargetId !== null) return;
      setSelectedItemId(item.id);
      setHighlightedPieceFile(null);
      if (item.system !== activeSystemId && payloadCache[item.system]) {
        lastFocusedSystemRef.current = item.system;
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
      setHighlightedPieceFile(null);
      flyToFiles(next.elementFiles);
      if (voiceOn) speakOrgan(next, true);
    },
    [filteredPool, selectedItem, flyToFiles, voiceOn],
  );

  const handleResetAll = useCallback(() => {
    setActiveLook('front');
    setExplodeFactor(0);
    setExplodeBySystem(false);
    setModelOpacity(1);
    setAutoRotate(false);
    setIsolatedItemId(null);
    setHighlightedPieceFile(null);
    flyToFiles(activePayload?.uniqueElementFiles, 'front', true);
  }, [activePayload, flyToFiles]);

  const handleToggleSystemLayer = (sysId: string) => {
    const isCurrentlyVisible = visibleSystemIds.includes(sysId);
    if (isCurrentlyVisible) {
      const next = visibleSystemIds.filter((x) => x !== sysId);
      setVisibleSystemIds(next);
      if (selectedItem?.system === sysId || next.length === 0) {
        setSelectedItemId(null);
        setHighlightedPieceFile(null);
      }
      if (isolatedItemId) {
        const isoOwner = Object.values(payloadCache)
          .flatMap((p) => p.items)
          .find((it) => it.id === isolatedItemId);
        if (next.length === 0 || isoOwner?.system === sysId) {
          setIsolatedItemId(null);
        }
      }
      if (next.length === 0) {
        lastFocusedSystemRef.current = null;
        setRegionFilter('all');
        if (mode !== 'study') {
          setMode('study');
          setQuizQueueIds([]);
          setQuizStatuses({});
          setQuizFeedback(null);
          setResultsOpen(false);
        }
      } else if (activeSystemId === sysId) {
        setActiveSystemId(next[0]);
        setRegionFilter('all');
        if (mode !== 'study') {
          setMode('study');
          setQuizQueueIds([]);
          setQuizStatuses({});
          setQuizFeedback(null);
          setResultsOpen(false);
        }
      }
    } else {
      const wasEmpty = visibleSystemIds.length === 0;
      ensureSystemLoaded(sysId);
      setVisibleSystemIds([...visibleSystemIds, sysId]);
      if (wasEmpty) {
        lastFocusedSystemRef.current = null;
        setActiveSystemId(sysId);
        setRegionFilter('all');
        setSelectedItemId(null);
        setHighlightedPieceFile(null);
      }
    }
  };

  const handleIsolateSingleSystem = (sysId: string) => {
    setActiveBundleId(null);
    setHighlightedColorGroupId(null);
    setActiveSystemId(sysId);
    setVisibleSystemIds([sysId]);
    setRegionFilter('all');
    setMode('study');
    setIsolatedItemId(null);
    setHighlightedPieceFile(null);
    setHiddenItemIds([]);
    setHiddenHistory([]);
    setExplodeFactor(0);
    setExplodeBySystem(false);
    setQuizQueueIds([]);
    setQuizStatuses({});
    setQuizFeedback(null);
    setResultsOpen(false);
    ensureSystemLoaded(sysId);
    setMobileLeftOpen(false);
  };

  const applyLayerPreset = (sysIds: string[], label: string) => {
    setActiveBundleId(null);
    setHighlightedColorGroupId(null);
    for (const sid of sysIds) ensureSystemLoaded(sid);
    setVisibleSystemIds(sysIds);
    if (sysIds.length > 0) setActiveSystemId(sysIds[0]);
    setRegionFilter('all');
    setMode('study');
    setIsolatedItemId(null);
    setHighlightedPieceFile(null);
    setHiddenItemIds([]);
    setHiddenHistory([]);
    setExplodeFactor(0);
    setExplodeBySystem(false);
    showToast(`Preset: ${label}`);
  };

  const hideOrganItem = useCallback(
    (item: OrganItem) => {
      setHiddenItemIds((prev) => (prev.includes(item.id) ? prev : [...prev, item.id]));
      setHiddenHistory((prev) => {
        const next = prev.filter((id) => id !== item.id);
        return [...next, item.id];
      });
      if (isolatedItemId === item.id) setIsolatedItemId(null);
      if (selectedItemId === item.id) {
        setSelectedItemId(null);
        setHighlightedPieceFile(null);
      }
      showToast(`Đã ẩn ${item.nameVi ?? item.nameEn} (Ctrl+Z hoàn tác)`);
    },
    [isolatedItemId, selectedItemId, showToast],
  );

  const undoLastHide = useCallback(() => {
    if (hiddenHistory.length === 0) {
      if (hiddenItemIds.length === 0) return;
      const lastId = hiddenItemIds[hiddenItemIds.length - 1];
      setHiddenItemIds((prev) => prev.slice(0, -1));
      const found = Object.values(payloadCache)
        .flatMap((p) => p.items)
        .find((it) => it.id === lastId);
      showToast(`Đã hiện lại: ${found?.nameVi ?? found?.nameEn ?? lastId}`);
      return;
    }
    const lastId = hiddenHistory[hiddenHistory.length - 1];
    setHiddenHistory((prev) => prev.slice(0, -1));
    setHiddenItemIds((prev) => prev.filter((id) => id !== lastId));
    const found = Object.values(payloadCache)
      .flatMap((p) => p.items)
      .find((it) => it.id === lastId);
    showToast(`Đã hiện lại: ${found?.nameVi ?? found?.nameEn ?? lastId}`);
  }, [hiddenHistory, hiddenItemIds, payloadCache, showToast]);

  const unhideSingleOrgan = useCallback((id: string) => {
    setHiddenItemIds((prev) => prev.filter((x) => x !== id));
    setHiddenHistory((prev) => prev.filter((x) => x !== id));
  }, []);

  const handleEnterBundle = useCallback(
    (bundleId: string) => {
      const b = bundles.find((x) => x.id === bundleId);
      if (!b) return;
      setActiveBundleId(b.id);
      setEnabledBundleLayers({ ...DEFAULT_BUNDLE_LAYERS });
      setLeftTab('organs');
      setDistinctColors(true);
      try {
        window.localStorage.setItem(DISTINCT_COLORS_KEY, '1');
      } catch {
        // ignore
      }
      setHighlightedColorGroupId(null);
      setQuickHideMode(false);
      setHiddenItemIds([]);
      setHiddenHistory([]);
      setIsolatedItemId(null);
      setHighlightedPieceFile(null);
      setRegionFilter('all');
      setMode('study');
      setQuizQueueIds([]);
      setQuizStatuses({});
      setQuizFeedback(null);
      setResultsOpen(false);
      for (const sid of b.requiredSystems) ensureSystemLoaded(sid);
      lastFocusedSystemRef.current = b.primarySystem;
      setVisibleSystemIds(b.requiredSystems);
      setActiveSystemId(b.primarySystem);
      setSelectedItemId(b.primaryFmaId);
      showToast(`Học chuyên sâu: ${b.nameVi}`);
    },
    [bundles, ensureSystemLoaded, showToast],
  );

  // Focus camera once bundle systems finish loading
  const lastFocusedBundleRef = useRef<string | null>(null);
  useEffect(() => {
    if (!activeBundle) {
      lastFocusedBundleRef.current = null;
      return;
    }
    if (!bundleAllowedFiles || bundleAllowedFiles.length === 0) return;
    if (lastFocusedBundleRef.current !== activeBundle.id) {
      const allReqLoaded = activeBundle.requiredSystems.every((sid) => Boolean(payloadCache[sid]));
      if (!allReqLoaded) return;
      lastFocusedBundleRef.current = activeBundle.id;
      flyToFiles(bundleAllowedFiles, undefined, true);
    }
  }, [activeBundle, bundleAllowedFiles, payloadCache, flyToFiles]);

  const handleExitBundle = useCallback(() => {
    const prevPrimary = activeBundle?.primarySystem ?? activeSystemId;
    setActiveBundleId(null);
    setHighlightedColorGroupId(null);
    setVisibleSystemIds([prevPrimary]);
    setActiveSystemId(prevPrimary);
    setRegionFilter('all');
    setMode('study');
    setQuizQueueIds([]);
    setQuizStatuses({});
    setQuizFeedback(null);
    setResultsOpen(false);
    setLeftTab('layers');
    const p = payloadCache[prevPrimary];
    if (p) flyToFiles(p.uniqueElementFiles, undefined, true);
  }, [activeBundle, activeSystemId, payloadCache, flyToFiles]);

  const handleFocusBundleItem = useCallback(
    (sys: string, fmaId: string) => {
      ensureSystemLoaded(sys);
      const item = payloadCache[sys]?.items.find((x) => x.id === fmaId);
      if (!item) return;
      setSelectedItemId(item.id);
      setHighlightedPieceFile(null);
      setHiddenItemIds((prev) => prev.filter((id) => id !== item.id));
      flyToFiles(item.elementFiles);
      if (voiceOn) speakOrgan(item, true);
    },
    [ensureSystemLoaded, payloadCache, flyToFiles, voiceOn],
  );

  const handleStartBundleQuiz = useCallback(
    (targetMode: 'test' | 'mcq', kind?: McqKind) => {
      if (bundleActiveItems.length === 0) {
        showToast('Hãy bật ít nhất 1 lớp trong gói cơ quan trước khi luyện.');
        return;
      }
      startQuiz(targetMode, bundleActiveItems, false, undefined, kind);
    },
    [bundleActiveItems, startQuiz, showToast],
  );

  const handleShareUrl = async () => {
    const hash = serializeAtlasUrlHash({
      systems: visibleSystemIds,
      view: activeLook,
      fma: selectedItem?.id ?? null,
    });
    const full = `${window.location.origin}${window.location.pathname}${hash}`;
    try {
      await navigator.clipboard.writeText(full);
    } catch {
      // ignore clipboard fallback
    }
    showToast('Đã sao chép liên kết chia sẻ (gồm hệ, góc nhìn & FMA)!');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const merged = importCombinedBackupJson(text, progressStore);
      setProgressStore(merged.atlas);
      showToast('Đã nhập và gộp tiến độ (3D Atlas + 4 Module).');
    } catch (err) {
      showToast(`Lỗi nhập file: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  // Global keyboard shortcuts (R, F, /, +, -, Shift+Arrow pan, 0-9, ←/→)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === '/') {
        e.preventDefault();
        setLeftTab('search');
        setMobileLeftOpen(true);
        window.setTimeout(() => searchInputRef.current?.focus(), 40);
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
        if (hiddenHistory.length > 0 || hiddenItemIds.length > 0) {
          e.preventDefault();
          undoLastHide();
        }
      } else if (e.key === 'Escape' && quickHideMode) {
        e.preventDefault();
        setQuickHideMode(false);
      } else if ((e.key === 'h' || e.key === 'H') && mode === 'study') {
        e.preventDefault();
        setQuickHideMode((v) => {
          const next = !v;
          showToast(
            next
              ? 'Đã bật chế độ Ẩn nhanh — click cơ quan để ẩn (H để thoát).'
              : 'Đã thoát chế độ Ẩn nhanh.',
          );
          return next;
        });
      } else if ((e.key === 'g' || e.key === 'G') && mode !== 'test') {
        e.preventDefault();
        toggleDeepSpotlight();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        handleResetAll();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        setActiveLook('front');
        flyToFiles(activePayload?.uniqueElementFiles, 'front', true);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        viewportRef.current?.zoomBy(0.84);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        viewportRef.current?.zoomBy(1.18);
      } else if (e.shiftKey && e.key.startsWith('Arrow')) {
        e.preventDefault();
        const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
        const dy = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
        viewportRef.current?.stepTransform('pan', dx, dy);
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
  }, [
    regions,
    mode,
    activePayload,
    flyToFiles,
    handleResetAll,
    handleSelectRegion,
    toggleDeepSpotlight,
    stepSelected,
    hiddenHistory.length,
    hiddenItemIds.length,
    undoLastHide,
    quickHideMode,
    showToast,
  ]);

  // Global search results (over all 12 systems in search_index.json, ranked by relevance, capped at 80)
  const searchActiveLocked = (mode === 'test' || mode === 'mcq') && currentTargetId !== null;
  const { globalMatches, cappedGlobalMatches } = useMemo(() => {
    const q = normalizeAnswer(searchQuery);
    if (!q) return { globalMatches: [] as SearchIndexEntry[], cappedGlobalMatches: [] as SearchIndexEntry[] };
    const scored: Array<{ entry: SearchIndexEntry; rank: number; len: number }> = [];
    for (const e of searchIndex) {
      const idNorm = normalizeAnswer(e.id);
      const viNorm = normalizeAnswer(e.vi);
      const enNorm = normalizeAnswer(e.en);
      const latNorm = normalizeAnswer(e.lat ?? '');
      const altNorm = e.alt ? e.alt.map(normalizeAnswer).join(' ') : '';
      const allNorm = `${idNorm} ${viNorm} ${enNorm} ${latNorm} ${altNorm}`;
      if (!allNorm.includes(q)) continue;

      let rank = 5;
      if (idNorm === q || viNorm === q || enNorm === q) {
        rank = 0;
      } else if (viNorm.startsWith(q) || enNorm.startsWith(q)) {
        rank = 1;
      } else {
        const words = allNorm.split(/\s+/).filter(Boolean);
        if (words.some((w) => w === q)) {
          rank = 2;
        } else if (words.some((w) => w.startsWith(q))) {
          rank = 3;
        } else if (viNorm.includes(q) || enNorm.includes(q)) {
          rank = 4;
        }
      }
      scored.push({ entry: e, rank, len: viNorm.length || enNorm.length });
    }
    scored.sort((a, b) => a.rank - b.rank || a.len - b.len || a.entry.vi.localeCompare(b.entry.vi, 'vi'));
    const hits = scored.map((s) => s.entry);
    return { globalMatches: hits, cappedGlobalMatches: hits.slice(0, 80) };
  }, [searchQuery, searchIndex]);

  const activeMeta = systems.find((s) => s.id === activeSystemId);
  const selectedMeta = selectedItem
    ? systems.find((s) => s.id === selectedItem.system)
    : undefined;
  const activeProgress = progressStore.systems[activeSystemId];

  const selectedIndexText = useMemo(() => {
    if (!selectedItem || filteredPool.length === 0) return '–';
    const idx = filteredPool.findIndex((x) => x.id === selectedItem.id);
    return idx >= 0 ? `${idx + 1} / ${filteredPool.length}` : 'Inspect';
  }, [selectedItem, filteredPool]);

  const matchingBundleForSelected = useMemo(() => {
    if (!selectedItem || bundles.length === 0) return null;
    const hit =
      bundles.find((b) => b.primaryFmaId === selectedItem.id) ??
      bundles.find((b) => b.layers.parenchyma.some((ref) => ref.id === selectedItem.id)) ??
      null;
    return hit ? { id: hit.id, nameVi: hit.nameVi } : null;
  }, [selectedItem, bundles]);

  const hiddenItemEntries = useMemo(() => {
    const allItems = Object.values(payloadCache).flatMap((p) => p.items);
    const byId = new Map<string, OrganItem>();
    for (const it of allItems) {
      if (!byId.has(it.id)) byId.set(it.id, it);
    }
    return hiddenItemIds.map((id) => ({
      id,
      label: byId.get(id)?.nameVi ?? byId.get(id)?.nameEn ?? id,
    }));
  }, [hiddenItemIds, payloadCache]);

  const leftSidebarContent = (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Left Tab Switcher: Các lớp | Cơ quan | Tra cứu */}
      <div className="grid shrink-0 grid-cols-3 gap-1 border-b border-slate-800 bg-[#0b0f17] p-2 text-[11px]">
        <button
          type="button"
          onClick={() => setLeftTab('layers')}
          className={`rounded-lg py-1.5 font-bold transition ${
            leftTab === 'layers'
              ? 'bg-[#1E2024] text-[#7DD1FF] ring-1 ring-sky-500/40'
              : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
          }`}
        >
          Các lớp ({visibleSystemIds.length})
        </button>
        <button
          type="button"
          onClick={() => setLeftTab('organs')}
          className={`rounded-lg py-1.5 font-bold transition ${
            leftTab === 'organs'
              ? 'bg-[#1E2024] text-amber-300 ring-1 ring-amber-400/40'
              : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
          }`}
        >
          Cơ quan
        </button>
        <button
          type="button"
          onClick={() => {
            setLeftTab('search');
            window.setTimeout(() => searchInputRef.current?.focus(), 40);
          }}
          className={`rounded-lg py-1.5 font-bold transition ${
            leftTab === 'search'
              ? 'bg-[#1E2024] text-[#7DD1FF] ring-1 ring-sky-500/40'
              : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
          }`}
        >
          Tra cứu
        </button>
      </div>

      {leftTab === 'organs' ? (
        <OrganFocusPanel
          bundles={bundles}
          activeBundleId={activeBundleId}
          enabledBundleLayers={enabledBundleLayers}
          payloadCache={payloadCache}
          selectedItemId={selectedItemId}
          distinctColors={distinctColors}
          bonesLevel={panelLayout.bonesLevel}
          canQuizBundle={bundleActiveItems.length > 0}
          onSelectBundle={handleEnterBundle}
          onExitBundle={handleExitBundle}
          onToggleBundleLayer={(lid) =>
            setEnabledBundleLayers((prev) => ({ ...prev, [lid]: !prev[lid] }))
          }
          onToggleDistinctColors={toggleDistinctColors}
          onToggleBonesContext={() =>
            panelLayout.setBonesLevel(panelLayout.bonesLevel > 0 ? 0 : 1)
          }
          onFocusOrganItem={handleFocusBundleItem}
          onStartBundleQuiz={handleStartBundleQuiz}
        />
      ) : leftTab === 'layers' ? (
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-3.5">
          <div>
            <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <span className="flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5" />
                Nhóm cấu trúc (12)
              </span>
              <span className="text-[10px] font-normal normal-case text-sky-300">
                {visiblePieceCount} mảnh
              </span>
            </div>

            {/* RASA-style Layer Presets */}
            <div className="mb-2 grid grid-cols-3 gap-1 text-[10px]">
              <button
                type="button"
                onClick={() => applyLayerPreset(NINE_EXPANDED_SYSTEMS, '9 hệ chính')}
                className="rounded-md border border-slate-700 bg-slate-900/70 px-1.5 py-1 font-semibold text-slate-300 hover:border-sky-400 hover:text-sky-200"
              >
                Tất cả (9)
              </button>
              <button
                type="button"
                onClick={() => applyLayerPreset(['skeletal'], 'Hệ xương')}
                className="rounded-md border border-slate-700 bg-slate-900/70 px-1.5 py-1 font-semibold text-slate-300 hover:border-sky-400 hover:text-sky-200"
              >
                Xương
              </button>
              <button
                type="button"
                onClick={() =>
                  applyLayerPreset(['respiratory', 'alimentary', 'urinary', 'cardiac'], 'Nội tạng')
                }
                className="rounded-md border border-slate-700 bg-slate-900/70 px-1.5 py-1 font-semibold text-slate-300 hover:border-sky-400 hover:text-sky-200"
              >
                Nội tạng
              </button>
              <button
                type="button"
                onClick={() => applyLayerPreset(['arterial', 'venous', 'nervous'], 'Mạch & TK')}
                className="rounded-md border border-slate-700 bg-slate-900/70 px-1.5 py-1 font-semibold text-slate-300 hover:border-sky-400 hover:text-sky-200"
              >
                Mạch &amp; TK
              </button>
              <button
                type="button"
                onClick={() => applyLayerPreset(['skeletal', 'muscular', 'connective'], 'Vận động')}
                className="rounded-md border border-slate-700 bg-slate-900/70 px-1.5 py-1 font-semibold text-slate-300 hover:border-sky-400 hover:text-sky-200"
              >
                Vận động
              </button>
              <button
                type="button"
                onClick={() => {
                  lastFocusedSystemRef.current = null;
                  setVisibleSystemIds([]);
                  setSelectedItemId(null);
                  setHighlightedPieceFile(null);
                  setIsolatedItemId(null);
                  setRegionFilter('all');
                  if (mode !== 'study') {
                    setMode('study');
                    setQuizQueueIds([]);
                    setQuizStatuses({});
                    setQuizFeedback(null);
                    setResultsOpen(false);
                  }
                  showToast('Đã ẩn hết các hệ (0 mảnh đang hiện).');
                }}
                className="rounded-md border border-rose-500/40 bg-rose-500/10 px-1.5 py-1 font-semibold text-rose-200 hover:border-rose-400"
              >
                Ẩn hết
              </button>
            </div>

            <div className="space-y-1">
              {systems.map((sys) => {
                const isPrimary = sys.id === activeSystemId;
                const isVisible = visibleSystemIds.includes(sys.id);
                return (
                  <div key={sys.id}>
                  <div
                    className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 transition ${
                      isPrimary && isVisible
                        ? 'border-sky-400/70 bg-sky-500/15'
                        : isVisible
                          ? 'border-slate-700 bg-slate-900/80'
                          : 'border-slate-800/80 bg-slate-950/40 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleIsolateSingleSystem(sys.id)}
                      className="min-w-0 flex-1 text-left"
                      title={`Xem riêng ${sys.nameVi}`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-medium text-slate-100">
                        <span
                          className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: sys.color }}
                        />
                        <span className="truncate">{sys.nameVi}</span>
                        {sys.legacy && (
                          <span className="rounded bg-slate-700/70 px-1 text-[8.5px] font-semibold text-slate-300">
                            giữ
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-400">
                        {sys.objCount} mảnh · {sys.sizeMB.toFixed(1)} MB
                        {showEnglish ? ` · ${sys.nameEn}` : ''}
                      </div>
                    </button>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isVisible}
                      aria-label={`Hiển thị ${sys.nameVi}`}
                      onClick={() => handleToggleSystemLayer(sys.id)}
                      className={`relative h-5 w-9 shrink-0 rounded-full border transition ${
                        isVisible
                          ? 'border-sky-400/70 bg-sky-500/60'
                          : 'border-slate-700 bg-slate-800'
                      }`}
                    >
                      <span
                        className={`block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                          isVisible ? 'translate-x-4' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>
                  {sys.id === 'muscular' && isVisible && !activeBundle && (
                    <div className="ml-2 mt-1 flex flex-wrap gap-1 rounded-lg border border-orange-500/25 bg-orange-950/20 p-1.5">
                      {MUSCLE_TAG_META.map((tm) => {
                        const on = enabledMuscleTags[tm.id];
                        return (
                          <button
                            key={tm.id}
                            type="button"
                            title={tm.hint}
                            aria-pressed={on}
                            onClick={() =>
                              setEnabledMuscleTags((prev) => ({
                                ...prev,
                                [tm.id]: !prev[tm.id],
                              }))
                            }
                            className={`rounded-full border px-2 py-0.5 text-[9.5px] font-semibold transition ${
                              on
                                ? 'border-orange-400 bg-orange-500/25 text-orange-100'
                                : 'border-slate-700 bg-slate-900/70 text-slate-400 hover:border-slate-500'
                            }`}
                          >
                            {on ? '✓ ' : ''}
                            {tm.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  </div>
                );
              })}
            </div>

            <label className="mt-2.5 flex cursor-pointer items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-2.5 py-1.5 text-[11px] text-slate-300">
              <input
                type="checkbox"
                checked={showEnglish}
                onChange={(e) => toggleShowEnglish(e.target.checked)}
                className="h-3.5 w-3.5 accent-sky-400"
              />
              <span>Đối chiếu tên tiếng Anh</span>
            </label>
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
              Nhìn từ (7 góc)
            </div>
            <div className="grid grid-cols-4 gap-1">
              {(['front', 'back', 'left', 'right', 'top', 'bottom', 'iso'] as LookPreset[]).map(
                (look) => (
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
                    className={`rounded-lg border px-1.5 py-1.5 text-[10px] font-medium ${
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
                          : look === 'right'
                            ? 'Phải'
                            : look === 'top'
                              ? 'Trên'
                              : look === 'bottom'
                                ? 'Dưới'
                                : 'Chéo'}
                  </button>
                ),
              )}
              <button
                type="button"
                onClick={() => setAutoRotate((v) => !v)}
                className={`rounded-lg border px-1.5 py-1.5 text-[10px] font-semibold ${
                  autoRotate
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                    : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700'
                }`}
                title="Tự xoay 360°"
              >
                <RefreshCw className={`mx-auto h-3 w-3 ${autoRotate ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Công cụ 3D
            </div>
            <ToggleRow
              label="Tô màu phân biệt (Gan · Ruột)"
              active={distinctColors}
              icon={<Palette className="h-3.5 w-3.5" />}
              onClick={toggleDistinctColors}
            />
            <ToggleRow
              label="Chế độ Ẩn nhanh (H)"
              active={quickHideMode}
              icon={<EyeOff className="h-3.5 w-3.5" />}
              onClick={() => setQuickHideMode((v) => !v)}
            />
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
            <LayerLevelRow
              label="Vỏ cơ thể mờ (Silhouette)"
              level={panelLayout.bodySilhouetteLevel}
              icon={<Layers className="h-3.5 w-3.5" />}
              onChange={panelLayout.setBodySilhouetteLevel}
            />
            <LayerLevelRow
              label="Khung xương (Bones)"
              level={panelLayout.bonesLevel}
              icon={<Bone className="h-3.5 w-3.5" />}
              onChange={panelLayout.setBonesLevel}
            />
            <LayerLevelRow
              label="Cơ hoành (Diaphragm)"
              level={panelLayout.diaphragmLevel}
              icon={<Layers className="h-3.5 w-3.5" />}
              onChange={panelLayout.setDiaphragmLevel}
            />
            <LayerLevelRow
              label="Cơ chéo bụng ngoài (tham chiếu)"
              level={panelLayout.abdominalWallLevel}
              icon={<Layers className="h-3.5 w-3.5" />}
              onChange={panelLayout.setAbdominalWallLevel}
            />
            {(hiddenItemIds.length > 0 || isolatedItemId) && (
              <div className="flex gap-1.5">
                {hiddenItemIds.length > 0 && (
                  <button
                    type="button"
                    onClick={undoLastHide}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-sky-400/60 bg-sky-500/15 px-2.5 py-1.5 text-[11px] font-bold text-sky-200 hover:bg-sky-500/25"
                    title="Hoàn tác cơ quan vừa ẩn (Ctrl+Z)"
                  >
                    <Undo2 className="h-3 w-3" />
                    Hoàn tác
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setHiddenItemIds([]);
                    setHiddenHistory([]);
                    setIsolatedItemId(null);
                    setHiddenDrawerOpen(false);
                  }}
                  className="flex-1 rounded-lg border border-amber-400/60 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-amber-500/25"
                >
                  Hiện hết ({hiddenItemIds.length} ẩn{isolatedItemId ? ' · cô lập' : ''})
                </button>
              </div>
            )}
            <ToggleRow
              label="Phát âm (Voice)"
              active={voiceOn}
              icon={voiceOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              onClick={() => {
                if (voiceOn) stopSpeaking();
                setVoiceOn((v) => !v);
              }}
            />
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-3.5">
          <div>
            <label
              htmlFor="rasa-global-search"
              className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-400"
            >
              Tên Việt, Anh hoặc mã tham chiếu
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
              <input
                ref={searchInputRef}
                id="rasa-global-search"
                type="text"
                value={searchQuery}
                disabled={searchActiveLocked}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  searchActiveLocked ? 'Tạm khóa khi đang kiểm tra' : 'Tim, xương đùi, FMA15742...'
                }
                className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] py-1.5 pl-8 pr-7 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-sky-400 disabled:opacity-50"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1.5 rounded p-0.5 text-slate-400 hover:text-slate-100"
                  aria-label="Xóa từ khóa"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {!searchQuery.trim() ? (
            <div>
              <p className="mb-2 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                Bắt đầu từ một cơ quan
              </p>
              <div className="space-y-1">
                {QUICK_START_ORGANS.map((q) => {
                  const found = searchIndex.find((e) => e.id === q.id);
                  return (
                    <button
                      key={q.id}
                      type="button"
                      disabled={searchActiveLocked || !found}
                      onClick={() => found && jumpToSearchEntry(found)}
                      className="flex w-full items-center justify-between rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-2 text-left text-xs transition hover:border-sky-400 disabled:opacity-45"
                    >
                      <span className="font-semibold text-slate-100">{q.label}</span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {found ? `${found.cnt} mảnh · ${q.id}` : q.id}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-3 text-[10.5px] leading-relaxed text-slate-500">
                Tìm kiếm xuyên suốt toàn bộ <strong>{searchIndex.length}</strong> khái niệm trong 12
                hệ — kể cả các hệ đang tắt. Chọn kết quả sẽ tự bật hệ và lấy nét 3D.
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[10.5px] text-slate-400">
                <span>{globalMatches.length} kết quả</span>
                {globalMatches.length > 80 && (
                  <span className="text-amber-300">Đang hiện 80 kết quả đầu</span>
                )}
              </div>
              {cappedGlobalMatches.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-800 p-3 text-center text-xs text-slate-400">
                  Không tìm thấy. Thử tên ngắn hơn hoặc mã FMA.
                </p>
              ) : (
                <div className="space-y-1">
                  {cappedGlobalMatches.map((entry) => {
                    const sm = systems.find((s) => s.id === entry.sys);
                    return (
                      <button
                        key={`${entry.sys}-${entry.id}`}
                        type="button"
                        disabled={searchActiveLocked}
                        onClick={() => jumpToSearchEntry(entry)}
                        className="w-full rounded-lg border border-slate-800 bg-slate-900/75 px-2.5 py-1.5 text-left text-[11px] transition hover:border-sky-400 disabled:opacity-45"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-semibold text-slate-100">{entry.vi}</span>
                          <span className="shrink-0 font-mono text-[9.5px] text-slate-400">
                            {entry.cnt} mảnh
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                          <span
                            className="inline-block h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: sm?.color ?? '#38bdf8' }}
                          />
                          <span className="font-mono">{entry.id}</span>
                          {showEnglish && <span className="truncate">· {entry.en}</span>}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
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
                  ? 'Hỏi chức năng / đặc điểm giải phẫu theo MCQ 2 (chỉ lấy mục có nguồn)'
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
        <ToggleRow
          label="Dễ nhìn / Bề mặt trước"
          active={easyFirst}
          onClick={() => {
            setEasyFirst((prev) => {
              const next = !prev;
              saveEasyFirstPref(next);
              return next;
            });
          }}
        />
        <div className="pt-1">
          <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            <span>Mức nhìn thấy (Lớp)</span>
            <span className="font-mono text-sky-300">{filteredPool.length} câu</span>
          </div>
          <div className="grid grid-cols-2 gap-1">
            {(
              [
                { id: 'all', label: 'Tất cả lớp' },
                { id: 'superficial', label: 'Bề mặt (Nông)' },
                { id: 'outer', label: 'Nông + Giữa' },
                { id: 'deep', label: 'Lớp sâu' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setLayerFilter(opt.id);
                  if (mode !== 'study') {
                    const nextPool = activeScopeItems.filter((it) => {
                      if (regionFilter !== 'all' && it.region !== regionFilter) return false;
                      if (opt.id === 'superficial' && it.layer !== 'superficial') return false;
                      if (opt.id === 'outer' && it.layer === 'deep') return false;
                      if (opt.id === 'deep' && it.layer !== 'deep') return false;
                      return true;
                    });
                    if (nextPool.length > 0) startQuiz(mode, nextPool, false);
                  }
                }}
                className={`rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                  layerFilter === opt.id
                    ? 'border-sky-400 bg-sky-500/20 text-sky-100'
                    : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {activeMeta?.overviewVi && (
        <div className="rounded-xl border border-slate-800 bg-[#0b0f17] p-3 text-[11px] leading-relaxed text-slate-300">
          <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-[#7DD1FF]">
            Tổng quan: {activeMeta.nameVi}
          </p>
          <p>{activeMeta.overviewVi}</p>
        </div>
      )}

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
              triggerDownloadCombinedBackup(progressStore);
              showToast('Đã xuất backup chung (.json) cho 3D Atlas + 4 Module.');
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
          if (mode === 'study') handleResetAll();
          else startQuiz(mode, filteredPool, false);
        }}
        className="w-full rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-100 hover:border-sky-400"
      >
        Làm lại lượt học (Restart)
      </button>

      <div className="mt-auto border-t border-slate-800 pt-2.5 text-[10px] leading-relaxed text-slate-500">
        3D: BodyParts3D 4.0 (CC BY 4.0) · Meshopt GLB · TA2 / Z-Anatomy (CC BY-SA 4.0).
      </div>
    </div>
  );

  const quizDone = quizPoolIds.length - quizQueueIds.length;
  const quizCorrectCount = quizPoolIds.length - quizMissedIds.length;
  const quizAccuracy =
    quizPoolIds.length > 0 ? Math.round((quizCorrectCount / quizPoolIds.length) * 100) : 0;
  const isQuizPanelVisible = mode !== 'study' && currentTargetItem !== null;
  const effectiveDockMode = isDesktop
    ? panelLayout.dockMode
    : panelLayout.dockMode === 'side'
      ? 'bottom'
      : panelLayout.dockMode;
  const quizTitle =
    mode === 'mcq'
      ? mcqKind === 'function'
        ? 'MCQ 2 · Chức năng'
        : 'MCQ 2 · Tên'
      : mode === 'practice'
        ? 'Practice · Ô chữ'
        : 'Name It · Ô chữ';
  const quizCompactSummary = `${quizTitle} · ${quizDone}/${quizPoolIds.length}`;

  return (
    <div
      ref={appRootRef}
      className="flex h-dvh w-full flex-col overflow-hidden bg-[#0b0f17] text-slate-100"
    >
      {/* TopBar */}
      <header className="flex min-h-12 shrink-0 items-center justify-between gap-1.5 border-b border-slate-800 bg-[#0f1623] px-2 py-1.5 sm:gap-2 sm:px-3">
        <div className="flex min-w-0 shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => setMobileLeftOpen(true)}
            className="rounded-lg border border-slate-700 p-1.5 text-slate-300 lg:hidden"
            aria-label="Mở bảng hệ cơ quan"
          >
            <Menu className="h-4 w-4" />
          </button>
          <span className="whitespace-nowrap text-xs font-extrabold tracking-wide text-slate-100 sm:text-sm">
            <span className="sm:hidden">3D ATLAS</span>
            <span className="hidden sm:inline">3D ORGAN ATLAS</span>
          </span>
          <span className="hidden whitespace-nowrap rounded-full border border-sky-400/30 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold text-sky-300 xl:inline">
            12 hệ · GLB
          </span>
        </div>

        <div className="hidden min-w-0 max-w-[340px] truncate text-center text-xs text-slate-300 xl:block">
          <span className="font-bold uppercase text-sky-300">{mode}</span>
          {' · '}
          <span className="font-medium text-slate-100">
            {visibleSystemIds.length === 0
              ? 'Chưa bật hệ nào'
              : (activeMeta?.nameVi ?? activeSystemId)}
          </span>
          {visibleSystemIds.length > 0 && regionFilter !== 'all'
            ? ` · ${REGION_LABELS[regionFilter] ?? regionFilter}`
            : ''}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-1 sm:flex-wrap sm:gap-1.5">
          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            className="hidden items-center gap-1 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-900/70 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:border-sky-400 md:inline-flex"
            title="Hướng dẫn thao tác"
          >
            <HelpCircle className="h-3 w-3 shrink-0" />
            Hướng dẫn
          </button>
          <button
            type="button"
            onClick={handleShareUrl}
            className="hidden items-center gap-1 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-900/70 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:border-sky-400 md:inline-flex"
            title="Chia sẻ liên kết (gồm hệ, góc nhìn & FMA)"
          >
            <Share2 className="h-3 w-3 shrink-0" />
            Chia sẻ
          </button>
          <button
            type="button"
            onClick={() => setCreditsOpen(true)}
            className="hidden items-center gap-1 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-900/70 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:border-sky-400 lg:inline-flex"
            title="Nguồn dữ liệu & trích dẫn"
          >
            <Database className="h-3 w-3 shrink-0" />
            Nguồn
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="hidden rounded-lg border border-slate-700 bg-slate-900/70 p-1.5 text-slate-200 hover:border-sky-400 sm:inline-flex"
            title={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
            aria-label={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setRefModalOpen(true)}
            className="hidden items-center gap-1 whitespace-nowrap rounded-full border border-purple-400/50 bg-purple-500/15 px-2.5 py-1 text-[11px] font-bold text-purple-200 transition hover:border-purple-300 hover:bg-purple-500/25 md:inline-flex"
            title="Thư viện 9 mô hình 3D chuyên đề"
          >
            <Layers className="h-3 w-3 shrink-0" />
            3D Chuyên đề
          </button>
          <a
            href="#/atlas-2d"
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-emerald-400/50 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200 transition hover:border-emerald-300 hover:bg-emerald-500/25"
            title="Mở thư viện ảnh 2D & Test Name It (tách biệt với 3D)"
          >
            <ImageIcon className="h-3 w-3 shrink-0" />
            <span className="hidden sm:inline">Atlas 2D</span>
            <span className="sm:hidden">2D</span>
          </a>
          <a
            href="#/atlas-2d/quiz"
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-amber-400/55 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-200 transition hover:border-amber-300 hover:bg-amber-500/25"
            title="Bổ sung 2D: chạy ngay lượt câu hỏi Name It liên tục trên ảnh 2D giống 3D"
          >
            <Sparkles className="h-3 w-3 shrink-0" />
            <span className="hidden sm:inline">Bổ sung 2D</span>
            <span className="sm:hidden">Quiz 2D</span>
          </a>
          <a
            href="#/hub/tieu-hoa"
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-sky-400/50 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-[#7DD1FF] transition hover:border-[#7DD1FF] hover:bg-sky-500/25"
            title="Mở thư viện lý thuyết & trắc nghiệm (4 Module)"
          >
            <BookOpen className="h-3 w-3" />
            <span className="hidden sm:inline">Module (4)</span>
            <span className="sm:hidden">Hub</span>
          </a>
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
        <div className="pointer-events-none fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-full border border-sky-400/50 bg-slate-950/92 px-4 py-1.5 text-xs font-medium text-sky-200 shadow-lg">
          {statusNotice}
        </div>
      )}

      {/* Main 3-column layout */}
      <div
        className={`relative grid min-h-0 flex-1 grid-cols-1 ${
          isQuizPanelVisible && effectiveDockMode === 'side'
            ? 'lg:grid-cols-[268px_1fr]'
            : 'lg:grid-cols-[268px_1fr_272px]'
        }`}
      >
        <aside className="hidden min-h-0 border-r border-slate-800 bg-[#111827] lg:block">
          {leftSidebarContent}
        </aside>

        <section
          ref={centerSectionRef}
          className={`relative flex min-h-0 min-w-0 flex-1 overflow-hidden ${
            isQuizPanelVisible && effectiveDockMode === 'side' ? 'flex-row' : 'flex-col'
          }`}
        >
          <div className="relative min-h-0 min-w-0 flex-1">
            <Viewport3D
              ref={viewportRef}
              loadedSystems={loadedSystems}
              visibleSystemIds={visibleSystemIds}
              suppressedFiles={suppressedFiles}
              bundleAllowedFiles={bundleAllowedFiles}
              distinctColors={distinctColors}
              highlightedColorGroupId={highlightedColorGroupId}
              onSelectColorGroup={setHighlightedColorGroupId}
              quickHideMode={quickHideMode}
              onQuickHideOrgan={hideOrganItem}
              onExitQuickHide={() => setQuickHideMode(false)}
              bonesLevel={panelLayout.bonesLevel}
              diaphragmLevel={panelLayout.diaphragmLevel}
              abdominalWallLevel={panelLayout.abdominalWallLevel}
              bodySilhouetteLevel={panelLayout.bodySilhouetteLevel}
              showPleura={showPleura}
              showTeeth={showTeeth}
              deepSpotlight={deepSpotlight}
              activeSystemId={activeSystemId}
              scope={scope}
              regionFilter={regionFilter}
              mode={mode}
              selectedItem={selectedItem}
              currentTargetId={currentTargetId}
              quizStatuses={quizStatuses}
              xray={xray}
              peelInside={peelInside}
              isolatedItemId={isolatedItemId}
              hiddenItemIds={hiddenItemIds}
              highlightedPieceFile={highlightedPieceFile}
              showEnglish={showEnglish}
              modelOpacity={modelOpacity}
              explodeFactor={explodeFactor}
              explodeBySystem={explodeBySystem}
              autoRotate={autoRotate}
              focusRequest={focusRequest}
              onSelectOrgan={handleSelectOrgan}
              onUserInteract={() => setAutoRotate(false)}
            />

            {/* Right-side Zoom Controls (+ / - / Fit) */}
            <div className="absolute right-3 top-1/2 z-10 flex -translate-y-1/2 flex-col gap-1 rounded-xl border border-slate-700/80 bg-slate-950/80 p-1 backdrop-blur">
              <button
                type="button"
                onClick={() => viewportRef.current?.zoomBy(0.8)}
                aria-label="Phóng to"
                title="Phóng to (+)"
                className="rounded-lg p-1.5 text-slate-200 hover:bg-slate-800 hover:text-[#7DD1FF]"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => viewportRef.current?.zoomBy(1.24)}
                aria-label="Thu nhỏ"
                title="Thu nhỏ (-)"
                className="rounded-lg p-1.5 text-slate-200 hover:bg-slate-800 hover:text-[#7DD1FF]"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => viewportRef.current?.fitCurrentView()}
                aria-label="Vừa khung nhìn"
                title="Vừa khung nhìn"
                className="rounded-lg p-1.5 text-slate-200 hover:bg-slate-800 hover:text-[#7DD1FF]"
              >
                <Scan className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Bottom-center Transform Bar (Xoay ↔ Dịch + arrows + Tự xoay) */}
            {(mode === 'study' || currentTargetId === null) && (
              <div
                className={`absolute bottom-3 right-3 z-10 items-center gap-1 rounded-full border border-slate-700/80 bg-slate-950/82 px-2 py-1 text-[11px] backdrop-blur ${
                  selectedItem ? 'hidden xl:flex' : 'hidden sm:flex'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    setTransformTool((t) => (t === 'rotate' ? 'pan' : 'rotate'))
                  }
                  className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800/90 px-2 py-0.5 text-[10.5px] font-semibold text-[#7DD1FF] hover:border-sky-400"
                  title="Đổi chế độ mũi tên giữa Xoay và Dịch"
                >
                  {transformTool === 'rotate' ? (
                    <>
                      <RotateCw className="h-3 w-3" />
                      Xoay
                    </>
                  ) : (
                    <>
                      <Move className="h-3 w-3" />
                      Dịch
                    </>
                  )}
                </button>
                <button
                  type="button"
                  aria-label="Sang trái"
                  onClick={() => viewportRef.current?.stepTransform(transformTool, -1, 0)}
                  className="rounded-full p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
                >
                  <ArrowLeft className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  aria-label="Sang phải"
                  onClick={() => viewportRef.current?.stepTransform(transformTool, 1, 0)}
                  className="rounded-full p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
                >
                  <ArrowRight className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  aria-label="Lên trên"
                  onClick={() => viewportRef.current?.stepTransform(transformTool, 0, 1)}
                  className="rounded-full p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
                >
                  <ArrowUp className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  aria-label="Xuống dưới"
                  onClick={() => viewportRef.current?.stepTransform(transformTool, 0, -1)}
                  className="rounded-full p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
                >
                  <ArrowDown className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setAutoRotate((v) => !v)}
                  className={`ml-0.5 rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                    autoRotate
                      ? 'bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/60'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  Tự xoay
                </button>
              </div>
            )}

            {/* Floating Hidden Manager pill + Undo + per-item restore popover */}
            {(mode === 'study' || currentTargetId === null) &&
              hiddenItemIds.length > 0 && (
                <div
                  className={`absolute z-20 flex flex-col items-start gap-1.5 ${
                    selectedItem ? 'bottom-3 right-3 xl:bottom-14 xl:right-3' : 'bottom-3 left-3'
                  }`}
                >
                  {hiddenDrawerOpen && (
                    <div className="w-64 rounded-xl border border-amber-400/50 bg-[#0f1623]/96 p-2.5 text-xs shadow-2xl backdrop-blur">
                      <div className="mb-1.5 flex items-center justify-between">
                        <span className="font-bold text-amber-200">
                          Đã ẩn ({hiddenItemEntries.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setHiddenItemIds([]);
                            setHiddenHistory([]);
                            setHiddenDrawerOpen(false);
                          }}
                          className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-500/35"
                        >
                          Hiện tất cả
                        </button>
                      </div>
                      <div className="max-h-44 space-y-1 overflow-y-auto">
                        {hiddenItemEntries.map((ent) => (
                          <div
                            key={ent.id}
                            className="flex items-center justify-between gap-2 rounded-md border border-slate-800 bg-slate-900/80 px-2 py-1"
                          >
                            <span className="truncate text-[11px] text-slate-200">{ent.label}</span>
                            <button
                              type="button"
                              onClick={() => unhideSingleOrgan(ent.id)}
                              className="shrink-0 rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-sky-200 hover:bg-sky-500/35"
                            >
                              Hiện
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={undoLastHide}
                      title="Hoàn tác ẩn gần nhất (Ctrl+Z)"
                      className="inline-flex items-center gap-1 rounded-full border border-sky-400/70 bg-slate-950/90 px-2.5 py-1.5 text-[11px] font-bold text-sky-200 shadow-lg backdrop-blur hover:bg-slate-800"
                    >
                      <Undo2 className="h-3 w-3" />
                      Hoàn tác
                    </button>
                    <button
                      type="button"
                      onClick={() => setHiddenDrawerOpen((v) => !v)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/70 bg-amber-500/20 px-3 py-1.5 text-[11px] font-bold text-amber-200 shadow-lg backdrop-blur hover:bg-amber-500/30"
                    >
                      <EyeOff className="h-3.5 w-3.5" />
                      Đã ẩn ({hiddenItemIds.length})
                    </button>
                  </div>
                </div>
              )}

            {(mode === 'study' || currentTargetId === null) && selectedItem && (
              <InfoCard
                item={selectedItem}
                systemLabel={selectedMeta?.nameVi}
                systemColor={selectedMeta?.color}
                hintsOn={hintsOn}
                showEnglish={showEnglish}
                indexText={selectedIndexText}
                canPracticeFunction={canUseFunctionMcq}
                isIsolated={isolatedItemId === selectedItem.id}
                highlightedPieceFile={highlightedPieceFile}
                matchingBundle={matchingBundleForSelected}
                isBundleActive={Boolean(activeBundleId)}
                onEnterBundle={handleEnterBundle}
                onSelectPieceFile={setHighlightedPieceFile}
                onDeselect={() => {
                  setSelectedItemId(null);
                  setHighlightedPieceFile(null);
                }}
                onPrev={() => stepSelected(-1)}
                onNext={() => stepSelected(1)}
                onZoom={() => flyToFiles(selectedItem.elementFiles)}
                onToggleIsolate={() =>
                  setIsolatedItemId((prev) => (prev === selectedItem.id ? null : selectedItem.id))
                }
                onHideItem={() => hideOrganItem(selectedItem)}
                onCopyDeepLink={async () => {
                  const hash = serializeAtlasUrlHash({
                    systems: visibleSystemIds,
                    view: activeLook,
                    fma: selectedItem.id,
                  });
                  const url = `${window.location.origin}${window.location.pathname}${hash}`;
                  try {
                    await navigator.clipboard.writeText(url);
                  } catch {
                    // ignore clipboard fallback
                  }
                  showToast(`Đã copy link tới ${selectedItem.nameVi ?? selectedItem.nameEn}!`);
                }}
                onQuickPractice={handleQuickPracticeFromCard}
              />
            )}
          </div>

          {isQuizPanelVisible && currentTargetItem && (
            <QuizPanelShell
              dockMode={panelLayout.dockMode}
              effectiveDockMode={effectiveDockMode}
              collapsed={panelLayout.collapsed}
              sideWidth={panelLayout.sideWidth}
              bottomHeight={panelLayout.bottomHeight}
              floatRect={panelLayout.floatRect}
              containerRef={centerSectionRef}
              title={quizTitle}
              compactSummary={quizCompactSummary}
              onChangeDockMode={panelLayout.setDockMode}
              onToggleCollapsed={panelLayout.toggleCollapsed}
              onResizeSide={panelLayout.setSideWidth}
              onResizeBottom={panelLayout.setBottomHeight}
              onChangeFloatRect={panelLayout.setFloatRect}
              onResetLayout={panelLayout.resetPanelLayout}
              onExitToStudy={() => handleSetMode('study')}
            >
              {(mode === 'test' || mode === 'practice') && (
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

              {mode === 'mcq' && (activeBundleId ? bundleActiveItems.length > 0 : Boolean(activePayload)) && (
                <McqPrompt
                  mode={mode}
                  mcqKind={mcqKind}
                  canUseFunctionMcq={canUseFunctionMcq}
                  isMissesRun={quizIsMissesRun}
                  targetItem={currentTargetItem}
                  systemItems={activeBundleId ? bundleActiveItems : (activePayload?.items ?? [])}
                  answeredCount={quizDone}
                  totalCount={quizPoolIds.length}
                  streak={quizStreak}
                  timerSec={quizTimerSec}
                  onCompleteMcq={(isRight) => advanceQuizWithResult(isRight, false)}
                  onSkip={() => advanceQuizWithResult(false, true)}
                  onSwitchFormat={handleLiveFormatSwitch}
                />
              )}
            </QuizPanelShell>
          )}
        </section>

        {!(isQuizPanelVisible && effectiveDockMode === 'side') && (
          <aside className="hidden min-h-0 border-l border-slate-800 bg-[#111827] lg:block">
            {rightSidebarContent}
          </aside>
        )}
      </div>

      {/* Bottom Lab Footer Bar (RASA parity) */}
      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-t border-slate-800 bg-[#0f1623] px-2.5 py-1.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              panelLayout.setBodySilhouetteLevel(panelLayout.bodySilhouetteLevel > 0 ? 0 : 1)
            }
            title="Bật/tắt lớp vỏ cơ thể mờ (Fresnel rim kiểu MSD Manuals, không chặn thao tác click)"
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-semibold transition ${
              panelLayout.bodySilhouetteLevel > 0
                ? 'border-slate-300/70 bg-slate-200/15 text-slate-100'
                : 'border-slate-700 bg-slate-900/70 text-slate-200 hover:border-slate-400/70'
            }`}
          >
            <Layers className="h-3 w-3" />
            Vỏ cơ thể
          </button>

          <button
            type="button"
            onClick={toggleDeepSpotlight}
            title="Bật/tắt đèn soi sâu: hiện nổi xuyên lớp và phát vùng sáng nhạt quanh ống/bộ phận nhỏ (phím G ngoài ô nhập tên)"
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-semibold transition ${
              deepSpotlight
                ? 'border-amber-300/80 bg-amber-400/20 text-amber-100'
                : 'border-slate-700 bg-slate-900/70 text-slate-200 hover:border-amber-300/70'
            }`}
          >
            <Sparkles className="h-3 w-3" />
            Soi sâu
          </button>

          <button
            type="button"
            onClick={toggleDistinctColors}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-semibold transition ${
              distinctColors
                ? 'border-emerald-400/80 bg-emerald-500/20 text-emerald-200'
                : 'border-slate-700 bg-slate-900/70 text-slate-200 hover:border-emerald-400/70'
            }`}
          >
            <Palette className="h-3 w-3" />
            Tô màu phân biệt
          </button>

          {visibleSystemIds.includes('respiratory') && (
            <button
              type="button"
              onClick={() => setShowPleura((v) => !v)}
              title="Bật/tắt lớp màng phổi mờ bọc 2 phổi (Z-Anatomy)"
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-semibold transition ${
                showPleura
                  ? 'border-sky-400/80 bg-sky-500/20 text-sky-200'
                  : 'border-slate-700 bg-slate-900/70 text-slate-200 hover:border-sky-400/70'
              }`}
            >
              <Layers className="h-3 w-3" />
              Bao phổi mờ
            </button>
          )}

          {visibleSystemIds.includes('alimentary') && !visibleSystemIds.includes('skeletal') && (
            <button
              type="button"
              onClick={() => setShowTeeth((v) => !v)}
              title="Bật/tắt nhanh 28 răng (tải riêng skeletal-teeth.glb 170 KB)"
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-semibold transition ${
                showTeeth
                  ? 'border-yellow-300/80 bg-yellow-400/20 text-yellow-100'
                  : 'border-slate-700 bg-slate-900/70 text-slate-200 hover:border-yellow-300/70'
              }`}
            >
              <Layers className="h-3 w-3" />
              Hiện Răng
            </button>
          )}

          <button
            type="button"
            onClick={() => setQuickHideMode((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-semibold transition ${
              quickHideMode
                ? 'border-amber-400 bg-amber-500/25 text-amber-100'
                : 'border-slate-700 bg-slate-900/70 text-slate-200 hover:border-amber-400/70'
            }`}
          >
            <EyeOff className="h-3 w-3" />
            Ẩn nhanh (H)
          </button>

          <button
            type="button"
            onClick={() => setExplodeBySystem((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-semibold transition ${
              explodeBySystem
                ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                : 'border-slate-700 bg-slate-900/70 text-slate-200 hover:border-amber-400/70'
            }`}
          >
            <Layers className="h-3 w-3" />
            Tách toàn bộ mảnh
          </button>

          <label className="flex items-center gap-1.5 text-slate-300">
            <span className="hidden sm:inline">Tách mô hình</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={explodeFactor}
              onChange={(e) => setExplodeFactor(Number(e.target.value))}
              className="w-20 accent-amber-400 sm:w-24"
            />
            <span className="w-8 font-mono text-[10px] text-amber-300">
              {Math.round(explodeFactor * 100)}%
            </span>
          </label>

          <label className="flex items-center gap-1.5 text-slate-300">
            <span className="hidden sm:inline">Độ đục</span>
            <input
              type="range"
              min={0.2}
              max={1}
              step={0.05}
              value={modelOpacity}
              onChange={(e) => setModelOpacity(Number(e.target.value))}
              className="w-20 accent-sky-400 sm:w-24"
            />
            <span className="w-8 font-mono text-[10px] text-sky-300">
              {Math.round(modelOpacity * 100)}%
            </span>
          </label>

          <button
            type="button"
            onClick={handleResetAll}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/70 px-2.5 py-1 font-semibold text-slate-200 hover:border-sky-400"
          >
            <RotateCcw className="h-3 w-3" />
            Đặt lại
          </button>
        </div>

        <div className="flex items-center gap-3 text-[10px] text-slate-400">
          <span className="hidden md:inline">
            {visiblePieceCount} mảnh đang hiện · Kéo xoay · Cuộn zoom
          </span>
          <button
            type="button"
            onClick={() => setCreditsOpen(true)}
            className="text-sky-300 hover:underline"
          >
            Nguồn dữ liệu: BodyParts3D 4.0
          </button>
        </div>
      </footer>

      {/* Mobile Left Drawer */}
      {mobileLeftOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="flex w-72 max-w-[85vw] flex-col border-r border-slate-700 bg-[#111827] shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-3.5 py-2.5">
              <span className="text-xs font-bold uppercase text-slate-300">Các lớp &amp; Tra cứu</span>
              <button
                type="button"
                onClick={() => setMobileLeftOpen(false)}
                className="rounded p-1 text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1">{leftSidebarContent}</div>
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

      <Reference3DModal open={refModalOpen} onClose={() => setRefModalOpen(false)} />
      <GuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
      <SourceCreditsModal open={creditsOpen} onClose={() => setCreditsOpen(false)} />
    </div>
  );
}

function LayerLevelRow({
  label,
  level,
  icon,
  onChange,
}: {
  label: string;
  level: LayerLevel;
  icon?: React.ReactNode;
  onChange: (next: LayerLevel) => void;
}) {
  const opts: { v: LayerLevel; t: string }[] = [
    { v: 0, t: 'Tắt' },
    { v: 1, t: 'Mờ' },
    { v: 2, t: 'Rõ' },
  ];
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-2">
      <div className="mb-1.5 flex items-center gap-1.5 text-xs text-slate-200">
        {icon}
        <span className="truncate">{label}</span>
      </div>
      <div className="grid grid-cols-3 gap-1">
        {opts.map((o) => (
          <button
            key={o.v}
            type="button"
            onClick={() => onChange(o.v)}
            className={`rounded border px-1.5 py-1 text-[10px] font-semibold transition ${
              level === o.v
                ? 'border-sky-400 bg-sky-500/20 text-sky-100'
                : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700 hover:text-slate-200'
            }`}
          >
            {o.t}
          </button>
        ))}
      </div>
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
