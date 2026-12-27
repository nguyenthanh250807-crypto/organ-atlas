import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { OrganItem } from '../../types/anatomy';
import { resolveClickedOrgan } from '../meshMapping';

const DATA_DIR = path.resolve(process.cwd(), 'public', 'data');

describe('anatomy wrapper cleanup & missing organs regression', () => {
  it('resolveClickedOrgan deprioritizes abstract umbrella wrappers in favor of concrete organs', () => {
    const umbrella: OrganItem = {
      id: 'FMA82478',
      bpId: 'BP0',
      ta2Id: null,
      nameEn: 'lobular organ component',
      nameLatin: null,
      nameVi: 'Thành phần cơ quan tiểu thùy',
      aliases: [],
      hint: null,
      system: 'alimentary',
      region: 'general',
      layer: 'middle',
      isCore: false,
      isLeaf: false,
      depth: 1,
      parentId: null,
      childrenIds: [],
      elementFiles: ['FJ2816.obj'],
      ownElementFiles: ['FJ2816.obj'],
      pieceCount: 1,
      glbShard: '',
      source: 'partof',
      description: '[Không có thông tin trong tài liệu / Chưa đủ dữ liệu xác thực]',
      descriptionSource: null,
    };
    const caudate: OrganItem = {
      ...umbrella,
      id: 'FMA13365',
      nameEn: 'caudate lobe of liver',
      nameVi: 'Thùy đuôi gan',
      isCore: true,
      isLeaf: true,
      elementFiles: ['FJ2816.obj', 'FJ2817.obj'],
      ownElementFiles: ['FJ2816.obj', 'FJ2817.obj'],
      pieceCount: 2,
    };

    const picked = resolveClickedOrgan('FJ2816.obj', [umbrella, caudate]);
    expect(picked?.id).toBe('FMA13365');
  });

  it('alimentary.json contains no leaked endocrine or abstract wrapper FMAs', () => {
    const raw = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'alimentary.json'), 'utf8')) as {
      items: OrganItem[];
    };
    const ids = new Set(raw.items.map((x) => x.id));
    for (const bad of [
      'FMA9668',
      'FMA82478',
      'FMA82494',
      'FMA64989',
      'FMA45732',
      'FMA30320',
      'FMA20593',
    ]) {
      expect(ids.has(bad)).toBe(false);
    }
  });

  it('respiratory.json contains both lungs and all 5 pulmonary lobes', () => {
    const raw = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'respiratory.json'), 'utf8')) as {
      items: OrganItem[];
    };
    const ids = new Set(raw.items.map((x) => x.id));
    for (const expected of [
      'FMA7309',
      'FMA7310',
      'FMA7333',
      'FMA7383',
      'FMA7337',
      'FMA7370',
      'FMA7371',
    ]) {
      expect(ids.has(expected)).toBe(true);
    }
  });

  it('endocrine.json includes thymus lobes and supplemental_organs.json lists all 12 Z-Anatomy parts', () => {
    const endo = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'endocrine.json'), 'utf8')) as {
      items: OrganItem[];
    };
    const endoIds = new Set(endo.items.map((x) => x.id));
    expect(endoIds.has('FMA9607')).toBe(true);
    expect(endoIds.has('FMA71194')).toBe(true);
    expect(endoIds.has('FMA71195')).toBe(true);

    const supp = JSON.parse(
      fs.readFileSync(path.join(DATA_DIR, 'supplemental_organs.json'), 'utf8'),
    ) as { items: Array<{ nodeName: string; system: string }> };
    expect(supp.items.length).toBe(12);
    const names = new Set(supp.items.map((x) => x.nodeName));
    expect(names.has('ZA_PLEURA')).toBe(true);
    expect(names.has('ZA_THYROID')).toBe(true);
    expect(names.has('ZA_PAROTID_L')).toBe(true);
    expect(names.has('ZA_PAROTID_R')).toBe(true);
    expect(names.has('ZA_PALATINE_TONSIL_L')).toBe(true);
    expect(names.has('ZA_PALATINE_TONSIL_R')).toBe(true);
  });
});
