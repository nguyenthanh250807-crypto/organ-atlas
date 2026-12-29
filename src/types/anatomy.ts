export interface ShardMeta {
  file: string;
  sizeKB: number;
  pieceCount: number;
}

export interface SystemMeta {
  id: string;
  rootId: string;
  nameVi: string;
  nameEn: string;
  color: string;
  isReferenceBones: boolean;
  legacy?: boolean;
  overviewVi?: string;
  priority: number;
  conceptCount: number;
  coreCount: number;
  objCount: number;
  ta2MatchedCount: number;
  viMappedCount: number;
  descVerifiedCount: number;
  sizeMB: number;
  shards?: ShardMeta[];
}

export interface OrganItem {
  id: string;
  bpId: string;
  ta2Id: string | null;
  nameEn: string;
  nameLatin: string | null;
  nameVi: string | null;
  aliases: string[];
  hint: string | null;
  system: string;
  region: string;
  layer: 'superficial' | 'middle' | 'deep';
  isCore: boolean;
  isLeaf: boolean;
  depth: number;
  parentId: string | null;
  childrenIds: string[];
  elementFiles: string[];
  ownElementFiles: string[];
  pieceCount?: number;
  glbShard?: string;
  source: 'partof' | 'isa';
  description: string;
  descriptionSource: string | null;
  tags?: string[];
}

export interface SystemPayload {
  id: string;
  rootId: string;
  nameVi: string;
  nameEn: string;
  color: string;
  isReferenceBones: boolean;
  overviewVi?: string;
  uniqueElementFiles: string[];
  pieceShardMap?: Record<string, string>;
  items: OrganItem[];
}

export interface SearchIndexEntry {
  id: string;
  vi: string;
  en: string;
  lat: string | null;
  sys: string;
  cnt: number;
  core: boolean;
  alt?: string[];
}

export type TransformTool = 'rotate' | 'pan';

export interface AtlasUrlState {
  systems: string[];
  view: LookPreset | null;
  fma: string | null;
  body: 'male';
}

export interface ViewportCameraHandle {
  zoomBy: (factor: number) => void;
  fitCurrentView: () => void;
  stepTransform: (tool: TransformTool, dx: number, dy: number) => void;
}

export type StudyMode = 'study' | 'practice' | 'test' | 'mcq';
export type McqKind = 'name' | 'function';
export type ScopeMode = 'core' | 'all';
export type QuizStatus = 'correct' | 'wrong';
export type LookPreset = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom' | 'iso';
export type QuizDockMode = 'side' | 'bottom' | 'float';
export type LayerLevel = 0 | 1 | 2; // 0 = Tắt, 1 = Mờ, 2 = Rõ

export interface QuizRunSummary {
  timestamp: string;
  scope: ScopeMode;
  region: string;
  correct: number;
  total: number;
  accuracy: number;
  timeSec: number;
  bestStreak: number;
  missedIds: string[];
}

export interface SystemProgress {
  bestAccuracy: number;
  bestTimeSec: number | null;
  bestStreak: number;
  lastMissedIds: string[];
  runsCount: number;
  history: QuizRunSummary[];
}

export interface ProgressStore {
  version: 1;
  updatedAt: string;
  systems: Record<string, SystemProgress>;
}

export interface FocusRequest {
  nonce: number;
  files?: string[];
  look?: LookPreset;
  reset?: boolean;
}

export type MuscleTagId =
  | 'abdominal_wall'
  | 'diaphragm'
  | 'resp_neck'
  | 'trunk_other'
  | 'upper_limb'
  | 'lower_limb';

export type OrganBundleLayerId =
  | 'parenchyma'
  | 'arterial'
  | 'venous'
  | 'peritoneum'
  | 'nervous';

export interface OrganBundleItemRef {
  sys: string;
  id: string;
}

export interface OrganBundle {
  id: string;
  group: 'digestive' | 'other';
  nameVi: string;
  nameEn: string;
  primarySystem: string;
  primaryFmaId: string;
  requiredSystems: string[];
  totalItems: number;
  layers: Record<OrganBundleLayerId, OrganBundleItemRef[]>;
}

export interface OrganBundlesPayload {
  version: number;
  bundles: OrganBundle[];
}
