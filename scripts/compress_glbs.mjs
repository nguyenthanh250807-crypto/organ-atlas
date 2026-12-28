/**
 * Compress all system GLB shards in `public/models/systems/*.glb` and the 3 context GLBs
 * using KHR_mesh_quantization (int16) + EXT_meshopt_compression (FILTER mode).
 *
 * CRITICAL: Does NOT run flatten() or join() — every node in system shards keeps its
 * exact `"FJxxxx.obj"` name for Three.js picking, isolate, hide, explode, and quiz coloring.
 *
 * Idempotent: skips files that already carry EXT_meshopt_compression unless `--force` is passed.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import {
  EXTMeshoptCompression,
  KHRMeshQuantization,
} from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_DIR = path.resolve(__dirname, '..');
const MODELS_DIR = path.join(PROJECT_DIR, 'public', 'models');
const SYSTEM_DIR = path.join(MODELS_DIR, 'systems');
const CONTEXT_FILES = [
  'context_skeleton.glb',
  'context_diaphragm.glb',
  'abdominal_wall.glb',
  'supplemental_organs.glb',
  'body_silhouette.glb',
];
const FORCE = process.argv.includes('--force');

async function main() {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);

  const io = new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({
      'meshopt.encoder': MeshoptEncoder,
      'meshopt.decoder': MeshoptDecoder,
    });

  const targets = [];
  if (fs.existsSync(SYSTEM_DIR)) {
    for (const f of fs.readdirSync(SYSTEM_DIR).sort()) {
      if (f.endsWith('.glb')) targets.push(path.join(SYSTEM_DIR, f));
    }
  }
  for (const cf of CONTEXT_FILES) {
    const p = path.join(MODELS_DIR, cf);
    if (fs.existsSync(p)) targets.push(p);
  }

  let beforeTotal = 0;
  let afterTotal = 0;
  let compressedCount = 0;

  for (const filePath of targets) {
    const beforeSize = fs.statSync(filePath).size;
    beforeTotal += beforeSize;
    const rel = path.relative(MODELS_DIR, filePath);

    const doc = await io.read(filePath);
    const extsUsed = doc.getRoot().listExtensionsUsed().map((e) => e.extensionName);
    if (!FORCE && extsUsed.includes('EXT_meshopt_compression')) {
      afterTotal += beforeSize;
      console.log(`SKIP (already meshopt): ${rel} (${(beforeSize / 1024).toFixed(1)} KB)`);
      continue;
    }

    const origNodeNames = doc
      .getRoot()
      .listNodes()
      .map((n) => n.getName())
      .filter(Boolean);

    await doc.transform(
      quantize({
        quantizePosition: 14,
      }),
      reorder({
        encoder: MeshoptEncoder,
        target: 'size',
      }),
    );

    doc
      .createExtension(EXTMeshoptCompression)
      .setRequired(true)
      .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });

    const binary = await io.writeBinary(doc);

    // Sanity check compressed binary preserves every node name identically
    const afterDoc = await io.readBinary(binary);
    const afterNames = new Set(
      afterDoc
        .getRoot()
        .listNodes()
        .map((n) => n.getName())
        .filter(Boolean),
    );
    for (const nm of origNodeNames) {
      if (!afterNames.has(nm)) {
        throw new Error(`Node name "${nm}" lost during compression of ${rel}`);
      }
    }

    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, binary);
    fs.renameSync(tmpPath, filePath);
    const afterSize = fs.statSync(filePath).size;
    afterTotal += afterSize;
    compressedCount++;
    const pct = beforeSize > 0 ? ((1 - afterSize / beforeSize) * 100).toFixed(1) : '0.0';
    console.log(
      `OK: ${rel.padEnd(42)} ${(beforeSize / 1048576).toFixed(2)} MB -> ${(afterSize / 1048576).toFixed(2)} MB (-${pct}%)`,
    );
  }

  const ratio = beforeTotal > 0 ? ((1 - afterTotal / beforeTotal) * 100).toFixed(1) : '0.0';
  console.log(
    `\nCOMPRESS DONE: ${compressedCount}/${targets.length} updated | ` +
      `total ${(beforeTotal / 1048576).toFixed(2)} MB -> ${(afterTotal / 1048576).toFixed(2)} MB (-${ratio}%)`,
  );
}

main().catch((err) => {
  console.error('COMPRESS FAILED:', err);
  process.exit(1);
});
