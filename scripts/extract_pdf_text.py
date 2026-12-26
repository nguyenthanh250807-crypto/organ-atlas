"""Extract verbatim per-page text from all 18 uploaded Module Tiêu Hóa PDFs.

Writes gitignored JSON dumps to scripts/module_sources/tieu-hoa/text_dump/<lessonId>.json
plus index.json for deterministic grounding and sourceQuote verification.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pymupdf

PROJECT_DIR = Path(__file__).resolve().parent.parent
UPLOAD_DIR = Path(
    r"C:\Users\LENOVO\.gemini\antigravity\brain\168f2549-a72c-4a32-a2d2-fed6d6d1ca22\.user_uploaded"
)
OUT_DIR = PROJECT_DIR / "scripts" / "module_sources" / "tieu-hoa" / "text_dump"

PDF_MAP: list[dict[str, str]] = [
    {
        "folderId": "giai-phau-mo-phoi",
        "lessonId": "gp_b1_ong_th",
        "diskName": "media_1798227431717_01d0f52a.pdf",
        "sourceFile": "GIẢI_PHẪU_MIỆNG_-_HẦU_-_THỰC_QUẢN1.2.pdf",
    },
    {
        "folderId": "giai-phau-mo-phoi",
        "lessonId": "gp_b2_tuyen_th",
        "diskName": "media_1798227442423_9fe44306.pdf",
        "sourceFile": "ĐẠI_CƯƠNG_GIẢI_PHẪU_CÁC_TUYẾN_TIÊU_HÓA5.1.pdf",
    },
    {
        "folderId": "giai-phau-mo-phoi",
        "lessonId": "gp_b3_mach_mau",
        "diskName": "media_1798227442425_cd4cae49.pdf",
        "sourceFile": "MẠCH_MÁU_CỦA_ỐNG_TIÊU_HÓA_VÀ_TUYẾN_TIÊU_HÓA5.2.pdf",
    },
    {
        "folderId": "giai-phau-mo-phoi",
        "lessonId": "mh_b1_ong_th",
        "diskName": "media_1798227431720_bf387506.pdf",
        "sourceFile": "CẤU_TRÚC_VI_THỂ_CỦA_ỐNG_TIÊU_HÓA2.1.pdf",
    },
    {
        "folderId": "giai-phau-mo-phoi",
        "lessonId": "mh_b2_tuyen_th",
        "diskName": "media_1798227442422_4d7ff34a.pdf",
        "sourceFile": "CẤU_TRÚC_VI_THỂ_CỦA_TUYẾN_TIÊU_HÓA6.1.pdf",
    },
    {
        "folderId": "giai-phau-mo-phoi",
        "lessonId": "pt_b1_tieu_hoa",
        "diskName": "media_1798227431720_53785279.pdf",
        "sourceFile": "PHÔI_THAI_HỌC_HỆ_TIÊU_HÓA_1.1.pdf",
    },
    {
        "folderId": "sinh-ly",
        "lessonId": "sl_b1_co_hoc_hap_thu",
        "diskName": "media_1798227431717_d3b74e4a.pdf",
        "sourceFile": "HOẠT_ĐỘNG_CƠ_HỌC,_HOẠT_ĐỘNG_HẤP_THU_CỦA_HỆ_TIÊU_HÓA3.1.pdf",
    },
    {
        "folderId": "sinh-ly",
        "lessonId": "sl_b2_bai_tiet",
        "diskName": "media_1798227442423_be4b146d.pdf",
        "sourceFile": "HOẠT_ĐỘNG_BÀI_TIẾT_VÀ_ĐIỀU_HÒA_BÀI_TIẾT_CỦA_HỆ_TIÊU_HÓA7.1.pdf",
    },
    {
        "folderId": "hoa-sinh",
        "lessonId": "hs_b1_tuy_ngoai_tiet",
        "diskName": "media_1798227442422_465d803f.pdf",
        "sourceFile": "Hóa_sinh_tụy9.1.pdf",
    },
    {
        "folderId": "hoa-sinh",
        "lessonId": "hs_b2_gan_mat",
        "diskName": "media_1798227442422_b1985438.pdf",
        "sourceFile": "HÓA_SINH_GAN8.pdf",
    },
    {
        "folderId": "sinh-ly-benh",
        "lessonId": "slb_b1_co_hoc_hap_thu",
        "diskName": "media_1798227431717_a67e59ef.pdf",
        "sourceFile": "RỐI_LOẠN_HOẠT_ĐỘNG_CƠ_HỌC_VÀ_HẤP_THU_CỦA_HỆ_TIÊU_HÓA3.2.pdf",
    },
    {
        "folderId": "sinh-ly-benh",
        "lessonId": "slb_b2_bai_tiet",
        "diskName": "media_1798227442422_5fc00711.pdf",
        "sourceFile": "RỐI_LOẠN_HOẠT_ĐỘNG_BÀI_TIẾT_CỦA_HỆ_TIÊU_HÓA7.2.pdf",
    },
    {
        "folderId": "giai-phau-benh",
        "lessonId": "gpb_b1_ong_th",
        "diskName": "media_1798227431719_47c66b92.pdf",
        "sourceFile": "Handout_GPB_một_số_bệnh_lý_ống_tiêu_hóa2.2_(02.2025).pdf",
    },
    {
        "folderId": "giai-phau-benh",
        "lessonId": "gpb_b2_benh_hoc_gan",
        "diskName": "media_1798227442423_d7ec0e27.pdf",
        "sourceFile": "TỔN_THƯƠNG_ĐẠI_THỂ_VÀ_VI_THỂ_CỦA_TUYẾN_TIÊU_HÓA_gan_6.2.pdf",
    },
    {
        "folderId": "duoc-ly",
        "lessonId": "dl_b1_thuoc_loet",
        "diskName": "media_1798227431717_2eb30f4d.pdf",
        "sourceFile": "Handout_-_thuốc_dạ_dày_tá_tràng4.1.pdf",
    },
    {
        "folderId": "duoc-ly",
        "lessonId": "dl_b2_van_dong_bai_tiet",
        "diskName": "media_1798227570230_9f99de68.pdf",
        "sourceFile": "Handout-THUỐC_ĐIỀU_CHỈNH_CHỨC_NĂNG_VẬN_ĐỘNG_BÀI_TIẾT_ĐƯỜNG_TIÊU_HÓA10.2.pdf",
    },
    {
        "folderId": "chan-doan-hinh-anh",
        "lessonId": "cdha_b1_sieu_am",
        "diskName": "media_1798227570230_9421058d.pdf",
        "sourceFile": "CÁC_PHƯƠNG_PHÁP_CHẨN_ĐOÁN_HÌNH_ẢNH_HỆ_TIÊU_HÓA_KHÁC9.2.pdf",
    },
    {
        "folderId": "chan-doan-hinh-anh",
        "lessonId": "cdha_b2_xquang",
        "diskName": "media_1798227570230_54bedd01.pdf",
        "sourceFile": "X_-_QUANG_THƯỜNG_QUY_HỆ_TIÊU_HOÁ9.2.pdf",
    },
]


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    summary: list[dict[str, object]] = []
    ok = True

    for entry in PDF_MAP:
        pdf_path = UPLOAD_DIR / entry["diskName"]
        if not pdf_path.exists():
            print(f"ERROR: Missing PDF {pdf_path}")
            ok = False
            continue

        doc = pymupdf.open(pdf_path)
        pages = []
        non_empty = 0
        total_chars = 0
        for i, page in enumerate(doc, start=1):
            text = page.get_text("text")
            cleaned = text.replace("\x00", "").strip()
            if len(cleaned) >= 20:
                non_empty += 1
            total_chars += len(cleaned)
            pages.append({"page": i, "text": cleaned})
        doc.close()

        payload = {
            "lessonId": entry["lessonId"],
            "folderId": entry["folderId"],
            "sourceFile": entry["sourceFile"],
            "diskName": entry["diskName"],
            "pageCount": len(pages),
            "pages": pages,
        }
        out_path = OUT_DIR / f"{entry['lessonId']}.json"
        out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

        summary.append(
            {
                "lessonId": entry["lessonId"],
                "folderId": entry["folderId"],
                "sourceFile": entry["sourceFile"],
                "pageCount": len(pages),
                "nonEmptyPages": non_empty,
                "totalChars": total_chars,
            }
        )
        print(
            f"{entry['lessonId']:<24} | {len(pages):2d}p | nonEmpty={non_empty:2d} | chars={total_chars:6d}"
        )

    (OUT_DIR / "index.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    if not ok:
        return 1
    print(f"EXTRACTED {len(summary)} PDFs -> {OUT_DIR}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
