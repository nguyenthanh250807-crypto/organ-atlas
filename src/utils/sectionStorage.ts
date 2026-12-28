import type {
  SectionLabelAttemptInput,
  SectionLabelProgress,
  SectionPlate,
  SectionPlateMasterySummary,
  SectionPlateProgress,
  SectionProgressStore,
} from '../types/sections';

export const SECTION_PROGRESS_STORAGE_KEY = 'organ-atlas:section-progress:v1';
export const SECTION_PROGRESS_VERSION = 1;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface RecordProgressOptions {
  storage?: StorageLike | null;
  now?: Date;
}

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) {
    return storage;
  }
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function toNonNegativeInt(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.floor(value);
}

function toRatio(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }
  if (value <= 0) {
    return 0;
  }
  if (value >= 1) {
    return 1;
  }
  return Math.round(value * 10_000) / 10_000;
}

function sanitizeLabelProgress(raw: unknown): SectionLabelProgress | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const attempts = toNonNegativeInt(obj.attempts);
  const correct = Math.min(attempts, toNonNegativeInt(obj.correct));
  const mastered = obj.mastered === true;
  const lastReviewedAt =
    typeof obj.lastReviewedAt === 'string' ? obj.lastReviewedAt : '';

  return {
    attempts,
    correct,
    mastered,
    lastReviewedAt,
  };
}

function sanitizePlateProgress(
  plateId: string,
  raw: unknown,
): SectionPlateProgress | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const labels: Record<string, SectionLabelProgress> = {};

  if (obj.labels && typeof obj.labels === 'object') {
    for (const [labelId, rawLabel] of Object.entries(
      obj.labels as Record<string, unknown>,
    )) {
      const sanitized = sanitizeLabelProgress(rawLabel);
      if (sanitized) {
        labels[labelId] = sanitized;
      }
    }
  }

  return {
    plateId: typeof obj.plateId === 'string' && obj.plateId ? obj.plateId : plateId,
    labels,
    completedSessions: toNonNegativeInt(obj.completedSessions),
    bestAccuracy: toRatio(obj.bestAccuracy),
    lastStudiedAt:
      typeof obj.lastStudiedAt === 'string' ? obj.lastStudiedAt : '',
  };
}

export function createEmptySectionProgressStore(): SectionProgressStore {
  return {
    version: SECTION_PROGRESS_VERSION,
    plates: {},
  };
}

export function loadSectionProgress(
  storage?: StorageLike | null,
): SectionProgressStore {
  const target = resolveStorage(storage);
  if (!target) {
    return createEmptySectionProgressStore();
  }

  try {
    const rawText = target.getItem(SECTION_PROGRESS_STORAGE_KEY);
    if (!rawText) {
      return createEmptySectionProgressStore();
    }

    const parsed: unknown = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object') {
      return createEmptySectionProgressStore();
    }

    const obj = parsed as Record<string, unknown>;
    if (obj.version !== SECTION_PROGRESS_VERSION) {
      return createEmptySectionProgressStore();
    }

    const plates: Record<string, SectionPlateProgress> = {};
    if (obj.plates && typeof obj.plates === 'object') {
      for (const [plateId, rawPlate] of Object.entries(
        obj.plates as Record<string, unknown>,
      )) {
        const sanitized = sanitizePlateProgress(plateId, rawPlate);
        if (sanitized) {
          plates[plateId] = sanitized;
        }
      }
    }

    return {
      version: SECTION_PROGRESS_VERSION,
      plates,
    };
  } catch {
    return createEmptySectionProgressStore();
  }
}

export function saveSectionProgress(
  store: SectionProgressStore,
  storage?: StorageLike | null,
): boolean {
  const target = resolveStorage(storage);
  if (!target) {
    return false;
  }

  try {
    const payload: SectionProgressStore = {
      version: SECTION_PROGRESS_VERSION,
      plates: store.plates,
    };
    target.setItem(SECTION_PROGRESS_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function getPlateProgress(
  plateId: string,
  storage?: StorageLike | null,
): SectionPlateProgress | null {
  const store = loadSectionProgress(storage);
  return store.plates[plateId] ?? null;
}

function getOrCreatePlateEntry(
  store: SectionProgressStore,
  plateId: string,
  timestamp: string,
): SectionPlateProgress {
  const existing = store.plates[plateId];
  if (existing) {
    return {
      ...existing,
      labels: { ...existing.labels },
    };
  }
  return {
    plateId,
    labels: {},
    completedSessions: 0,
    bestAccuracy: 0,
    lastStudiedAt: timestamp,
  };
}

function applyLabelAttempt(
  entry: SectionPlateProgress,
  labelId: string,
  isCorrect: boolean,
  timestamp: string,
): void {
  const prev = entry.labels[labelId];
  entry.labels[labelId] = {
    attempts: (prev?.attempts ?? 0) + 1,
    correct: (prev?.correct ?? 0) + (isCorrect ? 1 : 0),
    mastered: isCorrect,
    lastReviewedAt: timestamp,
  };
  entry.lastStudiedAt = timestamp;
}

export function recordSectionLabelAttempt(
  plateId: string,
  labelId: string,
  isCorrect: boolean,
  options: RecordProgressOptions = {},
): SectionPlateProgress {
  const timestamp = (options.now ?? new Date()).toISOString();
  const store = loadSectionProgress(options.storage);
  const plateEntry = getOrCreatePlateEntry(store, plateId, timestamp);

  applyLabelAttempt(plateEntry, labelId, isCorrect, timestamp);
  store.plates[plateId] = plateEntry;
  saveSectionProgress(store, options.storage);

  return plateEntry;
}

export function recordSectionSessionResult(
  plateId: string,
  results: ReadonlyArray<SectionLabelAttemptInput>,
  options: RecordProgressOptions = {},
): SectionPlateProgress {
  const timestamp = (options.now ?? new Date()).toISOString();
  const store = loadSectionProgress(options.storage);
  const plateEntry = getOrCreatePlateEntry(store, plateId, timestamp);

  let correctCount = 0;
  for (const item of results) {
    if (item.isCorrect) {
      correctCount += 1;
    }
    applyLabelAttempt(plateEntry, item.labelId, item.isCorrect, timestamp);
  }

  if (results.length > 0) {
    const accuracy = toRatio(correctCount / results.length);
    plateEntry.completedSessions += 1;
    plateEntry.bestAccuracy = Math.max(plateEntry.bestAccuracy, accuracy);
    plateEntry.lastStudiedAt = timestamp;
  }

  store.plates[plateId] = plateEntry;
  saveSectionProgress(store, options.storage);

  return plateEntry;
}

export function getPlateMasterySummary(
  plate: Pick<SectionPlate, 'plateId' | 'labels'>,
  storage?: StorageLike | null,
): SectionPlateMasterySummary {
  const progress = getPlateProgress(plate.plateId, storage);
  const testable = plate.labels.filter(
    (label) => label.box !== null || (label.pin !== null && label.pin !== undefined),
  );

  let attemptedLabels = 0;
  let masteredLabels = 0;

  if (progress) {
    for (const label of testable) {
      const labelProgress = progress.labels[label.id];
      if (!labelProgress) {
        continue;
      }
      if (labelProgress.attempts > 0) {
        attemptedLabels += 1;
      }
      if (labelProgress.mastered) {
        masteredLabels += 1;
      }
    }
  }

  const masteryRatio =
    testable.length > 0 ? toRatio(masteredLabels / testable.length) : 0;

  return {
    plateId: plate.plateId,
    totalLabels: plate.labels.length,
    testableLabels: testable.length,
    attemptedLabels,
    masteredLabels,
    masteryRatio,
    completedSessions: progress?.completedSessions ?? 0,
    bestAccuracy: progress?.bestAccuracy ?? 0,
  };
}

export function resetPlateProgress(
  plateId: string,
  storage?: StorageLike | null,
): boolean {
  const store = loadSectionProgress(storage);
  if (!(plateId in store.plates)) {
    return true;
  }
  delete store.plates[plateId];
  return saveSectionProgress(store, storage);
}

export function clearAllSectionProgress(storage?: StorageLike | null): boolean {
  const target = resolveStorage(storage);
  if (!target) {
    return false;
  }
  try {
    target.removeItem(SECTION_PROGRESS_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}
