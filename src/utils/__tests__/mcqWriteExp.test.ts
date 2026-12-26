import { beforeEach, describe, expect, it } from 'vitest';
import {
  loadMcqWriteExpPref,
  MCQ_WRITE_EXP_STORAGE_KEY,
  saveMcqWriteExpPref,
} from '../mcq';

describe('mcq write-explanation preference', () => {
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

  it('defaults to enabled (true) when unset', () => {
    expect(loadMcqWriteExpPref()).toBe(true);
  });

  it('persists false and true cleanly in localStorage', () => {
    saveMcqWriteExpPref(false);
    expect(window.localStorage.getItem(MCQ_WRITE_EXP_STORAGE_KEY)).toBe('0');
    expect(loadMcqWriteExpPref()).toBe(false);

    saveMcqWriteExpPref(true);
    expect(window.localStorage.getItem(MCQ_WRITE_EXP_STORAGE_KEY)).toBe('1');
    expect(loadMcqWriteExpPref()).toBe(true);
  });
});
