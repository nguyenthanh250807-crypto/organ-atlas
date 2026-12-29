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
  lastHref: string;
  recent: VisitHistoryItem[];
}

export interface Atlas2DFilterPrefs {
  selectedGroup: string;
  statusFilter: 'all' | 'ready' | 'draft-labels' | 'empty';
  searchScope: 'plates' | 'labels';
}

export const VISIT_HISTORY_KEY = 'organ_atlas_visit_history_v1';
export const ATLAS2D_FILTERS_KEY = 'organ_atlas_2d_filters_v1';
export const MAX_RECENT_ITEMS = 12;

export function createEmptyVisitStore(): VisitHistoryStore {
  return {
    version: 1,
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
