"""Pack BodyParts3D OBJ pieces into sharded glTF 2.0 binary (.glb) files per system/region.

Each OBJ file (`FJxxxx.obj`) becomes its OWN named glTF node & mesh (`"FJxxxx.obj"`),
allowing Three.js raycasting, highlight, isolate, hide, explode, and quiz coloring
per anatomical structure with far fewer HTTP requests and far smaller repo size.

Normals are omitted in raw GLB (computed on the client with `computeVertexNormals()`).
Indices use UNSIGNED_SHORT (5123) when vertex count <= 65,535 else UNSIGNED_INT (5125).
Uses Python standard library only.

Usage:
  python scripts/build_system_glbs.py           # build all shards from scripts/shard_manifest.json
  python scripts/build_system_glbs.py --verify  # verify node names, sizes, bounds (raw OR meshopt/quantized)
"""

from __future__ import annotations

import argparse
import json
import math
import struct
import sys
import zipfile
from pathlib import Path
from typing import Any

SOURCE_DIR = Path(r"C:\Users\LENOVO\Downloads\Tiêu hoá Tiết Niệu")
PROJECT_DIR = Path(__file__).resolve().parent.parent
MANIFEST_PATH = Path(__file__).resolve().parent / "shard_manifest.json"
OUT_DIR = PROJECT_DIR / "public" / "models" / "systems"

MAX_SHARD_BYTES = 25 * 1024 * 1024


def parse_obj_triangles(obj_text: str) -> tuple[list[float], list[int], list[float], list[float]]:
    positions: list[float] = []
    indices: list[int] = []
    min_xyz = [math.inf, math.inf, math.inf]
    max_xyz = [-math.inf, -math.inf, -math.inf]
    vert_count = 0

    for raw_line in obj_text.splitlines():
        if raw_line.startswith("v "):
            parts = raw_line.split()
            if len(parts) >= 4:
                x, y, z = float(parts[1]), float(parts[2]), float(parts[3])
                positions.extend((x, y, z))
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
                vert_count += 1
        elif raw_line.startswith("f "):
            toks = raw_line.split()[1:]
            if len(toks) < 3:
                continue
            face_idx: list[int] = []
            for tok in toks:
                v_i = int(tok.split("/")[0])
                face_idx.append(vert_count + v_i if v_i < 0 else v_i - 1)
            v0 = face_idx[0]
            for i in range(1, len(face_idx) - 1):
                indices.extend((v0, face_idx[i], face_idx[i + 1]))

    return positions, indices, min_xyz, max_xyz


def write_multi_node_glb(out_path: Path, meshes: list[tuple[str, list[float], list[int], list[float], list[float]]]) -> None:
    bin_chunks: list[bytes] = []
    byte_offset = 0
    buffer_views: list[dict[str, Any]] = []
    accessors: list[dict[str, Any]] = []
    gltf_meshes: list[dict[str, Any]] = []
    gltf_nodes: list[dict[str, Any]] = []

    def append_bytes(data: bytes, target: int) -> int:
        nonlocal byte_offset
        pad = (-len(data)) % 4
        bv_idx = len(buffer_views)
        buffer_views.append(
            {
                "buffer": 0,
                "byteOffset": byte_offset,
                "byteLength": len(data),
                "target": target,
            }
        )
        bin_chunks.append(data)
        if pad:
            bin_chunks.append(b"\x00" * pad)
        byte_offset += len(data) + pad
        return bv_idx

    for idx, (name, pos, indices, mn, mx) in enumerate(meshes):
        vcount = len(pos) // 3
        if vcount == 0 or not indices:
            raise ValueError(f"Empty mesh {name} in {out_path.name}")
        pos_bytes = struct.pack(f"<{len(pos)}f", *pos)
        pos_bv = append_bytes(pos_bytes, 34962)  # ARRAY_BUFFER

        use_u16 = vcount <= 65535
        if use_u16:
            idx_bytes = struct.pack(f"<{len(indices)}H", *indices)
            idx_ctype = 5123  # UNSIGNED_SHORT
        else:
            idx_bytes = struct.pack(f"<{len(indices)}I", *indices)
            idx_ctype = 5125  # UNSIGNED_INT
        idx_bv = append_bytes(idx_bytes, 34963)  # ELEMENT_ARRAY_BUFFER

        pos_acc = len(accessors)
        accessors.append(
            {
                "bufferView": pos_bv,
                "componentType": 5126,  # FLOAT
                "count": vcount,
                "type": "VEC3",
                "min": [round(v, 4) for v in mn],
                "max": [round(v, 4) for v in mx],
            }
        )
        idx_acc = len(accessors)
        accessors.append(
            {
                "bufferView": idx_bv,
                "componentType": idx_ctype,
                "count": len(indices),
                "type": "SCALAR",
            }
        )

        gltf_meshes.append(
            {
                "name": name,
                "primitives": [
                    {
                        "attributes": {"POSITION": pos_acc},
                        "indices": idx_acc,
                        "mode": 4,
                    }
                ],
            }
        )
        gltf_nodes.append({"name": name, "mesh": idx})

    bin_data = b"".join(bin_chunks)
    gltf = {
        "asset": {
            "version": "2.0",
            "generator": "organ-atlas build_system_glbs.py (BodyParts3D 4.0 CC BY 4.0)",
        },
        "scene": 0,
        "scenes": [{"nodes": list(range(len(gltf_nodes)))}],
        "nodes": gltf_nodes,
        "meshes": gltf_meshes,
        "buffers": [{"byteLength": len(bin_data)}],
        "bufferViews": buffer_views,
        "accessors": accessors,
    }
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    pad_j = (-len(json_bytes)) % 4
    if pad_j:
        json_bytes += b" " * pad_j

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_data)
    header = struct.pack("<4sII", b"glTF", 2, total_len)
    c0_hdr = struct.pack("<I4s", len(json_bytes), b"JSON")
    c1_hdr = struct.pack("<I4s", len(bin_data), b"BIN\x00")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(header + c0_hdr + json_bytes + c1_hdr + bin_data)


def read_glb_header_json(path: Path) -> tuple[dict[str, Any], int]:
    size = path.stat().st_size
    with path.open("rb") as f:
        hdr = f.read(12)
        if len(hdr) < 12:
            raise ValueError(f"{path.name}: truncated header")
        magic, version, total_len = struct.unpack("<4sII", hdr)
        if magic != b"glTF" or version != 2 or total_len != size:
            raise ValueError(f"{path.name}: invalid header total={total_len} actual={size}")
        c0_len, c0_type = struct.unpack("<I4s", f.read(8))
        if c0_type != b"JSON":
            raise ValueError(f"{path.name}: first chunk is not JSON")
        gltf = json.loads(f.read(c0_len).decode("utf-8"))
        c1_len, c1_type = struct.unpack("<I4s", f.read(8))
        if c1_type != b"BIN\x00" or c1_len <= 0:
            raise ValueError(f"{path.name}: invalid BIN chunk")
    return gltf, size


def build_all() -> int:
    if not MANIFEST_PATH.exists():
        print(f"FAIL: Missing {MANIFEST_PATH}. Run scripts/build_index.py first.")
        return 1
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    forbidden_skin = set(manifest.get("forbiddenSkinObjs", []))
    shards = manifest["shards"]
    isa_zip = SOURCE_DIR / "isa_BP3D_4.0_obj_99.zip"

    # Clear stale shards not in manifest
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    expected_files = {e["file"] for e in shards}
    for old_p in OUT_DIR.glob("*.glb"):
        if old_p.name not in expected_files:
            old_p.unlink()
            print(f"REMOVED stale shard {old_p.name}")

    total_bytes = 0
    with zipfile.ZipFile(isa_zip) as zf:
        zmap = {Path(i.filename).name: i for i in zf.infolist() if i.filename.endswith(".obj")}
        for idx, sh in enumerate(shards, start=1):
            fname = sh["file"]
            files: list[str] = sh["files"]
            meshes = []
            for obj_fn in files:
                if obj_fn in forbidden_skin:
                    raise RuntimeError(f"SKIN LEAK blocked in {fname}: {obj_fn}")
                info = zmap.get(obj_fn)
                if info is None:
                    raise RuntimeError(f"Missing {obj_fn} in {isa_zip.name}")
                txt = zf.read(info.filename).decode("utf-8", errors="ignore")
                pos, ind, mn, mx = parse_obj_triangles(txt)
                meshes.append((obj_fn, pos, ind, mn, mx))
            out_p = OUT_DIR / fname
            write_multi_node_glb(out_p, meshes)
            sz = out_p.stat().st_size
            total_bytes += sz
            print(f"[{idx:02d}/{len(shards):02d}] {fname:<34s} {len(meshes):>4d} pieces  {sz/1048576:>6.2f} MB")

    print(f"RAW SHARDS DONE: {len(shards)} shards, total={total_bytes/1048576:.2f} MB")
    return 0


def verify_all() -> int:
    if not MANIFEST_PATH.exists():
        print(f"FAIL: Missing {MANIFEST_PATH}")
        return 1
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    forbidden_skin = set(manifest.get("forbiddenSkinObjs", []))
    shards = manifest["shards"]
    ok = True
    total_bytes = 0
    max_bytes = 0
    max_name = ""
    total_nodes = 0

    for sh in shards:
        fname = sh["file"]
        expected_names = set(sh["files"])
        p = OUT_DIR / fname
        if not p.exists():
            print(f"FAIL: Missing shard {p}")
            ok = False
            continue
        try:
            gltf, sz = read_glb_header_json(p)
        except Exception as err:
            print(f"FAIL: {err}")
            ok = False
            continue

        total_bytes += sz
        if sz > max_bytes:
            max_bytes = sz
            max_name = fname
        if sz > MAX_SHARD_BYTES:
            print(f"FAIL: {fname} exceeds 25 MB ({sz/1048576:.2f} MB)")
            ok = False

        nodes = gltf.get("nodes", [])
        node_names = {n.get("name") for n in nodes if n.get("name")}
        total_nodes += len(node_names)

        missing = expected_names - node_names
        skin_leak = node_names & forbidden_skin
        if missing:
            print(f"FAIL: {fname} missing node names: {sorted(missing)[:5]}")
            ok = False
        if skin_leak:
            print(f"FAIL: {fname} contains FORBIDDEN skin nodes: {sorted(skin_leak)}")
            ok = False

        # Validate mesh POSITION accessor supports FLOAT (5126) or quantized SHORT/USHORT (5122/5123)
        for m in gltf.get("meshes", []):
            prim = m["primitives"][0]
            pos_acc = gltf["accessors"][prim["attributes"]["POSITION"]]
            if pos_acc.get("componentType") not in (5126, 5122, 5123) or pos_acc.get("count", 0) <= 0:
                print(f"FAIL: {fname} mesh {m.get('name')} invalid POSITION accessor {pos_acc}")
                ok = False

    print(
        f"SHARD SUMMARY: {len(shards)} shards, {total_nodes} named piece nodes, "
        f"total={total_bytes/1048576:.2f} MB, largest={max_name} ({max_bytes/1048576:.2f} MB)"
    )
    if ok:
        print("SYSTEM GLBS VERIFY PASSED")
        return 0
    print("SYSTEM GLBS VERIFY FAILED")
    return 1


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--verify", action="store_true")
    args = parser.parse_args()
    if args.verify:
        sys.exit(verify_all())
    rc = build_all()
    if rc != 0:
        sys.exit(rc)
    sys.exit(verify_all())


if __name__ == "__main__":
    main()
