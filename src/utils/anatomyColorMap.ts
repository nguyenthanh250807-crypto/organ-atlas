import type { OrganItem } from '../types/anatomy';

export interface DistinctColorGroup {
  groupId: string;
  labelVi: string;
  hex: string;
  order: number;
}

const GROUPS = {
  liver_s1: { groupId: 'liver_s1', labelVi: 'Gan · Thùy đuôi (HPT I)', hex: '#c084fc', order: 1 },
  liver_s2: { groupId: 'liver_s2', labelVi: 'Gan · Hạ phân thùy II', hex: '#fb7185', order: 2 },
  liver_s3: { groupId: 'liver_s3', labelVi: 'Gan · Hạ phân thùy III', hex: '#f43f5e', order: 3 },
  liver_s4: { groupId: 'liver_s4', labelVi: 'Gan · Hạ phân thùy IV', hex: '#f97316', order: 4 },
  liver_s5: { groupId: 'liver_s5', labelVi: 'Gan · Hạ phân thùy V', hex: '#eab308', order: 5 },
  liver_s6: { groupId: 'liver_s6', labelVi: 'Gan · Hạ phân thùy VI', hex: '#22c55e', order: 6 },
  liver_s7: { groupId: 'liver_s7', labelVi: 'Gan · Hạ phân thùy VII', hex: '#06b6d4', order: 7 },
  liver_s8: { groupId: 'liver_s8', labelVi: 'Gan · Hạ phân thùy VIII', hex: '#6366f1', order: 8 },
  liver_left: { groupId: 'liver_left', labelVi: 'Thùy trái gan', hex: '#fda4af', order: 9 },
  liver_main: { groupId: 'liver_main', labelVi: 'Nhu mô gan', hex: '#d97706', order: 10 },
  biliary: { groupId: 'biliary', labelVi: 'Túi mật & Đường mật', hex: '#84cc16', order: 11 },
  pancreas: { groupId: 'pancreas', labelVi: 'Tụy & Ống tụy', hex: '#fde047', order: 12 },
  spleen: { groupId: 'spleen', labelVi: 'Lách', hex: '#a855f7', order: 13 },
  mouth_pharynx: { groupId: 'mouth_pharynx', labelVi: 'Miệng – Lưỡi – Hầu', hex: '#34d399', order: 14 },
  teeth: { groupId: 'teeth', labelVi: 'Răng', hex: '#fef9c3', order: 14.5 },
  esophagus: { groupId: 'esophagus', labelVi: 'Thực quản', hex: '#f472b6', order: 15 },
  stomach: { groupId: 'stomach', labelVi: 'Dạ dày', hex: '#fb923c', order: 16 },
  duodenum: { groupId: 'duodenum', labelVi: 'Tá tràng', hex: '#f59e0b', order: 17 },
  jejunum: { groupId: 'jejunum', labelVi: 'Hỗng tràng', hex: '#14b8a6', order: 18 },
  ileum: { groupId: 'ileum', labelVi: 'Hồi tràng', hex: '#38bdf8', order: 19 },
  cecum_appendix: { groupId: 'cecum_appendix', labelVi: 'Manh tràng & Ruột thừa', hex: '#a78bfa', order: 20 },
  colon_asc: { groupId: 'colon_asc', labelVi: 'Kết tràng lên', hex: '#ec4899', order: 21 },
  colon_trans: { groupId: 'colon_trans', labelVi: 'Kết tràng ngang', hex: '#818cf8', order: 22 },
  colon_desc: { groupId: 'colon_desc', labelVi: 'Kết tràng xuống & Xích ma', hex: '#ea580c', order: 23 },
  taenia_coli: { groupId: 'taenia_coli', labelVi: 'Dải cơ dọc kết tràng', hex: '#fca5a5', order: 23.5 },
  rectum: { groupId: 'rectum', labelVi: 'Trực tràng & Hậu môn', hex: '#e11d48', order: 24 },
  peritoneum: { groupId: 'peritoneum', labelVi: 'Phúc mạc & Mạc treo', hex: '#bef264', order: 25 },
  arterial: { groupId: 'arterial', labelVi: 'Động mạch', hex: '#ef4444', order: 26 },
  venous: { groupId: 'venous', labelVi: 'Tĩnh mạch & TM cửa', hex: '#3b82f6', order: 27 },
  nervous: { groupId: 'nervous', labelVi: 'Thần kinh', hex: '#facc15', order: 28 },
  urinary: { groupId: 'urinary', labelVi: 'Hệ tiết niệu', hex: '#f59e0b', order: 29 },
  respiratory: { groupId: 'respiratory', labelVi: 'Hệ hô hấp', hex: '#38bdf8', order: 30 },
  cardiac: { groupId: 'cardiac', labelVi: 'Tim', hex: '#fb7185', order: 31 },
  muscular: { groupId: 'muscular', labelVi: 'Hệ cơ', hex: '#c2410c', order: 32 },
  skeletal: { groupId: 'skeletal', labelVi: 'Hệ xương', hex: '#d6d3d1', order: 33 },
  endocrine: { groupId: 'endocrine', labelVi: 'Hệ nội tiết', hex: '#c084fc', order: 34 },
  genital: { groupId: 'genital', labelVi: 'Hệ sinh dục', hex: '#f472b6', order: 35 },
} as const satisfies Record<string, DistinctColorGroup>;

const RE_ARTERY = /\b(artery|arteries|arterial|celiac trunk|aorta|aortic)\b/i;
const RE_VEIN = /\b(vein|veins|venous|portal|vena cava|coronary sinus|tributary)\b/i;
const RE_NERVE = /\b(nerve|nerves|plexus|ganglion|ganglia|vagus|vagal|splanchnic)\b/i;
const RE_TAENIA = /\btaenia\b/i;
const RE_PERITONEUM = /\b(mesentery|mesocolon|mesoappendix|omentum|omental|peritoneum|peritoneal|falciform|ligament)\b/i;

/**
 * Returns a high-contrast anatomical color group for clear visual separation
 * (especially adjacent GI tract loops and Couinaud liver segments).
 */
export function getDistinctAnatomyColor(
  item: Pick<OrganItem, 'id' | 'nameEn' | 'system' | 'region'> & { nameVi?: string | null },
): DistinctColorGroup {
  const id = item.id;
  const en = (item.nameEn || '').toLowerCase();

  // 1) Vascular & nervous FIRST so hepatic artery / portal vein keep standard medical colors
  if (RE_NERVE.test(en) && !RE_ARTERY.test(en) && !RE_VEIN.test(en)) {
    return GROUPS.nervous;
  }
  if (item.system === 'arterial' || (RE_ARTERY.test(en) && !RE_VEIN.test(en))) {
    return GROUPS.arterial;
  }
  if (item.system === 'venous' || RE_VEIN.test(en)) {
    return GROUPS.venous;
  }
  if (item.system === 'nervous') {
    return GROUPS.nervous;
  }

  // 2) Peritoneum / Mesentery / Connective ligaments (keep colon wall taeniae with colon)
  if (
    !RE_TAENIA.test(en) &&
    (item.system === 'connective' || item.region === 'peritoneum' || RE_PERITONEUM.test(en))
  ) {
    return GROUPS.peritoneum;
  }

  // 3) Couinaud Liver Segments & Lobes (highest visual differentiation)
  if (id === 'FMA13365' || en.includes('caudate lobe')) return GROUPS.liver_s1;
  if (id === 'FMA15739' || /\bsegment ii\b/.test(en)) return GROUPS.liver_s2;
  if (id === 'FMA15741' || /\bsegment iii\b/.test(en)) return GROUPS.liver_s3;
  if (id === 'FMA15742' || /\bsegment iv\b/.test(en)) return GROUPS.liver_s4;
  if (id === 'FMA15743' || /\bsegment v\b/.test(en)) return GROUPS.liver_s5;
  if (id === 'FMA15744' || /\bsegment vi\b/.test(en)) return GROUPS.liver_s6;
  if (id === 'FMA15745' || /\bsegment vii\b/.test(en)) return GROUPS.liver_s7;
  if (id === 'FMA15746' || /\bsegment viii\b/.test(en)) return GROUPS.liver_s8;
  if (id === 'FMA13363' || en.includes('left lobe of liver')) return GROUPS.liver_left;

  // 4) Biliary tree & Gallbladder (distinct lime green over amber/brown liver)
  if (
    /\b(gallbladder|cystic duct|biliary|bile duct|hepatic duct|choledoch)\b/.test(en)
  ) {
    return GROUPS.biliary;
  }

  if (id === 'FMA13362' || id === 'FMA7197' || /\bliver\b/.test(en)) {
    return GROUPS.liver_main;
  }

  // 5) Pancreas & Spleen
  if (/\b(pancreas|pancreatic|wirsung|santorini)\b/.test(en)) return GROUPS.pancreas;
  if (/\bspleen\b/.test(en)) return GROUPS.spleen;

  // 5.5) Teeth (distinct ivory shade when toggled with digestive or skeletal)
  if (/\b(tooth|teeth|molar|incisor|canine|premolar)\b/.test(en)) return GROUPS.teeth;

  // 6) GI tract loops (each segment gets its own unmistakable hue)
  if (/\b(esophagus|esophageal|oesophagus|oesophageal)\b/.test(en)) return GROUPS.esophagus;
  if (/\b(stomach|gastric|pylorus|pyloric|cardia)\b/.test(en) && item.system !== 'cardiac') {
    return GROUPS.stomach;
  }
  if (/\bduoden/.test(en)) return GROUPS.duodenum;
  if (/\bjejun/.test(en)) return GROUPS.jejunum;
  if (/\b(ileum|ileal|ileocecal|ileocaecal)\b/.test(en)) return GROUPS.ileum;
  if (/\b(cecum|caecum|appendix|appendicular)\b/.test(en)) return GROUPS.cecum_appendix;
  if (en.includes('ascending colon')) return GROUPS.colon_asc;
  if (en.includes('transverse colon')) return GROUPS.colon_trans;
  if (/\b(rectum|rectal|anal|anus)\b/.test(en)) return GROUPS.rectum;
  if (RE_TAENIA.test(en)) return GROUPS.taenia_coli;
  if (/\b(descending colon|sigmoid|colon|large intestine)\b/.test(en)) {
    return GROUPS.colon_desc;
  }

  if (
    item.system !== 'skeletal' &&
    item.system !== 'respiratory' &&
    (item.region === 'mouth_pharynx' ||
      /\b(mouth|oral|tongue|salivary|parotid|submandibular|sublingual|pharynx|palate)\b/.test(en))
  ) {
    return GROUPS.mouth_pharynx;
  }

  // 7) Fallback by system
  switch (item.system) {
    case 'urinary':
      return GROUPS.urinary;
    case 'respiratory':
      return GROUPS.respiratory;
    case 'cardiac':
      return GROUPS.cardiac;
    case 'muscular':
      return GROUPS.muscular;
    case 'skeletal':
      return GROUPS.skeletal;
    case 'endocrine':
      return GROUPS.endocrine;
    case 'genital':
      return GROUPS.genital;
    default:
      return GROUPS.liver_main;
  }
}
