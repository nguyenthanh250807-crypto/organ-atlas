import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HTTP_URL_PATTERN = /^https?:\/\//i;
const BOX_BOUND_TOLERANCE = 1.0001;
const SAFE_PLATE_ID_PATTERN = /^[A-Za-z0-9._-]+$/;
const VALID_ATLAS_GROUPS = new Set([
  'gi_organs',
  'glands_hepatobiliary',
  'vascular',
  'oral_pharynx_peritoneum',
  'histology',
  'embryology',
  'radiology',
  'lab_models',
  'other_systems',
]);

function isValidPoint(point) {
  if (!point || typeof point !== 'object' || Array.isArray(point)) {
    return false;
  }
  const { x, y } = point;
  return (
    typeof x === 'number' &&
    typeof y === 'number' &&
    Number.isFinite(x) &&
    Number.isFinite(y) &&
    x >= 0 &&
    x <= 1 &&
    y >= 0 &&
    y <= 1
  );
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isValidBox(box) {
  if (!box || typeof box !== 'object' || Array.isArray(box)) {
    return false;
  }
  const { x, y, w, h } = box;
  if (
    typeof x !== 'number' ||
    typeof y !== 'number' ||
    typeof w !== 'number' ||
    typeof h !== 'number'
  ) {
    return false;
  }
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(w) ||
    !Number.isFinite(h)
  ) {
    return false;
  }
  return (
    x >= 0 &&
    x <= 1 &&
    y >= 0 &&
    y <= 1 &&
    w > 0 &&
    h > 0 &&
    x + w <= BOX_BOUND_TOLERANCE &&
    y + h <= BOX_BOUND_TOLERANCE
  );
}

function validateFmaIds(fmaIds, contextLabel, errors) {
  if (!Array.isArray(fmaIds) || fmaIds.length === 0) {
    errors.push(`${contextLabel}: "fmaIds" phải là mảng chuỗi không rỗng.`);
    return false;
  }
  let valid = true;
  fmaIds.forEach((item, index) => {
    if (!isNonEmptyString(item)) {
      errors.push(`${contextLabel}: "fmaIds[${index}]" phải là chuỗi không rỗng.`);
      valid = false;
    }
  });
  return valid;
}

function readJsonFile(filePath, label, errors) {
  let raw;
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    errors.push(`${label}: Không thể đọc file (${error.message}).`);
    return null;
  }

  try {
    return JSON.parse(raw);
  } catch (error) {
    errors.push(`${label}: JSON không hợp lệ (${error.message}).`);
    return null;
  }
}

function resolvePublicFile(publicDir, assetPath) {
  const cleanRel = assetPath.trim().replace(/^\/+/, '');
  const resolved = path.resolve(publicDir, cleanRel);
  const relative = path.relative(publicDir, resolved);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    return null;
  }
  return resolved;
}

function validateIndexGroup({
  groupName,
  indexPath,
  platesDir,
  isLocalGroup,
  publicDir,
  seenPlateIds,
  errors,
  warnings,
}) {
  const stats = {
    plates: 0,
    labels: 0,
    draftLabels: 0,
    found: true,
  };

  if (!fs.existsSync(indexPath)) {
    stats.found = false;
    if (!isLocalGroup) {
      errors.push(`[${groupName}] Không tìm thấy file bắt buộc: ${indexPath}`);
    }
    return stats;
  }

  const indexData = readJsonFile(indexPath, `[${groupName}] index.json`, errors);
  if (!indexData || typeof indexData !== 'object' || Array.isArray(indexData)) {
    if (indexData !== null) {
      errors.push(`[${groupName}] index.json phải là JSON object.`);
    }
    return stats;
  }

  if (indexData.version !== 1) {
    errors.push(
      `[${groupName}] index.json: "version" phải bằng 1 (nhận được ${JSON.stringify(indexData.version)}).`,
    );
  }

  if (!Array.isArray(indexData.plates)) {
    errors.push(`[${groupName}] index.json: "plates" phải là một mảng.`);
    return stats;
  }

  const indexedPlateIds = new Set();

  for (let i = 0; i < indexData.plates.length; i += 1) {
    const summary = indexData.plates[i];
    const summaryCtx = `[${groupName}] index.plates[${i}]`;

    if (!summary || typeof summary !== 'object' || Array.isArray(summary)) {
      errors.push(`${summaryCtx}: Phần tử plate phải là object.`);
      continue;
    }

    if (!isNonEmptyString(summary.plateId)) {
      errors.push(`${summaryCtx}: Thiếu hoặc rỗng "plateId".`);
      continue;
    }

    const plateId = summary.plateId.trim();
    if (!SAFE_PLATE_ID_PATTERN.test(plateId)) {
      errors.push(
        `${summaryCtx} (${plateId}): "plateId" chứa ký tự không an toàn cho tên file.`,
      );
      continue;
    }

    if (seenPlateIds.has(plateId)) {
      errors.push(
        `${summaryCtx} (${plateId}): Trùng lặp "plateId" (đã xuất hiện ở ${seenPlateIds.get(plateId)}).`,
      );
      continue;
    }

    seenPlateIds.set(plateId, groupName);
    indexedPlateIds.add(plateId);
    stats.plates += 1;

    if (!isNonEmptyString(summary.title)) {
      errors.push(`${summaryCtx} (${plateId}): Thiếu hoặc rỗng "title".`);
    }

    validateFmaIds(summary.fmaIds, `${summaryCtx} (${plateId})`, errors);

    if (!isLocalGroup && summary.localOnly === true) {
      warnings.push(
        `[${groupName}] ${plateId}: Đặt "localOnly: true" nhưng nằm ngoài public/sections/local/.`,
      );
    } else if (isLocalGroup && summary.localOnly === false) {
      warnings.push(
        `[${groupName}] ${plateId}: Đặt "localOnly: false" nhưng nằm trong public/sections/local/.`,
      );
    }

    const platePath = path.join(platesDir, `${plateId}.json`);
    if (!fs.existsSync(platePath)) {
      errors.push(
        `[${groupName}] ${plateId}: Không tìm thấy file plate tại ${path.relative(publicDir, platePath)}.`,
      );
      continue;
    }

    const plate = readJsonFile(platePath, `[${groupName}] plates/${plateId}.json`, errors);
    if (!plate || typeof plate !== 'object' || Array.isArray(plate)) {
      if (plate !== null) {
        errors.push(`[${groupName}] plates/${plateId}.json: Nội dung phải là JSON object.`);
      }
      continue;
    }

    const plateCtx = `[${groupName}] plates/${plateId}.json`;

    if (plate.plateId !== plateId) {
      errors.push(
        `${plateCtx}: "plateId" (${JSON.stringify(plate.plateId)}) không khớp với index (${JSON.stringify(plateId)}).`,
      );
    }

    if (!isNonEmptyString(plate.title)) {
      errors.push(`${plateCtx}: Thiếu hoặc rỗng "title".`);
    }

    if (
      plate.width !== undefined &&
      (typeof plate.width !== 'number' || !Number.isFinite(plate.width) || plate.width <= 0)
    ) {
      errors.push(`${plateCtx}: "width" phải là số dương.`);
    }

    if (
      plate.height !== undefined &&
      (typeof plate.height !== 'number' || !Number.isFinite(plate.height) || plate.height <= 0)
    ) {
      errors.push(`${plateCtx}: "height" phải là số dương.`);
    }

    if (!isLocalGroup && plate.localOnly === true) {
      warnings.push(
        `${plateCtx}: "localOnly: true" nhưng file nằm ngoài public/sections/local/.`,
      );
    }

    // Validate image path or URL
    if (!isNonEmptyString(plate.image)) {
      errors.push(`${plateCtx}: Thiếu hoặc rỗng "image".`);
    } else if (!HTTP_URL_PATTERN.test(plate.image.trim())) {
      const resolvedImage = resolvePublicFile(publicDir, plate.image);
      if (!resolvedImage) {
        errors.push(`${plateCtx}: Đường dẫn "image" (${plate.image}) vượt ra ngoài thư mục public/.`);
      } else if (!fs.existsSync(resolvedImage) || !fs.statSync(resolvedImage).isFile()) {
        errors.push(
          `${plateCtx}: Không tìm thấy ảnh thực tế tại public/${plate.image.replace(/^\/+/, '')}.`,
        );
      }
    }

    // Validate optional deepDiveGlb
    if (plate.deepDiveGlb !== undefined && plate.deepDiveGlb !== null) {
      if (!isNonEmptyString(plate.deepDiveGlb)) {
        errors.push(`${plateCtx}: "deepDiveGlb" phải là chuỗi không rỗng hoặc null.`);
      } else if (!HTTP_URL_PATTERN.test(plate.deepDiveGlb.trim())) {
        const resolvedGlb = resolvePublicFile(publicDir, plate.deepDiveGlb);
        if (!resolvedGlb) {
          errors.push(
            `${plateCtx}: Đường dẫn "deepDiveGlb" (${plate.deepDiveGlb}) vượt ra ngoài thư mục public/.`,
          );
        } else if (!fs.existsSync(resolvedGlb) || !fs.statSync(resolvedGlb).isFile()) {
          errors.push(
            `${plateCtx}: Không tìm thấy file GLB tại public/${plate.deepDiveGlb.replace(/^\/+/, '')}.`,
          );
        }
      }
    }

    const plateFmaValid = validateFmaIds(plate.fmaIds, plateCtx, errors);
    if (plateFmaValid && Array.isArray(summary.fmaIds)) {
      const summarySet = new Set(summary.fmaIds.map((id) => String(id).trim()));
      const plateSet = new Set(plate.fmaIds.map((id) => String(id).trim()));
      const sameLength = summarySet.size === plateSet.size;
      const allMatch = sameLength && [...summarySet].every((id) => plateSet.has(id));
      if (!allMatch) {
        warnings.push(`${plateCtx}: "fmaIds" không khớp hoàn toàn với index.json.`);
      }
    }

    // Validate labels
    if (!Array.isArray(plate.labels)) {
      errors.push(`${plateCtx}: "labels" phải là một mảng.`);
      continue;
    }

    const seenLabelIds = new Set();
    let plateNullBoxCount = 0;

    for (let j = 0; j < plate.labels.length; j += 1) {
      const label = plate.labels[j];
      const labelCtx = `${plateCtx} labels[${j}]`;

      if (!label || typeof label !== 'object' || Array.isArray(label)) {
        errors.push(`${labelCtx}: Nhãn phải là object.`);
        continue;
      }

      stats.labels += 1;

      if (!isNonEmptyString(label.id)) {
        errors.push(`${labelCtx}: Thiếu hoặc rỗng "id".`);
      } else {
        const labelId = label.id.trim();
        if (seenLabelIds.has(labelId)) {
          errors.push(`${labelCtx}: Trùng lặp "label.id" (${labelId}).`);
        } else {
          seenLabelIds.add(labelId);
        }
      }

      if (!isNonEmptyString(label.text)) {
        errors.push(`${labelCtx} (${label.id ?? j}): Thiếu hoặc rỗng "text".`);
      }

      if (label.box === null) {
        if (label.pin === null || label.pin === undefined) {
          plateNullBoxCount += 1;
          stats.draftLabels += 1;
        }
      } else if (!isValidBox(label.box)) {
        errors.push(
          `${labelCtx} (${label.id ?? j}): "box" không hợp lệ (cần null hoặc {x,y,w,h} trong [0,1], w>0, h>0, x+w<=1.0001, y+h<=1.0001).`,
        );
      }

      if (label.pin !== null && label.pin !== undefined && !isValidPoint(label.pin)) {
        errors.push(
          `${labelCtx} (${label.id ?? j}): "pin" không hợp lệ (cần null hoặc {x,y} trong [0,1]).`,
        );
      }
    }

    if (plate.atlasGroup !== undefined && !VALID_ATLAS_GROUPS.has(plate.atlasGroup)) {
      errors.push(`${plateCtx}: "atlasGroup" (${plate.atlasGroup}) không hợp lệ.`);
    }

    if (plateNullBoxCount > 0) {
      warnings.push(
        `[${groupName}] ${plateId}: ${plateNullBoxCount}/${plate.labels.length} nhãn đang có "box: null" (trạng thái draft chờ đặt ô che).`,
      );
    }
  }

  // Warn about orphan JSON files in platesDir
  if (fs.existsSync(platesDir) && fs.statSync(platesDir).isDirectory()) {
    const dirEntries = fs.readdirSync(platesDir);
    for (const entry of dirEntries) {
      if (!entry.endsWith('.json')) {
        continue;
      }
      const plateId = entry.slice(0, -'.json'.length);
      if (!indexedPlateIds.has(plateId)) {
        warnings.push(
          `[${groupName}] File thừa plates/${entry} không được khai báo trong index.json.`,
        );
      }
    }
  }

  return stats;
}

export function validateSectionsDirectory(publicDir) {
  const errors = [];
  const warnings = [];
  const seenPlateIds = new Map();

  const sectionsDir = path.join(publicDir, 'sections');
  const publicStats = validateIndexGroup({
    groupName: 'public',
    indexPath: path.join(sectionsDir, 'index.json'),
    platesDir: path.join(sectionsDir, 'plates'),
    isLocalGroup: false,
    publicDir,
    seenPlateIds,
    errors,
    warnings,
  });

  const localDir = path.join(sectionsDir, 'local');
  const localStats = validateIndexGroup({
    groupName: 'local',
    indexPath: path.join(localDir, 'index.json'),
    platesDir: path.join(localDir, 'plates'),
    isLocalGroup: true,
    publicDir,
    seenPlateIds,
    errors,
    warnings,
  });

  return {
    ok: errors.length === 0,
    totalPlates: publicStats.plates + localStats.plates,
    totalLabels: publicStats.labels + localStats.labels,
    totalDraftLabels: publicStats.draftLabels + localStats.draftLabels,
    publicStats,
    localStats,
    errors,
    warnings,
  };
}

function parseRootArg(argv) {
  const rootFlagIndex = argv.indexOf('--root');
  if (rootFlagIndex !== -1 && argv[rootFlagIndex + 1]) {
    return path.resolve(argv[rootFlagIndex + 1]);
  }
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(scriptDir, '..');
}

function runCli() {
  const repoRoot = parseRootArg(process.argv.slice(2));
  const publicDir = path.join(repoRoot, 'public');

  console.log(`Validating sections in: ${path.join(publicDir, 'sections')}`);
  const result = validateSectionsDirectory(publicDir);

  console.log(
    `  • Public index: ${result.publicStats.plates} plates, ${result.publicStats.labels} labels` +
      (result.publicStats.draftLabels > 0
        ? ` (${result.publicStats.draftLabels} draft box: null)`
        : ''),
  );

  if (result.localStats.found) {
    console.log(
      `  • Local index:  ${result.localStats.plates} plates, ${result.localStats.labels} labels` +
        (result.localStats.draftLabels > 0
          ? ` (${result.localStats.draftLabels} draft box: null)`
          : ''),
    );
  } else {
    console.log('  • Local index:  not found (skipped)');
  }

  if (result.warnings.length > 0) {
    console.log(`\nWarnings (${result.warnings.length}):`);
    for (const warning of result.warnings) {
      console.warn(`  [WARN] ${warning}`);
    }
  }

  if (result.errors.length > 0) {
    console.error(`\nErrors (${result.errors.length}):`);
    for (const error of result.errors) {
      console.error(`  [ERROR] ${error}`);
    }
    console.error(
      `\nValidation FAILED: ${result.totalPlates} plates, ${result.totalLabels} labels, ${result.errors.length} errors, ${result.warnings.length} warnings.`,
    );
    process.exitCode = 1;
    return;
  }

  console.log(
    `\nValidation PASSED: ${result.totalPlates} plates, ${result.totalLabels} labels, 0 errors, ${result.warnings.length} warnings.`,
  );
  process.exitCode = 0;
}

const currentFilePath = path.resolve(fileURLToPath(import.meta.url));
const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
const isDirectExecution =
  process.platform === 'win32'
    ? currentFilePath.toLowerCase() === invokedPath.toLowerCase()
    : currentFilePath === invokedPath;

if (isDirectExecution) {
  runCli();
}
