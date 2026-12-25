import { beforeEach, describe, expect, it } from 'vitest';
import {
  STORAGE_KEY,
  createEmptyStore,
  loadProgressStore,
  mergeImportedProgressJson,
  recordQuizResult,
  serializeProgressStore,
} from '../storage';
import { buildEffectiveFilesMap, resolveClickedOrgan } from '../meshMapping';
import type { OrganItem } from '../../types/anatomy';

function makeItem(partial: Partial<OrganItem> & { id: string; elementFiles: string[] }): OrganItem {
  return {
    bpId: 'BP0',
    ta2Id: null,
    nameEn: partial.id,
    nameLatin: null,
    nameVi: null,
    aliases: [],
    hint: null,
    system: 'alimentary',
    region: 'general',
    layer: 'middle',
    isCore: true,
    isLeaf: true,
    depth: 2,
    parentId: null,
    childrenIds: [],
    ownElementFiles: partial.elementFiles,
    source: 'partof',
    description: '[Chưa có mô tả tiếng Việt — xem tên chuẩn EN/Latin]',
    descriptionSource: null,
    ...partial,
  };
}

describe('storage utilities', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    const memoryStorage: Storage = {
      get length() {
        return store.size;
      },
      clear: () => store.clear(),
      getItem: (key: string) => store.get(key) ?? null,
      key: (index: number) => Array.from(store.keys())[index] ?? null,
      removeItem: (key: string) => {
        store.delete(key);
      },
      setItem: (key: string, value: string) => {
        store.set(key, String(value));
      },
    };
    Object.defineProperty(window, 'localStorage', {
      value: memoryStorage,
      configurable: true,
      writable: true,
    });
  });

  it('records quiz results, detects new best, and persists to localStorage', () => {
    const r1 = recordQuizResult('alimentary', {
      timestamp: '2026-12-26T00:00:00.000Z',
      scope: 'core',
      region: 'all',
      correct: 10,
      total: 20,
      accuracy: 50,
      timeSec: 120,
      bestStreak: 4,
      missedIds: ['FMA7148'],
    });
    expect(r1.isNewBest).toBe(true);
    expect(r1.store.systems.alimentary.bestAccuracy).toBe(50);

    const r2 = recordQuizResult('alimentary', {
      timestamp: '2026-12-26T00:05:00.000Z',
      scope: 'core',
      region: 'all',
      correct: 10,
      total: 20,
      accuracy: 50,
      timeSec: 90,
      bestStreak: 6,
      missedIds: ['FMA7202'],
    });
    expect(r2.isNewBest).toBe(true);
    expect(r2.store.systems.alimentary.bestTimeSec).toBe(90);
    expect(r2.store.systems.alimentary.bestStreak).toBe(6);

    const r3 = recordQuizResult('alimentary', {
      timestamp: '2026-12-26T00:10:00.000Z',
      scope: 'core',
      region: 'all',
      correct: 8,
      total: 20,
      accuracy: 40,
      timeSec: 60,
      bestStreak: 3,
      missedIds: [],
    });
    expect(r3.isNewBest).toBe(false);
    expect(r3.store.systems.alimentary.bestAccuracy).toBe(50);
    expect(r3.store.systems.alimentary.runsCount).toBe(3);

    expect(window.localStorage.getItem(STORAGE_KEY)).toBeTruthy();
    expect(loadProgressStore().systems.alimentary.bestStreak).toBe(6);
  });

  it('merges imported JSON safely and rejects invalid JSON/schema', () => {
    const local = recordQuizResult(
      'alimentary',
      {
        timestamp: '2026-12-26T00:00:00.000Z',
        scope: 'core',
        region: 'all',
        correct: 15,
        total: 20,
        accuracy: 75,
        timeSec: 100,
        bestStreak: 5,
        missedIds: ['A'],
      },
      createEmptyStore(),
    ).store;

    const incoming = {
      version: 1,
      updatedAt: '2026-12-26T01:00:00.000Z',
      systems: {
        alimentary: {
          bestAccuracy: 90,
          bestTimeSec: 80,
          bestStreak: 12,
          lastMissedIds: ['B'],
          runsCount: 4,
          history: [
            {
              timestamp: '2026-12-26T01:00:00.000Z',
              scope: 'core',
              region: 'all',
              correct: 18,
              total: 20,
              accuracy: 90,
              timeSec: 80,
              bestStreak: 12,
              missedIds: ['B'],
            },
          ],
        },
        urinary: {
          bestAccuracy: 100,
          bestTimeSec: 25,
          bestStreak: 6,
          lastMissedIds: [],
          runsCount: 1,
          history: [],
        },
      },
    };

    const merged = mergeImportedProgressJson(JSON.stringify(incoming), local);
    expect(merged.systems.alimentary.bestAccuracy).toBe(90);
    expect(merged.systems.alimentary.bestTimeSec).toBe(80);
    expect(merged.systems.alimentary.bestStreak).toBe(12);
    expect(merged.systems.alimentary.history.length).toBe(2);
    expect(merged.systems.urinary.bestAccuracy).toBe(100);

    expect(() => mergeImportedProgressJson('{bad json', merged)).toThrow();
    expect(() => mergeImportedProgressJson(JSON.stringify({ version: 2, systems: {} }), merged)).toThrow();
    expect(serializeProgressStore(merged)).toContain('"urinary"');
  });
});

describe('meshMapping utilities', () => {
  it('resolves overlapping meshes to the most specific organ', () => {
    const leftLobe = makeItem({
      id: 'FMA13363',
      nameEn: 'left lobe of liver',
      elementFiles: Array.from({ length: 25 }, (_, i) => (i === 0 ? 'FJ2816.obj' : `FJ_L${i}.obj`)),
      depth: 3,
    });
    const caudateLobe = makeItem({
      id: 'FMA13365',
      nameEn: 'caudate lobe of liver',
      elementFiles: ['FJ2816.obj'],
      depth: 4,
    });

    const clicked = resolveClickedOrgan('FJ2816.obj', [leftLobe, caudateLobe]);
    expect(clicked?.id).toBe('FMA13365');

    const map = buildEffectiveFilesMap([leftLobe, caudateLobe]);
    expect(map.get('FMA13365')).toEqual(['FJ2816.obj']);
    expect(map.get('FMA13363')).not.toContain('FJ2816.obj');
    expect(map.get('FMA13363')?.length).toBe(24);
  });
});
