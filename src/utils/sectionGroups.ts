import type { SectionAtlasGroup, SectionPlateSummary } from '../types/sections';

export interface SectionAtlasGroupMeta {
  id: SectionAtlasGroup;
  label: string;
  shortLabel: string;
  description: string;
  accent: string;
  order: number;
}

export const SECTION_ATLAS_GROUPS: readonly SectionAtlasGroupMeta[] = [
  {
    id: 'gi_organs',
    label: 'Cơ quan ống tiêu hóa',
    shortLabel: 'Cơ quan tiêu hóa',
    description: 'Dạ dày, tá tràng, ruột non, hồi–manh tràng, ruột thừa, ruột già, trực tràng & ống hậu môn.',
    accent: '#fb923c',
    order: 1,
  },
  {
    id: 'glands_hepatobiliary',
    label: 'Tuyến tiêu hóa & Gan – Mật – Tụy',
    shortLabel: 'Tuyến & Gan–Mật–Tụy',
    description: 'Tuyến nước bọt, gan, phân thùy gan, túi mật, đường dẫn mật, tụy và lách.',
    accent: '#f59e0b',
    order: 2,
  },
  {
    id: 'vascular',
    label: 'Động – Tĩnh mạch & Hệ cửa',
    shortLabel: 'Động – Tĩnh mạch',
    description: 'ĐM thân tạng, SMAs, IMAs, ĐM/TM dạ dày – gan – tụy – ruột, hệ TM cửa, vòng nối & bạch huyết.',
    accent: '#f87171',
    order: 3,
  },
  {
    id: 'oral_pharynx_peritoneum',
    label: 'Miệng – Hầu – Thực quản – Phúc mạc',
    shortLabel: 'Miệng–Hầu–TQ–PM',
    description: 'Ổ miệng, răng, lưỡi, hầu, thực quản, mạc nối, mạc treo, túi mạc nối & ổ phúc mạc.',
    accent: '#38bdf8',
    order: 4,
  },
  {
    id: 'histology',
    label: 'Vi thể / Mô học',
    shortLabel: 'Vi thể',
    description: 'Cấu tạo 4 tầng thành ống tiêu hóa, tuyến đáy vị, nhung mao, tiểu thùy gan, tụy & tuyến nước bọt.',
    accent: '#c084fc',
    order: 5,
  },
  {
    id: 'embryology',
    label: 'Phôi thai học',
    shortLabel: 'Phôi thai',
    description: 'Quá trình phát triển phôi thai ống tiêu hóa, tuyến tiêu hóa, phúc mạc và tim mạch.',
    accent: '#34d399',
    order: 6,
  },
  {
    id: 'radiology',
    label: 'Chẩn đoán hình ảnh & Thiết đồ',
    shortLabel: 'CĐHA & Thiết đồ',
    description: 'Siêu âm, CLVT (CT) phân thùy gan & các thiết đồ cắt ngang/đứng dọc ổ bụng.',
    accent: '#60a5fa',
    order: 7,
  },
  {
    id: 'other_systems',
    label: 'Hệ khác & TK tự chủ',
    shortLabel: 'Hệ khác',
    description: 'Thần kinh tự chủ ổ bụng, tim mạch, hô hấp, tiết niệu và tạng chậu hông liên quan.',
    accent: '#94a3b8',
    order: 8,
  },
  {
    id: 'lab_models',
    label: 'Mô hình thực hành (Masking)',
    shortLabel: 'Mô hình lab',
    description: 'Ảnh chụp mô hình giải phẫu phòng thực hành hệ tiêu hóa (che chữ dịu hoặc ghim điểm cấu trúc).',
    accent: '#2dd4bf',
    order: 9,
  },
] as const;

export const SECTION_ATLAS_GROUP_MAP: Record<SectionAtlasGroup, SectionAtlasGroupMeta> =
  Object.fromEntries(SECTION_ATLAS_GROUPS.map((g) => [g.id, g])) as Record<
    SectionAtlasGroup,
    SectionAtlasGroupMeta
  >;

export const VALID_SECTION_ATLAS_GROUPS = new Set<SectionAtlasGroup>(
  SECTION_ATLAS_GROUPS.map((g) => g.id),
);

const EXPLICIT_PLATE_GROUPS: Record<string, SectionAtlasGroup> = {
  // Vascular
  gp_celiac_sma_ima_arteries: 'vascular',
  gp_lingual_nerve_vessels: 'vascular',
  nqq2_stomach_arteries: 'vascular',
  nqq2_duodenum_pancreas_arteries: 'vascular',
  nqq2_kidney_vessels_hyrtl: 'vascular',
  nqq1_thyroid_arteries: 'vascular',

  // Glands & hepatobiliary
  gp_submandibular_gland: 'glands_hepatobiliary',
  gp_liver_visceral_surface: 'glands_hepatobiliary',
  gp_pancreas_ducts_colon: 'glands_hepatobiliary',
  th71_liver_surface: 'glands_hepatobiliary',
  nqq2_liver_segments: 'glands_hepatobiliary',
  nqq2_biliary_extrahepatic: 'glands_hepatobiliary',
  tvm2_spleen_visceral: 'glands_hepatobiliary',

  // GI organs
  th71_gi_wall: 'gi_organs',
  th71_duodenum_pancreas: 'gi_organs',
  gp_stomach_parts: 'gi_organs',
  gp_retroperitoneum_duodenum_pancreas: 'gi_organs',
  nqq2_rectum_anal_canal: 'gi_organs',

  // Oral, pharynx, esophagus, peritoneum
  gp_oral_palate: 'oral_pharynx_peritoneum',
  gp_tongue_muscles_a: 'oral_pharynx_peritoneum',
  gp_tongue_muscles_b: 'oral_pharynx_peritoneum',
  gp_upper_abdomen_omenta: 'oral_pharynx_peritoneum',
  gp_abdomen_9_regions: 'oral_pharynx_peritoneum',
  th71_omenta: 'oral_pharynx_peritoneum',
  th71_omental_bursa: 'oral_pharynx_peritoneum',
  th71_peritoneal_cavity: 'oral_pharynx_peritoneum',
  nqq2_mesentery_root: 'oral_pharynx_peritoneum',
  tvm2_rectus_sheath: 'oral_pharynx_peritoneum',
  tvm2_abdomen_fascia_section: 'oral_pharynx_peritoneum',

  // Other systems (heart, respiratory, urinary)
  nqq2_heart_right_atrium: 'other_systems',
  nqq2_heart_conduction: 'other_systems',
  nqq2_kidney_internal: 'other_systems',
  nqq2_bladder_interior: 'other_systems',
  tn72_renal_fascia: 'other_systems',
  tn72_male_urethra: 'other_systems',
  nqq1_pharynx_muscles: 'oral_pharynx_peritoneum',
  nqq1_larynx_cartilages_muscles: 'other_systems',
  nqq1_trachea_relations: 'other_systems',
  nqq1_nasal_wall_sinuses: 'other_systems',
};

/**
 * Resolve the display group inside Atlas 2D for any built-in, Netter, SlideShare, or user-loaded plate.
 */
export function resolvePlateAtlasGroup(
  plate: Pick<SectionPlateSummary, 'plateId' | 'category' | 'system' | 'atlasGroup'>,
): SectionAtlasGroup {
  if (plate.atlasGroup && VALID_SECTION_ATLAS_GROUPS.has(plate.atlasGroup)) {
    return plate.atlasGroup;
  }

  const explicit = EXPLICIT_PLATE_GROUPS[plate.plateId];
  if (explicit) {
    return explicit;
  }

  if (plate.plateId.startsWith('lab_m')) return 'lab_models';
  if (plate.category === 'histology') return 'histology';
  if (plate.category === 'embryology') return 'embryology';
  if (plate.category === 'radiology') return 'radiology';

  if (plate.system === 'arterial' || plate.system === 'venous') {
    return 'vascular';
  }
  if (plate.system === 'cardiac' || plate.system === 'respiratory' || plate.system === 'urinary' || plate.system === 'endocrine') {
    return 'other_systems';
  }

  return 'gi_organs';
}

export function getAtlasGroupMeta(groupId: SectionAtlasGroup): SectionAtlasGroupMeta {
  return SECTION_ATLAS_GROUP_MAP[groupId];
}
