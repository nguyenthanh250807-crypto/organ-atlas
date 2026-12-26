"""Pack BodyParts3D reference context layers into compact single-request GLB 2.0 files.

Builds:
  - public/models/context_skeleton.glb  (skull, spine, ribs, sternum, pelvis, clavicles, scapulae, femurs, humeri)
  - public/models/abdominal_wall.glb    (optional right/left external oblique, lazy-loaded)
  - public/models/context_diaphragm.glb (optional diaphragm FMA13295, Tắt/Mờ/Rõ quick toggle)

Explicitly does NOT build any skin/body-surface GLB (no body_skin.glb).
Uses Python standard library only (no Blender / trimesh / numpy required).

Usage:
  python scripts/build_context_glbs.py
  python scripts/build_context_glbs.py --verify
"""

from __future__ import annotations

import argparse
import json
import math
import struct
import sys
import zipfile
from pathlib import Path

SOURCE_DIR = Path(r"C:\Users\LENOVO\Downloads\Tiêu hoá Tiết Niệu")
PROJECT_DIR = Path(__file__).resolve().parent.parent
MODELS_DIR = PROJECT_DIR / "public" / "models"
DATA_DIR = PROJECT_DIR / "public" / "data"

SKELETON_GLB = MODELS_DIR / "context_skeleton.glb"
ABDOMINAL_WALL_GLB = MODELS_DIR / "abdominal_wall.glb"
DIAPHRAGM_GLB = MODELS_DIR / "context_diaphragm.glb"
FORBIDDEN_SKIN_GLB = MODELS_DIR / "body_skin.glb"

ABDOMINAL_WALL_OBJS = ["FJ1452.obj", "FJ1452M.obj"]  # right/left external oblique
DIAPHRAGM_FMA_ID = "FMA13295"
MAX_GLB_BYTES = 50 * 1024 * 1024


def parse_obj_triangles(obj_text: str) -> tuple[list[float], list[int]]:
    """Parse ASCII OBJ positions and fan-triangulate faces into 0-based vertex indices."""
    positions: list[float] = []
    indices: list[int] = []
    vert_count = 0

    for raw_line in obj_text.splitlines():
        if raw_line.startswith("v "):
            parts = raw_line.split()
            if len(parts) >= 4:
                positions.append(float(parts[1]))
                positions.append(float(parts[2]))
                positions.append(float(parts[3]))
                vert_count += 1
        elif raw_line.startswith("f "):
            toks = raw_line.split()[1:]
            if len(toks) < 3:
                continue
            face_idx: list[int] = []
            for tok in toks:
                v_str = tok.split("/")[0]
                v_i = int(v_str)
                if v_i < 0:
                    face_idx.append(vert_count + v_i)
                else:
                    face_idx.append(v_i - 1)
            # Fan triangulation
            v0 = face_idx[0]
            for i in range(1, len(face_idx) - 1):
                indices.append(v0)
                indices.append(face_idx[i])
                indices.append(face_idx[i + 1])

    return positions, indices


def merge_objs(obj_texts: list[tuple[str, str]]) -> tuple[list[float], list[int], list[float], list[float]]:
    all_pos: list[float] = []
    all_idx: list[int] = []
    min_xyz = [math.inf, math.inf, math.inf]
    max_xyz = [-math.inf, -math.inf, -math.inf]

    for name, text in obj_texts:
        pos, idx = parse_obj_triangles(text)
        if not pos or not idx:
            raise ValueError(f"Empty mesh geometry in {name}")
        base_vert = len(all_pos) // 3
        for i in range(0, len(pos), 3):
            x, y, z = pos[i], pos[i + 1], pos[i + 2]
            if x < min_xyz[0]:
                min_xyz[0] = x
            if y < min_xyz[1]:
                min_xyz[1] = y
            if z < min_xyz[2]:
                min_xyz[2] = z
            if x > max_xyz[0]:
                max_xyz[0] = x
            if y > max_xyz[1]:
                max_xyz[1] = y
            if z > max_xyz[2]:
                max_xyz[2] = z
        all_pos.extend(pos)
        all_idx.extend(v + base_vert for v in idx)

    return all_pos, all_idx, min_xyz, max_xyz


def write_glb(
    out_path: Path,
    mesh_name: str,
    positions: list[float],
    indices: list[int],
    min_xyz: list[float],
    max_xyz: list[float],
) -> None:
    pos_bytes = struct.pack(f"<{len(positions)}f", *positions)
    idx_bytes = struct.pack(f"<{len(indices)}I", *indices)

    # Ensure 4-byte alignment (both float32 and uint32 already produce multiples of 4)
    pos_offset = 0
    idx_offset = len(pos_bytes)
    bin_data = pos_bytes + idx_bytes
    while len(bin_data) % 4 != 0:
        bin_data += b"\x00"

    gltf = {
        "asset": {
            "version": "2.0",
            "generator": "organ-atlas build_context_glbs.py (BodyParts3D)",
        },
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"name": mesh_name, "mesh": 0}],
        "meshes": [
            {
                "name": mesh_name,
                "primitives": [
                    {
                        "attributes": {"POSITION": 0},
                        "indices": 1,
                        "mode": 4,  # TRIANGLES
                    }
                ],
            }
        ],
        "buffers": [{"byteLength": len(bin_data)}],
        "bufferViews": [
            {
                "buffer": 0,
                "byteOffset": pos_offset,
                "byteLength": len(pos_bytes),
                "target": 34962,  # ARRAY_BUFFER
            },
            {
                "buffer": 0,
                "byteOffset": idx_offset,
                "byteLength": len(idx_bytes),
                "target": 34963,  # ELEMENT_ARRAY_BUFFER
            },
        ],
        "accessors": [
            {
                "bufferView": 0,
                "componentType": 5126,  # FLOAT
                "count": len(positions) // 3,
                "type": "VEC3",
                "min": [round(v, 4) for v in min_xyz],
                "max": [round(v, 4) for v in max_xyz],
            },
            {
                "bufferView": 1,
                "componentType": 5125,  # UNSIGNED_INT
                "count": len(indices),
                "type": "SCALAR",
            },
        ],
    }

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_data)
    header = struct.pack("<4sII", b"glTF", 2, total_len)
    chunk0_hdr = struct.pack("<I4s", len(json_bytes), b"JSON")
    chunk1_hdr = struct.pack("<I4s", len(bin_data), b"BIN\x00")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(header + chunk0_hdr + json_bytes + chunk1_hdr + bin_data)


def inspect_glb(path: Path) -> tuple[bool, str]:
    if not path.exists():
        return False, f"Missing {path}"
    size = path.stat().st_size
    if size > MAX_GLB_BYTES:
        return False, f"{path.name} exceeds {MAX_GLB_BYTES / 1024 / 1024:.0f} MB ({size / 1024 / 1024:.2f} MB)"
    with path.open("rb") as f:
        hdr = f.read(12)
        if len(hdr) < 12:
            return False, f"{path.name}: truncated header"
        magic, version, total_len = struct.unpack("<4sII", hdr)
        if magic != b"glTF" or version != 2 or total_len != size:
            return False, f"{path.name}: invalid glTF header ({magic}, v={version}, declared={total_len}, actual={size})"
        c0_len, c0_type = struct.unpack("<I4s", f.read(8))
        if c0_type != b"JSON":
            return False, f"{path.name}: chunk 0 is not JSON ({c0_type})"
        gltf = json.loads(f.read(c0_len).decode("utf-8"))
        c1_len, c1_type = struct.unpack("<I4s", f.read(8))
        if c1_type != b"BIN\x00" or c1_len <= 0:
            return False, f"{path.name}: invalid BIN chunk ({c1_type}, len={c1_len})"
    prim = gltf["meshes"][0]["primitives"][0]
    pos_acc = gltf["accessors"][prim["attributes"]["POSITION"]]
    idx_acc = gltf["accessors"][prim["indices"]]
    verts = pos_acc.get("count", 0)
    tris = idx_acc.get("count", 0) // 3
    mn = list(pos_acc.get("min", []))
    mx = list(pos_acc.get("max", []))
    ctype = pos_acc.get("componentType")
    if verts <= 0 or tris <= 0 or ctype not in (5126, 5122, 5123) or len(mn) != 3 or len(mx) != 3:
        return False, f"{path.name}: invalid accessor counts/bounds/type={ctype}"
    node0 = gltf.get("nodes", [{}])[0]
    norm_div = 32767.0 if (pos_acc.get("normalized") and ctype == 5122) else (65535.0 if (pos_acc.get("normalized") and ctype == 5123) else 1.0)
    if "scale" in node0 and "translation" in node0:
        sc = node0["scale"]
        tr = node0["translation"]
        mn = [(mn[i] / norm_div) * sc[i] + tr[i] for i in range(3)]
        mx = [(mx[i] / norm_div) * sc[i] + tr[i] for i in range(3)]
    exts = gltf.get("extensionsUsed", [])
    tag = " [meshopt]" if "EXT_meshopt_compression" in exts else ""
    return (
        True,
        f"{path.name}{tag}: {size / 1024 / 1024:.2f} MB, verts={verts:,}, tris={tris:,}, "
        f"world_bbox=X[{mn[0]:.1f},{mx[0]:.1f}] Y[{mn[1]:.1f},{mx[1]:.1f}] Z[{mn[2]:.1f},{mx[2]:.1f}]",
    )


def build_all() -> int:
    skel_json = DATA_DIR / "skeletal.json"
    if not skel_json.exists():
        print(f"FAIL: Missing {skel_json}. Run scripts/build_index.py first.")
        return 1

    if FORBIDDEN_SKIN_GLB.exists():
        print(f"ERROR: Forbidden skin file exists: {FORBIDDEN_SKIN_GLB}")
        return 1

    # 1) Build context_skeleton.glb from skeletal.json uniqueElementFiles (read directly from BodyParts3D zip)
    skel_data = json.loads(skel_json.read_text(encoding="utf-8"))
    skel_files: list[str] = skel_data["uniqueElementFiles"]
    isa_zip = SOURCE_DIR / "isa_BP3D_4.0_obj_99.zip"
    print(f"Packing context_skeleton.glb from {len(skel_files)} skeletal OBJ files...")
    skel_texts: list[tuple[str, str]] = []
    with zipfile.ZipFile(isa_zip) as zf:
        zmap = {Path(i.filename).name: i for i in zf.infolist() if i.filename.endswith(".obj")}
        for fn in skel_files:
            p = MODELS_DIR / fn
            if p.exists():
                skel_texts.append((fn, p.read_text(encoding="utf-8", errors="ignore")))
            elif fn in zmap:
                skel_texts.append((fn, zf.read(zmap[fn].filename).decode("utf-8", errors="ignore")))
            else:
                print(f"FAIL: Missing skeletal OBJ {fn} on disk and in {isa_zip.name}")
                return 1

    s_pos, s_idx, s_min, s_max = merge_objs(skel_texts)
    write_glb(SKELETON_GLB, "context_skeleton", s_pos, s_idx, s_min, s_max)
    print(
        f"Wrote {SKELETON_GLB.name}: {SKELETON_GLB.stat().st_size / 1024 / 1024:.2f} MB "
        f"({len(s_pos)//3:,} verts, {len(s_idx)//3:,} tris)"
    )

    # 2) Build abdominal_wall.glb directly from partof zip (without extracting raw 15.8 MB OBJs)
    partof_zip = SOURCE_DIR / "partof_BP3D_4.0_obj_99.zip"
    if not partof_zip.exists():
        print(f"FAIL: Missing source zip {partof_zip}")
        return 1

    print(f"Packing abdominal_wall.glb from {ABDOMINAL_WALL_OBJS} in {partof_zip.name}...")
    wall_texts: list[tuple[str, str]] = []
    with zipfile.ZipFile(partof_zip) as zf:
        zmap = {Path(i.filename).name: i for i in zf.infolist() if i.filename.endswith(".obj")}
        for fn in ABDOMINAL_WALL_OBJS:
            info = zmap.get(fn)
            if info is None:
                print(f"FAIL: Missing {fn} inside {partof_zip.name}")
                return 1
            wall_texts.append((fn, zf.read(info.filename).decode("utf-8", errors="ignore")))

    w_pos, w_idx, w_min, w_max = merge_objs(wall_texts)
    write_glb(ABDOMINAL_WALL_GLB, "abdominal_wall", w_pos, w_idx, w_min, w_max)
    print(
        f"Wrote {ABDOMINAL_WALL_GLB.name}: {ABDOMINAL_WALL_GLB.stat().st_size / 1024 / 1024:.2f} MB "
        f"({len(w_pos)//3:,} verts, {len(w_idx)//3:,} tris)"
    )

    # 3) Build context_diaphragm.glb from FMA13295 in partof_element_parts.txt
    elem_txt = SOURCE_DIR / "partof_element_parts.txt"
    diaph_objs: list[str] = []
    with elem_txt.open(encoding="utf-8") as ef:
        ef.readline()
        for line in ef:
            cols = line.rstrip("\n").split("\t")
            if len(cols) >= 3 and cols[0].strip() == DIAPHRAGM_FMA_ID:
                fn = cols[2].strip()
                fn = fn if fn.endswith(".obj") else f"{fn}.obj"
                if fn not in diaph_objs:
                    diaph_objs.append(fn)
    if not diaph_objs:
        print(f"FAIL: No OBJ found for {DIAPHRAGM_FMA_ID} in {elem_txt}")
        return 1

    print(f"Packing context_diaphragm.glb from {diaph_objs}...")
    diaph_texts: list[tuple[str, str]] = []
    with zipfile.ZipFile(partof_zip) as zf:
        zmap = {Path(i.filename).name: i for i in zf.infolist() if i.filename.endswith(".obj")}
        for fn in diaph_objs:
            info = zmap.get(fn)
            if info is None:
                print(f"FAIL: Missing {fn} inside {partof_zip.name}")
                return 1
            diaph_texts.append((fn, zf.read(info.filename).decode("utf-8", errors="ignore")))

    d_pos, d_idx, d_min, d_max = merge_objs(diaph_texts)
    write_glb(DIAPHRAGM_GLB, "context_diaphragm", d_pos, d_idx, d_min, d_max)
    print(
        f"Wrote {DIAPHRAGM_GLB.name}: {DIAPHRAGM_GLB.stat().st_size / 1024 / 1024:.2f} MB "
        f"({len(d_pos)//3:,} verts, {len(d_idx)//3:,} tris)"
    )

    return 0


def verify_all() -> int:
    ok = True
    if FORBIDDEN_SKIN_GLB.exists():
        print(f"FAIL: {FORBIDDEN_SKIN_GLB.name} must NOT exist (skin layer excluded by user).")
        ok = False
    else:
        print(f"OK: {FORBIDDEN_SKIN_GLB.name} does not exist.")

    for path in (SKELETON_GLB, ABDOMINAL_WALL_GLB, DIAPHRAGM_GLB):
        valid, msg = inspect_glb(path)
        print(("OK: " if valid else "FAIL: ") + msg)
        if not valid:
            ok = False

    # Check bounding box encloses torso alimentary region roughly (handle quantized node scale/translation)
    if ok:
        with SKELETON_GLB.open("rb") as f:
            f.read(12)
            c0_len, _ = struct.unpack("<I4s", f.read(8))
            gltf = json.loads(f.read(c0_len).decode("utf-8"))
        prim0 = gltf["meshes"][0]["primitives"][0]
        pos_acc0 = gltf["accessors"][prim0["attributes"]["POSITION"]]
        mn = list(pos_acc0["min"])
        mx = list(pos_acc0["max"])
        node0 = gltf.get("nodes", [{}])[0]
        norm_div0 = 32767.0 if (pos_acc0.get("normalized") and pos_acc0.get("componentType") == 5122) else 1.0
        if "scale" in node0 and "translation" in node0:
            sc = node0["scale"]
            tr = node0["translation"]
            mn = [(mn[i] / norm_div0) * sc[i] + tr[i] for i in range(3)]
            mx = [(mx[i] / norm_div0) * sc[i] + tr[i] for i in range(3)]
        if not (mn[0] <= -200 and mx[0] >= 200 and mn[2] <= 700 and mx[2] >= 1600):
            print(f"FAIL: context_skeleton.glb bbox seems unexpected for BodyParts3D mm: min={mn}, max={mx}")
            ok = False
        else:
            print(f"OK: context_skeleton.glb world bbox encloses BodyParts3D torso/limbs/skull: X[{mn[0]:.1f},{mx[0]:.1f}] Z[{mn[2]:.1f},{mx[2]:.1f}]")

    if ok:
        print("VERIFY PASSED")
        return 0
    print("VERIFY FAILED")
    return 1


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--verify", action="store_true", help="Verify generated context GLB files")
    args = parser.parse_args()
    if args.verify:
        sys.exit(verify_all())
    rc = build_all()
    if rc != 0:
        sys.exit(rc)
    sys.exit(verify_all())


if __name__ == "__main__":
    main()
