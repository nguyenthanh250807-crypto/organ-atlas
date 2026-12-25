"""Build BodyParts3D + TA2 + verified Vietnamese dataset and extract OBJ meshes.

Usage:
  python scripts/build_index.py           # extract OBJ meshes & write public/data/*.json
  python scripts/build_index.py --verify  # verify integrity without re-extracting
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import zipfile
from collections import defaultdict
from pathlib import Path
from typing import Any

SOURCE_DIR = Path(r"C:\Users\LENOVO\Downloads\Tiêu hoá Tiết Niệu")
PROJECT_DIR = Path(__file__).resolve().parent.parent
VI_MAPPING_PATH = Path(__file__).resolve().parent / "vi_mapping_alimentary_urinary.json"
MODELS_OUT_DIR = PROJECT_DIR / "public" / "models"
DATA_OUT_DIR = PROJECT_DIR / "public" / "data"

NO_VI_DESC = "[Chưa có mô tả tiếng Việt — xem tên chuẩn EN/Latin]"

SYSTEMS: list[dict[str, Any]] = [
    {
        "id": "alimentary",
        "rootId": "FMA7152",
        "nameVi": "Hệ tiêu hóa",
        "nameEn": "Alimentary system",
        "color": "#e07a5f",
        "isReferenceBones": False,
        "priority": 1,
        "extraIsa": [
            ("FMA59804", "FMA49184"),  # right sublingual gland
            ("FMA59805", "FMA49184"),  # left sublingual gland
            ("FMA54877", "FMA7152"),   # subdivision of pharynx
            ("FMA7196", "FMA7152"),    # spleen (related to pancreas tail)
        ],
    },
    {
        "id": "urinary",
        "rootId": "FMA7159",
        "nameVi": "Hệ tiết niệu",
        "nameEn": "Urinary system",
        "color": "#f2cc8f",
        "isReferenceBones": False,
        "priority": 1,
        "extraIsa": [],
    },
    {
        "id": "skeletal",
        "rootId": "FMA23881",
        "nameVi": "Hệ xương (Khung tham chiếu)",
        "nameEn": "Skeletal system",
        "color": "#d6d3d1",
        "isReferenceBones": True,
        "priority": 2,
        "extraIsa": [],
    },
    {
        "id": "respiratory",
        "rootId": "FMA7158",
        "nameVi": "Hệ hô hấp",
        "nameEn": "Respiratory system",
        "color": "#7dd3fc",
        "isReferenceBones": False,
        "priority": 2,
        "extraIsa": [],
    },
    {
        "id": "cardiovascular",
        "rootId": "FMA7161",
        "nameVi": "Hệ tim mạch",
        "nameEn": "Cardiovascular system",
        "color": "#ef4444",
        "isReferenceBones": False,
        "priority": 2,
        "extraIsa": [],
    },
    {
        "id": "nervous",
        "rootId": "FMA7157",
        "nameVi": "Hệ thần kinh",
        "nameEn": "Nervous system",
        "color": "#facc15",
        "isReferenceBones": False,
        "priority": 2,
        "extraIsa": [],
    },
    {
        "id": "endocrine",
        "rootId": "FMA9668",
        "nameVi": "Hệ nội tiết",
        "nameEn": "Endocrine system",
        "color": "#c084fc",
        "isReferenceBones": False,
        "priority": 2,
        "extraIsa": [],
    },
    {
        "id": "genital",
        "rootId": "FMA7160",
        "nameVi": "Hệ sinh dục",
        "nameEn": "Genital system",
        "color": "#f472b6",
        "isReferenceBones": False,
        "priority": 2,
        "extraIsa": [],
    },
]

# Exact US -> UK spelling normalizations for TA2 English lookup only.
US_UK_REPLACEMENTS: list[tuple[str, str]] = [
    ("esophagus", "oesophagus"),
    ("esophageal", "oesophageal"),
    ("cecum", "caecum"),
    ("cecal", "caecal"),
    ("ileocecal", "ileocaecal"),
    ("tenia", "taenia"),
    ("hemato", "haemato"),
    ("fetal", "foetal"),
]


def norm_en(text: str) -> str:
    s = re.sub(r"\s+", " ", text.strip().lower())
    return s


def us_to_uk(text: str) -> str:
    s = norm_en(text)
    for us, uk in US_UK_REPLACEMENTS:
        s = re.sub(rf"\b{re.escape(us)}\b", uk, s)
        if us in ("ileocecal", "cecal", "esophageal"):
            s = s.replace(us, uk)
    return s


def load_ta2(csv_path: Path) -> dict[str, tuple[str, str]]:
    lookup: dict[str, tuple[str, str]] = {}
    with csv_path.open(encoding="utf-8-sig") as f:
        for idx, raw in enumerate(f):
            line = raw.strip()
            if not line:
                continue
            if line.startswith('"') and line.endswith('"'):
                line = line[1:-1]
            cols = line.split(";")
            if idx == 0 or len(cols) < 3:
                continue
            ta2_id, en, lat = cols[0].strip(), cols[1].strip(), cols[2].strip()
            if not ta2_id.isdigit() or not en or not lat:
                continue
            key = norm_en(en)
            if key not in lookup:
                lookup[key] = (ta2_id, lat)
    return lookup


def match_ta2(name_en: str, ta2: dict[str, tuple[str, str]]) -> tuple[str | None, str | None]:
    k1 = norm_en(name_en)
    if k1 in ta2:
        return ta2[k1]
    k2 = us_to_uk(name_en)
    if k2 in ta2:
        return ta2[k2]
    return None, None


def load_bp3d_tree(prefix: str) -> tuple[dict[str, tuple[str, str]], dict[str, list[str]], dict[str, list[str]]]:
    parts: dict[str, tuple[str, str]] = {}
    with (SOURCE_DIR / f"{prefix}_parts_list_e.txt").open(encoding="utf-8") as f:
        f.readline()
        for line in f:
            cols = line.rstrip("\n").split("\t")
            if len(cols) >= 3:
                parts[cols[0].strip()] = (cols[1].strip(), cols[2].strip())

    children: dict[str, list[str]] = defaultdict(list)
    with (SOURCE_DIR / f"{prefix}_inclusion_relation_list.txt").open(encoding="utf-8") as f:
        f.readline()
        for line in f:
            cols = line.rstrip("\n").split("\t")
            if len(cols) >= 4:
                p_id, c_id = cols[0].strip(), cols[2].strip()
                if c_id not in children[p_id]:
                    children[p_id].append(c_id)

    elems: dict[str, list[str]] = defaultdict(list)
    with (SOURCE_DIR / f"{prefix}_element_parts.txt").open(encoding="utf-8") as f:
        f.readline()
        for line in f:
            cols = line.rstrip("\n").split("\t")
            if len(cols) >= 3:
                c_id, fj = cols[0].strip(), cols[2].strip()
                fname = fj if fj.endswith(".obj") else f"{fj}.obj"
                if fname not in elems[c_id]:
                    elems[c_id].append(fname)

    return parts, children, elems


def collect_subtree_with_parent(
    root_id: str,
    children_map: dict[str, list[str]],
    elems_map: dict[str, list[str]],
) -> tuple[list[str], dict[str, str | None], dict[str, int]]:
    """BFS over partof tree, retaining only concepts that have at least 1 OBJ mesh."""
    ordered: list[str] = []
    parent_of: dict[str, str | None] = {root_id: None}
    depth_of: dict[str, int] = {root_id: 0}
    seen = {root_id}
    queue = [root_id]
    while queue:
        cur = queue.pop(0)
        if len(elems_map.get(cur, [])) > 0:
            ordered.append(cur)
        for ch in children_map.get(cur, []):
            if ch not in seen and len(elems_map.get(ch, [])) > 0:
                seen.add(ch)
                parent_of[ch] = cur
                depth_of[ch] = depth_of[cur] + 1
                queue.append(ch)
    return ordered, parent_of, depth_of


def build_data(verify_only: bool = False) -> int:
    ta2 = load_ta2(SOURCE_DIR / "TA2.csv")
    partof_parts, partof_children, partof_elems = load_bp3d_tree("partof")
    isa_parts, _isa_children, isa_elems = load_bp3d_tree("isa")

    vi_map: dict[str, dict[str, Any]] = json.loads(VI_MAPPING_PATH.read_text(encoding="utf-8"))

    partof_zip_path = SOURCE_DIR / "partof_BP3D_4.0_obj_99.zip"
    isa_zip_path = SOURCE_DIR / "isa_BP3D_4.0_obj_99.zip"

    MODELS_OUT_DIR.mkdir(parents=True, exist_ok=True)
    DATA_OUT_DIR.mkdir(parents=True, exist_ok=True)

    all_needed_files: dict[str, str] = {}  # filename -> preferred source ('partof' | 'isa')
    systems_summary: list[dict[str, Any]] = []

    if verify_only:
        systems_json_path = DATA_OUT_DIR / "systems.json"
        if not systems_json_path.exists():
            print("FAIL: public/data/systems.json does not exist. Run without --verify first.")
            return 1
        systems_summary = json.loads(systems_json_path.read_text(encoding="utf-8"))
        ok = True
        print(f"{'System':<16} {'Concepts':>8} {'Core':>6} {'OBJs':>6} {'SizeMB':>8} {'TA2':>6} {'VI':>6} {'Desc':>6}")
        print("-" * 74)
        for sys_meta in systems_summary:
            sid = sys_meta["id"]
            sp = DATA_OUT_DIR / f"{sid}.json"
            if not sp.exists():
                print(f"FAIL: Missing {sp}")
                ok = False
                continue
            payload = json.loads(sp.read_text(encoding="utf-8"))
            items = payload["items"]
            seen_ids: set[str] = set()
            missing_objs: list[str] = []
            core_missing_vi: list[str] = []
            for it in items:
                if it["id"] in seen_ids:
                    print(f"FAIL: Duplicate id {it['id']} in {sid}.json")
                    ok = False
                seen_ids.add(it["id"])
                for fname in it["elementFiles"]:
                    fpath = MODELS_OUT_DIR / fname
                    if not fpath.exists():
                        missing_objs.append(fname)
                if sid in ("alimentary", "urinary") and it["isCore"]:
                    if not it.get("nameVi") or not it.get("descriptionSource"):
                        core_missing_vi.append(it["id"])

            if missing_objs:
                print(f"FAIL: {sid}.json references {len(missing_objs)} missing OBJ files (e.g. {missing_objs[:5]})")
                ok = False
            if core_missing_vi:
                print(f"FAIL: {sid}.json core items missing nameVi/descriptionSource: {core_missing_vi}")
                ok = False

            ta2_cnt = sum(1 for x in items if x.get("nameLatin"))
            vi_cnt = sum(1 for x in items if x.get("nameVi"))
            desc_cnt = sum(1 for x in items if x.get("descriptionSource"))
            print(
                f"{sid:<16} {len(items):>8} {sys_meta['coreCount']:>6} {sys_meta['objCount']:>6} "
                f"{sys_meta['sizeMB']:>8.2f} {ta2_cnt:>6} {vi_cnt:>6} {desc_cnt:>6}"
            )

        # Check no single extracted OBJ exceeds 50 MB
        oversized = [p for p in MODELS_OUT_DIR.glob("*.obj") if p.stat().st_size > 50 * 1024 * 1024]
        if oversized:
            print(f"FAIL: Oversized OBJ files (>50MB): {[p.name for p in oversized]}")
            ok = False

        largest = max((p.stat().st_size for p in MODELS_OUT_DIR.glob("*.obj")), default=0) / (1024 * 1024)
        total_obj_count = sum(1 for _ in MODELS_OUT_DIR.glob("*.obj"))
        total_obj_mb = sum(p.stat().st_size for p in MODELS_OUT_DIR.glob("*.obj")) / (1024 * 1024)
        print("-" * 74)
        print(f"Total extracted OBJs in public/models/: {total_obj_count} ({total_obj_mb:.2f} MB, largest: {largest:.2f} MB)")
        if ok:
            print("VERIFY PASSED")
            return 0
        print("VERIFY FAILED")
        return 1

    # Full build mode
    per_system_payloads: list[tuple[dict[str, Any], dict[str, Any]]] = []
    for sys_cfg in SYSTEMS:
        sid = sys_cfg["id"]
        root_id = sys_cfg["rootId"]
        ordered_ids, parent_of, depth_of = collect_subtree_with_parent(root_id, partof_children, partof_elems)

        id_set = set(ordered_ids)
        records_raw: list[tuple[str, str, str, str | None, int, list[str], str]] = []
        for fid in ordered_ids:
            bp_id, name_en = partof_parts[fid]
            efiles = sorted(set(partof_elems[fid]))
            records_raw.append((fid, bp_id, name_en, parent_of[fid], depth_of[fid], efiles, "partof"))
            for fn in efiles:
                all_needed_files.setdefault(fn, "partof")

        # Append curated ISA additions (e.g., sublingual glands, pharynx, spleen in alimentary)
        for isa_fid, attach_parent in sys_cfg.get("extraIsa", []):
            if isa_fid in id_set or isa_fid not in isa_parts:
                continue
            efiles = sorted(set(isa_elems.get(isa_fid, [])))
            if not efiles:
                continue
            bp_id, name_en = isa_parts[isa_fid]
            records_raw.append((isa_fid, bp_id, name_en, attach_parent, 2, efiles, "isa"))
            id_set.add(isa_fid)
            for fn in efiles:
                all_needed_files.setdefault(fn, "isa")

        # Build children map inside this system
        sys_children: dict[str, list[str]] = defaultdict(list)
        elem_lookup: dict[str, set[str]] = {}
        for fid, _bp, _en, p_id, _d, efiles, _src in records_raw:
            elem_lookup[fid] = set(efiles)
            if p_id and p_id in id_set:
                sys_children[p_id].append(fid)

        items: list[dict[str, Any]] = []
        unique_objs: set[str] = set()
        for fid, bp_id, name_en, p_id, depth, efiles, src in records_raw:
            unique_objs.update(efiles)
            descendant_objs: set[str] = set()
            for ch in sys_children.get(fid, []):
                descendant_objs |= elem_lookup.get(ch, set())
            own_files = sorted(set(efiles) - descendant_objs)
            child_ids = sys_children.get(fid, [])
            is_leaf = len(child_ids) == 0

            ta2_id, name_latin = match_ta2(name_en, ta2)
            vi = vi_map.get(fid)

            if vi is not None:
                name_vi = vi.get("nameVi")
                aliases = sorted(set([name_en.lower()] + ([name_latin.lower()] if name_latin else []) + vi.get("aliases", [])))
                hint = vi.get("hint")
                region = vi.get("region", "general")
                layer = vi.get("layer", "middle")
                is_core = bool(vi.get("isCore", False))
                description = vi.get("description") or NO_VI_DESC
                description_source = vi.get("descriptionSource")
            else:
                name_vi = None
                aliases = sorted(set([name_en.lower()] + ([name_latin.lower()] if name_latin else [])))
                hint = None
                region = "general"
                layer = "middle"
                # Reasonable default Core flag for non-priority systems
                if len(records_raw) <= 15:
                    is_core = is_leaf
                else:
                    is_core = depth in (1, 2) and is_leaf
                description = NO_VI_DESC
                description_source = None

            items.append(
                {
                    "id": fid,
                    "bpId": bp_id,
                    "ta2Id": ta2_id,
                    "nameEn": name_en,
                    "nameLatin": name_latin,
                    "nameVi": name_vi,
                    "aliases": aliases,
                    "hint": hint,
                    "system": sid,
                    "region": region,
                    "layer": layer,
                    "isCore": is_core,
                    "isLeaf": is_leaf,
                    "depth": depth,
                    "parentId": p_id,
                    "childrenIds": child_ids,
                    "elementFiles": efiles,
                    "ownElementFiles": own_files,
                    "source": src,
                    "description": description,
                    "descriptionSource": description_source,
                }
            )

        # Ensure non-priority systems have a usable Core subset when depth<=2 yields 0 leaves
        if sid not in ("alimentary", "urinary") and not any(x["isCore"] for x in items):
            leaf_candidates = sorted(
                (x for x in items if x["isLeaf"]),
                key=lambda x: (x["depth"], x["nameEn"]),
            )
            for cand in leaf_candidates[:30]:
                cand["isCore"] = True

        sorted_unique_objs = sorted(unique_objs)
        payload = {
            "id": sid,
            "rootId": root_id,
            "nameVi": sys_cfg["nameVi"],
            "nameEn": sys_cfg["nameEn"],
            "color": sys_cfg["color"],
            "isReferenceBones": sys_cfg["isReferenceBones"],
            "uniqueElementFiles": sorted_unique_objs,
            "items": items,
        }
        sys_meta = {
            "id": sid,
            "rootId": root_id,
            "nameVi": sys_cfg["nameVi"],
            "nameEn": sys_cfg["nameEn"],
            "color": sys_cfg["color"],
            "isReferenceBones": sys_cfg["isReferenceBones"],
            "priority": sys_cfg["priority"],
            "conceptCount": len(items),
            "coreCount": sum(1 for x in items if x["isCore"]),
            "objCount": len(sorted_unique_objs),
            "ta2MatchedCount": sum(1 for x in items if x["nameLatin"]),
            "viMappedCount": sum(1 for x in items if x["nameVi"]),
            "descVerifiedCount": sum(1 for x in items if x["descriptionSource"]),
            "sizeMB": 0.0,  # filled after extraction
        }
        per_system_payloads.append((sys_meta, payload))

    # Extract needed OBJ files from BodyParts3D zips (prefer partof, fallback isa)
    extracted = 0
    skipped = 0
    missing: list[str] = []
    with zipfile.ZipFile(partof_zip_path) as z_partof, zipfile.ZipFile(isa_zip_path) as z_isa:
        p_index = {Path(i.filename).name: i for i in z_partof.infolist() if i.filename.endswith(".obj")}
        i_index = {Path(i.filename).name: i for i in z_isa.infolist() if i.filename.endswith(".obj")}

        for fname, pref in sorted(all_needed_files.items()):
            zf, info = (z_partof, p_index.get(fname)) if pref == "partof" else (z_isa, i_index.get(fname))
            if info is None:
                zf, info = (z_isa, i_index.get(fname)) if pref == "partof" else (z_partof, p_index.get(fname))
            if info is None:
                missing.append(fname)
                continue
            out_path = MODELS_OUT_DIR / fname
            if out_path.exists() and out_path.stat().st_size == info.file_size:
                skipped += 1
                continue
            out_path.write_bytes(zf.read(info.filename))
            extracted += 1

    if missing:
        print(f"ERROR: Missing {len(missing)} OBJ files in both zips: {missing[:10]}")
        return 1

    # Compute exact extracted sizes per system and write JSON files
    for sys_meta, payload in per_system_payloads:
        size_bytes = sum((MODELS_OUT_DIR / fn).stat().st_size for fn in payload["uniqueElementFiles"])
        sys_meta["sizeMB"] = round(size_bytes / (1024 * 1024), 2)
        systems_summary.append(sys_meta)
        (DATA_OUT_DIR / f"{sys_meta['id']}.json").write_text(
            json.dumps(payload, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

    (DATA_OUT_DIR / "systems.json").write_text(
        json.dumps(systems_summary, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    print(f"Extraction done: extracted={extracted}, skipped={skipped}, unique={len(all_needed_files)}")
    return 0


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--verify", action="store_true", help="Verify generated data & OBJ integrity")
    args = parser.parse_args()
    sys.exit(build_data(verify_only=args.verify))


if __name__ == "__main__":
    main()
