import { describe, expect, it } from 'vitest';
import {
  buildFunctionMcq,
  buildNameMcq,
  maskSelfNameInDescription,
} from '../mcq';
import type { OrganItem } from '../../types/anatomy';

function makeOrgan(partial: Partial<OrganItem> & { id: string; nameEn: string }): OrganItem {
  return {
    bpId: 'BP0',
    ta2Id: null,
    nameLatin: null,
    nameVi: null,
    aliases: [],
    hint: null,
    system: 'alimentary',
    region: 'upper_gi',
    layer: 'middle',
    isCore: true,
    isLeaf: true,
    depth: 2,
    parentId: null,
    childrenIds: [],
    elementFiles: ['FJ0001.obj'],
    ownElementFiles: ['FJ0001.obj'],
    source: 'partof',
    description: '[Chưa có mô tả tiếng Việt — xem tên chuẩn EN/Latin]',
    descriptionSource: null,
    ...partial,
  };
}

describe('mcq utilities', () => {
  const pool: OrganItem[] = [
    makeOrgan({
      id: 'FMA7148',
      nameVi: 'Dạ dày',
      nameEn: 'stomach',
      nameLatin: 'Gaster',
      description: 'Dạ dày nằm ở vùng thượng vị, dưới vòm hoành trái.',
      descriptionSource: '7.1. HỆ TIÊU HOÁ_1.pdf',
    }),
    makeOrgan({
      id: 'FMA7131',
      nameVi: 'Thực quản',
      nameEn: 'esophagus',
      description: 'Thực quản là ống cơ dài khoảng 25 cm dẫn thức ăn xuống dạ dày.',
      descriptionSource: '7.1. HỆ TIÊU HOÁ_1.pdf',
    }),
    makeOrgan({
      id: 'FMA7202',
      nameVi: 'Túi mật',
      nameEn: 'gallbladder',
      region: 'hepatobiliary_pancreas',
      description: 'Túi mật nằm ở hố túi mật mặt tạng gan.',
      descriptionSource: '7.1. HỆ TIÊU HOÁ_1.pdf',
    }),
    makeOrgan({
      id: 'FMA7206',
      nameVi: 'Tá tràng',
      nameEn: 'duodenum',
      region: 'small_intestine',
      description: 'Tá tràng là đoạn đầu ruột non dài khoảng 25 cm.',
      descriptionSource: '7.1. HỆ TIÊU HOÁ_1.pdf',
    }),
  ];

  it('builds a 4-option name MCQ with unique choices and correct key', () => {
    const q = buildNameMcq(pool[0], pool, () => 0.42);
    expect(q).not.toBeNull();
    expect(q!.options).toHaveLength(4);
    expect(new Set(q!.options.map((o) => o.text)).size).toBe(4);
    const correct = q!.options.find((o) => o.key === q!.correctKey);
    expect(correct?.organId).toBe('FMA7148');
    expect(q!.explanationBody).toBe(pool[0].description);
  });

  it('masks self-name inside description options while keeping explanation unmasked', () => {
    const masked = maskSelfNameInDescription(
      'Dạ dày (stomach) nằm ở vùng thượng vị.',
      pool[0],
    );
    expect(masked).not.toContain('Dạ dày');
    expect(masked).not.toContain('stomach');
    expect(masked).toContain('[...]');

    const q = buildFunctionMcq(pool[0], pool, () => 0.25);
    expect(q).not.toBeNull();
    expect(q!.options).toHaveLength(4);
    const correct = q!.options.find((o) => o.key === q!.correctKey);
    expect(correct?.organId).toBe('FMA7148');
    expect(correct?.text).toContain('[...]');
    expect(q!.explanationBody).toContain('Dạ dày');
    expect(q!.explanationSource).toBe('7.1. HỆ TIÊU HOÁ_1.pdf');
  });

  it('returns null for function MCQ when target has no verified source or fewer than 4 unique descriptions', () => {
    const unverified = makeOrgan({ id: 'FMA9999', nameEn: 'test', descriptionSource: null });
    expect(buildFunctionMcq(unverified, pool)).toBeNull();
    expect(buildFunctionMcq(pool[0], pool.slice(0, 3))).toBeNull();
  });

  it('deduplicates name MCQ distractors with identical normalized NFC/whitespace Vietnamese labels', () => {
    const dupPool: OrganItem[] = [
      makeOrgan({ id: 'FMA1', nameVi: 'Phần xa hỗng tràng', nameEn: 'distal part of jejunum' }),
      makeOrgan({
        id: 'FMA2',
        nameVi: 'Phần xa  hỗng tràng'.normalize('NFD'),
        nameEn: 'distal jejunum segment',
      }),
      makeOrgan({ id: 'FMA3', nameVi: 'Phần gần hỗng tràng', nameEn: 'proximal part of jejunum' }),
      makeOrgan({ id: 'FMA4', nameVi: 'Phần giữa hỗng tràng', nameEn: 'middle part of jejunum' }),
      makeOrgan({ id: 'FMA5', nameVi: 'Hỗng tràng', nameEn: 'jejunum' }),
    ];
    const q = buildNameMcq(dupPool[0], dupPool, () => 0.13);
    expect(q).not.toBeNull();
    expect(q!.options).toHaveLength(4);
    expect(new Set(q!.options.map((o) => o.text.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase())).size).toBe(4);
  });
});
