export type SectionCategory =
  | 'anatomy'
  | 'histology'
  | 'embryology'
  | 'radiology'
  | 'clinical'
  | (string & {});

export type SectionStudyMode = 'study' | 'occlusion' | 'editor';

export interface NormalizedPoint {
  /** Normalized X coordinate in [0, 1] */
  x: number;
  /** Normalized Y coordinate in [0, 1] */
  y: number;
}

export interface NormalizedBox {
  /** Normalized left coordinate in [0, 1] */
  x: number;
  /** Normalized top coordinate in [0, 1] */
  y: number;
  /** Normalized width in (0, 1], with x + w <= 1 */
  w: number;
  /** Normalized height in (0, 1], with y + h <= 1 */
  h: number;
}

export interface SectionLabel {
  id: string;
  text: string;
  box: NormalizedBox | null;
  source?: string;
  note?: string;
  fmaId?: string | null;
  synonyms?: string[];
}

export interface SectionPlateSummary {
  plateId: string;
  title: string;
  fmaIds: string[];
  system?: string;
  category: SectionCategory;
  localOnly: boolean;
  license?: string;
  hasDeepDiveGlb?: boolean;
}

export interface SectionIndex {
  version: number;
  plates: SectionPlateSummary[];
}

export interface SectionPlate {
  plateId: string;
  title: string;
  image: string;
  width: number;
  height: number;
  fmaIds: string[];
  system?: string;
  category: SectionCategory;
  localOnly: boolean;
  license?: string;
  attribution?: string;
  sourceFile?: string;
  sourcePage?: number;
  deepDiveGlb?: string | null;
  labels: SectionLabel[];
}

export interface OrganPlateMatchResult {
  plates: SectionPlateSummary[];
  matchedFmaId: string | null;
  usedFallback: boolean;
}

export interface SectionLabelProgress {
  attempts: number;
  correct: number;
  mastered: boolean;
  lastReviewedAt: string;
}

export interface SectionPlateProgress {
  plateId: string;
  labels: Record<string, SectionLabelProgress>;
  completedSessions: number;
  /** Best accuracy ratio in [0, 1] */
  bestAccuracy: number;
  lastStudiedAt: string;
}

export interface SectionProgressStore {
  version: number;
  plates: Record<string, SectionPlateProgress>;
}

export interface SectionLabelAttemptInput {
  labelId: string;
  isCorrect: boolean;
}

export interface SectionPlateMasterySummary {
  plateId: string;
  totalLabels: number;
  testableLabels: number;
  attemptedLabels: number;
  masteredLabels: number;
  /** Mastered / testable ratio in [0, 1] */
  masteryRatio: number;
  completedSessions: number;
  bestAccuracy: number;
}
