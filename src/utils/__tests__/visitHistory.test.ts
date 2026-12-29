import { describe, expect, it } from 'vitest';
import {
  MAX_RECENT_ITEMS,
  applyRecentItem,
  applySessionVisit,
  createEmptyVisitStore,
  formatRelativeVisitTime,
  getLocalDateKey,
} from '../visitHistory';

describe('visitHistory helpers', () => {
  it('increments totalVisits and tracks consecutive day streak', () => {
    const day1 = new Date(2026, 11, 28, 9, 0);
    const day1Later = new Date(2026, 11, 28, 20, 0);
    const day2 = new Date(2026, 11, 29, 8, 30);
    const day5 = new Date(2027, 0, 1, 10, 0);

    let store = createEmptyVisitStore(getLocalDateKey(day1));
    store = applySessionVisit(store, day1);
    expect(store.totalVisits).toBe(1);
    expect(store.streakDays).toBe(1);

    // Same day visit increases count but keeps streak at 1
    store = applySessionVisit(store, day1Later);
    expect(store.totalVisits).toBe(2);
    expect(store.streakDays).toBe(1);

    // Next day increments streak to 2
    store = applySessionVisit(store, day2);
    expect(store.totalVisits).toBe(3);
    expect(store.streakDays).toBe(2);

    // Gap resets streak to 1
    store = applySessionVisit(store, day5);
    expect(store.totalVisits).toBe(4);
    expect(store.streakDays).toBe(1);
  });

  it('deduplicates and caps recent MRU list at MAX_RECENT_ITEMS', () => {
    let store = createEmptyVisitStore('2026-12-29');
    for (let i = 1; i <= MAX_RECENT_ITEMS + 3; i += 1) {
      store = applyRecentItem(
        store,
        { id: `p${i}`, kind: 'plate2d', title: `Ảnh ${i}`, href: `#/atlas-2d/p${i}` },
        new Date(2026, 11, 29, 12, i),
      );
    }

    expect(store.recent).toHaveLength(MAX_RECENT_ITEMS);
    expect(store.recent[0].id).toBe(`p${MAX_RECENT_ITEMS + 3}`);

    // Re-visiting an older item moves it to front without duplicating
    const olderId = store.recent[5].id;
    store = applyRecentItem(
      store,
      { id: olderId, kind: 'plate2d', title: 'Cập nhật tiêu đề', href: `#/atlas-2d/${olderId}` },
      new Date(2026, 11, 29, 13, 0),
    );
    expect(store.recent).toHaveLength(MAX_RECENT_ITEMS);
    expect(store.recent[0].id).toBe(olderId);
    expect(store.recent[0].title).toBe('Cập nhật tiêu đề');
    expect(store.lastHref).toBe(`#/atlas-2d/${olderId}`);
  });

  it('formats relative visit timestamps cleanly in Vietnamese', () => {
    const now = new Date('2026-12-29T12:00:00Z');
    expect(formatRelativeVisitTime('2026-12-29T11:59:30Z', now)).toBe('vừa xong');
    expect(formatRelativeVisitTime('2026-12-29T11:45:00Z', now)).toBe('15 phút trước');
    expect(formatRelativeVisitTime('2026-12-29T09:00:00Z', now)).toBe('3 giờ trước');
    expect(formatRelativeVisitTime('2026-12-28T10:00:00Z', now)).toBe('hôm qua');
  });
});
