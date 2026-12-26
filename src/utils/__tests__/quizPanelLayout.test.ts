import { describe, expect, it } from 'vitest';
import {
  BOTTOM_HEIGHT_MIN,
  DEFAULT_BOTTOM_HEIGHT,
  DEFAULT_SIDE_WIDTH,
  FLOAT_HEADER_H,
  FLOAT_MIN_H,
  FLOAT_MIN_W,
  SIDE_WIDTH_MAX,
  SIDE_WIDTH_MIN,
  clampBottomHeight,
  clampFloatRect,
  clampSideWidth,
} from '../../hooks/useQuizPanelLayout';

describe('quizPanelLayout clamp helpers', () => {
  it('clamps side width within bounds and falls back on non-finite values', () => {
    expect(clampSideWidth(100)).toBe(SIDE_WIDTH_MIN);
    expect(clampSideWidth(900)).toBe(SIDE_WIDTH_MAX);
    expect(clampSideWidth(420.6)).toBe(421);
    expect(clampSideWidth(Number.NaN)).toBe(DEFAULT_SIDE_WIDTH);
  });

  it('clamps bottom height based on viewport height ratio', () => {
    expect(clampBottomHeight(50, 800)).toBe(BOTTOM_HEIGHT_MIN);
    // 65% of 800 = 520
    expect(clampBottomHeight(700, 800)).toBe(520);
    expect(clampBottomHeight(300, 800)).toBe(300);
    expect(clampBottomHeight(Number.POSITIVE_INFINITY, 800)).toBe(DEFAULT_BOTTOM_HEIGHT);
    // Very short viewport still enforces min height
    expect(clampBottomHeight(400, 200)).toBe(BOTTOM_HEIGHT_MIN);
  });

  it('clamps float rect inside container bounds for negative and oversized positions', () => {
    const resNeg = clampFloatRect({ x: -120, y: -50, w: 400, h: 350 }, 900, 600);
    expect(resNeg).toEqual({ x: 0, y: 0, w: 400, h: 350 });

    const resOff = clampFloatRect({ x: 999, y: 999, w: 400, h: 300 }, 900, 600);
    expect(resOff).toEqual({ x: 500, y: 300, w: 400, h: 300 });

    const resBig = clampFloatRect({ x: 20, y: 20, w: 2000, h: 2000 }, 800, 500);
    expect(resBig.w).toBe(784);
    expect(resBig.h).toBe(484);
    expect(resBig.x).toBe(16);
    expect(resBig.y).toBe(16);

    const resSmall = clampFloatRect({ x: 10, y: 10, w: 120, h: 80 }, 800, 500);
    expect(resSmall.w).toBe(FLOAT_MIN_W);
    expect(resSmall.h).toBe(FLOAT_MIN_H);
  });

  it('keeps collapsed floating bar reachable near the bottom edge', () => {
    const res = clampFloatRect({ x: 100, y: 600, w: 420, h: 420 }, 900, 600, true);
    expect(res.y).toBe(600 - (FLOAT_HEADER_H + 8));
    expect(res.h).toBe(420);
  });
});
