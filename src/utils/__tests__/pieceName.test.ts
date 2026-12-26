import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { normalizeLoadedPieceName } from '../../components/Viewport3D';

describe('normalizeLoadedPieceName', () => {
  it('restores dot stripped by THREE.GLTFLoader sanitizeNodeName across all 2202 shards', () => {
    const manifestPath = path.resolve(process.cwd(), 'scripts', 'shard_manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as {
      shards: { files: string[] }[];
    };

    let count = 0;
    const mismatches: string[] = [];
    for (const sh of manifest.shards) {
      for (const fn of sh.files) {
        count++;
        const sanitized = THREE.PropertyBinding.sanitizeNodeName(fn);
        const restored = normalizeLoadedPieceName(sanitized);
        if (restored !== fn) {
          mismatches.push(`${fn} -> ${sanitized} -> ${restored}`);
        }
      }
    }

    expect(count).toBeGreaterThan(2000);
    expect(mismatches).toEqual([]);
  });

  it('handles already-dotted, bare FJ, and empty names', () => {
    expect(normalizeLoadedPieceName('FJ1895.obj')).toBe('FJ1895.obj');
    expect(normalizeLoadedPieceName('FJ1895obj')).toBe('FJ1895.obj');
    expect(normalizeLoadedPieceName('FJ1895M')).toBe('FJ1895M.obj');
    expect(normalizeLoadedPieceName('')).toBeNull();
    expect(normalizeLoadedPieceName(null)).toBeNull();
  });
});
