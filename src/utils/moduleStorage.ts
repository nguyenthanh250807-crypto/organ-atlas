import type { ProgressStore } from '../types/anatomy';
import type { ExamAttempt, HubProgressStore } from '../types/moduleHub';
import {
  STORAGE_KEY as ATLAS_STORAGE_KEY,
  createEmptyStore,
  loadProgressStore,
  mergeImportedProgressJson,
  saveProgressStore,
} from './storage';

export const HUB_STORAGE_KEY = 'organ_atlas_hub_v1';
const MAX_ATTEMPTS = 50;

export function createEmptyHubStore(): HubProgressStore {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    studiedLessonIds: [],
    wrongQuestionIds: [],
    attempts: [],
    fontScale: 1,
    customPdfUrls: {},
  };
}

function clampFontScale(val: unknown): number {
  if (typeof val !== 'number' || Number.isNaN(val)) return 1;
  return Math.min(1.25, Math.max(0.9, Math.round(val * 20) / 20));
}

function isValidAttempt(v: unknown): v is ExamAttempt {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.id === 'string' &&
    typeof o.timestamp === 'string' &&
    typeof o.correct === 'number' &&
    typeof o.total === 'number' &&
    typeof o.score10 === 'number' &&
    typeof o.grade === 'string' &&
    typeof o.timeSec === 'number' &&
    Array.isArray(o.lessonIds) &&
    Array.isArray(o.missedQuestionIds)
  );
}

export function loadHubStore(): HubProgressStore {
  try {
    const raw = window.localStorage.getItem(HUB_STORAGE_KEY);
    if (!raw) return createEmptyHubStore();
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return createEmptyHubStore();
    const o = parsed as Record<string, unknown>;
    if (o.version !== 1) return createEmptyHubStore();
    const customUrls: Record<string, string> = {};
    if (o.customPdfUrls && typeof o.customPdfUrls === 'object') {
      for (const [k, v] of Object.entries(o.customPdfUrls as Record<string, unknown>)) {
        if (typeof v === 'string' && v.trim()) customUrls[k] = v.trim();
      }
    }
    return {
      version: 1,
      updatedAt: typeof o.updatedAt === 'string' ? o.updatedAt : new Date().toISOString(),
      studiedLessonIds: Array.isArray(o.studiedLessonIds)
        ? Array.from(new Set(o.studiedLessonIds.filter((x): x is string => typeof x === 'string')))
        : [],
      wrongQuestionIds: Array.isArray(o.wrongQuestionIds)
        ? Array.from(new Set(o.wrongQuestionIds.filter((x): x is string => typeof x === 'string')))
        : [],
      attempts: Array.isArray(o.attempts) ? o.attempts.filter(isValidAttempt).slice(0, MAX_ATTEMPTS) : [],
      fontScale: clampFontScale(o.fontScale),
      customPdfUrls: customUrls,
    };
  } catch {
    return createEmptyHubStore();
  }
}

export function saveHubStore(store: HubProgressStore): HubProgressStore {
  const next: HubProgressStore = {
    ...store,
    updatedAt: new Date().toISOString(),
    attempts: store.attempts.slice(0, MAX_ATTEMPTS),
  };
  try {
    window.localStorage.setItem(HUB_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors safely
  }
  return next;
}

export function toggleStudiedLesson(store: HubProgressStore, lessonId: string): HubProgressStore {
  const exists = store.studiedLessonIds.includes(lessonId);
  const studiedLessonIds = exists
    ? store.studiedLessonIds.filter((id) => id !== lessonId)
    : [...store.studiedLessonIds, lessonId];
  return saveHubStore({ ...store, studiedLessonIds });
}

export function updateWrongPool(
  store: HubProgressStore,
  questionId: string,
  isCorrect: boolean,
  removeWhenCorrect: boolean,
): HubProgressStore {
  const set = new Set(store.wrongQuestionIds);
  if (!isCorrect) {
    set.add(questionId);
  } else if (removeWhenCorrect) {
    set.delete(questionId);
  }
  return saveHubStore({ ...store, wrongQuestionIds: Array.from(set) });
}

export function appendExamAttempt(store: HubProgressStore, attempt: ExamAttempt): HubProgressStore {
  const wrongSet = new Set(store.wrongQuestionIds);
  for (const qid of attempt.missedQuestionIds) wrongSet.add(qid);
  return saveHubStore({
    ...store,
    wrongQuestionIds: Array.from(wrongSet),
    attempts: [attempt, ...store.attempts].slice(0, MAX_ATTEMPTS),
  });
}

export function setCustomPdfUrl(
  store: HubProgressStore,
  lessonId: string,
  url: string,
): HubProgressStore {
  const nextUrls = { ...store.customPdfUrls };
  if (url.trim()) {
    nextUrls[lessonId] = url.trim();
  } else {
    delete nextUrls[lessonId];
  }
  return saveHubStore({ ...store, customPdfUrls: nextUrls });
}

export function setHubFontScale(store: HubProgressStore, nextScale: number): HubProgressStore {
  return saveHubStore({ ...store, fontScale: clampFontScale(nextScale) });
}

export interface CombinedBackupPayload {
  schema: 'organ_atlas_combined_v1';
  exportedAt: string;
  atlas: ProgressStore;
  hub: HubProgressStore;
}

export function triggerDownloadCombinedBackup(
  atlasOverride?: ProgressStore,
  hubOverride?: HubProgressStore,
): void {
  const payload: CombinedBackupPayload = {
    schema: 'organ_atlas_combined_v1',
    exportedAt: new Date().toISOString(),
    atlas: atlasOverride ?? loadProgressStore(),
    hub: hubOverride ?? loadHubStore(),
  };
  const dateStr = new Date().toISOString().slice(0, 10);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `organ-atlas-full-backup-${dateStr}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function importCombinedBackupJson(
  rawJson: string,
  currentAtlas?: ProgressStore,
  currentHub?: HubProgressStore,
): { atlas: ProgressStore; hub: HubProgressStore } {
  const baseAtlas = currentAtlas ?? loadProgressStore();
  const baseHub = currentHub ?? loadHubStore();

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('File không phải định dạng JSON hợp lệ.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Cấu trúc JSON sao lưu không hợp lệ.');
  }

  const obj = parsed as Record<string, unknown>;

  // Backward compatibility with legacy 3D-only backup
  if (obj.schema !== 'organ_atlas_combined_v1' && obj.version === 1 && obj.systems) {
    const mergedAtlas = mergeImportedProgressJson(rawJson, baseAtlas);
    return { atlas: mergedAtlas, hub: baseHub };
  }

  if (obj.schema !== 'organ_atlas_combined_v1') {
    throw new Error('Schema JSON không khớp (cần organ_atlas_combined_v1 hoặc backup 3D v1).');
  }

  let nextAtlas = baseAtlas;
  if (obj.atlas && typeof obj.atlas === 'object') {
    try {
      nextAtlas = mergeImportedProgressJson(JSON.stringify(obj.atlas), baseAtlas);
    } catch {
      nextAtlas = baseAtlas ?? createEmptyStore();
      saveProgressStore(nextAtlas);
    }
  } else {
    try {
      window.localStorage.setItem(ATLAS_STORAGE_KEY, JSON.stringify(baseAtlas));
    } catch {
      // Ignore storage quota or private-browsing access errors
    }
  }

  let nextHub = baseHub;
  if (obj.hub && typeof obj.hub === 'object') {
    const inc = obj.hub as Record<string, unknown>;
    const studied = new Set<string>(baseHub.studiedLessonIds);
    if (Array.isArray(inc.studiedLessonIds)) {
      for (const id of inc.studiedLessonIds) if (typeof id === 'string') studied.add(id);
    }
    const wrong = new Set<string>(baseHub.wrongQuestionIds);
    if (Array.isArray(inc.wrongQuestionIds)) {
      for (const id of inc.wrongQuestionIds) if (typeof id === 'string') wrong.add(id);
    }
    const seenAttempts = new Set<string>();
    const combinedAttempts: ExamAttempt[] = [];
    const incomingAttempts = Array.isArray(inc.attempts) ? inc.attempts.filter(isValidAttempt) : [];
    for (const att of [...incomingAttempts, ...baseHub.attempts]) {
      const k = `${att.id}|${att.timestamp}|${att.correct}/${att.total}`;
      if (seenAttempts.has(k)) continue;
      seenAttempts.add(k);
      combinedAttempts.push(att);
    }
    combinedAttempts.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

    const urls = { ...baseHub.customPdfUrls };
    if (inc.customPdfUrls && typeof inc.customPdfUrls === 'object') {
      for (const [k, v] of Object.entries(inc.customPdfUrls as Record<string, unknown>)) {
        if (typeof v === 'string' && v.trim()) urls[k] = v.trim();
      }
    }

    nextHub = saveHubStore({
      version: 1,
      updatedAt: new Date().toISOString(),
      studiedLessonIds: Array.from(studied),
      wrongQuestionIds: Array.from(wrong),
      attempts: combinedAttempts.slice(0, MAX_ATTEMPTS),
      fontScale: clampFontScale(inc.fontScale ?? baseHub.fontScale),
      customPdfUrls: urls,
    });
  }

  return { atlas: nextAtlas, hub: nextHub };
}
