"""Fetch (or copy from local cache) RASA Human Atlas public terminology & Vietnamese maps.

All outputs are stored inside gitignored `scripts/module_sources/rasa/`.
"""

from __future__ import annotations

import gzip
import json
import shutil
import sys
import urllib.request
from pathlib import Path

PROJECT_DIR = Path(__file__).resolve().parent.parent
OUT_DIR = PROJECT_DIR / "scripts" / "module_sources" / "rasa"

RASA_TERMS_URL = "https://www.rasa.org.vn/human-atlas-lab/glossary/v1/terms.json"
RASA_VI_URL = "https://www.rasa.org.vn/human-atlas-lab/models/vi.json"

LOCAL_TERMS_CACHE = Path(
    r"C:\Users\LENOVO\.gemini\antigravity\brain\168f2549-a72c-4a32-a2d2-fed6d6d1ca22\scratch\rasa_terms.json"
)
LOCAL_VI_CACHE = PROJECT_DIR / "scripts" / "module_sources" / "rasa_vi_ref.json"


def download_json_bytes(url: str) -> bytes:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0",
            "Accept-Encoding": "gzip, identity",
        },
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        raw = resp.read()
        encoding = (resp.headers.get("Content-Encoding") or "").lower()
        if "gzip" in encoding or raw[:2] == b"\x1f\x8b":
            raw = gzip.decompress(raw)
        return raw


def ensure_file(dest: Path, url: str, fallback_cache: Path | None) -> None:
    if dest.exists() and dest.stat().st_size > 1000:
        print(f"SKIP: {dest} already exists ({dest.stat().st_size:,} bytes)")
        return
    if fallback_cache and fallback_cache.exists() and fallback_cache.stat().st_size > 1000:
        shutil.copy2(fallback_cache, dest)
        print(f"COPY: {fallback_cache} -> {dest} ({dest.stat().st_size:,} bytes)")
        return
    print(f"FETCH: {url}")
    raw = download_json_bytes(url)
    # Validate JSON before saving
    json.loads(raw.decode("utf-8"))
    dest.write_bytes(raw)
    print(f"OK: Saved {dest} ({len(raw):,} bytes)")


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    terms_path = OUT_DIR / "terms.json"
    vi_path = OUT_DIR / "vi.json"

    ensure_file(terms_path, RASA_TERMS_URL, LOCAL_TERMS_CACHE)
    ensure_file(vi_path, RASA_VI_URL, LOCAL_VI_CACHE)

    terms_data = json.loads(terms_path.read_text(encoding="utf-8"))
    vi_data = json.loads(vi_path.read_text(encoding="utf-8"))
    terms = terms_data.get("terms", [])
    male_count = sum(1 for t in terms if (t.get("at") or {}).get("male"))
    print(
        f"Verified: terms={len(terms)} (with male FMA={male_count}), "
        f"vi_entries={len(vi_data)}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
