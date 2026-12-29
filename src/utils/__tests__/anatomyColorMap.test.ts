import { describe, expect, it } from 'vitest';
import { getDistinctAnatomyColor } from '../anatomyColorMap';

describe('anatomyColorMap', () => {
  it('assigns distinct colors to Couinaud liver segments I-VIII and biliary tree', () => {
    const segs = [
      { id: 'FMA13365', nameEn: 'caudate lobe of liver', system: 'alimentary', region: 'hepatobiliary_pancreas' },
      { id: 'FMA15739', nameEn: 'hepatovenous segment ii', system: 'alimentary', region: 'hepatobiliary_pancreas' },
      { id: 'FMA15741', nameEn: 'hepatovenous segment iii', system: 'alimentary', region: 'hepatobiliary_pancreas' },
      { id: 'FMA15742', nameEn: 'hepatovenous segment iv', system: 'alimentary', region: 'hepatobiliary_pancreas' },
      { id: 'FMA15743', nameEn: 'hepatovenous segment v', system: 'alimentary', region: 'hepatobiliary_pancreas' },
      { id: 'FMA15744', nameEn: 'hepatovenous segment vi', system: 'alimentary', region: 'hepatobiliary_pancreas' },
      { id: 'FMA15745', nameEn: 'hepatovenous segment vii', system: 'alimentary', region: 'hepatobiliary_pancreas' },
      { id: 'FMA15746', nameEn: 'hepatovenous segment viii', system: 'alimentary', region: 'hepatobiliary_pancreas' },
      { id: 'FMA7202', nameEn: 'gallbladder', system: 'alimentary', region: 'hepatobiliary_pancreas' },
    ];
    const groups = segs.map((s) => getDistinctAnatomyColor(s));
    expect(new Set(groups.map((g) => g.groupId)).size).toBe(segs.length);
    expect(new Set(groups.map((g) => g.hex)).size).toBe(segs.length);
  });

  it('assigns distinct colors to GI tract loops, pancreas, and spleen', () => {
    const organs = [
      { id: 'FMA7131', nameEn: 'esophagus', system: 'alimentary', region: 'upper_gi' },
      { id: 'FMA7148', nameEn: 'stomach', system: 'alimentary', region: 'upper_gi' },
      { id: 'FMA7206', nameEn: 'duodenum', system: 'alimentary', region: 'small_intestine' },
      { id: 'FMA7207', nameEn: 'jejunum', system: 'alimentary', region: 'small_intestine' },
      { id: 'FMA7208', nameEn: 'ileum', system: 'alimentary', region: 'small_intestine' },
      { id: 'FMA14541', nameEn: 'cecum', system: 'alimentary', region: 'large_intestine' },
      { id: 'FMA14545', nameEn: 'ascending colon', system: 'alimentary', region: 'large_intestine' },
      { id: 'FMA14546', nameEn: 'transverse colon', system: 'alimentary', region: 'large_intestine' },
      { id: 'FMA14547', nameEn: 'descending colon', system: 'alimentary', region: 'large_intestine' },
      { id: 'FMA14544', nameEn: 'rectum', system: 'alimentary', region: 'large_intestine' },
      { id: 'FMA63120', nameEn: 'parenchyma of pancreas', system: 'alimentary', region: 'hepatobiliary_pancreas' },
      { id: 'FMA7196', nameEn: 'spleen', system: 'alimentary', region: 'hepatobiliary_pancreas' },
    ];
    const groups = organs.map((o) => getDistinctAnatomyColor(o));
    expect(new Set(groups.map((g) => g.groupId)).size).toBe(organs.length);
    expect(new Set(groups.map((g) => g.hex)).size).toBe(organs.length);
  });

  it('classifies hepatic/mesenteric arteries as arterial red and portal/mesenteric veins as venous blue', () => {
    expect(
      getDistinctAnatomyColor({
        id: 'FMA14749',
        nameEn: 'superior mesenteric artery',
        system: 'alimentary',
        region: 'gi_vessels_walls',
      }).groupId,
    ).toBe('arterial');
    expect(
      getDistinctAnatomyColor({
        id: 'FMA14332',
        nameEn: 'superior mesenteric vein',
        system: 'alimentary',
        region: 'gi_vessels_walls',
      }).groupId,
    ).toBe('venous');
    expect(
      getDistinctAnatomyColor({
        id: 'FMA15420',
        nameEn: 'anterior superior segmental branch of right portal vein',
        system: 'alimentary',
        region: 'liver_segments',
      }).groupId,
    ).toBe('venous');
    expect(
      getDistinctAnatomyColor({
        id: 'FMA14643',
        nameEn: 'mesentery of small intestine',
        system: 'alimentary',
        region: 'peritoneum',
      }).groupId,
    ).toBe('peritoneum');
  });

  it('keeps skeletal mouth_pharynx structures (jaws/teeth) in skeletal color group', () => {
    expect(
      getDistinctAnatomyColor({
        id: 'FMA54398',
        nameEn: 'lower jaw',
        system: 'skeletal',
        region: 'mouth_pharynx',
      }).groupId,
    ).toBe('skeletal');
  });

  it('gives taenia coli its own distinct color group separate from descending colon', () => {
    expect(
      getDistinctAnatomyColor({
        id: 'FMA15044',
        nameEn: 'taenia libera',
        system: 'alimentary',
        region: 'large_intestine',
      }).groupId,
    ).toBe('taenia_coli');
    expect(
      getDistinctAnatomyColor({
        id: 'FMA15041',
        nameEn: 'taenia coli',
        system: 'alimentary',
        region: 'large_intestine',
      }).groupId,
    ).toBe('taenia_coli');
  });
});
