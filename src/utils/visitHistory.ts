export type VisitItemKind = '3d' | 'plate2d' | 'masking' | 'quiz2d' | 'hub';

export interface VisitHistoryItem {
  id: string;
  kind: VisitItemKind;
  title: string;
  subtitle?: string;
  href: string;
  visitedAt: string;
}

export interface VisitHistoryStore {
  version: 1;
  totalVisits: number;
  streakDays: number;
  lastVisitDate: string; // YYYY-MM-DD (local date)
  lastHref: string;
  recent: VisitHistoryItem[];
}

export interface Atlas2DFilterPrefs {
  selectedGroup: string;
  statusFilter: 'all' | 'ready' | 'draft-labels' | 'empty';
  searchScope: 'plates' | 'labels';
}

export const VISIT_HISTORY_KEY = 'organ_atlas_visit_history_v1';
export const VISIT_SESSION_FLAG_KEY = 'organ_atlas_visit_counted_session_v1';
export const ATLAS2D_FILTERS_KEY = 'organ_atlas_2d_filters_v1';
export const MAX_RECENT_ITEMS = 12;

export function getLocalDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getPreviousDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() - 1);
  return getLocalDateKey(dt);
}

export function createEmptyVisitStore(todayKey = getLocalDateKey()): VisitHistoryStore {
  return {
    version: 1,
    totalVisits: 0,
    streakDays: 0,
    lastVisitDate: todayKey,
    lastHref: '#/atlas',
    recent: [],
  };
}

export function loadVisitHistory(): VisitHistoryStore {
  const fallback = createEmptyVisitStore();
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(VISIT_HISTORY_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<VisitHistoryStore>;
    if (!parsed || typeof parsed !== 'object') return fallback;
    return {
      version: 1,
      totalVisits:
        typeof parsed.totalVisits === 'number' && Number.isFinite(parsed.totalVisits) && parsed.totalVisits >= 0
          ? Math.floor(parsed.totalVisits)
          : 0,
      streakDays:
        typeof parsed.streakDays === 'number' && Number.isFinite(parsed.streakDays) && parsed.streakDays >= 0
          ? Math.floor(parsed.streakDays)
          : 0,
      lastVisitDate:
        typeof parsed.lastVisitDate === 'string' && parsed.lastVisitDate
          ? parsed.lastVisitDate
          : fallback.lastVisitDate,
      lastHref:
        typeof parsed.lastHref === 'string' && parsed.lastHref.startsWith('#')
          ? parsed.lastHref
          : '#/atlas',
      recent: Array.isArray(parsed.recent)
        ? parsed.recent.filter(
            (item): item is VisitHistoryItem =>
              Boolean(item) &&
              typeof item.id === 'string' &&
              typeof item.title === 'string' &&
              typeof item.href === 'string',
          )
        : [],
    };
  } catch {
    return fallback;
  }
}

export function saveVisitHistory(store: VisitHistoryStore): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(VISIT_HISTORY_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

/**
 * Pure update helper to record a new browser session visit & update daily streak.
 */
export function applySessionVisit(
  prev: VisitHistoryStore,
  now = new Date(),
): VisitHistoryStore {
  const today = getLocalDateKey(now);
  const yesterday = getPreviousDateKey(today);
  let nextStreak = prev.streakDays;

  if (prev.totalVisits === 0) {
    nextStreak = 1;
  } else if (prev.lastVisitDate === today) {
    nextStreak = Math.max(1, prev.streakDays);
  } else if (prev.lastVisitDate === yesterday) {
    nextStreak = Math.max(1, prev.streakDays) + 1;
  } else {
    nextStreak = 1;
  }

  return {
    ...prev,
    totalVisits: prev.totalVisits + 1,
    streakDays: nextStreak,
    lastVisitDate: today,
  };
}

/**
 * Counts a visit once per browser tab session so F5 reloads do not inflate totalVisits.
 */
export function recordSessionVisitOnce(now = new Date()): VisitHistoryStore {
  const current = loadVisitHistory();
  if (typeof window === 'undefined') return current;
  try {
    if (window.sessionStorage.getItem(VISIT_SESSION_FLAG_KEY) === '1') {
      return current;
    }
    const next = applySessionVisit(current, now);
    saveVisitHistory(next);
    window.sessionStorage.setItem(VISIT_SESSION_FLAG_KEY, '1');
    return next;
  } catch {
    return current;
  }
}

/**
 * Pure update helper that moves an entry to the front of recent history (MRU, deduped).
 */
export function applyRecentItem(
  prev: VisitHistoryStore,
  entry: Omit<VisitHistoryItem, 'visitedAt'>,
  now = new Date(),
): VisitHistoryStore {
  const visitedAt = now.toISOString();
  const nextItem: VisitHistoryItem = { ...entry, visitedAt };
  const deduped = prev.recent.filter((item) => item.id !== entry.id);
  return {
    ...prev,
    lastHref: entry.href,
    recent: [nextItem, ...deduped].slice(0, MAX_RECENT_ITEMS),
  };
}

export function recordRecentVisit(
  entry: Omit<VisitHistoryItem, 'visitedAt'>,
  now = new Date(),
): VisitHistoryStore {
  const prev = loadVisitHistory();
  const next = applyRecentItem(prev, entry, now);
  saveVisitHistory(next);
  return next;
}

export function clearRecentVisits(): VisitHistoryStore {
  const prev = loadVisitHistory();
  const next: VisitHistoryStore = { ...prev, recent: [] };
  saveVisitHistory(next);
  return next;
}

export function formatRelativeVisitTime(iso: string, now = new Date()): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((now.getTime() - ts) / 1000));
  if (diffSec < 60) return 'vừa xong';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} giờ trước`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return 'hôm qua';
  return `${diffDay} ngày trước`;
}

export function loadAtlas2DFilterPrefs(): Partial<Atlas2DFilterPrefs> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(ATLAS2D_FILTERS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<Atlas2DFilterPrefs>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveAtlas2DFilterPrefs(prefs: Atlas2DFilterPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ATLAS2D_FILTERS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage restriction
  }
}
