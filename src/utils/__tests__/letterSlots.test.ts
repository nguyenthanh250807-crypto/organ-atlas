import { describe, expect, it } from 'vitest';
import {
  buildWordSlots,
  evaluateSlotProgress,
  getDisplayTargetName,
} from '../letterSlots';

describe('letterSlots utilities', () => {
  it('strips parenthetical secondary names and builds exact word/letter counts', () => {
    const display = getDisplayTargetName({
      nameVi: 'Kết tràng lên (Đại tràng lên)',
      nameEn: 'ascending colon',
    });
    expect(display).toBe('Kết tràng lên');

    const { words, totalLetters } = buildWordSlots(display);
    expect(words.map((w) => w.chars.length)).toEqual([3, 5, 3]);
    expect(totalLetters).toBe(11);
    expect(words.map((w) => w.chars[0].targetChar)).toEqual(['K', 't', 'l']);
    expect(words.every((w) => w.chars[0].isWordStart)).toBe(true);
    expect(words[0].chars[1].isWordStart).toBe(false);
  });

  it('advances active cursor to the next word on trailing space (IME typing)', () => {
    const prog = evaluateSlotProgress('kết ', 'Kết tràng lên');
    expect(prog.words[0].chars.map((c) => c.typedChar).join('')).toBe('kết');
    expect(prog.words[1].chars[0].isActive).toBe(true);
    expect(prog.words[1].chars[0].targetChar).toBe('t');
    expect(prog.isAllCorrect).toBe(false);
  });

  it('accepts both diacritic-free and accented Vietnamese input', () => {
    expect(evaluateSlotProgress('da day', 'Dạ dày').isAllCorrect).toBe(true);
    expect(evaluateSlotProgress('Dạ dày', 'Dạ dày').isAllCorrect).toBe(true);
    expect(evaluateSlotProgress('da da', 'Dạ dày').isAllCorrect).toBe(false);
  });

  it('supports continuous space-free typing across multiple words', () => {
    const prog = evaluateSlotProgress('xuongthaiduong', 'Xương thái dương');
    expect(prog.words.map((w) => w.chars.length)).toEqual([5, 4, 5]);
    expect(prog.filledCount).toBe(14);
    expect(prog.isAllCorrect).toBe(true);
  });
});
