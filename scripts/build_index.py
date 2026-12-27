"""Build 12-system BodyParts3D + TA2 + RASA Vietnamese dataset, search index, and shard manifest.

Scope (approved plan v3):
  9 expanded systems (RASA male taxonomy, BodyParts3D 4.0):
    skeletal, muscular, arterial, venous, nervous, respiratory, alimentary, urinary, connective
  3 preserved legacy systems (no expansion):
    cardiac (heart chambers/valves/pulmonary valve + FMA7088 over those exact pieces),
    endocrine (4 concepts / 7 OBJs),
    genital (2 concepts / 1 OBJ)

Strict exclusions:
  - NO skin / integumentary meshes (FJ2810.obj, FJ2812.obj, FJ2813.obj, FJ2814.obj, FJ2815.obj).
  - NO invented descriptions: new concepts without a curated textbook/PDF source get
    description = "[Không có thông tin trong tài liệu / Chưa đủ dữ liệu xác thực]" and descriptionSource = None.

Usage:
  python scripts/build_index.py           # build public/data/*.json + scripts/shard_manifest.json
  python scripts/build_index.py --verify  # verify JSON integrity, skin exclusion, GLB shards & links
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import zipfile
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

SOURCE_DIR = Path(r"C:\Users\LENOVO\Downloads\Tiêu hoá Tiết Niệu")
PROJECT_DIR = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = Path(__file__).resolve().parent
VI_MAPPING_PATH = SCRIPTS_DIR / "vi_mapping_alimentary_urinary.json"
VI_MAPPING_ALL_PATH = SCRIPTS_DIR / "vi_mapping_all_systems.json"
LEGACY_SNAPSHOT_PATH = SCRIPTS_DIR / "legacy_preserved_fmas.json"
RASA_DIR = SCRIPTS_DIR / "module_sources" / "rasa"
RASA_TERMS_PATH = RASA_DIR / "terms.json"
RASA_VI_PATH = RASA_DIR / "vi.json"
SHARD_MANIFEST_PATH = SCRIPTS_DIR / "shard_manifest.json"
MODELS_OUT_DIR = PROJECT_DIR / "public" / "models"
SYSTEM_GLB_DIR = MODELS_OUT_DIR / "systems"
DATA_OUT_DIR = PROJECT_DIR / "public" / "data"

NO_VERIFIED_DESC = "[Không có thông tin trong tài liệu / Chưa đủ dữ liệu xác thực]"

# Strict exclusion: RASA integumentary (skin & surface appendages)
FORBIDDEN_SKIN_OBJS = {
    "FJ2810.obj",
    "FJ2812.obj",
    "FJ2813.obj",
    "FJ2814.obj",
    "FJ2815.obj",
}
FORBIDDEN_SKIN_FMAS = {"FMA7163", "FMA72979", "FMA74657"}

# Curated BodyParts3D mesh overrides where partof_element_parts.txt assigns only
# intrahepatic vessels/ducts to the lobe concept instead of the actual parenchyma.
PARENCHYMA_MESH_OVERRIDES: dict[str, list[str]] = {
    "FMA13363": ["FJ2818.obj", "FJ2819.obj", "FJ2820.obj"],  # left lobe of liver (II, III, IV)
    "FMA13362": ["FJ2409.obj", "FJ2821.obj", "FJ2822.obj", "FJ2823.obj", "FJ2824.obj"],  # right lobe (V-VIII)
}

# Mega-container / abstract ontology concepts that pull in unrelated multi-system meshes
EXCLUDED_MEGA_CONTAINERS = {
    "FMA67135", "FMA67165", "FMA7161", "FMA45623", "FMA45626",
    "FMA50720", "FMA50723", "FMA72954", "FMA72979", "FMA74657",
    "FMA7163", "FMA7490", "FMA61695", "FMA70752", "FMA70741",
    "FMA67536", "FMA67538",
    # Abstract BodyParts3D ISA wrappers
    "FMA67619", "FMA86140", "FMA50722", "FMA228642", "FMA86187",
    "FMA86188", "FMA259209", "FMA9576", "FMA7563", "FMA67498",
    "FMA55670", "FMA55665", "FMA55268", "FMA55671", "FMA55673",
    "FMA7482", "FMA54545", "FMA49443", "FMA67112", "FMA7146",
    "FMA67504", "FMA67505", "FMA67506", "FMA67507", "FMA67508",
    "FMA67509", "FMA67511", "FMA67512", "FMA67513", "FMA67514",
    "FMA7489", "FMA7578", "FMA7579", "FMA7580", "FMA9588",
    "FMA5018", "FMA5022", "FMA7474", "FMA45621",
    "FMA10427", "FMA10428", "FMA10429", "FMA10430",
    "FMA9337", "FMA9338", "FMA9669", "FMA67618",
    # Abstract wrappers / clusters that stole picks in alimentary, respiratory & skeletal
    "FMA82478",  # lobular organ component (lumped caudate lobe of liver + left/right thymus)
    "FMA82494",  # lobular segment (shadowed caudate lobe of liver FJ2816)
    "FMA64989",  # heterogeneous cluster (shadowed tongue FJ2761 + epiglottis FJ2770)
    "FMA45732",  # generic parenchyma (shadowed pancreas parenchyma FJ2629)
    "FMA30320",  # generic duct (shadowed pancreatic duct FJ1896)
    "FMA20593",  # generic region of visceral peritoneum
    "FMA7538",   # generic cartilage organ component
}

ABSTRACT_ONTOLOGY_NAMES = {
    "organ",
    "organ region",
    "organ segment",
    "organ zone",
    "organ part",
    "solid organ",
    "cavitated organ",
    "nonparenchymatous organ",
    "parenchymatous organ",
    "hollow organ",
    "organ with cavitated organ parts",
    "anatomical cluster",
    "anatomical entity",
    "physical anatomical entity",
    "material anatomical entity",
    "body compartment",
    "body region",
    "body wall",
    "subdivision of body",
    "cardinal body part",
    "region of vascular tree organ",
    "segment of arterial tree organ",
    "segment of venous tree organ",
    "vasculature of body",
    "segment of organ",
    "head proper",
    "thorax",
    "abdomen",
    "pelvis",
    "trunk",
    "upper limb",
    "lower limb",
    "thoracic segment of trunk",
    "abdominal segment of trunk",
    "pelvic segment of trunk",
    "organ component gland",
    "organ cavity subdivision",
    "anatomical conduit space",
    "musculoskeletal system",
    "lobular organ component",
    "lobular segment",
    "heterogeneous cluster",
    "parenchyma",
    "duct",
    "region of visceral peritoneum",
    "cartilage organ component",
}

# Explicit Vietnamese labels & system overrides for missing BP3D structures we restore cleanly
FORCED_VI_OVERRIDES: dict[str, tuple[str, str, bool]] = {
    # fma_id: (nameVi, region, isCore)
    "FMA7310": ("Phổi trái", "lung_left", True),
    "FMA7370": ("Thùy trên phổi trái", "lung_left", True),
    "FMA7371": ("Thùy dưới phổi trái", "lung_left", True),
    "FMA9607": ("Tuyến ức", "endocrine_glands", True),
    "FMA71194": ("Thùy phải tuyến ức", "endocrine_glands", True),
    "FMA71195": ("Thùy trái tuyến ức", "endocrine_glands", True),
}

CARDIAC_CORE_IDS = {
    "FMA7088", "FMA7165", "FMA7096", "FMA7098", "FMA11359", "FMA9291",
    "FMA9457", "FMA9533", "FMA9535", "FMA7216", "FMA7234", "FMA7238",
    "FMA7239", "FMA7240", "FMA7246", "FMA7259",
}

# Disjoint skeletal/muscular cleanup: eliminate 50 muscle/wall meshes leaked into skeletal
DROP_FROM_SKEL = {
    "FMA79063", "FMA61680", "FMA24940", "FMA259054", "FMA14628", "FMA50060", "FMA87543",
    "FMA57965", "FMA58775", "FMA7187", "FMA7188", "FMA51099", "FMA65018", "FMA65019",
    "FMA22532", "FMA22544", "FMA22545", "FMA22473", "FMA22539", "FMA22552", "FMA22553",
    "FMA22540", "FMA22554", "FMA22555", "FMA22538", "FMA22550", "FMA22551", "FMA51048",
    "FMA58776", "FMA58777", "FMA58418", "FMA58419", "FMA58429", "FMA58430", "FMA58742",
    "FMA58743", "FMA51044", "FMA51045", "FMA58421", "FMA58420", "FMA58741", "FMA7185",
    "FMA7186", "FMA24880", "FMA24881", "FMA13413", "FMA13414", "FMA13415", "FMA32519",
    "FMA32540", "FMA32541", "FMA11345", "FMA33642", "FMA87542", "FMA73103", "FMA61681",
    "FMA55672",  # generic "organ with organ cavity" leaked stomach/esophagus/appendix/gallbladder/urinary/veins into skeletal
}
DROP_FROM_MUSC = {
    "FMA33644", "FMA33645", "FMA33646", "FMA33647", "FMA61472", "FMA61473", "FMA23218", "FMA23219",
}
MOVE_SKEL_TO_MUSC = {
    "FMA79063", "FMA57965", "FMA58775", "FMA51099", "FMA65018", "FMA65019",
    "FMA22532", "FMA22544", "FMA22545", "FMA22473", "FMA22539", "FMA22552", "FMA22553",
    "FMA22540", "FMA22554", "FMA22555", "FMA22538", "FMA22550", "FMA22551", "FMA51048",
    "FMA58776", "FMA58777", "FMA58418", "FMA58419", "FMA58429", "FMA58430", "FMA58742",
    "FMA58743", "FMA51044", "FMA51045", "FMA58421", "FMA58420", "FMA58741",
    "FMA13413", "FMA13414", "FMA13415", "FMA32519", "FMA32540", "FMA32541",
}
ABDOMINAL_WALL_OBJS_SET = {"FJ1452.obj", "FJ1452M.obj"}

# Exact 12-system spec (9 expanded + 3 preserved legacy)
SYSTEMS: list[dict[str, Any]] = [
    {
        "id": "skeletal",
        "rasaSys": "skeletal",
        "nameVi": "Hệ xương",
        "nameEn": "Skeletal system",
        "color": "#d6d3d1",
        "isReferenceBones": False,
        "priority": 1,
        "legacy": False,
        "overviewVi": "Hệ xương tạo khung nâng đỡ cơ thể, bảo vệ nội tạng và phối hợp hệ cơ tạo vận động. Bao gồm xương sọ, cột sống, lồng ngực, đai vai/chi trên, khung chậu/chi dưới và răng.",
    },
    {
        "id": "muscular",
        "rasaSys": "muscular",
        "nameVi": "Hệ cơ",
        "nameEn": "Muscular system",
        "color": "#c2410c",
        "isReferenceBones": False,
        "priority": 1,
        "legacy": False,
        "overviewVi": "Hệ cơ vân gồm cơ hoành, cơ hô hấp, cơ dưới móng, cơ thanh quản, cơ thân mình, sàn chậu và các cơ chi trên/chi dưới giúp vận động và hô hấp.",
    },
    {
        "id": "cardiac",
        "rasaSys": "cardiac",
        "nameVi": "Tim",
        "nameEn": "Heart",
        "color": "#fb7185",
        "isReferenceBones": False,
        "priority": 1,
        "legacy": True,
        "overviewVi": "Tim (phạm vi giữ nguyên theo Module Tim Mạch hiện tại): các buồng tim, thành cơ tim, cơ nhú, van ba lá và van động mạch phổi.",
    },
    {
        "id": "arterial",
        "rasaSys": "arterial",
        "nameVi": "Động mạch",
        "nameEn": "Arterial system",
        "color": "#ef4444",
        "isReferenceBones": False,
        "priority": 1,
        "legacy": False,
        "overviewVi": "Hệ động mạch dẫn máu từ tim tới các cơ quan và mô: động mạch chủ, thân tạng, mạc treo, mạch vành, mạch phổi và các nhánh hệ thống.",
    },
    {
        "id": "venous",
        "rasaSys": "venous",
        "nameVi": "Tĩnh mạch",
        "nameEn": "Venous system",
        "color": "#3b82f6",
        "isReferenceBones": False,
        "priority": 1,
        "legacy": False,
        "overviewVi": "Hệ tĩnh mạch thu máu từ mô về tim, bao gồm hệ tĩnh mạch chủ, tĩnh mạch cửa, các tĩnh mạch gan/phân thùy gan và tĩnh mạch nông – sâu.",
    },
    {
        "id": "nervous",
        "rasaSys": "nervous",
        "nameVi": "Hệ thần kinh",
        "nameEn": "Nervous system",
        "color": "#facc15",
        "isReferenceBones": False,
        "priority": 1,
        "legacy": False,
        "overviewVi": "Hệ thần kinh trung ương và ngoại biên gồm não bộ, thân não, tiểu não, tủy gai, màng não tủy, dây thần kinh sọ, hạch và đám rối ngoại biên.",
    },
    {
        "id": "respiratory",
        "rasaSys": "respiratory",
        "nameVi": "Hệ hô hấp",
        "nameEn": "Respiratory system",
        "color": "#7dd3fc",
        "isReferenceBones": False,
        "priority": 1,
        "legacy": False,
        "overviewVi": "Hệ hô hấp gồm mũi, thanh quản (sụn giáp, sụn nhẫn, nắp thanh môn...), khí quản, cây phế quản và hai phổi.",
    },
    {
        "id": "alimentary",
        "rasaSys": "digestive",
        "nameVi": "Hệ tiêu hóa",
        "nameEn": "Digestive system",
        "color": "#e07a5f",
        "isReferenceBones": False,
        "priority": 1,
        "legacy": False,
        "overviewVi": "Ống tiêu hóa và các tuyến tiêu hóa phụ thuộc (gan, túi mật, cây đường mật, tụy, tuyến nước bọt), kèm mạch máu mạc treo và phân thùy gan.",
    },
    {
        "id": "urinary",
        "rasaSys": "urinary",
        "nameVi": "Hệ tiết niệu",
        "nameEn": "Urinary system",
        "color": "#f2cc8f",
        "isReferenceBones": False,
        "priority": 1,
        "legacy": False,
        "overviewVi": "Hệ tiết niệu gồm hai thận, niệu quản, bàng quang, niệu đạo cùng động/tĩnh mạch thận.",
    },
    {
        "id": "connective",
        "rasaSys": "connective",
        "nameVi": "Mô liên kết",
        "nameEn": "Connective tissue",
        "color": "#a3e635",
        "isReferenceBones": False,
        "priority": 1,
        "legacy": False,
        "overviewVi": "Các cấu trúc mô liên kết hỗ trợ và liên kết giải phẫu: đĩa gian đốt sống cổ/ngực/thắt lưng, dây chằng, mạc giữ gân và màng gian cốt.",
    },
    {
        "id": "endocrine",
        "rasaSys": "endocrine",
        "nameVi": "Hệ nội tiết",
        "nameEn": "Endocrine system",
        "color": "#c084fc",
        "isReferenceBones": False,
        "priority": 2,
        "legacy": True,
        "overviewVi": "Các tuyến nội tiết đang giữ nguyên trong repo (tuyến yên, tuyến thượng thận phải/trái).",
    },
    {
        "id": "genital",
        "rasaSys": "reproductive",
        "nameVi": "Hệ sinh dục",
        "nameEn": "Genital system",
        "color": "#f472b6",
        "isReferenceBones": False,
        "priority": 2,
        "legacy": True,
        "overviewVi": "Hệ sinh dục nam đang giữ nguyên trong repo (tuyến tiền liệt).",
    },
]

# Shard target size in raw binary bytes (~float32 pos + uint16/32 idx, pre-meshopt)
MAX_RAW_SHARD_BYTES = 6 * 1024 * 1024

# Owner precedence for placing each FJxxxx.obj into exactly ONE canonical shard
CANONICAL_SYS_ORDER = [
    "alimentary",
    "urinary",
    "respiratory",
    "endocrine",
    "genital",
    "connective",
    "cardiac",
    "nervous",
    "skeletal",
    "muscular",
    "arterial",
    "venous",
]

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
    return re.sub(r"\s+", " ", text.strip().lower())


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


def infer_region(sid: str, name_en: str, fallback: str = "general") -> str:
    low = name_en.lower()
    if sid == "alimentary":
        if any(k in low for k in ("peritone", "mesenter", "mesocol", "oment", "taenia", "falciform")) and "artery" not in low and "vein" not in low:
            return "peritoneum"
        if any(k in low for k in ("biliary", "bile duct", "hepatic duct", "cystic duct", "pancreatic duct", "ampulla")):
            return "biliary_pancreatic_ducts"
        if any(k in low for k in ("hepatovenous", "sector of right liver", "sector of left liver", "division of liver", "lobe of liver", "portal vein", "hepatic vein", "hepatic artery", "liver")):
            return "liver_segments"
        if any(k in low for k in (
            "mesenteric artery", "mesenteric vein", "celiac", "gastric artery",
            "gastric vein", "gastro", "colic artery", "splenic artery", "splenic vein",
            "ileocolic", "sigmoid artery", "rectal artery", "abdominal aorta",
            "inferior vena cava", "wall of ", "mucosa", "submucosa", "muscularis",
            "pancreaticoduodenal", "pancreatic artery",
        )):
            return "gi_vessels_walls"
        if any(k in low for k in ("tooth", "teeth", "gingiva", "palat", "tongue", "pharyn", "salivary", "parotid", "submandibular", "sublingual", "mouth", "oral", "lip")):
            return "mouth_pharynx"
        if any(k in low for k in ("esophag", "oesophag", "stomach", "gastr", "pylor", "cardia", "fundus")):
            return "upper_gi"
        if any(k in low for k in ("gallbladder", "pancrea", "spleen")):
            return "hepatobiliary_pancreas"
        if any(k in low for k in ("duoden", "jejun", "ileum", "small intestin")):
            return "small_intestine"
        if any(k in low for k in ("cecum", "caecum", "appendix", "colon", "rect", "anal", "large intestin")):
            return "large_intestine"
        return fallback
    if sid == "urinary":
        if any(k in low for k in ("bladder", "urethra", "vesical")):
            return "lower_urinary"
        return "upper_urinary"
    if sid == "respiratory":
        if any(k in low for k in ("nasal", "nose", "laryn", "thyroid cartilage", "cricoid", "epiglott", "arytenoid", "vocal", "glott", "vestibul", "hyoid", "corniculate", "cuneiform", "piriform")):
            return "nose_larynx"
        if any(k in low for k in ("trachea", "carina", "bronch")):
            return "trachea_bronchi"
        if "right" in low and ("lung" in low or "lobe" in low or "segment" in low):
            return "right_lung"
        if "left" in low and ("lung" in low or "lobe" in low or "segment" in low):
            return "left_lung"
        return "overview"
    if sid == "cardiac":
        if any(k in low for k in ("pulmonary valve", "pulmonary trunk", "pulmonary artery", "pulmonary vein")):
            return "pulmonary_circulation"
        return "heart_chambers_valves"
    if sid == "skeletal":
        if any(k in low for k in ("tooth", "molar", "incisor", "canine", "premolar", "dentition")):
            return "teeth"
        if any(k in low for k in ("skull", "crani", "facial", "frontal", "parietal", "temporal", "occipital", "sphenoid", "ethmoid", "maxilla", "mandib", "nasal", "zygomatic", "palatine", "lacrimal", "vomer", "concha", "hyoid", "malleus", "incus", "stapes")):
            return "skull_hyoid"
        if any(k in low for k in ("vertebra", "cervical", "thoracic", "lumbar", "sacrum", "coccyx", "atlas", "axis", "intervertebral", "spine")):
            return "vertebral_column"
        if any(k in low for k in ("rib", "costal", "sternum", "manubrium", "xiphoid")):
            return "thoracic_cage"
        if any(k in low for k in ("carpal", "metacarp", "scaphoid", "lunate", "triquetr", "pisiform", "trapez", "capitate", "hamate")) or ("phalang" in low and ("hand" in low or "finger" in low or "thumb" in low)) or ("phalanx" in low and ("hand" in low or "finger" in low or "thumb" in low or "digit" in low and "foot" not in low and "toe" not in low)):
            return "hand_bones"
        if any(k in low for k in ("tarsal", "metatars", "talus", "calcane", "navicular", "cuboid", "cuneiform")) or (("phalang" in low or "phalanx" in low) and ("foot" in low or "toe" in low or "hallux" in low)):
            return "foot_bones"
        if any(k in low for k in ("clavicle", "scapula", "humerus", "radius", "ulna", "forearm", "arm", "upper limb", "shoulder")):
            return "shoulder_upper_limb"
        if any(k in low for k in ("pelvis", "hip bone", "ilium", "ischium", "pubis", "femur", "tibia", "fibula", "patella", "leg", "thigh", "lower limb")):
            return "pelvis_lower_limb"
        return "overview"
    if sid == "muscular":
        if any(k in low for k in ("crico", "arytenoid", "thyroarytenoid", "vocalis", "laryn", "sternohyoid", "omohyoid", "thyrohyoid", "sternothyroid", "mylohyoid", "geniohyoid", "stylohyoid", "digastric", "infrahyoid", "suprahyoid", "pharyn")):
            return "larynx_neck"
        if any(k in low for k in ("diaphragm", "intercostal", "transversus thoracis", "subcostal", "levatores costarum", "serratus posterior", "pectoralis", "serratus anterior")):
            return "thorax_resp"
        if any(k in low for k in ("levator ani", "pubococcygeus", "iliococcygeus", "puborectalis", "coccygeus", "sphincter", "perineal", "ischiocavernosus", "bulbospongiosus")):
            return "pelvic_floor"
        if any(k in low for k in ("orbicularis", "masseter", "temporalis", "pterygoid", "buccinator", "platysma", "sternocleidomastoid", "scalene", "splenius", "longus colli", "longus capitis", "rectus capitis", "obliquus capitis", "facial", "tongue", "genioglossus", "hyoglossus", "styloglossus", "palatoglossus", "levator veli", "tensor veli", "head", "neck", "zygomatic", "depressor", "levator labii", "mentalis", "risorius", "frontalis", "occipitalis", "corrugator", "nasalis", "procerus", "auricular")):
            return "head_neck"
        if any(k in low for k in ("deltoid", "biceps brachii", "triceps", "brachialis", "brachioradialis", "coracobrachialis", "supraspinatus", "infraspinatus", "subscapularis", "teres ", "rhomboid", "trapezius", "latissimus", "pronator", "supinator", "palmaris", "anconeus", "lumbrical", "interossei of hand", "thenar", "hypothenar", "pollicis", "carpi", "digitorum", "indicis", "digiti minimi", "hand", "forearm", "arm", "shoulder", "abductor", "opponens", "flexor", "extensor")) and not any(k in low for k in ("hallucis", "pedis", "femoris", "tibialis", "fibularis", "peroneus", "soleus", "gastrocnemius", "plantaris", "popliteus", "thigh", "foot", "toe", "leg")):
            return "upper_limb"
        if any(k in low for k in ("glute", "piriformis", "obturator", "gemell", "quadratus femoris", "tensor fasciae", "sartorius", "gracilis", "pectineus", "adductor", "quadriceps", "rectus femoris", "vastus", "biceps femoris", "semitendinosus", "semimembranosus", "popliteus", "tibialis", "fibularis", "peroneus", "gastrocnemius", "soleus", "plantaris", "hallucis", "pedis", "thigh", "leg", "foot", "toe", "calcaneal", "iliacus", "psoas")):
            return "lower_limb"
        if any(k in low for k in ("oblique", "rectus abdominis", "transversus abdominis", "quadratus lumborum", "erector", "iliocostalis", "longissimus", "spinalis", "multifidus", "rotator", "semispinalis", "interspinal", "intertransvers", "fascia", "back", "abdominal", "lumbar", "thoracis")):
            return "trunk_back"
        return "trunk_back"
    if sid in ("arterial", "venous"):
        if any(k in low for k in ("coronary", "cardiac vein", "anterior interventricular", "posterior interventricular", "circumflex branch", "conus branch", "marginal branch")):
            return "coronary_vessels"
        if any(k in low for k in ("pulmonary", "bronchial", "aorta", "thoracic", "azygos", "hemiazygos", "intercostal", "pericard", "mediastin", "superior vena cava", "brachiocephalic", "internal thoracic", "musculophrenic", "esophageal")):
            if "abdominal aorta" in low or "inferior vena cava" in low:
                return "abdomen_pelvis"
            return "thorax"
        if any(k in low for k in ("carotid", "jugular", "cerebr", "cranial", "vertebral", "basilar", "ophthalmic", "facial", "lingual", "maxillary", "temporal", "occipital", "thyroid", "cervical", "dural", "sagittal sinus", "transverse sinus", "sigmoid sinus", "cavernous", "meningeal", "diploe", "auricular", "retromandibular", "pharyngeal", "subclavian")) and "renal" not in low:
            if "subclavian" in low:
                return "upper_limb"
            return "head_neck"
        if any(k in low for k in ("axillary", "brachial", "radial", "ulnar", "basilic", "cephalic", "palmar", "digital", "metacarp", "cubital", "scapular", "humeral", "subclavian", "profunda brachii", "hand", "arm", "forearm", "wrist")):
            return "upper_limb"
        if any(k in low for k in ("femoral", "popliteal", "tibial", "fibular", "peroneal", "saphenous", "plantar", "dorsalis pedis", "metatars", "genicular", "gluteal", "obturator", "thigh", "leg", "foot", "knee")):
            return "lower_limb"
        if any(k in low for k in ("celiac", "gastric", "gastroepiploic", "gastroduodenal", "hepatic", "splenic", "pancrea", "duoden", "mesenteric", "colic", "ileocolic", "jejunal", "ileal", "renal", "suprarenal", "adrenal", "gonadal", "testicular", "ovarian", "lumbar", "phrenic", "iliac", "rectal", "vesical", "pudendal", "uterine", "prostatic", "epigastric", "portal", "abdominal aorta", "inferior vena cava", "subcostal", "sigmoid", "appendicular", "cystic")):
            return "abdomen_pelvis"
        return "thorax"
    if sid == "nervous":
        if any(k in low for k in ("spinal", "meninges", "dura", "pia", "arachnoid")):
            return "spinal_cord_meninges"
        if any(k in low for k in ("nerve", "olfactory", "optic", "oculomotor", "trochlear", "trigeminal", "abducens", "facial", "vestibulocochlear", "glossopharyngeal", "vagus", "accessory", "hypoglossal", "plexus", "ganglion", "sympathetic", "phrenic", "sciatic", "femoral", "ulnar", "median", "radial")):
            return "cranial_peripheral_nerves"
        if any(k in low for k in ("thalamus", "hypothalamus", "epithalamus", "midbrain", "pons", "medulla", "brainstem", "cerebell")):
            return "diencephalon_brainstem_cerebellum"
        if any(k in low for k in ("brain", "cerebr", "lobe", "cortex", "callosum", "hippocamp", "amygdal", "basal", "striatum", "caudate", "putamen", "pallid", "ventricle", "choroid", "gyrus", "sulcus")):
            return "brain_cerebrum"
        return "overview"
    if sid == "connective":
        if any(k in low for k in ("disk", "disc", "intervertebral", "symphysis")):
            return "intervertebral_discs"
        if any(k in low for k in ("membrane", "retinaculum", "fascia", "aponeurosis", "septum")):
            return "membranes_fascia"
        return "ligaments"
    return fallback


def load_curated_vi_map() -> dict[str, dict[str, Any]]:
    vi_map: dict[str, dict[str, Any]] = {}
    if VI_MAPPING_ALL_PATH.exists():
        vi_map.update(json.loads(VI_MAPPING_ALL_PATH.read_text(encoding="utf-8")))
    if VI_MAPPING_PATH.exists():
        primary_vi: dict[str, dict[str, Any]] = json.loads(VI_MAPPING_PATH.read_text(encoding="utf-8"))
        for fid, entry in primary_vi.items():
            existing = vi_map.get(fid)
            if existing is None:
                vi_map[fid] = dict(entry)
            else:
                merged = dict(existing)
                for k, v in entry.items():
                    if k in ("description", "descriptionSource"):
                        if entry.get("descriptionSource"):
                            merged[k] = v
                    elif v is not None:
                        merged[k] = v
                vi_map[fid] = merged
    return vi_map


def build_raw_vertex_bytes(zip_sizes: dict[str, int]) -> dict[str, int]:
    """Estimate packed GLB binary bytes from uncompressed OBJ size (roughly 0.20x of ASCII OBJ)."""
    return {fn: max(1024, int(sz * 0.22)) for fn, sz in zip_sizes.items()}


def load_zip_sizes() -> dict[str, int]:
    sizes: dict[str, int] = {}
    isa_zip = SOURCE_DIR / "isa_BP3D_4.0_obj_99.zip"
    with zipfile.ZipFile(isa_zip) as zf:
        for info in zf.infolist():
            if info.filename.endswith(".obj"):
                sizes[Path(info.filename).name] = info.file_size
    return sizes


def build_data() -> int:
    for req_p in (RASA_TERMS_PATH, RASA_VI_PATH, LEGACY_SNAPSHOT_PATH):
        if not req_p.exists():
            print(f"FAIL: Missing required input {req_p}")
            return 1

    ta2 = load_ta2(SOURCE_DIR / "TA2.csv")
    partof_parts, _partof_children, partof_elems = load_bp3d_tree("partof")
    isa_parts, _isa_children, isa_elems = load_bp3d_tree("isa")
    all_parts: dict[str, tuple[str, str, str]] = {}  # fid -> (bpId, nameEn, source)
    for fid, (bp, en) in partof_parts.items():
        all_parts[fid] = (bp, en, "partof")
    for fid, (bp, en) in isa_parts.items():
        all_parts.setdefault(fid, (bp, en, "isa"))

    def get_elems(fid: str) -> list[str]:
        if fid in PARENCHYMA_MESH_OVERRIDES:
            raw = list(PARENCHYMA_MESH_OVERRIDES[fid])
        elif fid in partof_elems and partof_elems[fid]:
            raw = list(partof_elems[fid])
        else:
            raw = list(isa_elems.get(fid, []))
        return sorted({fn for fn in raw if fn not in FORBIDDEN_SKIN_OBJS})

    # Load RASA terminology & taxonomy
    terms_json = json.loads(RASA_TERMS_PATH.read_text(encoding="utf-8"))
    rasa_vi: dict[str, str] = json.loads(RASA_VI_PATH.read_text(encoding="utf-8"))
    fma_to_term: dict[str, dict[str, Any]] = {}
    for t in terms_json.get("terms", []):
        male = (t.get("at") or {}).get("male")
        if male:
            fma_to_term[male] = t

    curated_vi = load_curated_vi_map()
    legacy_snap = json.loads(LEGACY_SNAPSHOT_PATH.read_text(encoding="utf-8"))
    zip_obj_sizes = load_zip_sizes()
    est_bin_sizes = build_raw_vertex_bytes(zip_obj_sizes)

    # Identify all skin FMAs and OBJs to double-guard
    skin_objs_check: set[str] = set(FORBIDDEN_SKIN_OBJS)
    for fid, t in fma_to_term.items():
        if t.get("sys") == ["integumentary"]:
            skin_objs_check.update(isa_elems.get(fid, []))

    def is_excluded_concept(fid: str) -> bool:
        if fid in EXCLUDED_MEGA_CONTAINERS or fid in FORBIDDEN_SKIN_FMAS:
            return True
        if fid not in all_parts:
            return True
        if all_parts[fid][1].strip().lower() in ABSTRACT_ONTOLOGY_NAMES:
            return True
        return False

    # Build concept membership per system
    system_fmas: dict[str, set[str]] = {s["id"]: set() for s in SYSTEMS}

    # 1) Legacy preserved sets
    for fid in legacy_snap["alimentary"]:
        if not is_excluded_concept(fid):
            system_fmas["alimentary"].add(fid)
    for fid in legacy_snap["urinary"]:
        if not is_excluded_concept(fid):
            system_fmas["urinary"].add(fid)
    for fid in legacy_snap["muscles_fascia"]:
        if not is_excluded_concept(fid):
            system_fmas["muscular"].add(fid)
    for fid in legacy_snap["skeletal"]:
        if not is_excluded_concept(fid):
            system_fmas["skeletal"].add(fid)
    for fid in legacy_snap["respiratory"]:
        if not is_excluded_concept(fid):
            system_fmas["respiratory"].add(fid)
    for fid in legacy_snap["nervous"]:
        if not is_excluded_concept(fid):
            system_fmas["nervous"].add(fid)
    for fid in legacy_snap["endocrine"]:
        system_fmas["endocrine"].add(fid)
    for fid in legacy_snap["genital"]:
        system_fmas["genital"].add(fid)
    for fid in legacy_snap["cardiac_preserved"]:
        system_fmas["cardiac"].add(fid)

    # Compute exact preserved cardiac OBJ set (so FMA7088 stays strictly within kept cardiac scope)
    cardiac_preserved_objs: set[str] = set()
    for fid in system_fmas["cardiac"]:
        cardiac_preserved_objs.update(get_elems(fid))
    system_fmas["cardiac"].add("FMA7088")  # quick-start button "Tim"

    # Distribute legacy cardiovascular items into arterial / venous (preserving all tim-mach links)
    for fid in legacy_snap["cardiovascular_all_ids"]:
        if is_excluded_concept(fid) or fid in system_fmas["cardiac"]:
            continue
        t = fma_to_term.get(fid, {})
        syss = t.get("sys") or []
        if "arterial" in syss:
            system_fmas["arterial"].add(fid)
        if "venous" in syss:
            system_fmas["venous"].add(fid)
        if not syss:
            en_low = (all_parts.get(fid, ("", "", ""))[1]).lower()
            if "vein" in en_low or "venous" in en_low or "vena cava" in en_low:
                system_fmas["venous"].add(fid)
            else:
                system_fmas["arterial"].add(fid)

    # 2) Expand the 9 target systems from RASA terms.json (skipping mega containers, abstract wrappers & skin)
    # Build obj -> primary RASA sys so mega multi-system concepts don't drag unrelated systems in
    obj_fmas: dict[str, set[str]] = defaultdict(set)
    fma_obj_cnt: dict[str, int] = {}
    for fid in fma_to_term:
        es = get_elems(fid)
        fma_obj_cnt[fid] = len(es)
        for fn in es:
            obj_fmas[fn].add(fid)

    obj_rasa_sys: dict[str, str] = {}
    for fn, fids in obj_fmas.items():
        if fn in FORBIDDEN_SKIN_OBJS:
            continue
        best = sorted(
            [x for x in fids if x in fma_to_term and fma_to_term[x].get("sys")],
            key=lambda x: (fma_obj_cnt.get(x, 9999), x),
        )
        if best:
            obj_rasa_sys[fn] = fma_to_term[best[0]]["sys"][0]

    target_rasa_map = {s["rasaSys"]: s["id"] for s in SYSTEMS if not s["legacy"]}
    for fid, t in fma_to_term.items():
        if is_excluded_concept(fid):
            continue
        syss = t.get("sys") or []
        if "integumentary" in syss and len(syss) == 1:
            continue
        raw_elems = get_elems(fid)
        if not raw_elems:
            continue
        for rsys in syss:
            sid = target_rasa_map.get(rsys)
            if not sid:
                continue
            # Keep visceral organ parents (e.g. liver FMA7197) in alimentary only
            if fid == "FMA7197" and sid in ("arterial", "venous"):
                continue
            if len(raw_elems) <= 3:
                system_fmas[sid].add(fid)
            else:
                matching_cnt = sum(1 for fn in raw_elems if obj_rasa_sys.get(fn) == rsys)
                if matching_cnt > 0 and (matching_cnt / len(raw_elems) >= 0.55):
                    system_fmas[sid].add(fid)

    # Guarantee 100% of every OBJ in the 9 target RASA systems is covered by at least one item
    rasa_target_keys = set(target_rasa_map.keys())
    for fn, rsys in obj_rasa_sys.items():
        if rsys not in rasa_target_keys or fn in FORBIDDEN_SKIN_OBJS:
            continue
        sid = target_rasa_map[rsys]
        covered = any(fn in (cardiac_preserved_objs if fid == "FMA7088" else get_elems(fid)) for fid in system_fmas[sid])
        if not covered:
            # Attach smallest concept owning this mesh
            cands = sorted(
                [x for x in obj_fmas[fn] if x in all_parts and x not in EXCLUDED_MEGA_CONTAINERS],
                key=lambda x: (fma_obj_cnt.get(x, 9999), x),
            )
            if cands:
                system_fmas[sid].add(cands[0])

    # Guarantee 100% disjoint skeletal / muscular membership (no abdominal/thoracic wall muscles inside skeletal)
    system_fmas["muscular"].update(MOVE_SKEL_TO_MUSC)
    system_fmas["skeletal"] -= DROP_FROM_SKEL
    system_fmas["muscular"] -= DROP_FROM_MUSC

    # Remove leaked umbrella endocrine system concept from alimentary
    system_fmas["alimentary"].discard("FMA9668")
    # Remove any abstract wrapper concepts that might have slipped in from legacy/coverage
    for sid_k in list(system_fmas.keys()):
        system_fmas[sid_k] -= EXCLUDED_MEGA_CONTAINERS
    # Restore missing Left lung & lobes in respiratory (all 124 OBJs already exist in BP3D shards)
    system_fmas["respiratory"].update({"FMA7310", "FMA7370", "FMA7371"})
    # Restore Thymus (FJ3150/FJ3151) properly under endocrine (freed from FMA82478 wrapper)
    system_fmas["endocrine"].update({"FMA9607", "FMA71194", "FMA71195"})

    # Build raw items per system & enforce strict skin exclusion
    system_items_raw: dict[str, list[dict[str, Any]]] = {}
    system_unique_objs: dict[str, list[str]] = {}
    all_used_objs: set[str] = set()

    for sys_cfg in SYSTEMS:
        sid = sys_cfg["id"]
        fids = sorted(system_fmas[sid])
        items: list[dict[str, Any]] = []
        unique_objs: set[str] = set()

        for fid in fids:
            if fid not in all_parts:
                continue
            bp_id, name_en, src_kind = all_parts[fid]
            if sid == "cardiac" and fid == "FMA7088":
                efiles = sorted(cardiac_preserved_objs)
            else:
                efiles = get_elems(fid)
            efiles = [fn for fn in efiles if fn not in FORBIDDEN_SKIN_OBJS and fn in zip_obj_sizes]
            if not efiles:
                continue
            unique_objs.update(efiles)

            # TA2 & metadata lookup
            ta2_id, name_latin = match_ta2(name_en, ta2)
            cur = curated_vi.get(fid)
            term = fma_to_term.get(fid)
            r_vi = rasa_vi.get(fid) or (term.get("vi") if term else None)

            if cur is not None:
                name_vi = cur.get("nameVi") or r_vi or name_en
                cur_aliases = cur.get("aliases") or []
                hint = cur.get("hint")
                # Use curated region if meaningful for this system, else infer_region
                cur_reg = cur.get("region")
                if sid in ("alimentary", "urinary", "nervous", "respiratory", "skeletal") and cur_reg and cur_reg != "general":
                    region = cur_reg
                elif sid == "muscular" and cur_reg in ("pelvic_floor",):
                    region = cur_reg
                elif sid == "cardiac" and cur_reg in ("heart_chambers_valves", "pulmonary_circulation"):
                    region = cur_reg
                else:
                    region = infer_region(sid, name_en, cur_reg or "general")
                layer = cur.get("layer", "middle")
                is_core = bool(cur.get("isCore", False))
                if cur.get("descriptionSource"):
                    description = cur.get("description") or NO_VERIFIED_DESC
                    description_source = cur.get("descriptionSource")
                else:
                    description = NO_VERIFIED_DESC
                    description_source = None
            else:
                name_vi = r_vi or name_en
                cur_aliases = []
                hint = None
                region = infer_region(sid, name_en, "general")
                layer = "middle"
                is_core = len(efiles) <= 2 and any(k in name_en.lower() for k in ("artery", "vein", "muscle", "bone", "cartilage", "nerve", "disk", "disc", "ligament", "vertebra"))
                # Strict honesty rule: NO invented descriptions!
                description = NO_VERIFIED_DESC
                description_source = None

            if fid in FORCED_VI_OVERRIDES:
                ov_vi, ov_reg, ov_core = FORCED_VI_OVERRIDES[fid]
                name_vi = ov_vi
                region = ov_reg
                is_core = ov_core
                if not (cur and cur.get("descriptionSource")):
                    description = NO_VERIFIED_DESC
                    description_source = None

            if not name_vi or not name_vi.strip():
                raise RuntimeError(f"Missing nameVi for {sid}/{fid} ({name_en})")

            aliases = sorted(
                {
                    a.strip().lower()
                    for a in ([name_en] + ([name_latin] if name_latin else []) + cur_aliases)
                    if a and a.strip()
                }
            )

            item_dict: dict[str, Any] = {
                "id": fid,
                "bpId": bp_id,
                "ta2Id": ta2_id,
                "nameEn": name_en,
                "nameLatin": name_latin,
                "nameVi": name_vi.strip(),
                "aliases": aliases,
                "hint": hint,
                "system": sid,
                "region": region,
                "layer": layer,
                "isCore": is_core,
                "isLeaf": len(efiles) == 1,
                "depth": 1 if len(efiles) > 3 else 2,
                "parentId": None,
                "childrenIds": [],
                "elementFiles": efiles,
                "ownElementFiles": efiles,
                "pieceCount": len(efiles),
                "glbShard": "",  # filled after canonical shard assignment
                "source": src_kind,
                "description": description,
                "descriptionSource": description_source,
            }
            if sid == "muscular":
                en_low = name_en.lower()
                tags: list[str] = []
                if (
                    bool(set(efiles) & ABDOMINAL_WALL_OBJS_SET)
                    or "external oblique" in en_low
                    or "anterior abdominal wall" in en_low
                ):
                    tags.append("abdominal_wall")
                if "diaphragm" in en_low or fid == "FMA13295":
                    tags.append("diaphragm")
                if not tags:
                    if region in ("thorax_resp", "diaphragm_primary_resp", "accessory_resp_muscles", "larynx_neck"):
                        tags.append("resp_neck")
                    elif region == "upper_limb":
                        tags.append("upper_limb")
                    elif region == "lower_limb":
                        tags.append("lower_limb")
                    else:
                        tags.append("trunk_other")
                item_dict["tags"] = tags
            items.append(item_dict)

        # Ensure every system has a sensible Core count for Study/Quiz Core mode
        if sid not in ("alimentary", "urinary", "endocrine", "genital", "cardiac"):
            core_items = [x for x in items if x["isCore"]]
            if len(core_items) < 8:
                for cand in sorted(items, key=lambda x: (len(x["elementFiles"]), x["nameEn"]))[:25]:
                    cand["isCore"] = True
            elif len(core_items) > 45:
                # Keep curated items core first, then trim auto-flagged core items
                cur_core = [x for x in core_items if curated_vi.get(x["id"], {}).get("isCore")]
                keep_ids = {x["id"] for x in cur_core[:45]}
                for x in sorted(core_items, key=lambda it: (len(it["elementFiles"]), it["id"])):
                    if len(keep_ids) >= 45:
                        break
                    keep_ids.add(x["id"])
                for x in items:
                    x["isCore"] = x["id"] in keep_ids

        # Ensure FMA7088 and key heart valves/chambers are core in cardiac
        if sid == "cardiac":
            for x in items:
                if x["id"] == "FMA7088":
                    x["nameVi"] = "Tim"
                    x["region"] = "heart_chambers_valves"
                if x["id"] in CARDIAC_CORE_IDS:
                    x["isCore"] = True

        # Check forbidden skin overlap
        bad_skin = unique_objs & FORBIDDEN_SKIN_OBJS
        if bad_skin:
            raise RuntimeError(f"SKIN LEAK in {sid}: {sorted(bad_skin)}")

        # Populate isLeaf accurately & sort nicely (core first, larger organs, then name)
        items.sort(key=lambda x: (not x["isCore"], x["region"], x["nameVi"] or x["nameEn"]))
        system_items_raw[sid] = items
        system_unique_objs[sid] = sorted(unique_objs)
        all_used_objs.update(unique_objs)

    # Check skin exclusion globally
    assert not (all_used_objs & FORBIDDEN_SKIN_OBJS), "Forbidden skin OBJ leaked!"

    # Canonical ownership: assign EVERY unique OBJ to exactly ONE owning system & shard
    obj_owner_sys: dict[str, str] = {}
    obj_owner_region: dict[str, str] = {}

    # Prefer RASA leaf system when it's in our 12 systems, otherwise fallback to CANONICAL_SYS_ORDER
    rasa_to_our_sys = {s["rasaSys"]: s["id"] for s in SYSTEMS}
    for fn in sorted(all_used_objs):
        rsys = obj_rasa_sys.get(fn)
        preferred = rasa_to_our_sys.get(rsys) if rsys else None
        # Keep legacy endocrine/genital unique OBJs in their own systems
        if fn in system_unique_objs["endocrine"] and fn not in system_unique_objs["alimentary"]:
            owner = "endocrine"
        elif fn in system_unique_objs["genital"]:
            owner = "genital"
        elif preferred and fn in system_unique_objs.get(preferred, []):
            owner = preferred
        else:
            owner = next(s for s in CANONICAL_SYS_ORDER if fn in system_unique_objs[s])
        obj_owner_sys[fn] = owner

        # Pick region of most specific item in owner system containing fn
        cands = [it for it in system_items_raw[owner] if fn in it["elementFiles"]]
        cands.sort(key=lambda x: (len(x["elementFiles"]), x["id"]))
        reg = cands[0]["region"] if cands else "general"
        obj_owner_region[fn] = re.sub(r"[^a-z0-9_]+", "_", reg.lower()).strip("_") or "general"

    # Pack each (owner_sys, owner_region) into <= MAX_RAW_SHARD_BYTES shards
    grouped: dict[tuple[str, str], list[str]] = defaultdict(list)
    for fn, owner in obj_owner_sys.items():
        grouped[(owner, obj_owner_region[fn])].append(fn)

    piece_to_shard: dict[str, str] = {}
    shard_entries: list[dict[str, Any]] = []
    for (owner, reg), fnames in sorted(grouped.items()):
        fnames.sort()
        chunks: list[list[str]] = []
        cur_chunk: list[str] = []
        cur_bytes = 0
        for fn in fnames:
            sz = est_bin_sizes.get(fn, 1024)
            if cur_chunk and cur_bytes + sz > MAX_RAW_SHARD_BYTES:
                chunks.append(cur_chunk)
                cur_chunk = []
                cur_bytes = 0
            cur_chunk.append(fn)
            cur_bytes += sz
        if cur_chunk:
            chunks.append(cur_chunk)

        for idx, chunk in enumerate(chunks, start=1):
            suffix = f"-{idx}" if len(chunks) > 1 else ""
            shard_file = f"{owner}-{reg}{suffix}.glb"
            for fn in chunk:
                piece_to_shard[fn] = shard_file
            shard_entries.append(
                {
                    "file": shard_file,
                    "ownerSystem": owner,
                    "region": reg,
                    "pieceCount": len(chunk),
                    "files": chunk,
                }
            )

    # Verify every used OBJ maps to a canonical shard
    assert set(piece_to_shard.keys()) == all_used_objs

    # Write shard_manifest.json
    SHARD_MANIFEST_PATH.write_text(
        json.dumps(
            {
                "version": 1,
                "totalUniquePieces": len(all_used_objs),
                "totalShards": len(shard_entries),
                "forbiddenSkinObjs": sorted(FORBIDDEN_SKIN_OBJS),
                "shards": shard_entries,
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )

    # Write per-system JSONs & build global search_index.json
    systems_summary: list[dict[str, Any]] = []
    search_index_map: dict[str, dict[str, Any]] = {}
    shard_by_file = {e["file"]: e for e in shard_entries}

    for sys_cfg in SYSTEMS:
        sid = sys_cfg["id"]
        items = system_items_raw[sid]
        uobjs = system_unique_objs[sid]
        sys_piece_shard = {fn: piece_to_shard[fn] for fn in uobjs}
        used_shards = sorted(set(sys_piece_shard.values()))

        for it in items:
            first_fn = it["elementFiles"][0]
            it["glbShard"] = piece_to_shard[first_fn]
            # Update global search index (prefer non-legacy system with curated desc, else first occurrence)
            existing = search_index_map.get(it["id"])
            cand_entry = {
                "id": it["id"],
                "vi": it["nameVi"],
                "en": it["nameEn"],
                "lat": it["nameLatin"],
                "sys": sid,
                "cnt": len(it["elementFiles"]),
                "core": it["isCore"],
            }
            if existing is None:
                search_index_map[it["id"]] = cand_entry
            else:
                # Prefer alimentary/urinary/cardiac/respiratory curated entry if duplicate across systems
                cur_has_desc = bool(it["descriptionSource"])
                prev_sys_prio = {"alimentary": 0, "urinary": 0, "cardiac": 0, "respiratory": 0, "nervous": 1, "skeletal": 1, "muscular": 1, "connective": 1, "arterial": 2, "venous": 2, "endocrine": 3, "genital": 3}
                if (cur_has_desc and prev_sys_prio.get(sid, 9) <= prev_sys_prio.get(existing["sys"], 9)):
                    search_index_map[it["id"]] = cand_entry

        payload = {
            "id": sid,
            "rootId": "",
            "nameVi": sys_cfg["nameVi"],
            "nameEn": sys_cfg["nameEn"],
            "color": sys_cfg["color"],
            "isReferenceBones": sys_cfg["isReferenceBones"],
            "overviewVi": sys_cfg["overviewVi"],
            "uniqueElementFiles": uobjs,
            "pieceShardMap": sys_piece_shard,
            "items": items,
        }
        (DATA_OUT_DIR / f"{sid}.json").write_text(
            json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )

        # Size KB will be updated after GLB build/compress
        shard_metas = [
            {
                "file": sf,
                "sizeKB": round((SYSTEM_GLB_DIR / sf).stat().st_size / 1024, 1)
                if (SYSTEM_GLB_DIR / sf).exists()
                else 0.0,
                "pieceCount": shard_by_file[sf]["pieceCount"],
            }
            for sf in used_shards
        ]
        own_shard_kb = sum(
            round((SYSTEM_GLB_DIR / e["file"]).stat().st_size / 1024, 1)
            for e in shard_entries
            if e["ownerSystem"] == sid and (SYSTEM_GLB_DIR / e["file"]).exists()
        )
        systems_summary.append(
            {
                "id": sid,
                "rootId": "",
                "nameVi": sys_cfg["nameVi"],
                "nameEn": sys_cfg["nameEn"],
                "color": sys_cfg["color"],
                "isReferenceBones": sys_cfg["isReferenceBones"],
                "legacy": sys_cfg["legacy"],
                "overviewVi": sys_cfg["overviewVi"],
                "priority": sys_cfg["priority"],
                "conceptCount": len(items),
                "coreCount": sum(1 for x in items if x["isCore"]),
                "objCount": len(uobjs),
                "ta2MatchedCount": sum(1 for x in items if x["nameLatin"]),
                "viMappedCount": sum(1 for x in items if x["nameVi"]),
                "descVerifiedCount": sum(1 for x in items if x["descriptionSource"]),
                "sizeMB": round(own_shard_kb / 1024, 2),
                "shards": shard_metas,
            }
        )

    (DATA_OUT_DIR / "systems.json").write_text(
        json.dumps(systems_summary, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    search_list = sorted(
        search_index_map.values(),
        key=lambda x: (not x["core"], x["vi"].lower(), x["id"]),
    )
    (DATA_OUT_DIR / "search_index.json").write_text(
        json.dumps(search_list, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )

    # Remove obsolete split-out JSONs
    for old_name in ("cardiovascular.json", "muscles_fascia.json"):
        old_p = DATA_OUT_DIR / old_name
        if old_p.exists():
            old_p.unlink()
            print(f"REMOVED obsolete {old_p}")

    print(
        f"BUILD INDEX DONE: 12 systems, {len(all_used_objs)} unique non-skin pieces, "
        f"{len(shard_entries)} canonical shards, {len(search_list)} search entries."
    )
    return 0


def sync_shard_sizes() -> None:
    """Update shard sizeKB & system sizeMB inside public/data/systems.json from built GLBs."""
    sys_path = DATA_OUT_DIR / "systems.json"
    manifest = json.loads(SHARD_MANIFEST_PATH.read_text(encoding="utf-8"))
    owner_by_shard = {e["file"]: e["ownerSystem"] for e in manifest["shards"]}
    systems = json.loads(sys_path.read_text(encoding="utf-8"))
    for s in systems:
        total_kb = 0.0
        for sm in s.get("shards", []):
            p = SYSTEM_GLB_DIR / sm["file"]
            if p.exists():
                kb = round(p.stat().st_size / 1024, 1)
                sm["sizeKB"] = kb
                if owner_by_shard.get(sm["file"]) == s["id"]:
                    total_kb += kb
        s["sizeMB"] = round(total_kb / 1024, 2)
    sys_path.write_text(json.dumps(systems, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def verify_data() -> int:
    sys_path = DATA_OUT_DIR / "systems.json"
    if not sys_path.exists():
        print("FAIL: Missing public/data/systems.json")
        return 1
    sync_shard_sizes()
    systems = json.loads(sys_path.read_text(encoding="utf-8"))
    if len(systems) != 12:
        print(f"FAIL: Expected 12 systems, found {len(systems)}")
        return 1

    ok = True
    all_fmas: set[str] = set()
    all_objs: set[str] = set()
    print(f"{'System':<14} {'Items':>6} {'Core':>5} {'Pieces':>7} {'Shards':>6} {'OwnMB':>7} {'VI':>6} {'Desc':>6}")
    print("-" * 70)
    for sm in systems:
        sid = sm["id"]
        sp = DATA_OUT_DIR / f"{sid}.json"
        if not sp.exists():
            print(f"FAIL: Missing {sp}")
            ok = False
            continue
        payload = json.loads(sp.read_text(encoding="utf-8"))
        items = payload["items"]
        seen: set[str] = set()
        pmap = payload.get("pieceShardMap", {})
        bad_vi = 0
        bad_desc = 0
        bad_shard = 0
        bad_skin = 0

        for it in items:
            if it["id"] in seen:
                print(f"FAIL: Duplicate {it['id']} in {sid}")
                ok = False
            seen.add(it["id"])
            all_fmas.add(it["id"])
            if not (it.get("nameVi") or "").strip():
                bad_vi += 1
            if not it.get("descriptionSource"):
                if it.get("description") != NO_VERIFIED_DESC:
                    bad_desc += 1
            for fn in it["elementFiles"]:
                all_objs.add(fn)
                if fn in FORBIDDEN_SKIN_OBJS:
                    bad_skin += 1
                sf = pmap.get(fn)
                if not sf or not (SYSTEM_GLB_DIR / sf).exists():
                    bad_shard += 1

        if bad_vi:
            print(f"FAIL: {sid} has {bad_vi} items missing nameVi")
            ok = False
        if bad_desc:
            print(f"FAIL: {sid} has {bad_desc} unsourced non-placeholder descriptions!")
            ok = False
        if bad_skin:
            print(f"FAIL: {sid} contains {bad_skin} FORBIDDEN skin meshes!")
            ok = False
        if bad_shard:
            print(f"FAIL: {sid} has {bad_shard} pieces missing GLB shard!")
            ok = False

        print(
            f"{sid:<14} {len(items):>6} {sm['coreCount']:>5} {len(payload['uniqueElementFiles']):>7} "
            f"{len(sm.get('shards', [])):>6} {sm['sizeMB']:>7.2f} "
            f"{sum(1 for x in items if x.get('nameVi')):>6} "
            f"{sum(1 for x in items if x.get('descriptionSource')):>6}"
        )

    # Check disjoint skeletal vs muscular meshes (no abdominal wall muscle inside skeletal)
    skel_p = DATA_OUT_DIR / "skeletal.json"
    musc_p = DATA_OUT_DIR / "muscular.json"
    if skel_p.exists() and musc_p.exists():
        skel_d = json.loads(skel_p.read_text(encoding="utf-8"))
        musc_d = json.loads(musc_p.read_text(encoding="utf-8"))
        skel_objs = set(skel_d.get("uniqueElementFiles", []))
        musc_objs = set(musc_d.get("uniqueElementFiles", []))
        overlap = sorted(skel_objs & musc_objs)
        if overlap:
            print(f"FAIL: skeletal & muscular share {len(overlap)} overlapping meshes: {overlap[:8]}")
            ok = False
        for abd_fn in ("FJ1452.obj", "FJ1452M.obj"):
            if abd_fn in skel_objs:
                print(f"FAIL: abdominal wall mesh {abd_fn} leaked into skeletal.json")
                ok = False
            if abd_fn not in musc_objs:
                print(f"FAIL: abdominal wall mesh {abd_fn} missing from muscular.json")
                ok = False
        abd_tagged = sum(1 for it in musc_d.get("items", []) if "abdominal_wall" in (it.get("tags") or []))
        if abd_tagged == 0:
            print("FAIL: muscular.json has 0 items tagged 'abdominal_wall'")
            ok = False
        else:
            print(f"Skeletal/Muscular disjoint OK (overlap=0, abdominal_wall tagged={abd_tagged})")

    # Check obsolete files gone
    for old_name in ("cardiovascular.json", "muscles_fascia.json"):
        if (DATA_OUT_DIR / old_name).exists():
            print(f"FAIL: Obsolete file still exists: {old_name}")
            ok = False

    # Check search_index.json
    si_path = DATA_OUT_DIR / "search_index.json"
    if not si_path.exists():
        print("FAIL: Missing search_index.json")
        ok = False
    else:
        si = json.loads(si_path.read_text(encoding="utf-8"))
        print("-" * 70)
        print(f"Unique FMAs={len(all_fmas)}, search_index={len(si)}, unique non-skin pieces={len(all_objs)}")
        # Check 8 quick-start organs exist
        for fid in ("FMA7088", "FMA50801", "FMA7197", "FMA7148", "FMA7196", "FMA7198", "FMA15900", "FMA7394", "FMA15742"):
            if fid not in all_fmas:
                print(f"FAIL: Key FMA {fid} missing from built systems!")
                ok = False

    # Check histology_embryology FMA coverage
    he_path = DATA_OUT_DIR / "histology_embryology" / "alimentary.json"
    if he_path.exists():
        he = json.loads(he_path.read_text(encoding="utf-8"))
        missing_he = [fid for fid in he.get("items", {}) if fid not in all_fmas]
        if missing_he:
            print(f"FAIL: histology_embryology missing FMAs: {missing_he}")
            ok = False

    if ok:
        print("VERIFY PASSED")
        return 0
    print("VERIFY FAILED")
    return 1


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--verify", action="store_true")
    args = parser.parse_args()
    if args.verify:
        sys.exit(verify_data())
    sys.exit(build_data())


if __name__ == "__main__":
    main()
