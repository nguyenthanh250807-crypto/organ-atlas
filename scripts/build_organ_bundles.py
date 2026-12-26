"""Build public/data/organ_bundles.json containing 14 real organ-focus bundles.

Priority order:
  - First 11 bundles: group = "digestive" (full digestive tract & accessory organs)
  - Next 3 bundles:   group = "other" (kidney/ureter, lung/bronchi, heart/coronary)

Strict truthfulness (user_global rule):
  - Every { "sys", "id" } reference MUST exist inside public/data/<sys>.json.
  - Never invent missing vessels, nerves, or peritoneal folds; empty layers remain [].

Usage:
  python scripts/build_organ_bundles.py
  python scripts/build_organ_bundles.py --verify
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any, Callable

PROJECT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = PROJECT_DIR / "public" / "data"
OUT_PATH = DATA_DIR / "organ_bundles.json"

SEARCH_SYSTEMS = [
    "alimentary",
    "arterial",
    "venous",
    "connective",
    "nervous",
    "urinary",
    "respiratory",
    "cardiac",
]

LAYERS = ("parenchyma", "arterial", "venous", "peritoneum", "nervous")

RE_NERVE = re.compile(r"\b(nerve|nerves|plexus|ganglion|ganglia|vagus|vagal|splanchnic|chorda tympani|lingual|hypoglossal)\b", re.I)
RE_PERITONEUM = re.compile(r"\b(mesentery|mesenteric|mesocolon|mesoappendix|omentum|omental|peritoneum|peritoneal|falciform|ligament|ligaments)\b", re.I)
RE_TAENIA = re.compile(r"\btaenia\b", re.I)
RE_ARTERY = re.compile(r"\b(artery|arteries|arterial|celiac trunk|aorta|aortic)\b", re.I)
RE_VEIN = re.compile(r"\b(vein|veins|venous|portal|vena cava|coronary sinus)\b", re.I)
RE_VESSEL_WORD = re.compile(r"\b(artery|arteries|arterial|vein|veins|venous|portal|trunk|vena cava)\b", re.I)


def classify_layer(sys_id: str, item: dict[str, Any]) -> str:
    en = (item.get("nameEn") or "").lower()
    reg = item.get("region") or ""
    # Muscular wall bands of colon belong in parenchyma, not peritoneum
    if RE_TAENIA.search(en):
        return "parenchyma"
    # Keep vascular mesenteric vessels in arterial/venous, NOT peritoneum
    if sys_id == "arterial" or (RE_ARTERY.search(en) and "mesenteric" in en):
        return "arterial"
    if sys_id == "venous" or (RE_VEIN.search(en) and "mesenteric" in en):
        return "venous"
    if sys_id == "nervous" or (RE_NERVE.search(en) and not RE_VESSEL_WORD.search(en)):
        return "nervous"
    if sys_id == "connective" or reg == "peritoneum" or (RE_PERITONEUM.search(en) and not RE_VESSEL_WORD.search(en)):
        return "peritoneum"
    if RE_ARTERY.search(en):
        return "arterial"
    if RE_VEIN.search(en):
        return "venous"
    return "parenchyma"


def make_matcher(
    pattern: re.Pattern[str],
    allowed_sys: set[str],
    extra_fmas: set[str] | None = None,
    exclude_re: re.Pattern[str] | None = None,
    allow_large_fmas: set[str] | None = None,
) -> Callable[[str, dict[str, Any]], bool]:
    extra = extra_fmas or set()
    allow_large = allow_large_fmas or set()

    def _match(sys_id: str, it: dict[str, Any]) -> bool:
        fid = it["id"]
        n_files = len(it.get("elementFiles") or [])
        if fid in extra:
            return sys_id in allowed_sys or sys_id == "alimentary"
        if sys_id not in allowed_sys:
            return False
        if n_files > 65 and fid not in allow_large:
            return False
        en = it.get("nameEn") or ""
        if exclude_re and exclude_re.search(en):
            return False
        return bool(pattern.search(en))

    return _match


def load_systems_items() -> dict[str, list[dict[str, Any]]]:
    out: dict[str, list[dict[str, Any]]] = {}
    for sid in SEARCH_SYSTEMS:
        p = DATA_DIR / f"{sid}.json"
        if p.exists():
            out[sid] = json.loads(p.read_text(encoding="utf-8"))["items"]
        else:
            out[sid] = []
    return out


def build_specs() -> list[dict[str, Any]]:
    return [
        # --- 11 DIGESTIVE BUNDLES (PRIORITY FIRST) ---
        {
            "id": "mouth_pharynx",
            "group": "digestive",
            "nameVi": "Miệng – Lưỡi – Nước bọt – Hầu",
            "nameEn": "Mouth, Tongue, Salivary Glands & Pharynx",
            "primarySystem": "alimentary",
            "primaryFmaId": "FMA54640",  # tongue (fallback applied if missing)
            "match": make_matcher(
                re.compile(r"\b(mouth|oral|tongue|lingual|salivary|parotid|submandibular|sublingual|pharynx|pharyngeal|palate|palatine|uvula|tonsil)\b", re.I),
                {"alimentary", "arterial", "venous", "nervous", "connective"},
                exclude_re=re.compile(r"\b(femoral|pectoral|temporal|humeral|coronoid|gastro|portal|canal)\b", re.I),
            ),
        },
        {
            "id": "esophagus",
            "group": "digestive",
            "nameVi": "Thực quản",
            "nameEn": "Esophagus",
            "primarySystem": "alimentary",
            "primaryFmaId": "FMA7131",
            "match": make_matcher(
                re.compile(r"\b(esophagus|esophageal|oesophagus|oesophageal)\b", re.I),
                {"alimentary", "arterial", "venous", "nervous"},
            ),
        },
        {
            "id": "stomach",
            "group": "digestive",
            "nameVi": "Dạ dày",
            "nameEn": "Stomach",
            "primarySystem": "alimentary",
            "primaryFmaId": "FMA7148",
            "match": make_matcher(
                re.compile(r"\b(stomach|gastric|gastroepiploic|gastroomental|gastroduodenal|pylorus|pyloric|fundus of stomach|body of stomach|cardia)\b", re.I),
                {"alimentary", "arterial", "venous", "connective", "nervous"},
                extra_fmas={"FMA14812", "FMA14768", "FMA14776", "FMA14775", "FMA15399", "FMA15400", "FMA15390", "FMA15397"},
                exclude_re=re.compile(r"\b(cardiac|pericard|myocard|endocard|epicard)\b", re.I),
            ),
        },
        {
            "id": "duodenum",
            "group": "digestive",
            "nameVi": "Tá tràng",
            "nameEn": "Duodenum",
            "primarySystem": "alimentary",
            "primaryFmaId": "FMA7206",
            "match": make_matcher(
                re.compile(r"\b(duodenum|duodenal|gastroduodenal|pancreaticoduodenal)\b", re.I),
                {"alimentary", "arterial", "venous", "connective", "nervous"},
                extra_fmas={"FMA14775", "FMA14749"},
            ),
        },
        {
            "id": "jejunum_ileum",
            "group": "digestive",
            "nameVi": "Hỗng – Hồi tràng",
            "nameEn": "Jejunum & Ileum",
            "primarySystem": "alimentary",
            "primaryFmaId": "FMA7207",
            "match": make_matcher(
                re.compile(r"\b(jejunum|jejunal|ileum|ileal|ileocecal|ileocaecal|ileocolic|mesentery of small intestine)\b", re.I),
                {"alimentary", "arterial", "venous", "connective", "nervous"},
                extra_fmas={"FMA7207", "FMA7208", "FMA11338", "FMA14643", "FMA20570", "FMA14749", "FMA14815", "FMA14332"},
                exclude_re=re.compile(r"\b(iliac|ilium|iliolumbar|ilioinguinal|iliohypogastric|iliotibial|iliopsoas)\b", re.I),
            ),
        },
        {
            "id": "colon_cecum",
            "group": "digestive",
            "nameVi": "Đại tràng – Manh tràng – Ruột thừa",
            "nameEn": "Colon, Cecum & Appendix",
            "primarySystem": "alimentary",
            "primaryFmaId": "FMA14545",
            "match": make_matcher(
                re.compile(r"\b(colon|colic|cecum|caecum|cecal|caecal|appendix|appendicular|mesocolon|mesoappendix|taenia|ileocolic|sigmoid|large intestine)\b", re.I),
                {"alimentary", "arterial", "venous", "connective", "nervous"},
                extra_fmas={"FMA14647", "FMA14645", "FMA16549", "FMA14749", "FMA14750", "FMA14815", "FMA14810", "FMA14811", "FMA14826", "FMA14830", "FMA14332", "FMA15391"},
                exclude_re=re.compile(r"\b(buccal|cervical|canal|collicul|clavic)\b", re.I),
            ),
        },
        {
            "id": "rectum_anus",
            "group": "digestive",
            "nameVi": "Trực tràng – Hậu môn",
            "nameEn": "Rectum & Anal Canal",
            "primarySystem": "alimentary",
            "primaryFmaId": "FMA14544",
            "match": make_matcher(
                re.compile(r"\b(rectum|rectal|anal|anus|anorectal)\b", re.I),
                {"alimentary", "arterial", "venous", "connective", "nervous"},
                exclude_re=re.compile(r"\b(canalicular|canal of)\b", re.I),
            ),
        },
        {
            "id": "liver",
            "group": "digestive",
            "nameVi": "Gan & Phân thùy gan",
            "nameEn": "Liver & Couinaud Segments",
            "primarySystem": "alimentary",
            "primaryFmaId": "FMA7197",
            "match": make_matcher(
                re.compile(r"\b(liver|hepatic|hepatovenous|portal vein|portal|falciform|ligamentum venosum|ligamentum teres)\b", re.I),
                {"alimentary", "arterial", "venous", "connective", "nervous"},
                allow_large_fmas={"FMA7197"},
                exclude_re=re.compile(r"\b(biliary|bile duct|cystic|gallbladder)\b", re.I),
            ),
        },
        {
            "id": "gallbladder_biliary",
            "group": "digestive",
            "nameVi": "Túi mật & Cây đường mật",
            "nameEn": "Gallbladder & Biliary Tree",
            "primarySystem": "alimentary",
            "primaryFmaId": "FMA7202",
            "match": make_matcher(
                re.compile(r"\b(gallbladder|cystic duct|cystic artery|cystic vein|biliary|bile duct|common hepatic duct|hepatic duct|choledoch)\b", re.I),
                {"alimentary", "arterial", "venous"},
            ),
        },
        {
            "id": "pancreas",
            "group": "digestive",
            "nameVi": "Tụy & Ống tụy",
            "nameEn": "Pancreas & Pancreatic Ducts",
            "primarySystem": "alimentary",
            "primaryFmaId": "FMA63120",
            "match": make_matcher(
                re.compile(r"\b(pancreas|pancreatic|pancreaticoduodenal|wirsung|santorini)\b", re.I),
                {"alimentary", "arterial", "venous", "connective", "nervous"},
            ),
        },
        {
            "id": "spleen",
            "group": "digestive",
            "nameVi": "Lách",
            "nameEn": "Spleen",
            "primarySystem": "alimentary",
            "primaryFmaId": "FMA7196",
            "match": make_matcher(
                re.compile(r"\b(spleen|splenic)\b", re.I),
                {"alimentary", "arterial", "venous", "connective", "nervous"},
                extra_fmas={"FMA7196", "FMA14773", "FMA14331"},
            ),
        },
        # --- 3 OTHER ORGAN BUNDLES ---
        {
            "id": "kidney_ureter",
            "group": "other",
            "nameVi": "Thận – Niệu quản",
            "nameEn": "Kidney & Ureter",
            "primarySystem": "urinary",
            "primaryFmaId": "FMA7203",
            "match": make_matcher(
                re.compile(r"\b(kidney|renal|ureter|ureteric|nephric|suprarenal|pelvis of kidney)\b", re.I),
                {"urinary", "arterial", "venous", "nervous"},
                exclude_re=re.compile(r"\b(adrenal gland|suprarenal gland)\b", re.I),
            ),
        },
        {
            "id": "lung_bronchi",
            "group": "other",
            "nameVi": "Phổi – Cây phế quản",
            "nameEn": "Lung & Bronchial Tree",
            "primarySystem": "respiratory",
            "primaryFmaId": "FMA7394",
            "match": make_matcher(
                re.compile(r"\b(lung|lungs|pulmonary|bronchus|bronchi|bronchial|trachea|tracheal)\b", re.I),
                {"respiratory", "arterial", "venous", "nervous"},
                exclude_re=re.compile(r"\b(pulmonary valve|cusp of pulmonary valve)\b", re.I),
            ),
        },
        {
            "id": "heart",
            "group": "other",
            "nameVi": "Tim & Mạch vành",
            "nameEn": "Heart & Coronary Vessels",
            "primarySystem": "cardiac",
            "primaryFmaId": "FMA7088",
            "match": make_matcher(
                re.compile(r"\b(heart|coronary|tricuspid|pulmonary valve|right atrium|right ventricle|papillary muscle|interventricular|cardiac vein|circumflex branch)\b", re.I),
                {"cardiac", "arterial", "venous"},
                allow_large_fmas={"FMA7088"},
            ),
        },
    ]


def build_bundles() -> int:
    all_data = load_systems_items()
    specs = build_specs()
    bundles: list[dict[str, Any]] = []

    for spec in specs:
        prim_sys = spec["primarySystem"]
        matcher = spec["match"]

        # Deduplicate by FMA id across systems, preferring curated descriptionSource then primarySystem
        picked: dict[str, tuple[str, dict[str, Any]]] = {}
        for sid in SEARCH_SYSTEMS:
            for it in all_data[sid]:
                if not matcher(sid, it):
                    continue
                fid = it["id"]
                if fid not in picked:
                    picked[fid] = (sid, it)
                else:
                    prev_sys, prev_it = picked[fid]
                    prev_score = (1 if prev_it.get("descriptionSource") else 0, 1 if prev_sys == prim_sys else 0)
                    cur_score = (1 if it.get("descriptionSource") else 0, 1 if sid == prim_sys else 0)
                    if cur_score > prev_score:
                        picked[fid] = (sid, it)

        layers: dict[str, list[dict[str, str]]] = {lk: [] for lk in LAYERS}
        req_sys_set: set[str] = {prim_sys}
        for fid in sorted(picked.keys()):
            sid, it = picked[fid]
            lk = classify_layer(sid, it)
            layers[lk].append({"sys": sid, "id": fid})
            req_sys_set.add(sid)

        # Pick valid primaryFmaId from parenchyma (fallback to spec if present)
        all_picked_ids = set(picked.keys())
        prim_fma = spec["primaryFmaId"]
        if prim_fma not in all_picked_ids:
            if layers["parenchyma"]:
                prim_fma = layers["parenchyma"][0]["id"]
            elif picked:
                prim_fma = sorted(picked.keys())[0]

        # Sort each layer so primaryFmaId & core items appear first
        for lk in LAYERS:
            layers[lk].sort(
                key=lambda ref: (
                    0 if ref["id"] == prim_fma else 1,
                    0 if picked[ref["id"]][1].get("isCore") else 1,
                    (picked[ref["id"]][1].get("nameVi") or picked[ref["id"]][1].get("nameEn") or "").lower(),
                )
            )

        total_items = sum(len(layers[lk]) for lk in LAYERS)
        bundles.append(
            {
                "id": spec["id"],
                "group": spec["group"],
                "nameVi": spec["nameVi"],
                "nameEn": spec["nameEn"],
                "primarySystem": prim_sys,
                "primaryFmaId": prim_fma,
                "requiredSystems": sorted(req_sys_set),
                "totalItems": total_items,
                "layers": layers,
            }
        )

    payload = {
        "version": 1,
        "bundles": bundles,
    }
    OUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(f"{'ID':<22} {'Grp':<10} {'Tot':>4} {'Par':>4} {'Art':>4} {'Vein':>4} {'Per':>4} {'Nrv':>4}  Primary")
    print("-" * 80)
    for b in bundles:
        ls = b["layers"]
        print(
            f"{b['id']:<22} {b['group']:<10} {b['totalItems']:>4} "
            f"{len(ls['parenchyma']):>4} {len(ls['arterial']):>4} {len(ls['venous']):>4} "
            f"{len(ls['peritoneum']):>4} {len(ls['nervous']):>4}  {b['primaryFmaId']}"
        )
    print(f"BUILD ORGAN BUNDLES DONE: {len(bundles)} bundles -> {OUT_PATH}")
    return 0


def verify_bundles() -> int:
    if not OUT_PATH.exists():
        print(f"FAIL: Missing {OUT_PATH}")
        return 1
    all_data = load_systems_items()
    lookup: dict[str, dict[str, dict[str, Any]]] = {
        sid: {it["id"]: it for it in items} for sid, items in all_data.items()
    }
    doc = json.loads(OUT_PATH.read_text(encoding="utf-8"))
    bundles = doc.get("bundles", [])
    ok = True

    if len(bundles) != 14:
        print(f"FAIL: Expected 14 bundles, got {len(bundles)}")
        ok = False
    digestive_first = [b["group"] for b in bundles[:11]]
    if any(g != "digestive" for g in digestive_first):
        print(f"FAIL: First 11 bundles must be digestive, got {digestive_first}")
        ok = False
    ids = {b["id"] for b in bundles}
    for req_id in ("esophagus", "jejunum_ileum", "liver", "gallbladder_biliary", "stomach", "colon_cecum"):
        if req_id not in ids:
            print(f"FAIL: Missing required bundle '{req_id}'")
            ok = False

    bad_refs = 0
    bad_leaks: list[str] = []
    for b in bundles:
        if not b["layers"].get("parenchyma"):
            print(f"FAIL: Bundle '{b['id']}' has 0 parenchyma items!")
            ok = False
        for lk in LAYERS:
            for ref in b["layers"].get(lk, []):
                sid, fid = ref["sys"], ref["id"]
                it = lookup.get(sid, {}).get(fid)
                if it is None:
                    print(f"FAIL: Bundle '{b['id']}' layer '{lk}' references missing {sid}:{fid}")
                    bad_refs += 1
                    ok = False
                    continue
                en_low = (it.get("nameEn") or "").lower()
                if b["id"] == "rectum_anus" and "canal" in en_low and not re.search(r"\b(anal|anus|rectal|rectum)\b", en_low):
                    bad_leaks.append(f"{b['id']}:{fid}:{en_low}")
                if b["id"] == "mouth_pharynx" and ("femoral" in en_low or "pectoral" in en_low):
                    bad_leaks.append(f"{b['id']}:{fid}:{en_low}")
                if b["id"] == "jejunum_ileum" and ("iliac" in en_low or "ilium" in en_low):
                    bad_leaks.append(f"{b['id']}:{fid}:{en_low}")

    if bad_leaks:
        print(f"FAIL: False-positive substring leaks detected: {bad_leaks[:10]}")
        ok = False

    if ok:
        print(f"ORGAN BUNDLES VERIFY PASSED ({len(bundles)} bundles, 0 bad refs, 0 false-positive leaks)")
        return 0
    print(f"ORGAN BUNDLES VERIFY FAILED (bad_refs={bad_refs})")
    return 1


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--verify", action="store_true")
    args = parser.parse_args()
    sys.exit(verify_bundles() if args.verify else build_bundles())


if __name__ == "__main__":
    main()
