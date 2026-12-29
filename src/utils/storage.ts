import type { ProgressStore, QuizRunSummary, SystemProgress } from '../types/anatomy';

export const STORAGE_KEY = 'organ_atlas_progress_v1';
const MAX_HISTORY_PER_SYSTEM = 20;

export function createEmptyStore(): ProgressStore {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    systems: {},
  };
}

function emptySystemProgress(): SystemProgress {
  return {
    bestAccuracy: 0,
    bestTimeSec: null,
    bestStreak: 0,
    lastMissedIds: [],
    runsCount: 0,
    history: [],
  };
}

function isValidSystemProgress(val: unknown): val is SystemProgress {
  if (!val || typeof val !== 'object') return false;
  const obj = val as Record<string, unknown>;
  return (
    typeof obj.bestAccuracy === 'number' &&
    (obj.bestTimeSec === null || typeof obj.bestTimeSec === 'number') &&
    typeof obj.bestStreak === 'number' &&
    Array.isArray(obj.lastMissedIds) &&
    typeof obj.runsCount === 'number' &&
    Array.isArray(obj.history)
  );
}

export function loadProgressStore(): ProgressStore {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyStore();
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return createEmptyStore();
    const obj = parsed as Record<string, unknown>;
    if (obj.version !== 1 || !obj.systems || typeof obj.systems !== 'object') {
      return createEmptyStore();
    }
    const cleanSystems: Record<string, SystemProgress> = {};
    for (const [k, v] of Object.entries(obj.systems as Record<string, unknown>)) {
      if (isValidSystemProgress(v)) {
        cleanSystems[k] = v;
      }
    }
    return {
      version: 1,
      updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
      systems: cleanSystems,
    };
  } catch {
    return createEmptyStore();
  }
}

export function saveProgressStore(store: ProgressStore): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, serializeProgressStore(store));
  } catch {
    // Ignore storage quota or private-browsing access errors
  }
}

export function serializeProgressStore(store: ProgressStore): string {
  return JSON.stringify(store, null, 2);
}

export function recordQuizResult(
  systemId: string,
  run: QuizRunSummary,
  currentStore?: ProgressStore,
): { store: ProgressStore; isNewBest: boolean } {
  const base = currentStore ?? loadProgressStore();
  const prev = base.systems[systemId] ?? emptySystemProgress();

  const beatsAccuracy = run.accuracy > prev.bestAccuracy;
  const tiesFaster =
    run.accuracy === prev.bestAccuracy &&
    prev.bestTimeSec !== null &&
    run.timeSec < prev.bestTimeSec;
  const firstRun = prev.runsCount === 0;
  const isNewBest = firstRun || beatsAccuracy || tiesFaster;

  const nextBestAccuracy = Math.max(prev.bestAccuracy, run.accuracy);
  let nextBestTimeSec = prev.bestTimeSec;
  if (firstRun || beatsAccuracy) {
    nextBestTimeSec = run.timeSec;
  } else if (run.accuracy === prev.bestAccuracy) {
    nextBestTimeSec =
      prev.bestTimeSec === null ? run.timeSec : Math.min(prev.bestTimeSec, run.timeSec);
  }

  const nextSystem: SystemProgress = {
    bestAccuracy: nextBestAccuracy,
    bestTimeSec: nextBestTimeSec,
    bestStreak: Math.max(prev.bestStreak, run.bestStreak),
    lastMissedIds: [...run.missedIds],
    runsCount: prev.runsCount + 1,
    history: [run, ...prev.history].slice(0, MAX_HISTORY_PER_SYSTEM),
  };

  const updated: ProgressStore = {
    version: 1,
    updatedAt: new Date().toISOString(),
    systems: {
      ...base.systems,
      [systemId]: nextSystem,
    },
  };

  saveProgressStore(updated);
  return { store: updated, isNewBest };
}

export function triggerDownloadProgressJson(store: ProgressStore): void {
  const dateStr = new Date().toISOString().slice(0, 10);
  const blob = new Blob([serializeProgressStore(store)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `organ-atlas-progress-${dateStr}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function mergeImportedProgressJson(
  rawJson: string,
  current: ProgressStore,
): ProgressStore {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('File không phải định dạng JSON hợp lệ.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Cấu trúc JSON tiến độ không hợp lệ.');
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.version !== 1 || !obj.systems || typeof obj.systems !== 'object') {
    throw new Error('Schema tiến độ không khớp (cần version: 1 và trường systems).');
  }

  const incomingSystems = obj.systems as Record<string, unknown>;
  const mergedSystems: Record<string, SystemProgress> = { ...current.systems };

  for (const [sysId, rawProg] of Object.entries(incomingSystems)) {
    if (!isValidSystemProgress(rawProg)) {
      throw new Error(`Dữ liệu tiến độ của hệ "${sysId}" không hợp lệ.`);
    }
    const existing = mergedSystems[sysId];
    if (!existing) {
      mergedSystems[sysId] = {
        ...rawProg,
        lastMissedIds: [...rawProg.lastMissedIds],
        history: rawProg.history.slice(0, MAX_HISTORY_PER_SYSTEM),
      };
      continue;
    }

    const bestTimeSec =
      existing.bestTimeSec === null
        ? rawProg.bestTimeSec
        : rawProg.bestTimeSec === null
          ? existing.bestTimeSec
          : Math.min(existing.bestTimeSec, rawProg.bestTimeSec);

    const seenRuns = new Set<string>();
    const combinedHistory: QuizRunSummary[] = [];
    for (const run of [...rawProg.history, ...existing.history]) {
      const key = `${run.timestamp}|${run.scope}|${run.region}|${run.correct}/${run.total}|${run.timeSec}`;
      if (seenRuns.has(key)) continue;
      seenRuns.add(key);
      combinedHistory.push(run);
    }
    combinedHistory.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

    const incomingIsNewer =
      (rawProg.history[0]?.timestamp ?? '') >= (existing.history[0]?.timestamp ?? '');

    mergedSystems[sysId] = {
      bestAccuracy: Math.max(existing.bestAccuracy, rawProg.bestAccuracy),
      bestTimeSec,
      bestStreak: Math.max(existing.bestStreak, rawProg.bestStreak),
      lastMissedIds: incomingIsNewer ? [...rawProg.lastMissedIds] : [...existing.lastMissedIds],
      runsCount: Math.max(existing.runsCount, rawProg.runsCount),
      history: combinedHistory.slice(0, MAX_HISTORY_PER_SYSTEM),
    };
  }

  const merged: ProgressStore = {
    version: 1,
    updatedAt: new Date().toISOString(),
    systems: mergedSystems,
  };
  saveProgressStore(merged);
  return merged;
}
