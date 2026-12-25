import type { OrganItem } from '../types/anatomy';

export interface CharSlot {
  targetChar: string;
  baseChar: string;
  isWordStart: boolean;
  typedChar: string | null;
  isActive: boolean;
}

export interface WordSlot {
  word: string;
  chars: CharSlot[];
}

export interface SlotProgress {
  words: WordSlot[];
  totalLetters: number;
  wordCount: number;
  filledCount: number;
  isAllCorrect: boolean;
}

export function stripToBaseChar(ch: string): string {
  const base = ch
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
  return /^[a-z0-9]$/.test(base) ? base : '';
}

function cleanDisplayChars(word: string): string[] {
  const out: string[] = [];
  for (const ch of Array.from(word)) {
    if (stripToBaseChar(ch)) out.push(ch);
  }
  return out;
}

export function getDisplayTargetName(item: Pick<OrganItem, 'nameVi' | 'nameEn'>): string {
  const raw = (item.nameVi && item.nameVi.trim()) || item.nameEn.trim();
  const stripped = raw.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  return stripped || item.nameEn.trim();
}

export function buildWordSlots(targetName: string): { words: WordSlot[]; totalLetters: number } {
  const rawTokens = targetName.trim().split(/[\s\-–—/]+/).filter(Boolean);
  const words: WordSlot[] = [];
  let totalLetters = 0;

  for (const tok of rawTokens) {
    const letters = cleanDisplayChars(tok);
    if (letters.length === 0) continue;
    const chars: CharSlot[] = letters.map((ch, idx) => ({
      targetChar: ch,
      baseChar: stripToBaseChar(ch),
      isWordStart: idx === 0,
      typedChar: null,
      isActive: false,
    }));
    totalLetters += chars.length;
    words.push({ word: letters.join(''), chars });
  }

  return { words, totalLetters };
}

export function evaluateSlotProgress(typedInput: string, targetName: string): SlotProgress {
  const { words, totalLetters } = buildWordSlots(targetName);
  if (words.length === 0) {
    return { words, totalLetters: 0, wordCount: 0, filledCount: 0, isAllCorrect: false };
  }

  const hasLeadingContent = typedInput.trim().length > 0;
  const endsWithSeparator = /[\s\-–—/]+$/.test(typedInput);
  const trimmedStart = typedInput.trimStart();

  let rawTypedWords: string[] = [];
  if (hasLeadingContent) {
    rawTypedWords = trimmedStart.split(/[\s\-–—/]+/).filter(Boolean);
    if (endsWithSeparator) {
      rawTypedWords.push('');
    }
  }

  let activeWordIdx = 0;
  let activeCharIdx = 0;
  let filledCount = 0;

  const singleWordChars = rawTypedWords.length === 1 ? cleanDisplayChars(rawTypedWords[0]) : [];
  const isContinuousMode =
    rawTypedWords.length === 1 &&
    !endsWithSeparator &&
    singleWordChars.length > words[0].chars.length;

  if (isContinuousMode) {
    let cursor = 0;
    let foundActive = false;
    for (let wIdx = 0; wIdx < words.length; wIdx++) {
      const w = words[wIdx];
      for (let cIdx = 0; cIdx < w.chars.length; cIdx++) {
        if (cursor < singleWordChars.length) {
          w.chars[cIdx].typedChar = singleWordChars[cursor];
          filledCount++;
          cursor++;
        } else if (!foundActive) {
          activeWordIdx = wIdx;
          activeCharIdx = cIdx;
          foundActive = true;
        }
      }
    }
    if (!foundActive) {
      activeWordIdx = -1;
      activeCharIdx = -1;
    }
  } else {
    for (let wIdx = 0; wIdx < words.length; wIdx++) {
      const typedTok = rawTypedWords[wIdx];
      if (typedTok === undefined) break;
      const typedChars = cleanDisplayChars(typedTok);
      const w = words[wIdx];
      for (let cIdx = 0; cIdx < w.chars.length && cIdx < typedChars.length; cIdx++) {
        w.chars[cIdx].typedChar = typedChars[cIdx];
        filledCount++;
      }
    }

    if (rawTypedWords.length === 0) {
      activeWordIdx = 0;
      activeCharIdx = 0;
    } else {
      const lastW = Math.min(rawTypedWords.length - 1, words.length - 1);
      const lastTypedLen = cleanDisplayChars(rawTypedWords[lastW] ?? '').length;
      if (lastTypedLen < words[lastW].chars.length) {
        activeWordIdx = lastW;
        activeCharIdx = lastTypedLen;
      } else if (lastW + 1 < words.length) {
        activeWordIdx = lastW + 1;
        activeCharIdx = 0;
      } else {
        activeWordIdx = -1;
        activeCharIdx = -1;
      }
    }
  }

  if (activeWordIdx >= 0 && activeCharIdx >= 0) {
    words[activeWordIdx].chars[activeCharIdx].isActive = true;
  }

  const typedBase = Array.from(typedInput).map(stripToBaseChar).filter(Boolean).join('');
  const targetBase = words.flatMap((w) => w.chars.map((c) => c.baseChar)).join('');
  const isAllCorrect = targetBase.length > 0 && typedBase === targetBase;

  return {
    words,
    totalLetters,
    wordCount: words.length,
    filledCount,
    isAllCorrect,
  };
}
