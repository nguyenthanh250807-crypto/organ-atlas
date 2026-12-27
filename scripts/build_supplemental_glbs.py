"""Extract genuinely missing small anatomical organs from local Z-Anatomy Startup.glb
(CC BY-SA 4.0) into a lightweight single GLB (`public/models/supplemental_organs.glb`)
aligned into BodyParts3D 4.0 coordinate space (mm, Z-up).

Measured rigid alignment across shared landmarks (Liver, Stomach, Gallbladder, Pancreas):
  x_bp =  1000 * x_za
  y_bp = -1000 * z_za - 100.0
  z_bp =  1000 * y_za -  68.0
Residual: ~0.5 - 1.5 mm on Liver, Stomach, Gallbladder.

Included nodes (NOT duplicated from BP3D):
  - ZA_PLEURA          : Pleura (outer translucent lung envelope, 3,442 verts)
  - ZA_THYROID         : Thyroid gland (168 verts)
  - ZA_PARATHYROID_SL  : Superior parathyroid gland.l
  - ZA_PARATHYROID_SR  : Superior parathyroid gland.r
  - ZA_PARATHYROID_IL  : Inferior parathyroid gland.l
  - ZA_PARATHYROID_IR  : Inferior parathyroid gland.r
  - ZA_PAROTID_L       : Parotid gland.l
  - ZA_PAROTID_R       : Parotid gland.r
  - ZA_PAROTID_ACC_L   : (Accessory parotid gland).l
  - ZA_PAROTID_ACC_R   : (Accessory parotid gland).r
  - ZA_PALATINE_TONSIL_L : Palatine tonsil.l
  - ZA_PALATINE_TONSIL_R : Palatine tonsil.r

Usage:
  python scripts/build_supplemental_glbs.py
  python scripts/build_supplemental_glbs.py --verify
"""

from __future__ import annotations

import argparse
import json
import math
import struct
import sys
from pathlib import Path
from typing import Any

PROJECT_DIR = Path(__file__).resolve().parent.parent
STARTUP_GLB = Path(r"C:\Users\LENOVO\Downloads\Startup.glb")
OUT_GLB = PROJECT_DIR / "public" / "models" / "supplemental_organs.glb"
META_JSON = PROJECT_DIR / "public" / "data" / "supplemental_organs.json"

NO_VERIFIED_DESC = "[Không có thông tin trong tài liệu / Chưa đủ dữ liệu xác thực]"

# Rigid alignment measured against BodyParts3D 4.0 landmarks (mm, Z-up)
OFFSET_Y_MM = -100.0
OFFSET_Z_MM = -68.0

TARGET_SPECS: list[dict[str, Any]] = [
    {
        "nodeName": "ZA_PLEURA",
        "zaName": "Pleura",
        "system": "respiratory",
        "nameVi": "Màng phổi (Bao hai phổi)",
        "nameEn": "Pleura",
        "color": "#7dd3fc",
        "opacity": 0.22,
        "region": "lung_envelope",
        "hint": "Lớp màng bọc ngoài 2 phổi (Z-Anatomy)",
    },
    {
        "nodeName": "ZA_THYROID",
        "zaName": "Thyroid gland",
        "system": "endocrine",
        "nameVi": "Tuyến giáp",
        "nameEn": "Thyroid gland",
        "color": "#c084fc",
        "opacity": 0.96,
        "region": "endocrine_glands",
        "hint": "Tuyến nội tiết trước khí quản (Z-Anatomy)",
    },
    {
        "nodeName": "ZA_PARATHYROID_SL",
        "zaName": "Superior parathyroid gland.l",
        "system": "endocrine",
        "nameVi": "Tuyến cận giáp trên trái",
        "nameEn": "Left superior parathyroid gland",
        "color": "#e9d5ff",
        "opacity": 1.0,
        "region": "endocrine_glands",
        "hint": None,
    },
    {
        "nodeName": "ZA_PARATHYROID_SR",
        "zaName": "Superior parathyroid gland.r",
        "system": "endocrine",
        "nameVi": "Tuyến cận giáp trên phải",
        "nameEn": "Right superior parathyroid gland",
        "color": "#e9d5ff",
        "opacity": 1.0,
        "region": "endocrine_glands",
        "hint": None,
    },
    {
        "nodeName": "ZA_PARATHYROID_IL",
        "zaName": "Inferior parathyroid gland.l",
        "system": "endocrine",
        "nameVi": "Tuyến cận giáp dưới trái",
        "nameEn": "Left inferior parathyroid gland",
        "color": "#e9d5ff",
        "opacity": 1.0,
        "region": "endocrine_glands",
        "hint": None,
    },
    {
        "nodeName": "ZA_PARATHYROID_IR",
        "zaName": "Inferior parathyroid gland.r",
        "system": "endocrine",
        "nameVi": "Tuyến cận giáp dưới phải",
        "nameEn": "Right inferior parathyroid gland",
        "color": "#e9d5ff",
        "opacity": 1.0,
        "region": "endocrine_glands",
        "hint": None,
    },
    {
        "nodeName": "ZA_PAROTID_L",
        "zaName": "Parotid gland.l",
        "system": "alimentary",
        "nameVi": "Tuyến nước bọt mang tai trái",
        "nameEn": "Left parotid gland",
        "color": "#34d399",
        "opacity": 0.94,
        "region": "mouth_pharynx",
        "hint": "Tuyến nước bọt lớn trước tai trái (Z-Anatomy)",
    },
    {
        "nodeName": "ZA_PAROTID_R",
        "zaName": "Parotid gland.r",
        "system": "alimentary",
        "nameVi": "Tuyến nước bọt mang tai phải",
        "nameEn": "Right parotid gland",
        "color": "#34d399",
        "opacity": 0.94,
        "region": "mouth_pharynx",
        "hint": "Tuyến nước bọt lớn trước tai phải (Z-Anatomy)",
    },
    {
        "nodeName": "ZA_PAROTID_ACC_L",
        "zaName": "(Accessory parotid gland).l",
        "system": "alimentary",
        "nameVi": "Tuyến mang tai phụ trái",
        "nameEn": "Left accessory parotid gland",
        "color": "#6ee7b7",
        "opacity": 0.95,
        "region": "mouth_pharynx",
        "hint": None,
    },
    {
        "nodeName": "ZA_PAROTID_ACC_R",
        "zaName": "(Accessory parotid gland).r",
        "system": "alimentary",
        "nameVi": "Tuyến mang tai phụ phải",
        "nameEn": "Right accessory parotid gland",
        "color": "#6ee7b7",
        "opacity": 0.95,
        "region": "mouth_pharynx",
        "hint": None,
    },
    {
        "nodeName": "ZA_PALATINE_TONSIL_L",
        "zaName": "Palatine tonsil.l",
        "system": "alimentary",
        "nameVi": "Hạnh nhân khẩu cái (Amidan) trái",
        "nameEn": "Left palatine tonsil",
        "color": "#f472b6",
        "opacity": 0.96,
        "region": "mouth_pharynx",
        "hint": "Amidan khẩu cái trái (Z-Anatomy)",
    },
    {
        "nodeName": "ZA_PALATINE_TONSIL_R",
        "zaName": "Palatine tonsil.r",
        "system": "alimentary",
        "nameVi": "Hạnh nhân khẩu cái (Amidan) phải",
        "nameEn": "Right palatine tonsil",
        "color": "#f472b6",
        "opacity": 0.96,
        "region": "mouth_pharynx",
        "hint": "Amidan khẩu cái phải (Z-Anatomy)",
    },
]

COMPONENT_FMT = {
    5120: ("b", 1),
    5121: ("B", 1),
    5122: ("h", 2),
    5123: ("H", 2),
    5125: ("I", 4),
    5126: ("f", 4),
}
TYPE_COUNT = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def read_glb(path: Path) -> tuple[dict[str, Any], bytes]:
    with path.open("rb") as f:
        magic, version, total_len = struct.unpack("<4sII", f.read(12))
        if magic != b"glTF" or version != 2:
            raise ValueError(f"Unsupported GLB header in {path}")
        json_len, json_type = struct.unpack("<II", f.read(8))
        if json_type != 0x4E4F534A:
            raise ValueError("Missing JSON chunk")
        gltf = json.loads(f.read(json_len).decode("utf-8"))
        bin_len, bin_type = struct.unpack("<II", f.read(8))
        if bin_type != 0x004E4942:
            raise ValueError("Missing BIN chunk")
        blob = f.read(bin_len)
    return gltf, blob


def read_accessor(gltf: dict[str, Any], blob: bytes, acc_idx: int) -> list[tuple[float | int, ...]]:
    acc = gltf["accessors"][acc_idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    count = acc["count"]
    ctype = acc["componentType"]
    fmt_char, comp_sz = COMPONENT_FMT[ctype]
    ncomp = TYPE_COUNT[acc["type"]]
    elem_sz = comp_sz * ncomp
    stride = bv.get("byteStride", elem_sz)
    base_off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    out = []
    unpacker = struct.Struct("<" + fmt_char * ncomp)
    for i in range(count):
        off = base_off + i * stride
        out.append(unpacker.unpack_from(blob, off))
    return out


def mat_mul_pt(m: list[float], pt: tuple[float, float, float]) -> tuple[float, float, float]:
    x, y, z = pt
    return (
        m[0] * x + m[4] * y + m[8] * z + m[12],
        m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14],
    )


def za_to_bp3d(pt_m: tuple[float, float, float]) -> tuple[float, float, float]:
    x_za, y_za, z_za = pt_m
    return (
        1000.0 * x_za,
        -1000.0 * z_za + OFFSET_Y_MM,
        1000.0 * y_za + OFFSET_Z_MM,
    )


def write_multi_node_glb(
    out_path: Path,
    meshes: list[tuple[str, list[float], list[int], list[float], list[float]]],
) -> None:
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

    for name, positions, indices, min_xyz, max_xyz in meshes:
        vcount = len(positions) // 3
        pos_bytes = struct.pack(f"<{len(positions)}f", *positions)
        pos_bv = append_bytes(pos_bytes, 34962)
        pos_acc = len(accessors)
        accessors.append(
            {
                "bufferView": pos_bv,
                "componentType": 5126,
                "count": vcount,
                "type": "VEC3",
                "min": min_xyz,
                "max": max_xyz,
            }
        )
        if vcount <= 65535:
            idx_bytes = struct.pack(f"<{len(indices)}H", *indices)
            idx_ctype = 5123
        else:
            idx_bytes = struct.pack(f"<{len(indices)}I", *indices)
            idx_ctype = 5125
        idx_bv = append_bytes(idx_bytes, 34963)
        idx_acc = len(accessors)
        accessors.append(
            {
                "bufferView": idx_bv,
                "componentType": idx_ctype,
                "count": len(indices),
                "type": "SCALAR",
            }
        )
        m_idx = len(gltf_meshes)
        gltf_meshes.append(
            {
                "name": name,
                "primitives": [{"attributes": {"POSITION": pos_acc}, "indices": idx_acc, "mode": 4}],
            }
        )
        gltf_nodes.append({"name": name, "mesh": m_idx})

    bin_blob = b"".join(bin_chunks)
    gltf_doc = {
        "asset": {
            "version": "2.0",
            "generator": "organ-atlas/build_supplemental_glbs.py (Z-Anatomy CC BY-SA 4.0)",
        },
        "scene": 0,
        "scenes": [{"nodes": list(range(len(gltf_nodes)))}],
        "nodes": gltf_nodes,
        "meshes": gltf_meshes,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_blob)}],
    }
    json_bytes = json.dumps(gltf_doc, separators=(",", ":")).encode("utf-8")
    json_pad = (-len(json_bytes)) % 4
    json_bytes += b" " * json_pad
    bin_pad = (-len(bin_blob)) % 4
    bin_blob += b"\x00" * bin_pad
    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_blob)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, total_len))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(bin_blob), 0x004E4942))
        f.write(bin_blob)


def build() -> int:
    if not STARTUP_GLB.exists():
        print(f"FAIL: Missing {STARTUP_GLB}")
        return 1
    gltf, blob = read_glb(STARTUP_GLB)
    nodes_by_name = {
        n.get("name"): n for n in gltf["nodes"] if n.get("name") and n.get("mesh") is not None
    }

    extracted_meshes: list[tuple[str, list[float], list[int], list[float], list[float]]] = []
    meta_entries: list[dict[str, Any]] = []

    for spec in TARGET_SPECS:
        node = nodes_by_name.get(spec["zaName"])
        if node is None:
            print(f"FAIL: Missing Z-Anatomy node '{spec['zaName']}' in Startup.glb")
            return 1
        mesh_obj = gltf["meshes"][node["mesh"]]
        m = node.get("matrix", [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])

        all_pos: list[float] = []
        all_idx: list[int] = []
        min_xyz = [math.inf, math.inf, math.inf]
        max_xyz = [-math.inf, -math.inf, -math.inf]
        base_vert = 0

        for prim in mesh_obj["primitives"]:
            pos_acc = prim["attributes"].get("POSITION")
            if pos_acc is None:
                continue
            pts = read_accessor(gltf, blob, pos_acc)
            for pt in pts:
                wx, wy, wz = za_to_bp3d(mat_mul_pt(m, (float(pt[0]), float(pt[1]), float(pt[2]))))
                all_pos.extend((wx, wy, wz))
                if wx < min_xyz[0]: min_xyz[0] = wx
                if wy < min_xyz[1]: min_xyz[1] = wy
                if wz < min_xyz[2]: min_xyz[2] = wz
                if wx > max_xyz[0]: max_xyz[0] = wx
                if wy > max_xyz[1]: max_xyz[1] = wy
                if wz > max_xyz[2]: max_xyz[2] = wz
            if "indices" in prim:
                raw_idx = read_accessor(gltf, blob, prim["indices"])
                for ix in raw_idx:
                    all_idx.append(base_vert + int(ix[0]))
            else:
                all_idx.extend(range(base_vert, base_vert + len(pts)))
            base_vert += len(pts)

        extracted_meshes.append((spec["nodeName"], all_pos, all_idx, min_xyz, max_xyz))
        sz = [round(max_xyz[i] - min_xyz[i], 1) for i in range(3)]
        meta_entries.append(
            {
                "nodeName": spec["nodeName"],
                "zaName": spec["zaName"],
                "system": spec["system"],
                "nameVi": spec["nameVi"],
                "nameEn": spec["nameEn"],
                "color": spec["color"],
                "opacity": spec["opacity"],
                "region": spec["region"],
                "hint": spec["hint"],
                "vertices": base_vert,
                "triangles": len(all_idx) // 3,
                "bboxMinMm": [round(v, 1) for v in min_xyz],
                "bboxMaxMm": [round(v, 1) for v in max_xyz],
                "sizeMm": sz,
                "license": "CC BY-SA 4.0",
                "source": "Z-Anatomy (Startup.glb)",
                "description": NO_VERIFIED_DESC,
                "descriptionSource": None,
            }
        )
        print(f"OK {spec['nodeName']:22s} verts={base_vert:5d} tris={len(all_idx)//3:5d} size(mm)={sz}")

    write_multi_node_glb(OUT_GLB, extracted_meshes)
    META_JSON.write_text(
        json.dumps(
            {
                "version": 1,
                "glb": "supplemental_organs.glb",
                "source": "Z-Anatomy (CC BY-SA 4.0)",
                "alignment": {
                    "formula": "x_bp=1000*x_za, y_bp=-1000*z_za-100, z_bp=1000*y_za-68",
                    "measuredResidualMm": "0.5–1.5 mm (Liver/Stomach/Gallbladder)",
                },
                "items": meta_entries,
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    print(
        f"\nWROTE {OUT_GLB} ({OUT_GLB.stat().st_size/1024:.1f} KB) + {META_JSON} ({len(meta_entries)} organs)"
    )
    return 0


def verify() -> int:
    if not OUT_GLB.exists() or not META_JSON.exists():
        print("FAIL: Missing supplemental_organs.glb or supplemental_organs.json")
        return 1
    gltf, _ = read_glb(OUT_GLB)
    names = {n.get("name") for n in gltf.get("nodes", []) if n.get("name")}
    expected = {s["nodeName"] for s in TARGET_SPECS}
    missing = expected - names
    if missing:
        print(f"FAIL: Missing nodes in GLB: {sorted(missing)}")
        return 1
    meta = json.loads(META_JSON.read_text(encoding="utf-8"))
    if len(meta.get("items", [])) != len(TARGET_SPECS):
        print("FAIL: Metadata count mismatch")
        return 1
    sz_kb = OUT_GLB.stat().st_size / 1024
    print(f"VERIFY PASSED: {OUT_GLB.name} ({sz_kb:.1f} KB, {len(expected)} nodes)")
    return 0


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--verify", action="store_true")
    args = ap.parse_args()
    sys.exit(verify() if args.verify else build())
