import type { AtlasUrlState, LookPreset } from '../types/anatomy';

export const VALID_SYSTEM_IDS = new Set<string>([
  'skeletal',
  'muscular',
  'cardiac',
  'arterial',
  'venous',
  'nervous',
  'respiratory',
  'alimentary',
  'urinary',
  'connective',
  'endocrine',
  'genital',
]);

const VALID_LOOKS = new Set<LookPreset>([
  'front',
  'back',
  'left',
  'right',
  'top',
  'bottom',
  'iso',
]);

export function resolveLegacySystemIds(rawId: string): string[] {
  const key = rawId.trim().toLowerCase();
  if (!key) return [];
  if (key === 'muscles_fascia') return ['muscular'];
  if (key === 'digestive') return ['alimentary'];
  if (key === 'reproductive') return ['genital'];
  if (key === 'cardiovascular') return ['cardiac', 'arterial', 'venous'];
  if (VALID_SYSTEM_IDS.has(key)) return [key];
  return [];
}

export function normalizeLookPreset(raw: string | null): LookPreset | null {
  if (!raw) return null;
  const k = raw.trim().toLowerCase();
  if (k === 'oblique') return 'iso';
  return VALID_LOOKS.has(k as LookPreset) ? (k as LookPreset) : null;
}

export function parseAtlasUrlState(params: URLSearchParams): AtlasUrlState {
  const systems: string[] = [];
  const addSys = (id: string) => {
    for (const mapped of resolveLegacySystemIds(id)) {
      if (!systems.includes(mapped)) systems.push(mapped);
    }
  };

  const multiRaw = params.get('systems');
  if (multiRaw) {
    for (const part of multiRaw.split(',')) {
      addSys(part);
    }
  }
  const singleRaw = params.get('system');
  if (singleRaw) {
    addSys(singleRaw);
  }

  const fmaRaw = params.get('fma');
  const fma = fmaRaw && fmaRaw.trim() ? fmaRaw.trim() : null;

  return {
    body: 'male',
    systems,
    view: normalizeLookPreset(params.get('view')),
    fma,
  };
}

export function serializeAtlasUrlHash(state: {
  systems: string[];
  view?: LookPreset | null;
  fma?: string | null;
}): string {
  const params = new URLSearchParams();
  params.set('body', 'male');
  const uniqueSystems = Array.from(new Set(state.systems.filter((s) => VALID_SYSTEM_IDS.has(s))));
  if (uniqueSystems.length > 0) {
    params.set('systems', uniqueSystems.join(','));
  }
  if (state.view) {
    params.set('view', state.view);
  }
  if (state.fma && state.fma.trim()) {
    params.set('fma', state.fma.trim());
  }
  return `#/atlas?${params.toString()}`;
}
