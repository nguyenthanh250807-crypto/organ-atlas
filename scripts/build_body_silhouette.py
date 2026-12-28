"""Build public/models/body_silhouette.glb from BodyParts3D FJ2810.obj.

Extracts the full-body outer surface mesh (FJ2810.obj) from the local
BodyParts3D 4.0 archive (CC BY 4.0) into a single GLB 2.0 file aligned
identically with context_skeleton.glb, context_diaphragm.glb, and all
system GLB shards (raw BodyParts3D Z-up mm inside anatomyRootRef).

Intended exclusively for translucent Fresnel rim-glow framing (click-through).
Run `node scripts/compress_glbs.mjs` afterward to apply Meshopt + quantization.

Usage:
  python scripts/build_body_silhouette.py
  python scripts/build_body_silhouette.py --verify
"""

from __future__ import annotations

import argparse
import json
import struct
import sys
import zipfile
from pathlib import Path

from build_context_glbs import SOURCE_DIR, MODELS_DIR, merge_objs, write_glb

SILHOUETTE_GLB = MODELS_DIR / "body_silhouette.glb"
TARGET_OBJ = "FJ2810.obj"
MAX_GLB_BYTES = 20 * 1024 * 1024


def find_fj2810_obj() -> str:
    for zip_name in ("partof_BP3D_4.0_obj_99.zip", "isa_BP3D_4.0_obj_99.zip"):
        zpath = SOURCE_DIR / zip_name
        if not zpath.exists():
            continue
        with zipfile.ZipFile(zpath) as zf:
            matches = [n for n in zf.namelist() if n.endswith("/" + TARGET_OBJ) or n == TARGET_OBJ]
            if matches:
                print(f"Reading {matches[0]} from {zip_name}...")
                return zf.read(matches[0]).decode("utf-8", errors="replace")
    raise FileNotFoundError(f"Could not find {TARGET_OBJ} in {SOURCE_DIR}")


def read_glb_bbox(glb_path: Path) -> tuple[list[float], list[float], int]:
    data = glb_path.read_bytes()
    magic, version, _length = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF" or version != 2:
        raise ValueError(f"Invalid GLB header in {glb_path}")
    chunk_len, _chunk_type = struct.unpack_from("<II", data, 12)
    gltf = json.loads(data[20 : 20 + chunk_len].decode("utf-8"))
    acc = gltf["accessors"][0]
    return acc.get("min", []), acc.get("max", []), acc.get("count", 0)


def build() -> int:
    obj_text = find_fj2810_obj()
    pos, idx, min_xyz, max_xyz = merge_objs([(TARGET_OBJ, obj_text)])
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    write_glb(SILHOUETTE_GLB, "body_silhouette", pos, idx, min_xyz, max_xyz)
    size = SILHOUETTE_GLB.stat().st_size
    print(
        f"Wrote {SILHOUETTE_GLB} | verts={len(pos)//3:,} | tris={len(idx)//3:,} | "
        f"raw_glb={size/1024/1024:.2f} MB"
    )
    print(f"  bbox min={min_xyz}")
    print(f"  bbox max={max_xyz}")
    return 0


def verify() -> int:
    if not SILHOUETTE_GLB.exists():
        print(f"FAIL: {SILHOUETTE_GLB} does not exist")
        return 1
    size = SILHOUETTE_GLB.stat().st_size
    if size > MAX_GLB_BYTES:
        print(f"FAIL: {SILHOUETTE_GLB.name} too large: {size:,} bytes")
        return 1
    mn, mx, count = read_glb_bbox(SILHOUETTE_GLB)
    print(f"OK: {SILHOUETTE_GLB.name} size={size/1024:.1f} KB, verts={count:,}")
    print(f"  bbox min={mn}, max={mx}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--verify", action="store_true")
    args = parser.parse_args()
    return verify() if args.verify else build()


if __name__ == "__main__":
    sys.exit(main())
