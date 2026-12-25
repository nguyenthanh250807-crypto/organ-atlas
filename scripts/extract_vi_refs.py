"""Extract UTF-8 page-by-page reference text from Vietnamese anatomy PDFs.

Outputs are placed in scripts/vi_refs/ (gitignored) so they are never committed.
"""

from pathlib import Path
import pymupdf

SOURCE_DIR = Path(r"C:\Users\LENOVO\Downloads\Tiêu hoá Tiết Niệu")
OUT_DIR = Path(__file__).resolve().parent / "vi_refs"

PDF_TARGETS = [
    ("7.1. HỆ TIÊU HOÁ_1.pdf", "7.1_he_tieu_hoa.txt"),
    ("7.2. HỆ TIẾT NIỆU - SINH DỤC.pdf", "7.2_he_tiet_nieu_sinh_duc.txt"),
    ("scribd.pdfdownloaders.com_he-tieu-hoa.pdf", "pnt_he_tieu_hoa.txt"),
]


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for src_name, out_name in PDF_TARGETS:
        src_path = SOURCE_DIR / src_name
        out_path = OUT_DIR / out_name
        if not src_path.exists():
            raise FileNotFoundError(f"Missing source PDF: {src_path}")

        doc = pymupdf.open(str(src_path))
        chunks: list[str] = []
        for idx, page in enumerate(doc, start=1):
            text = page.get_text("text").strip()
            chunks.append(f"===== PAGE {idx} =====\n{text}\n")
        doc.close()

        full_text = "\n".join(chunks)
        out_path.write_text(full_text, encoding="utf-8")
        print(f"Extracted {src_name} ({len(chunks)} pages, {len(full_text)} chars) -> {out_path}")


if __name__ == "__main__":
    main()
