import type { OrganItem } from '../types/anatomy';

export function normalizeAnswer(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[()[\],.;:/\\\-–—_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitParentheticalVariants(label: string): string[] {
  const variants: string[] = [label];
  const insideMatches = label.match(/\(([^)]+)\)/g);
  if (insideMatches) {
    const outside = label.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    if (outside) variants.push(outside);
    for (const m of insideMatches) {
      const inner = m.slice(1, -1).trim();
      if (inner) variants.push(inner);
    }
  }
  return variants;
}

export function getAcceptedAnswers(
  item: Pick<OrganItem, 'nameVi' | 'nameEn' | 'nameLatin' | 'aliases'>,
): string[] {
  const raw: string[] = [item.nameEn, ...item.aliases];
  if (item.nameLatin) raw.push(item.nameLatin);
  if (item.nameVi) {
    raw.push(...splitParentheticalVariants(item.nameVi));
  }

  const normalized = new Set<string>();
  for (const candidate of raw) {
    const n = normalizeAnswer(candidate);
    if (n) normalized.add(n);
  }
  return Array.from(normalized);
}

export function isCorrectAnswer(
  userInput: string,
  item: Pick<OrganItem, 'nameVi' | 'nameEn' | 'nameLatin' | 'aliases'>,
): boolean {
  const target = normalizeAnswer(userInput);
  if (!target) return false;
  return getAcceptedAnswers(item).includes(target);
}
