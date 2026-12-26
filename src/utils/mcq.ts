import type { OrganItem } from '../types/anatomy';

export type McqOptionKey = 'A' | 'B' | 'C' | 'D';
const OPTION_KEYS: McqOptionKey[] = ['A', 'B', 'C', 'D'];
export const MCQ_WRITE_EXP_STORAGE_KEY = 'organ_atlas_mcq_write_exp_v1';

export function loadMcqWriteExpPref(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return true;
  try {
    const raw = window.localStorage.getItem(MCQ_WRITE_EXP_STORAGE_KEY);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function saveMcqWriteExpPref(enabled: boolean): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(MCQ_WRITE_EXP_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage quota errors
  }
}

export interface McqOption {
  key: McqOptionKey;
  text: string;
  organId: string;
}

export interface McqQuestion {
  kind: 'name' | 'function';
  targetId: string;
  question: string;
  options: McqOption[];
  correctKey: McqOptionKey;
  explanationTitle: string;
  explanationBody: string;
  explanationSource: string | null;
}

export function getOrganDisplayTitle(item: Pick<OrganItem, 'nameVi' | 'nameEn'>): string {
  return (item.nameVi && item.nameVi.trim()) || item.nameEn.trim();
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function shuffleWithRng<T>(arr: T[], rng: () => number): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function formatExplanationTitle(item: OrganItem, includeId: boolean): string {
  const main = getOrganDisplayTitle(item);
  const latinPart = item.nameLatin ? ` · ${item.nameLatin}` : '';
  const idPart = includeId ? ` · ${item.id}` : '';
  return `${main} (${item.nameEn}${latinPart})${idPart}`;
}

export function maskSelfNameInDescription(description: string, item: Pick<OrganItem, 'nameVi' | 'nameEn'>): string {
  const phrases = new Set<string>();
  if (item.nameVi) {
    const full = item.nameVi.trim();
    if (full.length >= 3) phrases.add(full);
    const outside = full.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    if (outside.length >= 3) phrases.add(outside);
    const insideMatches = full.match(/\(([^)]+)\)/g);
    if (insideMatches) {
      for (const m of insideMatches) {
        const inner = m.slice(1, -1).trim();
        if (inner.length >= 3) phrases.add(inner);
      }
    }
  }
  if (item.nameEn && item.nameEn.trim().length >= 3) {
    phrases.add(item.nameEn.trim());
  }

  const ordered = Array.from(phrases).sort((a, b) => b.length - a.length);
  let masked = description;
  for (const phrase of ordered) {
    const re = new RegExp(escapeRegExp(phrase), 'gi');
    masked = masked.replace(re, '[...]');
  }
  return masked;
}

function normalizeChoiceKey(s: string): string {
  return s.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
}

export function buildNameMcq(
  target: OrganItem,
  systemItems: OrganItem[],
  rng: () => number = Math.random,
): McqQuestion | null {
  const targetTitle = getOrganDisplayTitle(target);
  const targetKey = normalizeChoiceKey(targetTitle);

  const tier1 = systemItems.filter(
    (it) => it.id !== target.id && it.isCore === target.isCore && it.region === target.region,
  );
  const tier2 = systemItems.filter(
    (it) => it.id !== target.id && it.isCore === target.isCore && it.region !== target.region,
  );
  const tier3 = systemItems.filter((it) => it.id !== target.id && it.isCore !== target.isCore);

  const chosen: OrganItem[] = [];
  const usedTitles = new Set<string>([targetKey]);

  for (const tier of [tier1, tier2, tier3]) {
    if (chosen.length >= 3) break;
    for (const cand of shuffleWithRng(tier, rng)) {
      const titleKey = normalizeChoiceKey(getOrganDisplayTitle(cand));
      if (usedTitles.has(titleKey)) continue;
      usedTitles.add(titleKey);
      chosen.push(cand);
      if (chosen.length >= 3) break;
    }
  }

  if (chosen.length === 0) return null;

  const optionItems = shuffleWithRng([target, ...chosen], rng);
  const options: McqOption[] = optionItems.map((it, idx) => ({
    key: OPTION_KEYS[idx],
    text: getOrganDisplayTitle(it),
    organId: it.id,
  }));
  const correctOption = options.find((o) => o.organId === target.id)!;

  return {
    kind: 'name',
    targetId: target.id,
    question: 'Cơ quan đang tô đỏ trên mô hình 3D là bộ phận nào?',
    options,
    correctKey: correctOption.key,
    explanationTitle: formatExplanationTitle(target, true),
    explanationBody: target.description,
    explanationSource: target.descriptionSource,
  };
}

export function buildFunctionMcq(
  target: OrganItem,
  systemItems: OrganItem[],
  rng: () => number = Math.random,
): McqQuestion | null {
  if (!target.descriptionSource || !target.description.trim()) {
    return null;
  }

  const tier1 = systemItems.filter(
    (it) =>
      it.id !== target.id &&
      it.descriptionSource !== null &&
      it.description !== target.description &&
      it.isCore &&
      it.region === target.region,
  );
  const tier2 = systemItems.filter(
    (it) =>
      it.id !== target.id &&
      it.descriptionSource !== null &&
      it.description !== target.description &&
      it.isCore &&
      it.region !== target.region,
  );
  const tier3 = systemItems.filter(
    (it) =>
      it.id !== target.id &&
      it.descriptionSource !== null &&
      it.description !== target.description &&
      !it.isCore,
  );

  const chosen: OrganItem[] = [];
  const usedDescs = new Set<string>([target.description.trim()]);

  for (const tier of [tier1, tier2, tier3]) {
    if (chosen.length >= 3) break;
    for (const cand of shuffleWithRng(tier, rng)) {
      const descKey = cand.description.trim();
      if (!descKey || usedDescs.has(descKey)) continue;
      usedDescs.add(descKey);
      chosen.push(cand);
      if (chosen.length >= 3) break;
    }
  }

  if (chosen.length < 3) return null;

  const optionItems = shuffleWithRng([target, ...chosen], rng);
  const options: McqOption[] = optionItems.map((it, idx) => ({
    key: OPTION_KEYS[idx],
    text: maskSelfNameInDescription(it.description, it),
    organId: it.id,
  }));
  const correctOption = options.find((o) => o.organId === target.id)!;

  return {
    kind: 'function',
    targetId: target.id,
    question: `Chức năng / đặc điểm giải phẫu nào sau đây đúng với "${getOrganDisplayTitle(target)}"?`,
    options,
    correctKey: correctOption.key,
    explanationTitle: formatExplanationTitle(target, false),
    explanationBody: target.description,
    explanationSource: target.descriptionSource,
  };
}
