"""Verify ALL modules listed in public/data/modules/registry.json:
data integrity, verbatim PDF/transcription quotes, FMA links across all 9 systems,
and strict /remnote-flashcards Zero-Hint / Anti-Giveaway rules (NO 'hard' difficulty).

Usage:
  python scripts/verify_module_hub.py
  python scripts/verify_module_hub.py --partial   # allow missing lesson/quiz pairs while authoring
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

PROJECT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = PROJECT_DIR / "public" / "data"
MODULES_ROOT = DATA_DIR / "modules"
SOURCES_ROOT = PROJECT_DIR / "scripts" / "module_sources"
HE_JSON = DATA_DIR / "histology_embryology" / "alimentary.json"
REGISTRY_PATH = MODULES_ROOT / "registry.json"

FORBIDDEN_OPTION_PATTERNS = [
    r"tất\s+cả\s+(các\s+)?(đáp\s+án|phương\s+án|câu|ý)",
    r"không\s+có\s+(đáp\s+án|phương\s+án|câu|ý)\s+nào",
    r"cả\s+[abcd]\s+(và|,)\s+[abcd]",
    r"[abcd]\s*(,|và)\s*[abcd]\s*(đều\s+)?đúng",
    r"tất\s+cả\s+đều\s+(đúng|sai)",
    r"các\s+(đáp\s+án|phương\s+án|ý)\s+trên",
]
FORBIDDEN_RES = [re.compile(p, re.IGNORECASE) for p in FORBIDDEN_OPTION_PATTERNS]

ABSOLUTE_TERMS = re.compile(
    r"\b(luôn luôn|không bao giờ|duy nhất|tuyệt đối|hoàn toàn)\b", re.IGNORECASE
)
SOFT_TERMS = re.compile(
    r"\b(thường|đa số|phần lớn|đôi khi|có thể)\b", re.IGNORECASE
)


def norm_ws(text: str) -> str:
    return re.sub(r"\s+", " ", text.replace("\u00a0", " ")).strip().lower()


def word_count(text: str) -> int:
    return len(text.split())


def paren_pair_count(text: str) -> int:
    return min(text.count("("), text.count(")"))


def check_question(
    q: dict,
    expected_lesson_id: str,
    expected_source: str,
    page_texts: dict[int, str],
    seen_qids: set[str],
    errors: list[str],
    warnings: list[str],
) -> None:
    qid = q.get("id", "<missing>")
    if not isinstance(qid, str) or not qid.strip():
        errors.append(f"[{expected_lesson_id}] Question missing id")
        return
    if qid in seen_qids:
        errors.append(f"[{qid}] Duplicate question id")
    seen_qids.add(qid)

    if q.get("lessonId") != expected_lesson_id:
        errors.append(f"[{qid}] lessonId mismatch: {q.get('lessonId')} != {expected_lesson_id}")

    diff = q.get("difficulty")
    if diff == "hard":
        errors.append(f"[{qid}] FORBIDDEN difficulty='hard' (user requested no hard)")
    elif diff not in ("easy", "medium"):
        errors.append(f"[{qid}] Invalid difficulty={diff!r} (allowed: 'easy', 'medium')")

    stem = (q.get("question") or "").strip()
    if len(stem) < 10:
        errors.append(f"[{qid}] Question stem too short: {stem!r}")

    opts = q.get("options")
    if not isinstance(opts, dict) or set(opts.keys()) != {"A", "B", "C", "D"}:
        errors.append(f"[{qid}] options must have exact keys A, B, C, D")
        return

    opt_vals = [str(opts[k]).strip() for k in ("A", "B", "C", "D")]
    if any(not v for v in opt_vals):
        errors.append(f"[{qid}] Empty option found")
        return
    if len({norm_ws(v) for v in opt_vals}) < 4:
        errors.append(f"[{qid}] Duplicate option text found")

    ckey = q.get("correctKey")
    if ckey not in ("A", "B", "C", "D"):
        errors.append(f"[{qid}] Invalid correctKey={ckey!r}")
        return

    for k, v in zip(("A", "B", "C", "D"), opt_vals):
        for pat in FORBIDDEN_RES:
            if pat.search(v):
                errors.append(f"[{qid}] Shuffle-unsafe option {k}: {v!r}")

    p_counts = [paren_pair_count(v) for v in opt_vals]
    if len(set(p_counts)) > 1:
        errors.append(f"[{qid}] Parenthetical asymmetry across options: {p_counts} -> {opt_vals}")
    for v in opt_vals:
        if v.count("(") != v.count(")"):
            errors.append(f"[{qid}] Unbalanced parentheses in option: {v!r}")

    dot_flags = [v.endswith(".") for v in opt_vals]
    if len(set(dot_flags)) > 1:
        errors.append(f"[{qid}] Trailing period asymmetry across options: {dot_flags}")

    colon_counts = [v.count(":") for v in opt_vals]
    if len(set(colon_counts)) > 1:
        errors.append(f"[{qid}] Colon asymmetry across options: {colon_counts}")
    semi_counts = [v.count(";") for v in opt_vals]
    if len(set(semi_counts)) > 1:
        errors.append(f"[{qid}] Semicolon asymmetry across options: {semi_counts}")

    wcs = [word_count(v) for v in opt_vals]
    min_w, max_w = min(wcs), max(wcs)
    c_idx = "ABCD".index(ckey)
    c_wc = wcs[c_idx]
    d_avg = sum(w for i, w in enumerate(wcs) if i != c_idx) / 3.0
    if min_w >= 5:
        ratio = max_w / min_w
        c_dev = abs(c_wc - d_avg) / d_avg if d_avg else 0.0
        if ratio > 1.45 or c_dev > 0.25:
            errors.append(
                f"[{qid}] Length parity FAIL wcs={wcs} correct={ckey}({c_wc}) d_avg={d_avg:.1f} ratio={ratio:.2f} dev={c_dev:.2f}"
            )
    else:
        if max_w - min_w > 2:
            errors.append(f"[{qid}] Short-option length parity FAIL wcs={wcs} -> {opt_vals}")

    wrong_abs = sum(1 for i, v in enumerate(opt_vals) if i != c_idx and ABSOLUTE_TERMS.search(v))
    corr_abs = bool(ABSOLUTE_TERMS.search(opt_vals[c_idx]))
    corr_soft = bool(SOFT_TERMS.search(opt_vals[c_idx]))
    wrong_soft = sum(1 for i, v in enumerate(opt_vals) if i != c_idx and SOFT_TERMS.search(v))
    if wrong_abs >= 2 and not corr_abs and corr_soft and wrong_soft == 0:
        errors.append(f"[{qid}] Qualifier vs absolute tell detected")
    elif wrong_abs >= 1 and not corr_abs and corr_soft:
        warnings.append(f"[{qid}] Check qualifier vs absolute balance (wrong_abs={wrong_abs})")

    expl = (q.get("explanation") or "").strip()
    if len(expl) < 10:
        errors.append(f"[{qid}] Missing/short explanation")

    sfile = (q.get("sourceFile") or "").strip()
    if sfile != expected_source:
        errors.append(f"[{qid}] sourceFile mismatch: {sfile!r} != {expected_source!r}")

    spage = q.get("sourcePage")
    if not isinstance(spage, int) or spage not in page_texts:
        errors.append(f"[{qid}] Invalid sourcePage={spage!r} (valid pages: {sorted(page_texts.keys())[:10]}...)")
        return

    squote = (q.get("sourceQuote") or "").strip()
    if len(squote) < 20:
        errors.append(f"[{qid}] sourceQuote too short (<20 chars): {squote!r}")
        return

    if norm_ws(squote) not in norm_ws(page_texts[spage]):
        errors.append(
            f"[{qid}] sourceQuote NOT found verbatim on page {spage} of {expected_lesson_id}: {squote!r}"
        )


def load_all_fma_ids() -> set[str]:
    systems = json.loads((DATA_DIR / "systems.json").read_text(encoding="utf-8"))
    fmas: set[str] = set()
    for s in systems:
        payload = json.loads((DATA_DIR / f"{s['id']}.json").read_text(encoding="utf-8"))
        for it in payload["items"]:
            fmas.add(it["id"])
    return fmas


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--partial", action="store_true")
    args = parser.parse_args()

    errors: list[str] = []
    warnings: list[str] = []

    valid_fma_ids = load_all_fma_ids()
    if HE_JSON.exists():
        he = json.loads(HE_JSON.read_text(encoding="utf-8"))
        for fid in he.get("items", {}):
            if fid not in valid_fma_ids:
                errors.append(f"[histology_embryology] FMA key {fid} not in any system JSON")

    if not REGISTRY_PATH.exists():
        print(f"FAIL: Missing {REGISTRY_PATH}")
        return 1

    registry = json.loads(REGISTRY_PATH.read_text(encoding="utf-8"))
    seen_qids: set[str] = set()
    grand_lessons = 0
    grand_q = 0
    grand_easy = 0
    grand_med = 0

    for mod_entry in registry:
        mid = mod_entry["id"]
        mod_dir = MODULES_ROOT / mid
        dump_dir = SOURCES_ROOT / mid / "text_dump"
        manifest_path = mod_dir / "manifest.json"
        folders_path = mod_dir / "folders.json"

        if not manifest_path.exists() or not folders_path.exists():
            if args.partial:
                continue
            errors.append(f"[{mid}] Missing manifest.json or folders.json")
            continue

        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        folders = json.loads(folders_path.read_text(encoding="utf-8"))
        if len(folders) != 7:
            errors.append(f"[{mid}] Expected 7 folders, found {len(folders)}")

        expected_lessons = manifest.get("sources", [])
        mod_lessons = 0
        mod_q = 0
        mod_easy = 0
        mod_med = 0

        for src in expected_lessons:
            lid = src["lessonId"]
            expected_source = src["sourceFile"]
            lpath = mod_dir / "lessons" / f"{lid}.json"
            qpath = mod_dir / "quizzes" / f"{lid}.json"
            dpath = dump_dir / f"{lid}.json"

            if not dpath.exists():
                errors.append(f"[{mid}/{lid}] Missing text dump {dpath}")
                continue
            dump = json.loads(dpath.read_text(encoding="utf-8"))
            page_texts = {int(p["page"]): p["text"] for p in dump["pages"]}

            if not lpath.exists() or not qpath.exists():
                if args.partial:
                    continue
                errors.append(f"[{mid}/{lid}] Missing lesson or quiz JSON")
                continue

            mod_lessons += 1
            lesson = json.loads(lpath.read_text(encoding="utf-8"))
            if lesson.get("id") != lid:
                errors.append(f"[{mid}/{lid}] lesson.id mismatch")
            if lesson.get("moduleId") != mid:
                errors.append(f"[{mid}/{lid}] lesson.moduleId mismatch")
            if lesson.get("sourceFile") != expected_source:
                errors.append(f"[{mid}/{lid}] lesson.sourceFile mismatch")
            if not lesson.get("sections"):
                errors.append(f"[{mid}/{lid}] lesson.sections empty")
            for raw_fid in lesson.get("linkedFmaIds", []):
                fid = raw_fid.split(":")[-1]
                if fid not in valid_fma_ids:
                    errors.append(f"[{mid}/{lid}] linkedFmaId {raw_fid} not found in any system JSON")

            section_ids = {s["id"] for s in lesson.get("sections", [])}
            for s in lesson.get("sections", []):
                sp = s.get("sourcePage")
                if not isinstance(sp, int) or sp not in page_texts:
                    errors.append(f"[{mid}/{lid}] section {s.get('id')} invalid sourcePage={sp}")

            qpayload = json.loads(qpath.read_text(encoding="utf-8"))
            questions = qpayload.get("questions", [])
            if len(questions) != 15:
                errors.append(f"[{mid}/{lid}] Expected 15 questions, found {len(questions)}")

            easy_c = sum(1 for q in questions if q.get("difficulty") == "easy")
            med_c = sum(1 for q in questions if q.get("difficulty") == "medium")
            hard_c = sum(1 for q in questions if q.get("difficulty") == "hard")
            if hard_c > 0:
                errors.append(f"[{mid}/{lid}] Found {hard_c} forbidden 'hard' questions")
            if not (6 <= easy_c <= 8 and 7 <= med_c <= 9):
                errors.append(f"[{mid}/{lid}] Difficulty balance out of range: easy={easy_c}, medium={med_c}")

            diffs = [q.get("difficulty") for q in questions]
            if "medium" in diffs and "easy" in diffs:
                last_easy = max(i for i, d in enumerate(diffs) if d == "easy")
                first_med = min(i for i, d in enumerate(diffs) if d == "medium")
                if last_easy > first_med:
                    warnings.append(f"[{mid}/{lid}] easy questions not strictly ordered before medium")

            for q in questions:
                check_question(q, lid, expected_source, page_texts, seen_qids, errors, warnings)
                tsid = q.get("targetSectionId")
                if tsid and tsid not in section_ids:
                    errors.append(f"[{q.get('id')}] targetSectionId {tsid} missing from lesson sections")

            mod_q += len(questions)
            mod_easy += easy_c
            mod_med += med_c

        grand_lessons += mod_lessons
        grand_q += mod_q
        grand_easy += mod_easy
        grand_med += mod_med
        print(
            f"Module {mid:<12}: lessons={mod_lessons}/{len(expected_lessons)} | "
            f"questions={mod_q} (easy={mod_easy}, medium={mod_med}, hard=0)"
        )

    print(
        f"TOTAL               : lessons={grand_lessons} | questions={grand_q} "
        f"(easy={grand_easy}, medium={grand_med}, hard=0)"
    )
    if warnings:
        print(f"Warnings ({len(warnings)}):")
        for w in warnings[:20]:
            print("  WARN:", w)
    if errors:
        print(f"Errors ({len(errors)}):")
        for e in errors[:60]:
            print("  FAIL:", e)
        if len(errors) > 60:
            print(f"  ... and {len(errors) - 60} more errors")
        print("MODULE HUB VERIFY FAILED")
        return 1

    print("MODULE HUB VERIFY PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
