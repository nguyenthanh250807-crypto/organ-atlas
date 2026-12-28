import { beforeEach, describe, expect, it } from 'vitest';
import { loadNameItSetupPref, saveNameItSetupPref } from '../nameItSetupPref';

describe('nameItSetupPref', () => {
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

  it('defaults to true when not yet set', () => {
    expect(loadNameItSetupPref()).toBe(true);
  });

  it('persists false and true accurately', () => {
    saveNameItSetupPref(false);
    expect(loadNameItSetupPref()).toBe(false);

    saveNameItSetupPref(true);
    expect(loadNameItSetupPref()).toBe(true);
  });
});
