import type { OrganItem } from '../types/anatomy';

/**
 * Assigns each FJxxxx.obj file to the most specific concept inside `poolItems`
 * (smallest elementFiles.length, tie-breaking by highest depth then id).
 * Falls back to the concept's full elementFiles if every file was claimed.
 */
export function buildEffectiveFilesMap(poolItems: OrganItem[]): Map<string, string[]> {
  const sorted = [...poolItems].sort((a, b) => {
    if (a.elementFiles.length !== b.elementFiles.length) {
      return a.elementFiles.length - b.elementFiles.length;
    }
    if (a.depth !== b.depth) return b.depth - a.depth;
    return a.id.localeCompare(b.id);
  });

  const claimed = new Set<string>();
  const result = new Map<string, string[]>();

  for (const item of sorted) {
    const unclaimed = item.elementFiles.filter((fn) => !claimed.has(fn));
    if (unclaimed.length > 0) {
      result.set(item.id, unclaimed);
      for (const fn of unclaimed) claimed.add(fn);
    } else {
      result.set(item.id, [...item.elementFiles]);
    }
  }

  return result;
}

/**
 * Resolves a clicked/hovered OBJ filename to the most specific matching organ.
 * Smallest elementFiles.length wins (e.g., caudate lobe [1] beats left lobe [25]).
 */
export function resolveClickedOrgan(
  fileName: string,
  candidateItems: OrganItem[],
): OrganItem | null {
  const matches = candidateItems.filter((item) => item.elementFiles.includes(fileName));
  if (matches.length === 0) return null;

  matches.sort((a, b) => {
    if (a.elementFiles.length !== b.elementFiles.length) {
      return a.elementFiles.length - b.elementFiles.length;
    }
    if (a.isCore !== b.isCore) return a.isCore ? -1 : 1;
    if (a.depth !== b.depth) return b.depth - a.depth;
    return a.id.localeCompare(b.id);
  });

  return matches[0];
}
