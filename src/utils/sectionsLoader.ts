import type {
  NormalizedBox,
  NormalizedPoint,
  OrganPlateMatchResult,
  SectionIndex,
  SectionPlate,
  SectionPlateSummary,
} from '../types/sections';

const ABSOLUTE_URL_PATTERN = /^(?:https?:\/\/|blob:|data:)/i;
const BOX_SCALE = 10_000;
const DEFAULT_MIN_BOX_SIZE = 0.0001;
const BOX_BOUND_TOLERANCE = 1.0001;

export interface SectionLabelSearchEntry {
  /** plateId */
  p: string;
  /** labelId */
  id: string;
  /** label text */
  t: string;
  /** 1 if box or pin exists, else 0 */
  ok: 0 | 1;
  /** optional synonyms */
  s?: string[];
  /** optional sourceGroup */
  sg?: string;
  /** optional fmaId */
  f?: string;
}

export interface SectionLabelsIndex {
  version: number;
  generatedAt?: string;
  count: number;
  labels: SectionLabelSearchEntry[];
}

export interface LoadSectionIndexOptions {
  baseUrl?: string;
  includeLocal?: boolean;
  fetcher?: typeof fetch;
}

export interface LoadSectionPlateOptions {
  baseUrl?: string;
  fetcher?: typeof fetch;
}

const plateCache = new Map<string, SectionPlate>();
const inFlightPlatePromises = new Map<string, Promise<SectionPlate>>();
let cachedIndexPromise: Promise<SectionIndex> | null = null;
let cachedIndexKey: string | null = null;
let cachedLabelsIndexPromise: Promise<SectionLabelsIndex> | null = null;
let cachedLabelsIndexKey: string | null = null;

function getDefaultBaseUrl(): string {
  try {
    return import.meta.env.BASE_URL || '/';
  } catch {
    return '/';
  }
}

/**
 * Resolve an asset path safely for Vite deployments (including GitHub Pages subpaths
 * like `/organ-atlas/`). Preserves absolute `https://`, `http://`, `blob:`, and `data:` URLs.
 */
export function resolveAssetUrl(
  path: string,
  baseUrl: string = getDefaultBaseUrl(),
): string {
  const trimmedPath = path.trim();
  if (ABSOLUTE_URL_PATTERN.test(trimmedPath)) {
    return trimmedPath;
  }

  const trimmedBase = baseUrl.trim();
  const rawBase = trimmedBase.length > 0 ? trimmedBase : '/';
  const normBase = `${rawBase.replace(/\/+$/, '')}/`;
  const cleanPath = trimmedPath.replace(/^\/+/, '');
  return `${normBase}${cleanPath}`;
}

export function resolvePlateImageUrl(
  plate: Pick<SectionPlate, 'image'>,
  baseUrl?: string,
): string {
  return resolveAssetUrl(plate.image, baseUrl);
}

export function resolveDeepDiveGlbUrl(
  plate: Pick<SectionPlate, 'deepDiveGlb'>,
  baseUrl?: string,
): string | null {
  if (!plate.deepDiveGlb || plate.deepDiveGlb.trim().length === 0) {
    return null;
  }
  return resolveAssetUrl(plate.deepDiveGlb, baseUrl);
}

export function isLocalEnvironment(): boolean {
  try {
    if (import.meta.env.DEV) {
      return true;
    }
  } catch {
    // Ignore when import.meta.env is unavailable
  }

  if (typeof window !== 'undefined' && window.location?.hostname) {
    const host = window.location.hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  }

  return false;
}

function isSectionIndexPayload(value: unknown): value is SectionIndex {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return typeof candidate.version === 'number' && Array.isArray(candidate.plates);
}

async function fetchOptionalLocalIndex(
  url: string,
  fetcher: typeof fetch,
): Promise<SectionIndex | null> {
  try {
    const response = await fetcher(url);
    if (!response.ok) {
      return null;
    }
    const contentType = response.headers?.get?.('content-type') ?? '';
    if (contentType && contentType.toLowerCase().includes('text/html')) {
      return null;
    }
    const parsed: unknown = await response.json();
    return isSectionIndexPayload(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function mergeSectionIndices(
  publicIndex: SectionIndex,
  localIndex: SectionIndex | null,
): SectionIndex {
  const seenPlateIds = new Set<string>();
  const mergedPlates: SectionPlateSummary[] = [];

  for (const plate of publicIndex.plates) {
    if (!plate.plateId || seenPlateIds.has(plate.plateId)) {
      continue;
    }
    seenPlateIds.add(plate.plateId);
    mergedPlates.push(plate);
  }

  if (localIndex) {
    for (const plate of localIndex.plates) {
      if (!plate.plateId || seenPlateIds.has(plate.plateId)) {
        continue;
      }
      seenPlateIds.add(plate.plateId);
      mergedPlates.push({
        ...plate,
        localOnly: true,
      });
    }
  }

  return {
    version: publicIndex.version,
    plates: mergedPlates,
  };
}

/**
 * Lazy-load `sections/index.json` (and optionally merge `sections/local/index.json` in
 * local/dev environments) with in-flight & result caching.
 */
export function loadSectionIndex(
  options: LoadSectionIndexOptions = {},
): Promise<SectionIndex> {
  const baseUrl = options.baseUrl ?? getDefaultBaseUrl();
  const includeLocal = options.includeLocal ?? isLocalEnvironment();
  const fetcher = options.fetcher ?? globalThis.fetch.bind(globalThis);
  const requestKey = `${baseUrl}::${includeLocal ? 'local' : 'public'}`;

  if (cachedIndexPromise && cachedIndexKey === requestKey) {
    return cachedIndexPromise;
  }

  const indexUrl = resolveAssetUrl('sections/index.json', baseUrl);

  const loadPromise = (async (): Promise<SectionIndex> => {
    const response = options.fetcher
      ? await fetcher(indexUrl)
      : await fetcher(indexUrl, { cache: 'no-cache' });
    if (!response.ok) {
      throw new Error(
        `Failed to load section index from ${indexUrl} (HTTP ${response.status})`,
      );
    }

    const parsed: unknown = await response.json();
    if (!isSectionIndexPayload(parsed)) {
      throw new Error(`Invalid section index schema at ${indexUrl}`);
    }

    if (!includeLocal) {
      return mergeSectionIndices(parsed, null);
    }

    const localUrl = resolveAssetUrl('sections/local/index.json', baseUrl);
    const localIndex = await fetchOptionalLocalIndex(localUrl, fetcher);
    return mergeSectionIndices(parsed, localIndex);
  })().catch((error: unknown) => {
    if (cachedIndexKey === requestKey) {
      cachedIndexPromise = null;
      cachedIndexKey = null;
    }
    throw error;
  });

  cachedIndexPromise = loadPromise;
  cachedIndexKey = requestKey;
  return loadPromise;
}

function getPlateCacheKey(
  plateId: string,
  localOnly: boolean,
  baseUrl: string,
): string {
  return `${baseUrl}::${localOnly ? 'local' : 'public'}::${plateId}`;
}

export function getCachedSectionPlate(
  plateId: string,
  localOnly: boolean = false,
  baseUrl: string = getDefaultBaseUrl(),
): SectionPlate | undefined {
  return plateCache.get(getPlateCacheKey(plateId, localOnly, baseUrl));
}

/**
 * Lazy-load a single `SectionPlate` JSON file with Map caching and concurrent request deduplication.
 */
export function loadSectionPlate(
  summary: Pick<SectionPlateSummary, 'plateId' | 'localOnly'>,
  options: LoadSectionPlateOptions = {},
): Promise<SectionPlate> {
  const baseUrl = options.baseUrl ?? getDefaultBaseUrl();
  const fetcher = options.fetcher ?? globalThis.fetch.bind(globalThis);
  const isLocal = summary.localOnly === true;
  const cacheKey = getPlateCacheKey(summary.plateId, isLocal, baseUrl);

  const cached = plateCache.get(cacheKey);
  if (cached) {
    return Promise.resolve(cached);
  }

  const inFlight = inFlightPlatePromises.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const relativePath = isLocal
    ? `sections/local/plates/${summary.plateId}.json`
    : `sections/plates/${summary.plateId}.json`;
  const plateUrl = resolveAssetUrl(relativePath, baseUrl);

  const promise = (async (): Promise<SectionPlate> => {
    const response = await fetcher(plateUrl);
    if (!response.ok) {
      throw new Error(
        `Failed to load section plate "${summary.plateId}" from ${plateUrl} (HTTP ${response.status})`,
      );
    }

    const data = (await response.json()) as SectionPlate;
    if (
      !data ||
      typeof data !== 'object' ||
      typeof data.plateId !== 'string' ||
      !Array.isArray(data.labels)
    ) {
      throw new Error(`Invalid section plate schema at ${plateUrl}`);
    }

    plateCache.set(cacheKey, data);
    return data;
  })().finally(() => {
    inFlightPlatePromises.delete(cacheKey);
  });

  inFlightPlatePromises.set(cacheKey, promise);
  return promise;
}

/**
 * Clear all in-memory index and plate caches (intended for unit tests or manual reloads).
 */
export function clearSectionsCache(): void {
  cachedIndexPromise = null;
  cachedIndexKey = null;
  cachedLabelsIndexPromise = null;
  cachedLabelsIndexKey = null;
  plateCache.clear();
  inFlightPlatePromises.clear();
}

/**
 * Lazily load the compact global label search index (`sections/labels_index.json`)
 * for instant accent-insensitive anatomical label search across all 2D plates.
 */
export function loadSectionLabelsIndex(
  options: Pick<LoadSectionIndexOptions, 'baseUrl' | 'fetcher'> = {},
): Promise<SectionLabelsIndex> {
  const baseUrl = options.baseUrl ?? getDefaultBaseUrl();
  const fetcher = options.fetcher ?? globalThis.fetch.bind(globalThis);
  const cacheKey = resolveAssetUrl('sections/labels_index.json', baseUrl);

  if (cachedLabelsIndexPromise && cachedLabelsIndexKey === cacheKey) {
    return cachedLabelsIndexPromise;
  }

  cachedLabelsIndexKey = cacheKey;
  cachedLabelsIndexPromise = (async (): Promise<SectionLabelsIndex> => {
    const response = await fetcher(cacheKey, { cache: 'no-cache' });
    if (!response.ok) {
      throw new Error(`Không tải được chỉ mục nhãn 2D (HTTP ${response.status}).`);
    }
    const parsed = (await response.json()) as SectionLabelsIndex;
    if (!parsed || !Array.isArray(parsed.labels)) {
      throw new Error('Dữ liệu labels_index.json không hợp lệ.');
    }
    return parsed;
  })().catch((err) => {
    cachedLabelsIndexPromise = null;
    cachedLabelsIndexKey = null;
    throw err;
  });

  return cachedLabelsIndexPromise;
}

function normalizeFmaId(id: string | null | undefined): string | null {
  if (!id) {
    return null;
  }
  const trimmed = id.trim();
  return trimmed.length > 0 ? trimmed.toUpperCase() : null;
}

function filterPlatesByNormalizedFmaId(
  plates: readonly SectionPlateSummary[],
  normalizedFmaId: string,
): SectionPlateSummary[] {
  return plates.filter((plate) =>
    plate.fmaIds.some((candidate) => normalizeFmaId(candidate) === normalizedFmaId),
  );
}

/**
 * Match plates for an organ FMA ID, falling back to `parentId` when no direct match exists.
 */
export function matchPlatesForOrgan(
  plates: readonly SectionPlateSummary[],
  fmaId: string | null | undefined,
  parentId?: string | null,
): OrganPlateMatchResult {
  const normalizedTarget = normalizeFmaId(fmaId);
  if (normalizedTarget) {
    const directMatches = filterPlatesByNormalizedFmaId(plates, normalizedTarget);
    if (directMatches.length > 0) {
      return {
        plates: directMatches,
        matchedFmaId: normalizedTarget,
        usedFallback: false,
      };
    }
  }

  const normalizedParent = normalizeFmaId(parentId);
  if (normalizedParent && normalizedParent !== normalizedTarget) {
    const parentMatches = filterPlatesByNormalizedFmaId(plates, normalizedParent);
    if (parentMatches.length > 0) {
      return {
        plates: parentMatches,
        matchedFmaId: normalizedParent,
        usedFallback: true,
      };
    }
  }

  return {
    plates: [],
    matchedFmaId: null,
    usedFallback: false,
  };
}

/**
 * Return plates linked to `fmaId`, or fallback to `parentId` if no direct plates exist.
 */
export function findPlatesForOrgan(
  plates: readonly SectionPlateSummary[],
  fmaId: string | null | undefined,
  parentId?: string | null,
): SectionPlateSummary[] {
  return matchPlatesForOrgan(plates, fmaId, parentId).plates;
}

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  if (value < 0) {
    return 0;
  }
  if (value > 1) {
    return 1;
  }
  return value;
}

/**
 * Clamp and round a normalized bounding box to 4 decimal places while strictly preserving
 * `0 <= x <= 1`, `0 <= y <= 1`, `w > 0`, `h > 0`, `x + w <= 1`, and `y + h <= 1`.
 */
export function clampNormalizedBox(
  box: NormalizedBox,
  minSize: number = DEFAULT_MIN_BOX_SIZE,
): NormalizedBox {
  const safeMinUnits = Math.max(
    1,
    Math.min(BOX_SCALE, Math.round(clampUnit(minSize) * BOX_SCALE)),
  );
  const maxOriginUnits = BOX_SCALE - safeMinUnits;

  const x0 = clampUnit(box.x);
  const y0 = clampUnit(box.y);
  const xUnits = Math.min(maxOriginUnits, Math.round(x0 * BOX_SCALE));
  const yUnits = Math.min(maxOriginUnits, Math.round(y0 * BOX_SCALE));

  const maxWUnits = BOX_SCALE - xUnits;
  const maxHUnits = BOX_SCALE - yUnits;

  const rawW = Number.isFinite(box.w) ? Math.max(0, box.w) : 0;
  const rawH = Number.isFinite(box.h) ? Math.max(0, box.h) : 0;

  const wUnits = Math.max(
    safeMinUnits,
    Math.min(maxWUnits, Math.round(rawW * BOX_SCALE)),
  );
  const hUnits = Math.max(
    safeMinUnits,
    Math.min(maxHUnits, Math.round(rawH * BOX_SCALE)),
  );

  return {
    x: xUnits / BOX_SCALE,
    y: yUnits / BOX_SCALE,
    w: wUnits / BOX_SCALE,
    h: hUnits / BOX_SCALE,
  };
}

/**
 * Build a clamped, 4-decimal normalized bounding box from two drag points (in any direction).
 */
export function normalizeBoxFromPoints(
  start: NormalizedPoint,
  end: NormalizedPoint,
  minSize: number = DEFAULT_MIN_BOX_SIZE,
): NormalizedBox {
  const x1 = clampUnit(start.x);
  const y1 = clampUnit(start.y);
  const x2 = clampUnit(end.x);
  const y2 = clampUnit(end.y);

  const left = Math.min(x1, x2);
  const top = Math.min(y1, y2);
  const width = Math.abs(x2 - x1);
  const height = Math.abs(y2 - y1);

  return clampNormalizedBox(
    {
      x: left,
      y: top,
      w: width,
      h: height,
    },
    minSize,
  );
}

/**
 * Runtime type guard for validating a `NormalizedBox` object.
 */
export function isValidNormalizedBox(value: unknown): value is NormalizedBox {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  const { x, y, w, h } = candidate;
  if (
    typeof x !== 'number' ||
    typeof y !== 'number' ||
    typeof w !== 'number' ||
    typeof h !== 'number'
  ) {
    return false;
  }
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(w) ||
    !Number.isFinite(h)
  ) {
    return false;
  }
  return (
    x >= 0 &&
    x <= 1 &&
    y >= 0 &&
    y <= 1 &&
    w > 0 &&
    h > 0 &&
    x + w <= BOX_BOUND_TOLERANCE &&
    y + h <= BOX_BOUND_TOLERANCE
  );
}

/**
 * Clamp and round a normalized point coordinate `[0, 1]` to 4 decimals.
 */
export function clampNormalizedPoint(point: NormalizedPoint): NormalizedPoint {
  const xUnits = Math.round(clampUnit(point.x) * BOX_SCALE);
  const yUnits = Math.round(clampUnit(point.y) * BOX_SCALE);
  return {
    x: xUnits / BOX_SCALE,
    y: yUnits / BOX_SCALE,
  };
}

/**
 * Runtime type guard for validating a `NormalizedPoint` object (`0 <= x, y <= 1`).
 */
export function isValidNormalizedPoint(value: unknown): value is NormalizedPoint {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  const { x, y } = candidate;
  if (typeof x !== 'number' || typeof y !== 'number') {
    return false;
  }
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return false;
  }
  return x >= 0 && x <= 1 && y >= 0 && y <= 1;
}

/**
 * A label is testable in Name It / Occlusion mode once it has either a valid mask box or a valid pin dot.
 */
export function isLabelTestable(label: {
  box: NormalizedBox | null;
  pin?: NormalizedPoint | null;
}): boolean {
  return isValidNormalizedBox(label.box) || isValidNormalizedPoint(label.pin);
}
