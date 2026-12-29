import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_DIR = path.resolve(__dirname, '..');
const SECTIONS_DIR = path.join(PROJECT_DIR, 'public', 'sections');
const INDEX_PATH = path.join(SECTIONS_DIR, 'index.json');
const PLATES_DIR = path.join(SECTIONS_DIR, 'plates');

const EXPLICIT_PLATE_GROUPS = {
  gp_celiac_sma_ima_arteries: 'vascular',
  gp_lingual_nerve_vessels: 'vascular',
  nqq2_stomach_arteries: 'vascular',
  nqq2_duodenum_pancreas_arteries: 'vascular',
  nqq2_kidney_vessels_hyrtl: 'vascular',
  nqq1_thyroid_arteries: 'vascular',
  gp_submandibular_gland: 'glands_hepatobiliary',
  gp_liver_visceral_surface: 'glands_hepatobiliary',
  gp_pancreas_ducts_colon: 'glands_hepatobiliary',
  th71_liver_surface: 'glands_hepatobiliary',
  nqq2_liver_segments: 'glands_hepatobiliary',
  nqq2_biliary_extrahepatic: 'glands_hepatobiliary',
  tvm2_spleen_visceral: 'glands_hepatobiliary',
  th71_gi_wall: 'gi_organs',
  th71_duodenum_pancreas: 'gi_organs',
  gp_stomach_parts: 'gi_organs',
  gp_retroperitoneum_duodenum_pancreas: 'gi_organs',
  nqq2_rectum_anal_canal: 'gi_organs',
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

function resolveGroup(plate) {
  if (plate.atlasGroup) return plate.atlasGroup;
  if (plate.plateId.startsWith('lab_m')) return 'lab_models';
  if (EXPLICIT_PLATE_GROUPS[plate.plateId]) return EXPLICIT_PLATE_GROUPS[plate.plateId];
  if (plate.category === 'histology') return 'histology';
  if (plate.category === 'embryology') return 'embryology';
  if (plate.category === 'radiology') return 'radiology';
  if (plate.system === 'arterial' || plate.system === 'venous') return 'vascular';
  if (['cardiac', 'respiratory', 'urinary', 'endocrine'].includes(plate.system)) return 'other_systems';
  return 'gi_organs';
}

function main() {
  const index = JSON.parse(fs.readFileSync(INDEX_PATH, 'utf8'));
  const groupCounts = {};
  let totalLabels = 0;
  let totalBoxed = 0;
  let totalPinned = 0;

  for (const summary of index.plates) {
    const pfile = path.join(PLATES_DIR, `${summary.plateId}.json`);
    if (!fs.existsSync(pfile)) continue;
    const plate = JSON.parse(fs.readFileSync(pfile, 'utf8'));
    const labels = Array.isArray(plate.labels) ? plate.labels : [];
    const boxedCount = labels.filter((l) => l.box !== null && l.box !== undefined).length;
    const pinnedCount = labels.filter((l) => l.pin !== null && l.pin !== undefined).length;
    const atlasGroup = resolveGroup({ ...summary, ...plate });

    summary.atlasGroup = atlasGroup;
    if (plate.sourceFile) summary.sourceFile = plate.sourceFile;
    summary.labelCount = labels.length;
    summary.boxedCount = boxedCount;
    summary.pinnedCount = pinnedCount;

    if (!plate.atlasGroup) {
      plate.atlasGroup = atlasGroup;
      fs.writeFileSync(pfile, `${JSON.stringify(plate, null, 2)}\n`, 'utf8');
    }

    groupCounts[atlasGroup] = (groupCounts[atlasGroup] || 0) + 1;
    totalLabels += labels.length;
    totalBoxed += boxedCount;
    totalPinned += pinnedCount;
  }

  fs.writeFileSync(INDEX_PATH, `${JSON.stringify(index, null, 2)}\n`, 'utf8');

  // Also rebuild compact labels_index.json for instant global label search in Atlas 2D
  const labelsRows = [];
  for (const summary of index.plates) {
    const pfile = path.join(PLATES_DIR, `${summary.plateId}.json`);
    if (!fs.existsSync(pfile)) continue;
    const plate = JSON.parse(fs.readFileSync(pfile, 'utf8'));
    const labels = Array.isArray(plate.labels) ? plate.labels : [];
    for (const l of labels) {
      const hasBox = Boolean(l.box && l.box.w > 0 && l.box.h > 0);
      const hasPin = Boolean(l.pin && typeof l.pin.x === 'number' && typeof l.pin.y === 'number');
      const row = {
        p: summary.plateId,
        id: l.id,
        t: l.text,
        ok: hasBox || hasPin ? 1 : 0,
      };
      if (Array.isArray(l.synonyms) && l.synonyms.length > 0) row.s = l.synonyms;
      if (typeof l.sourceGroup === 'string' && l.sourceGroup.trim()) row.sg = l.sourceGroup.trim();
      if (typeof l.fmaId === 'string' && l.fmaId.trim()) row.f = l.fmaId.trim();
      labelsRows.push(row);
    }
  }
  const labelsIndexPath = path.join(SECTIONS_DIR, 'labels_index.json');
  fs.writeFileSync(
    labelsIndexPath,
    JSON.stringify({ version: 1, generatedAt: new Date().toISOString(), count: labelsRows.length, labels: labelsRows }),
    'utf8',
  );

  console.log(`ENRICHED ${index.plates.length} plates | labels=${totalLabels} | boxed=${totalBoxed} | pinned=${totalPinned} | labels_index=${labelsRows.length}`);
  console.log('Groups:', groupCounts);
}

main();
