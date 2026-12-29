// File: src/utils/__tests__/sectionGroups.test.ts
import { describe, expect, it } from 'vitest';
import type { SectionAtlasGroup, SectionPlateSummary } from '../../types/sections';
import {
  SECTION_ATLAS_GROUPS,
  SECTION_ATLAS_GROUP_MAP,
  getAtlasGroupMeta,
  resolvePlateAtlasGroup,
} from '../sectionGroups';
import {
  clampNormalizedPoint,
  isLabelTestable,
  isValidNormalizedPoint,
} from '../sectionsLoader';

function makePlateInput(
  plateId: string,
  overrides: Partial<Pick<SectionPlateSummary, 'category' | 'system' | 'atlasGroup'>> = {}
): Pick<SectionPlateSummary, 'plateId' | 'category' | 'system' | 'atlasGroup'> {
  return {
    plateId,
    category: (overrides.category ?? 'anatomy') as SectionPlateSummary['category'],
    system: overrides.system,
    atlasGroup: overrides.atlasGroup,
  };
}

describe('SECTION_ATLAS_GROUPS & metadata', () => {
  const EXPECTED_GROUP_IDS: SectionAtlasGroup[] = [
    'gi_organs',
    'glands_hepatobiliary',
    'vascular',
    'oral_pharynx_peritoneum',
    'histology',
    'embryology',
    'radiology',
    'other_systems',
    'lab_models',
  ];

  it('contains all 9 unique atlas groups ordered sequentially from 1 to 9', () => {
    expect(SECTION_ATLAS_GROUPS).toHaveLength(9);

    const ids = SECTION_ATLAS_GROUPS.map((group) => group.id);
    expect(new Set(ids).size).toBe(9);
    expect(ids).toEqual(expect.arrayContaining(EXPECTED_GROUP_IDS));

    const orders = SECTION_ATLAS_GROUPS.map((group) => group.order);
    expect(orders).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('keeps SECTION_ATLAS_GROUP_MAP and getAtlasGroupMeta consistent for every group', () => {
    for (const group of SECTION_ATLAS_GROUPS) {
      expect(SECTION_ATLAS_GROUP_MAP[group.id]).toEqual(group);
      expect(getAtlasGroupMeta(group.id)).toEqual(group);
      expect(group.label.trim().length).toBeGreaterThan(0);
      expect(group.shortLabel.trim().length).toBeGreaterThan(0);
      expect(group.accent.trim().length).toBeGreaterThan(0);
    }
  });
});

describe('resolvePlateAtlasGroup', () => {
  it('classifies representative vascular plates into vascular', () => {
    const vascularIds = [
      'gp_celiac_sma_ima_arteries',
      'nqq2_stomach_arteries',
      'nqq2_duodenum_pancreas_arteries',
      'nqq1_thyroid_arteries',
    ];

    for (const plateId of vascularIds) {
      expect(resolvePlateAtlasGroup(makePlateInput(plateId))).toBe('vascular');
    }
  });

  it('classifies glands, liver, biliary, and spleen plates into glands_hepatobiliary', () => {
    const glandAndHepatobiliaryIds = [
      'gp_submandibular_gland',
      'nqq2_liver_segments',
      'nqq2_biliary_extrahepatic',
      'tvm2_spleen_visceral',
    ];

    for (const plateId of glandAndHepatobiliaryIds) {
      expect(resolvePlateAtlasGroup(makePlateInput(plateId))).toBe('glands_hepatobiliary');
    }
  });

  it('classifies mh1_* and mh2_* plates into histology', () => {
    expect(
      resolvePlateAtlasGroup(
        makePlateInput('mh1_esophagus_mucosa', {
          category: 'histology' as SectionPlateSummary['category'],
        })
      )
    ).toBe('histology');

    expect(
      resolvePlateAtlasGroup(
        makePlateInput('mh2_liver_lobule', {
          category: 'histology' as SectionPlateSummary['category'],
        })
      )
    ).toBe('histology');
  });

  it('classifies pt_* plates into embryology', () => {
    expect(
      resolvePlateAtlasGroup(
        makePlateInput('pt_foregut_rotation', {
          category: 'embryology' as SectionPlateSummary['category'],
        })
      )
    ).toBe('embryology');

    expect(
      resolvePlateAtlasGroup(
        makePlateInput('pt_midgut_loop', {
          category: 'embryology' as SectionPlateSummary['category'],
        })
      )
    ).toBe('embryology');
  });

  it('classifies cdha_* plates into radiology', () => {
    expect(
      resolvePlateAtlasGroup(
        makePlateInput('cdha_abdomen_ct_axial', {
          category: 'radiology' as SectionPlateSummary['category'],
        })
      )
    ).toBe('radiology');

    expect(
      resolvePlateAtlasGroup(
        makePlateInput('cdha_barium_stomach', {
          category: 'radiology' as SectionPlateSummary['category'],
        })
      )
    ).toBe('radiology');
  });

  it('respects an explicitly provided valid atlasGroup field', () => {
    expect(
      resolvePlateAtlasGroup(
        makePlateInput('custom_plate_01', { atlasGroup: 'oral_pharynx_peritoneum' })
      )
    ).toBe('oral_pharynx_peritoneum');

    expect(
      resolvePlateAtlasGroup(
        makePlateInput('custom_plate_02', { atlasGroup: 'gi_organs' })
      )
    ).toBe('gi_organs');
  });

  it('classifies lab_m* plates into lab_models', () => {
    expect(resolvePlateAtlasGroup(makePlateInput('lab_m01_head_salivary'))).toBe('lab_models');
    expect(resolvePlateAtlasGroup(makePlateInput('lab_m11_duodenum_pancreas'))).toBe('lab_models');
  });
});

describe('NormalizedPoint & isLabelTestable helpers', () => {
  it('validates normalized points with isValidNormalizedPoint', () => {
    expect(isValidNormalizedPoint({ x: 0, y: 0 })).toBe(true);
    expect(isValidNormalizedPoint({ x: 0.42, y: 0.78 })).toBe(true);
    expect(isValidNormalizedPoint({ x: 1, y: 1 })).toBe(true);

    expect(isValidNormalizedPoint(null)).toBe(false);
    expect(isValidNormalizedPoint(undefined)).toBe(false);
    expect(isValidNormalizedPoint({})).toBe(false);
    expect(isValidNormalizedPoint({ x: -0.01, y: 0.5 })).toBe(false);
    expect(isValidNormalizedPoint({ x: 0.5, y: 1.05 })).toBe(false);
    expect(isValidNormalizedPoint({ x: Number.NaN, y: 0.5 })).toBe(false);
    expect(isValidNormalizedPoint({ x: Number.POSITIVE_INFINITY, y: 0.5 })).toBe(false);
    expect(isValidNormalizedPoint({ x: '0.5', y: 0.5 })).toBe(false);
  });

  it('clamps normalized points into [0, 1] with clampNormalizedPoint', () => {
    expect(clampNormalizedPoint({ x: 0.25, y: 0.75 })).toEqual({ x: 0.25, y: 0.75 });
    expect(clampNormalizedPoint({ x: -0.5, y: 1.4 })).toEqual({ x: 0, y: 1 });
    expect(clampNormalizedPoint({ x: 2.2, y: -1.1 })).toEqual({ x: 1, y: 0 });
    expect(clampNormalizedPoint({ x: 0, y: 1 })).toEqual({ x: 0, y: 1 });
  });

  it('determines label testability for box-only, pin-only, both, and neither', () => {
    const validBox = { x: 0.1, y: 0.2, w: 0.25, h: 0.12 };
    const validPin = { x: 0.5, y: 0.5 };

    expect(isLabelTestable({ box: null, pin: validPin })).toBe(true);
    expect(isLabelTestable({ box: validBox, pin: null })).toBe(true);
    expect(isLabelTestable({ box: validBox })).toBe(true);
    expect(isLabelTestable({ box: validBox, pin: validPin })).toBe(true);
    expect(isLabelTestable({ box: null, pin: null })).toBe(false);
    expect(isLabelTestable({ box: null })).toBe(false);
    expect(isLabelTestable({ box: { x: 0.2, y: 0.2, w: 0, h: 0.1 }, pin: null })).toBe(false);
    expect(isLabelTestable({ box: null, pin: { x: 1.5, y: 0.5 } })).toBe(false);
    expect(isLabelTestable({ box: { x: 0.2, y: 0.2, w: 0, h: 0.1 }, pin: validPin })).toBe(true);
  });
});
