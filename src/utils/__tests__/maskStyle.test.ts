import { describe, expect, it } from 'vitest';
import {
  getMaskColors,
  isRecognizableLandmarkLabel,
  shouldCoverBox,
} from '../maskStyle';

describe('maskStyle', () => {
  it('detects major recognizable landmarks (aorta, arteries, veins, liver segments, gallbladder, CBD)', () => {
    expect(isRecognizableLandmarkLabel('Động mạch chủ bụng')).toBe(true);
    expect(isRecognizableLandmarkLabel('Tĩnh mạch cửa')).toBe(true);
    expect(isRecognizableLandmarkLabel('Hạ phân thùy IV')).toBe(true);
    expect(isRecognizableLandmarkLabel('Túi mật')).toBe(true);
    expect(isRecognizableLandmarkLabel('Ống mật chủ')).toBe(true);
    expect(isRecognizableLandmarkLabel('Động mạch thân tạng')).toBe(true);
    // Fine sub-branches / tiny details are NOT major orientation landmarks
    expect(isRecognizableLandmarkLabel('Nhánh thực quản')).toBe(false);
    expect(isRecognizableLandmarkLabel('Tế bào thành')).toBe(false);
    expect(isRecognizableLandmarkLabel('Cơ vòng gan tụy')).toBe(false);
  });

  it('respects keep-landmarks, active-only, and all mask scope modes', () => {
    // keep-landmarks: leaves non-active landmarks visible, still covers active landmark & non-landmarks
    expect(shouldCoverBox('keep-landmarks', { isActive: false, isLandmark: true })).toBe(false);
    expect(shouldCoverBox('keep-landmarks', { isActive: true, isLandmark: true })).toBe(true);
    expect(shouldCoverBox('keep-landmarks', { isActive: false, isLandmark: false })).toBe(true);

    // active-only: covers ONLY the active question
    expect(shouldCoverBox('active-only', { isActive: false, isLandmark: false })).toBe(false);
    expect(shouldCoverBox('active-only', { isActive: true, isLandmark: false })).toBe(true);

    // all: covers everything
    expect(shouldCoverBox('all', { isActive: false, isLandmark: true })).toBe(true);
  });

  it('returns soft eye-friendly colors (no harsh black #111827)', () => {
    for (const theme of ['sky', 'paper', 'beige', 'gray'] as const) {
      const c = getMaskColors(theme, { isActive: false, isDarkBackground: false });
      expect(c.fill).not.toBe('#111827');
      expect(c.fill).not.toBe('#000000');
    }
  });
});
