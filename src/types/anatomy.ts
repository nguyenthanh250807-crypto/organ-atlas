export interface SystemMeta {
  id: string;
  rootId: string;
  nameVi: string;
  nameEn: string;
  color: string;
  isReferenceBones: boolean;
  priority: number;
  conceptCount: number;
  coreCount: number;
  objCount: number;
  ta2MatchedCount: number;
  viMappedCount: number;
  descVerifiedCount: number;
  sizeMB: number;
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
  source: 'partof' | 'isa';
  description: string;
  descriptionSource: string | null;
}

export interface SystemPayload {
  id: string;
  rootId: string;
  nameVi: string;
  nameEn: string;
  color: string;
  isReferenceBones: boolean;
  uniqueElementFiles: string[];
  items: OrganItem[];
}

export type StudyMode = 'study' | 'practice' | 'test' | 'mcq';
export type McqKind = 'name' | 'function';
export type ScopeMode = 'core' | 'all';
export type QuizStatus = 'correct' | 'wrong';
export type LookPreset = 'front' | 'back' | 'left' | 'right';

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
