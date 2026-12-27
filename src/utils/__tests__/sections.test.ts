import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  SectionIndex,
  SectionPlate,
  SectionPlateSummary,
} from '../../types/sections';
import {
  clampNormalizedBox,
  clearSectionsCache,
  findPlatesForOrgan,
  getCachedSectionPlate,
  isValidNormalizedBox,
  loadSectionIndex,
  loadSectionPlate,
  matchPlatesForOrgan,
  normalizeBoxFromPoints,
  resolveAssetUrl,
  resolveDeepDiveGlbUrl,
  resolvePlateImageUrl,
} from '../sectionsLoader';
import {
  SECTION_PROGRESS_STORAGE_KEY,
  SECTION_PROGRESS_VERSION,
  clearAllSectionProgress,
  getPlateMasterySummary,
  getPlateProgress,
  loadSectionProgress,
  recordSectionLabelAttempt,
  recordSectionSessionResult,
  resetPlateProgress,
  saveSectionProgress,
  type StorageLike,
} from '../sectionStorage';

function createMemoryStorage(): StorageLike {
  const data = new Map<string, string>();
  return {
    getItem(key: string): string | null {
      return data.has(key) ? (data.get(key) ?? null) : null;
    },
    setItem(key: string, value: string): void {
      data.set(key, String(value));
    },
    removeItem(key: string): void {
      data.delete(key);
    },
  };
}

function createMockResponse(
  body: unknown,
  options: { status?: number; contentType?: string } = {},
): Response {
  const status = options.status ?? 200;
  const contentType = options.contentType ?? 'application/json';
  const ok = status >= 200 && status < 300;
  const headers = new Headers({ 'content-type': contentType });

  return {
    ok,
    status,
    headers,
    json: async () => {
      if (typeof body === 'string') {
        return JSON.parse(body) as unknown;
      }
      return body;
    },
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  } as unknown as Response;
}

const SAMPLE_SUMMARIES: SectionPlateSummary[] = [
  {
    plateId: 'th71_gi_wall',
    title: 'Cấu tạo thành ống tiêu hóa (Hình 1)',
    fmaIds: ['FMA7148', 'FMA7206', 'FMA7207'],
    system: 'alimentary',
    category: 'anatomy',
    localOnly: false,
    license: 'user-provided',
    hasDeepDiveGlb: false,
  },
  {
    plateId: 'tn72_renal_fascia',
    title: 'Mạc thận và ổ thận',
    fmaIds: ['FMA7203'],
    system: 'urinary',
    category: 'anatomy',
    localOnly: false,
    license: 'user-provided',
    hasDeepDiveGlb: false,
  },
];

const SAMPLE_PLATE: SectionPlate = {
  plateId: 'th71_gi_wall',
  title: 'Cấu tạo thành ống tiêu hóa (Hình 1)',
  image: 'sections/images/th71_gi_wall.png',
  width: 388,
  height: 339,
  fmaIds: ['FMA7148', 'FMA7206', 'FMA7207'],
  category: 'anatomy',
  localOnly: false,
  license: 'user-provided',
  attribution: '7.1. HỆ TIÊU HOÁ_1.pdf (TBUMP - Module 2 - GP), tr. 2',
  sourceFile: '7.1. HỆ TIÊU HOÁ_1.pdf',
  sourcePage: 2,
  deepDiveGlb: 'models/deep_dive/gi_wall.glb',
  labels: [
    {
      id: 'th71_gi_wall_l1',
      text: '1. Lớp thanh mạc',
      box: { x: 0.1, y: 0.2, w: 0.25, h: 0.1 },
      source: '7.1. HỆ TIÊU HOÁ_1.pdf · tr. 2',
    },
    {
      id: 'th71_gi_wall_l2',
      text: '2. Lớp cơ',
      box: { x: 0.4, y: 0.3, w: 0.2, h: 0.1 },
    },
    {
      id: 'th71_gi_wall_l3',
      text: '3. Nhãn draft chưa có box',
      box: null,
    },
  ],
};

describe('resolveAssetUrl & plate URL helpers', () => {
  it('returns absolute https, http, blob, and data URLs unchanged', () => {
    expect(resolveAssetUrl('https://cdn.example.com/a.png', '/organ-atlas/')).toBe(
      'https://cdn.example.com/a.png',
    );
    expect(resolveAssetUrl('http://localhost:5173/a.png', '/organ-atlas/')).toBe(
      'http://localhost:5173/a.png',
    );
    expect(resolveAssetUrl('blob:https://example.com/1234', '/organ-atlas/')).toBe(
      'blob:https://example.com/1234',
    );
    expect(resolveAssetUrl('data:image/png;base64,AAAA', '/organ-atlas/')).toBe(
      'data:image/png;base64,AAAA',
    );
  });

  it('normalizes root baseUrl and strips leading slashes without double slashes', () => {
    expect(resolveAssetUrl('sections/index.json', '/')).toBe('/sections/index.json');
    expect(resolveAssetUrl('/sections/index.json', '/')).toBe('/sections/index.json');
    expect(resolveAssetUrl('///sections/images/a.png', '')).toBe(
      '/sections/images/a.png',
    );
  });

  it('normalizes GitHub Pages subpath baseUrl with or without trailing slash', () => {
    expect(resolveAssetUrl('sections/index.json', '/organ-atlas/')).toBe(
      '/organ-atlas/sections/index.json',
    );
    expect(resolveAssetUrl('/sections/index.json', '/organ-atlas')).toBe(
      '/organ-atlas/sections/index.json',
    );
    expect(resolveAssetUrl('///sections/plates/a.json', '/organ-atlas///')).toBe(
      '/organ-atlas/sections/plates/a.json',
    );
  });

  it('resolves plate image and optional deepDiveGlb URLs', () => {
    expect(resolvePlateImageUrl(SAMPLE_PLATE, '/organ-atlas/')).toBe(
      '/organ-atlas/sections/images/th71_gi_wall.png',
    );
    expect(resolveDeepDiveGlbUrl(SAMPLE_PLATE, '/organ-atlas/')).toBe(
      '/organ-atlas/models/deep_dive/gi_wall.glb',
    );
    expect(resolveDeepDiveGlbUrl({ deepDiveGlb: null }, '/organ-atlas/')).toBeNull();
    expect(resolveDeepDiveGlbUrl({ deepDiveGlb: '   ' }, '/organ-atlas/')).toBeNull();
  });
});

describe('NormalizedBox helpers', () => {
  it('rounds valid boxes to 4 decimal places without changing bounds', () => {
    const result = clampNormalizedBox({
      x: 0.123456,
      y: 0.23454,
      w: 0.34567,
      h: 0.45671,
    });

    expect(result).toEqual({
      x: 0.1235,
      y: 0.2345,
      w: 0.3457,
      h: 0.4567,
    });
    expect(result.x + result.w).toBeLessThanOrEqual(1);
    expect(result.y + result.h).toBeLessThanOrEqual(1);
  });

  it('clamps out-of-range boxes and guarantees positive w/h within [0, 1]', () => {
    const overflow = clampNormalizedBox({ x: 0.85, y: 0.9, w: 0.5, h: 0.4 });
    expect(overflow).toEqual({ x: 0.85, y: 0.9, w: 0.15, h: 0.1 });
    expect(overflow.x + overflow.w).toBeLessThanOrEqual(1);
    expect(overflow.y + overflow.h).toBeLessThanOrEqual(1);

    const negativeAndZero = clampNormalizedBox({ x: -0.2, y: -1, w: 0, h: -0.5 });
    expect(negativeAndZero).toEqual({ x: 0, y: 0, w: 0.0001, h: 0.0001 });

    const corner = clampNormalizedBox({ x: 1.5, y: 1.2, w: 0, h: 0 });
    expect(corner).toEqual({ x: 0.9999, y: 0.9999, w: 0.0001, h: 0.0001 });
    expect(corner.x + corner.w).toBeLessThanOrEqual(1);
    expect(corner.y + corner.h).toBeLessThanOrEqual(1);

    const nonFinite = clampNormalizedBox({
      x: Number.NaN,
      y: Number.POSITIVE_INFINITY,
      w: Number.NaN,
      h: Number.NEGATIVE_INFINITY,
    });
    expect(nonFinite).toEqual({ x: 0, y: 0, w: 0.0001, h: 0.0001 });
  });

  it('normalizes boxes dragged in any direction via normalizeBoxFromPoints', () => {
    const forward = normalizeBoxFromPoints(
      { x: 0.1, y: 0.2 },
      { x: 0.5, y: 0.6 },
    );
    expect(forward).toEqual({ x: 0.1, y: 0.2, w: 0.4, h: 0.4 });

    const reversed = normalizeBoxFromPoints(
      { x: 0.81234, y: 0.72345 },
      { x: 0.21234, y: 0.22345 },
    );
    expect(reversed).toEqual({ x: 0.2123, y: 0.2235, w: 0.6, h: 0.5 });

    const outOfBounds = normalizeBoxFromPoints(
      { x: -0.3, y: 1.4 },
      { x: 0.25, y: 0.75 },
    );
    expect(outOfBounds).toEqual({ x: 0, y: 0.75, w: 0.25, h: 0.25 });

    const degenerate = normalizeBoxFromPoints({ x: 1, y: 1 }, { x: 1, y: 1 });
    expect(degenerate).toEqual({ x: 0.9999, y: 0.9999, w: 0.0001, h: 0.0001 });
  });

  it('validates normalized boxes accurately with isValidNormalizedBox', () => {
    expect(isValidNormalizedBox({ x: 0, y: 0, w: 1, h: 1 })).toBe(true);
    expect(isValidNormalizedBox({ x: 0.2, y: 0.3, w: 0.80005, h: 0.5 })).toBe(true);
    expect(isValidNormalizedBox(null)).toBe(false);
    expect(isValidNormalizedBox({ x: -0.01, y: 0, w: 0.5, h: 0.5 })).toBe(false);
    expect(isValidNormalizedBox({ x: 0, y: 0, w: 0, h: 0.5 })).toBe(false);
    expect(isValidNormalizedBox({ x: 0.5, y: 0, w: 0.6, h: 0.5 })).toBe(false);
    expect(isValidNormalizedBox({ x: 0.1, y: 0.1, w: Number.NaN, h: 0.2 })).toBe(false);
  });
});

describe('findPlatesForOrgan & matchPlatesForOrgan', () => {
  it('matches directly by fmaId (case-insensitive & trimmed) without using fallback', () => {
    const match = matchPlatesForOrgan(SAMPLE_SUMMARIES, ' fma7148 ', 'FMA7203');
    expect(match.usedFallback).toBe(false);
    expect(match.matchedFmaId).toBe('FMA7148');
    expect(match.plates.map((p) => p.plateId)).toEqual(['th71_gi_wall']);
  });

  it('falls back to parentId when fmaId has no direct plates', () => {
    const match = matchPlatesForOrgan(SAMPLE_SUMMARIES, 'FMA99999', 'FMA7203');
    expect(match.usedFallback).toBe(true);
    expect(match.matchedFmaId).toBe('FMA7203');
    expect(match.plates.map((p) => p.plateId)).toEqual(['tn72_renal_fascia']);

    const list = findPlatesForOrgan(SAMPLE_SUMMARIES, 'FMA99999', 'FMA7203');
    expect(list.map((p) => p.plateId)).toEqual(['tn72_renal_fascia']);
  });

  it('returns empty list when neither fmaId nor parentId matches', () => {
    expect(findPlatesForOrgan(SAMPLE_SUMMARIES, 'FMA00001', 'FMA00002')).toEqual([]);
    expect(findPlatesForOrgan(SAMPLE_SUMMARIES, null, null)).toEqual([]);
  });
});

describe('loadSectionIndex & loadSectionPlate caching', () => {
  beforeEach(() => {
    clearSectionsCache();
  });

  afterEach(() => {
    clearSectionsCache();
    vi.unstubAllGlobals();
  });

  it('fetches sections/index.json once and caches subsequent calls', async () => {
    const publicIndex: SectionIndex = {
      version: 1,
      plates: SAMPLE_SUMMARIES,
    };

    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      createMockResponse(publicIndex),
    );

    const first = await loadSectionIndex({
      baseUrl: '/organ-atlas/',
      includeLocal: false,
      fetcher: mockFetch,
    });
    const second = await loadSectionIndex({
      baseUrl: '/organ-atlas/',
      includeLocal: false,
      fetcher: mockFetch,
    });

    expect(first).toEqual(publicIndex);
    expect(second).toBe(first);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith('/organ-atlas/sections/index.json');
  });

  it('merges sections/local/index.json without duplicating plateId when includeLocal is true', async () => {
    const publicIndex: SectionIndex = {
      version: 1,
      plates: [SAMPLE_SUMMARIES[0]],
    };
    const localIndex: SectionIndex = {
      version: 1,
      plates: [
        { ...SAMPLE_SUMMARIES[0], title: 'Duplicate should be ignored' },
        {
          plateId: 'local_netter_01',
          title: 'Local Netter Plate',
          fmaIds: ['FMA7148'],
          category: 'anatomy',
          localOnly: false, // loader forces true for local-only additions
        },
      ],
    };

    const mockFetch = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/sections/index.json') {
        return createMockResponse(publicIndex);
      }
      if (url === '/sections/local/index.json') {
        return createMockResponse(localIndex);
      }
      return createMockResponse({}, { status: 404 });
    });

    const merged = await loadSectionIndex({
      baseUrl: '/',
      includeLocal: true,
      fetcher: mockFetch,
    });

    expect(merged.plates).toHaveLength(2);
    expect(merged.plates[0].plateId).toBe('th71_gi_wall');
    expect(merged.plates[0].title).toBe(SAMPLE_SUMMARIES[0].title);
    expect(merged.plates[1].plateId).toBe('local_netter_01');
    expect(merged.plates[1].localOnly).toBe(true);
  });

  it('silently ignores 404 or SPA HTML fallback for sections/local/index.json', async () => {
    const publicIndex: SectionIndex = {
      version: 1,
      plates: [SAMPLE_SUMMARIES[0]],
    };

    const mock404Fetch = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      if (String(input).endsWith('local/index.json')) {
        return createMockResponse('Not Found', {
          status: 404,
          contentType: 'text/plain',
        });
      }
      return createMockResponse(publicIndex);
    });

    const res1 = await loadSectionIndex({
      baseUrl: '/',
      includeLocal: true,
      fetcher: mock404Fetch,
    });
    expect(res1.plates).toHaveLength(1);

    clearSectionsCache();

    const mockHtmlFetch = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      if (String(input).endsWith('local/index.json')) {
        return createMockResponse('<!doctype html><html></html>', {
          status: 200,
          contentType: 'text/html; charset=utf-8',
        });
      }
      return createMockResponse(publicIndex);
    });

    const res2 = await loadSectionIndex({
      baseUrl: '/',
      includeLocal: true,
      fetcher: mockHtmlFetch,
    });
    expect(res2.plates).toHaveLength(1);
  });

  it('loads public vs local plate paths, caches Map entries, and deduplicates concurrent requests', async () => {
    const localPlate: SectionPlate = {
      ...SAMPLE_PLATE,
      plateId: 'local_01',
      localOnly: true,
      image: 'sections/local/images/local_01.png',
    };

    const mockFetch = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/organ-atlas/sections/plates/th71_gi_wall.json') {
        return createMockResponse(SAMPLE_PLATE);
      }
      if (url === '/organ-atlas/sections/local/plates/local_01.json') {
        return createMockResponse(localPlate);
      }
      return createMockResponse({}, { status: 404 });
    });

    // Concurrent calls for the same public plate share a single network request
    const [p1, p2] = await Promise.all([
      loadSectionPlate(
        { plateId: 'th71_gi_wall', localOnly: false },
        { baseUrl: '/organ-atlas/', fetcher: mockFetch },
      ),
      loadSectionPlate(
        { plateId: 'th71_gi_wall', localOnly: false },
        { baseUrl: '/organ-atlas/', fetcher: mockFetch },
      ),
    ]);

    expect(p1).toEqual(SAMPLE_PLATE);
    expect(p2).toBe(p1);
    expect(getCachedSectionPlate('th71_gi_wall', false, '/organ-atlas/')).toEqual(
      SAMPLE_PLATE,
    );

    // Local plate resolves to sections/local/plates/<plateId>.json
    const pLocal = await loadSectionPlate(
      { plateId: 'local_01', localOnly: true },
      { baseUrl: '/organ-atlas/', fetcher: mockFetch },
    );
    expect(pLocal.plateId).toBe('local_01');
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockFetch).toHaveBeenNthCalledWith(
      1,
      '/organ-atlas/sections/plates/th71_gi_wall.json',
    );
    expect(mockFetch).toHaveBeenNthCalledWith(
      2,
      '/organ-atlas/sections/local/plates/local_01.json',
    );

    // clearSectionsCache resets cached plates
    clearSectionsCache();
    expect(
      getCachedSectionPlate('th71_gi_wall', false, '/organ-atlas/'),
    ).toBeUndefined();
  });

  it('does not cache failed index fetches and allows retry', async () => {
    const publicIndex: SectionIndex = { version: 1, plates: SAMPLE_SUMMARIES };
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(createMockResponse({}, { status: 500 }))
      .mockResolvedValueOnce(createMockResponse(publicIndex, { status: 200 }));

    await expect(
      loadSectionIndex({ baseUrl: '/', includeLocal: false, fetcher: mockFetch }),
    ).rejects.toThrow(/HTTP 500/);

    const retryResult = await loadSectionIndex({
      baseUrl: '/',
      includeLocal: false,
      fetcher: mockFetch,
    });
    expect(retryResult.plates).toHaveLength(2);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });
});

describe('sectionStorage (Image Occlusion progress)', () => {
  let memoryStorage: StorageLike;

  beforeEach(() => {
    memoryStorage = createMemoryStorage();
  });

  it('returns an empty v1 store when storage is empty or corrupted', () => {
    expect(loadSectionProgress(memoryStorage)).toEqual({
      version: SECTION_PROGRESS_VERSION,
      plates: {},
    });

    memoryStorage.setItem(SECTION_PROGRESS_STORAGE_KEY, '{invalid json');
    expect(loadSectionProgress(memoryStorage)).toEqual({
      version: SECTION_PROGRESS_VERSION,
      plates: {},
    });

    memoryStorage.setItem(
      SECTION_PROGRESS_STORAGE_KEY,
      JSON.stringify({ version: 999, plates: {} }),
    );
    expect(loadSectionProgress(memoryStorage)).toEqual({
      version: SECTION_PROGRESS_VERSION,
      plates: {},
    });
  });

  it('records individual label attempts and updates mastery state', () => {
    const t1 = new Date('2026-01-01T10:00:00.000Z');
    const t2 = new Date('2026-01-01T10:05:00.000Z');

    recordSectionLabelAttempt('th71_gi_wall', 'th71_gi_wall_l1', true, {
      storage: memoryStorage,
      now: t1,
    });

    const afterCorrect = getPlateProgress('th71_gi_wall', memoryStorage);
    expect(afterCorrect?.labels.th71_gi_wall_l1).toEqual({
      attempts: 1,
      correct: 1,
      mastered: true,
      lastReviewedAt: t1.toISOString(),
    });

    recordSectionLabelAttempt('th71_gi_wall', 'th71_gi_wall_l1', false, {
      storage: memoryStorage,
      now: t2,
    });

    const afterMiss = getPlateProgress('th71_gi_wall', memoryStorage);
    expect(afterMiss?.labels.th71_gi_wall_l1).toEqual({
      attempts: 2,
      correct: 1,
      mastered: false,
      lastReviewedAt: t2.toISOString(),
    });
  });

  it('records full quiz sessions, tracks bestAccuracy, and computes mastery over testable labels only', () => {
    const t1 = new Date('2026-01-02T08:00:00.000Z');
    const t2 = new Date('2026-01-02T09:00:00.000Z');

    // Session 1: 1/2 correct (0.5)
    recordSectionSessionResult(
      'th71_gi_wall',
      [
        { labelId: 'th71_gi_wall_l1', isCorrect: true },
        { labelId: 'th71_gi_wall_l2', isCorrect: false },
      ],
      { storage: memoryStorage, now: t1 },
    );

    const summary1 = getPlateMasterySummary(SAMPLE_PLATE, memoryStorage);
    expect(summary1).toEqual({
      plateId: 'th71_gi_wall',
      totalLabels: 3,
      testableLabels: 2, // l3 has box: null
      attemptedLabels: 2,
      masteredLabels: 1,
      masteryRatio: 0.5,
      completedSessions: 1,
      bestAccuracy: 0.5,
    });

    // Session 2: 2/2 correct (1.0)
    recordSectionSessionResult(
      'th71_gi_wall',
      [
        { labelId: 'th71_gi_wall_l1', isCorrect: true },
        { labelId: 'th71_gi_wall_l2', isCorrect: true },
      ],
      { storage: memoryStorage, now: t2 },
    );

    const summary2 = getPlateMasterySummary(SAMPLE_PLATE, memoryStorage);
    expect(summary2.masteredLabels).toBe(2);
    expect(summary2.masteryRatio).toBe(1);
    expect(summary2.completedSessions).toBe(2);
    expect(summary2.bestAccuracy).toBe(1);

    // Session 3: 0/2 correct -> bestAccuracy remains 1
    recordSectionSessionResult(
      'th71_gi_wall',
      [
        { labelId: 'th71_gi_wall_l1', isCorrect: false },
        { labelId: 'th71_gi_wall_l2', isCorrect: false },
      ],
      { storage: memoryStorage, now: t2 },
    );
    expect(getPlateProgress('th71_gi_wall', memoryStorage)?.bestAccuracy).toBe(1);
  });

  it('resets a single plate or clears all progress cleanly', () => {
    recordSectionLabelAttempt('th71_gi_wall', 'l1', true, { storage: memoryStorage });
    recordSectionLabelAttempt('tn72_renal_fascia', 'l1', true, {
      storage: memoryStorage,
    });

    expect(resetPlateProgress('th71_gi_wall', memoryStorage)).toBe(true);
    expect(getPlateProgress('th71_gi_wall', memoryStorage)).toBeNull();
    expect(getPlateProgress('tn72_renal_fascia', memoryStorage)).not.toBeNull();

    expect(clearAllSectionProgress(memoryStorage)).toBe(true);
    expect(getPlateProgress('tn72_renal_fascia', memoryStorage)).toBeNull();
  });

  it('fails gracefully when storage throws QuotaExceededError or SecurityError', () => {
    const throwingStorage: StorageLike = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };

    expect(loadSectionProgress(throwingStorage)).toEqual({
      version: SECTION_PROGRESS_VERSION,
      plates: {},
    });
    expect(
      saveSectionProgress(
        { version: SECTION_PROGRESS_VERSION, plates: {} },
        throwingStorage,
      ),
    ).toBe(false);
    expect(clearAllSectionProgress(throwingStorage)).toBe(false);
    expect(() =>
      recordSectionLabelAttempt('th71_gi_wall', 'l1', true, {
        storage: throwingStorage,
      }),
    ).not.toThrow();
  });

  it('works with global localStorage fallback when storage argument is omitted', () => {
    const fallbackStub = createMemoryStorage();
    const hasUsableLocalStorage = (() => {
      try {
        return (
          typeof globalThis.localStorage !== 'undefined' &&
          typeof globalThis.localStorage.setItem === 'function'
        );
      } catch {
        return false;
      }
    })();

    if (!hasUsableLocalStorage) {
      vi.stubGlobal('localStorage', fallbackStub);
    }

    try {
      clearAllSectionProgress();
      recordSectionLabelAttempt('th71_gi_wall', 'th71_gi_wall_l1', true);
      expect(getPlateProgress('th71_gi_wall')?.labels.th71_gi_wall_l1.mastered).toBe(
        true,
      );
      clearAllSectionProgress();
      expect(getPlateProgress('th71_gi_wall')).toBeNull();
    } finally {
      if (!hasUsableLocalStorage) {
        vi.unstubAllGlobals();
      }
    }
  });
});
