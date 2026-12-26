"""Fetch RASA Vietnamese FMA reference, extract clean UTF-8 text from 7.2 Urinary PDF,
and render key Nguyễn Quang Quyền Vol. 1 & 2 chapter pages to PNGs (for accurate visual transcription,
since those two PDFs have a noisy English-only OCR text layer).

All outputs go strictly into gitignored `scripts/module_sources/`.
"""

from __future__ import annotations

import json
import sys
import urllib.request
from pathlib import Path

import pymupdf

PROJECT_DIR = Path(__file__).resolve().parent.parent
SRC_DIR = Path(r"C:\Users\LENOVO\Downloads\Tiêu hoá Tiết Niệu")
OUT_ROOT = PROJECT_DIR / "scripts" / "module_sources"
RASA_VI_URL = "https://www.rasa.org.vn/human-atlas-lab/models/vi.json"

NQQ_TAP1 = SRC_DIR / "409748836-Bai-Giảng-Giải-Phẫu-Học-Tập-1-Nguyễn-Quang-Quyền.pdf"
NQQ_TAP2 = SRC_DIR / "409748407-Bai-Giảng-Giải-Phẫu-Học-Tập-2-Nguyễn-Quang-Quyền_1.pdf"
PDF_7_2 = SRC_DIR / "7.2. HỆ TIẾT NIỆU - SINH DỤC.pdf"

# Key textbook pages to render (1-based PDF page numbers; pdf_page ≈ book_page + 1)
# Compact high-yield selections covering key facts, structures, and mechanics for each lesson.
NQQ_RENDERS: dict[str, tuple[Path, list[int]]] = {
    # Tap 1: Bài 22 Thanh quản (381-397), Bài 23 Khí quản (398-405), Bài 24 Mũi (406-416)
    "hh_gp_duong_ho_hap_tren": (NQQ_TAP1, [381, 382, 383, 386, 398, 399, 406, 408]),
    # Tap 2: Bài 31 Phổi (61-75)
    "hh_gp_phoi_phe_quan": (NQQ_TAP2, [61, 62, 64, 67, 68, 70, 71, 72]),
    # Tap 2: Bài 29 Cơ của thân, cơ hoành (29-50)
    "hh_gp_co_hoanh_co_che": (NQQ_TAP2, [34, 35, 36, 44, 45, 46, 47, 48]),
    # Tap 2: Bài 32 Tim (76-93)
    "tm_gp_tim_buong_van": (NQQ_TAP2, [76, 77, 81, 82, 83, 84, 85, 86]),
    # Tap 2: Bài 32 mạch tim & Bài 33 Trung thất (87-102)
    "tm_gp_mach_vanh_mach_lon": (NQQ_TAP2, [88, 89, 90, 91, 94, 95, 96, 97]),
    # Tap 2: Bài 40 Thận (184-201), Bài 41 Niệu quản-BQ-NĐ (202-222)
    "tn_gp_than_nieu_quan": (NQQ_TAP2, [184, 185, 186, 188, 190, 202]),
    # Tap 2: Bài 41 BQ-NĐ & Bài 44 Đáy chậu (257-270)
    "tn_gp_bang_quang_day_chau": (NQQ_TAP2, [206, 207, 257, 258, 259, 260]),
}


def fetch_rasa_vi() -> int:
    OUT_ROOT.mkdir(parents=True, exist_ok=True)
    out_path = OUT_ROOT / "rasa_vi_ref.json"
    req = urllib.request.Request(RASA_VI_URL, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        raw = resp.read().decode("utf-8")
    data = json.loads(raw)
    out_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"OK: Saved {len(data)} FMA->VI entries to {out_path}")
    return len(data)


def extract_urinary_7_2() -> None:
    out_dir = OUT_ROOT / "tiet-nieu"
    out_dir.mkdir(parents=True, exist_ok=True)
    doc = pymupdf.open(PDF_7_2)
    pages = []
    for i, page in enumerate(doc, start=1):
        txt = page.get_text("text").replace("\x00", "").strip()
        pages.append({"page": i, "text": txt})
    doc.close()
    payload = {
        "sourceFile": PDF_7_2.name,
        "pageCount": len(pages),
        "pages": pages,
    }
    out_path = out_dir / "raw_7_2_tiet_nieu.json"
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"OK: Extracted {len(pages)} clean pages from 7.2 PDF -> {out_path}")


def render_nqq_pages() -> None:
    pages_root = OUT_ROOT / "nqq_pages"
    pages_root.mkdir(parents=True, exist_ok=True)
    opened: dict[Path, pymupdf.Document] = {}
    try:
        for group, (pdf_path, page_nums) in NQQ_RENDERS.items():
            if pdf_path not in opened:
                opened[pdf_path] = pymupdf.open(pdf_path)
            doc = opened[pdf_path]
            gdir = pages_root / group
            gdir.mkdir(parents=True, exist_ok=True)
            for pno in page_nums:
                if pno < 1 or pno > len(doc):
                    print(f"WARN: page {pno} out of range for {pdf_path.name}")
                    continue
                out_png = gdir / f"p{pno:03d}.png"
                if out_png.exists() and out_png.stat().st_size > 1000:
                    continue
                pix = doc[pno - 1].get_pixmap(dpi=130, colorspace=pymupdf.csGRAY)
                pix.save(str(out_png))
            print(f"OK: Rendered {len(page_nums)} pages for {group} -> {gdir}")
    finally:
        for d in opened.values():
            d.close()


def main() -> int:
    fetch_rasa_vi()
    extract_urinary_7_2()
    render_nqq_pages()
    return 0


if __name__ == "__main__":
    sys.exit(main())
