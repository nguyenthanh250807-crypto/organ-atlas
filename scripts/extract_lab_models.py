import hashlib
import pathlib
import pymupdf

PDF_PATH = pathlib.Path(r"C:\Users\LENOVO\.gemini\antigravity\brain\168f2549-a72c-4a32-a2d2-fed6d6d1ca22\.user_uploaded\media_1798522580478_b6abe80f.pdf")
OUT_IMG_DIR = pathlib.Path(r"C:\Users\LENOVO\.gemini\antigravity\scratch\organ-atlas\public\sections\images")
GRID_DIR = pathlib.Path(r"C:\Users\LENOVO\.gemini\antigravity\brain\168f2549-a72c-4a32-a2d2-fed6d6d1ca22\scratch\lab_grids")
OUT_IMG_DIR.mkdir(parents=True, exist_ok=True)
GRID_DIR.mkdir(parents=True, exist_ok=True)

# 22 unique digestive-focused pages (dropping p5 pure respiratory larynx and p24 duplicate of p18)
# Format: (pdf_page_1idx, plate_id, crop_box_or_none (x0, y0, x1, y1))
PAGES = [
    (1,  "lab_m01_head_salivary",        (0.00, 0.04, 1.00, 0.90)),
    (2,  "lab_m02_sagittal_head_a",      (0.00, 0.04, 1.00, 0.90)),
    (3,  "lab_m03_sagittal_head_b",      (0.11, 0.24, 0.89, 0.69)),  # trim huge white letterbox + CamScanner
    (4,  "lab_m04_pelvis_female",        (0.00, 0.04, 1.00, 0.90)),
    (6,  "lab_m05_liver_anterior",       (0.00, 0.04, 1.00, 0.96)),
    (7,  "lab_m06_liver_posterior",      (0.00, 0.04, 1.00, 0.96)),
    (8,  "lab_m07_colon_lateral",        (0.00, 0.02, 1.00, 0.98)),
    (9,  "lab_m08_colon_posterior",      (0.00, 0.02, 1.00, 0.98)),
    (10, "lab_m09_small_large_ant",      (0.00, 0.02, 1.00, 0.98)),
    (11, "lab_m10_rectum_anal",          (0.00, 0.02, 1.00, 0.98)),
    (12, "lab_m11_duodenum_pancreas",    (0.00, 0.02, 1.00, 0.98)),
    (13, "lab_m12_stomach_pancreas_post",(0.00, 0.02, 1.00, 0.98)),
    (14, "lab_m13_stomach_lesser_curve", (0.00, 0.02, 1.00, 0.98)),
    (15, "lab_m14_liver_visceral",       (0.00, 0.02, 1.00, 0.98)),
    (16, "lab_m15_stomach_external",     (0.00, 0.02, 1.00, 0.98)),
    (17, "lab_m16_stomach_internal",     (0.00, 0.02, 1.00, 0.98)),
    (18, "lab_m17_altay_hepatobiliary",  (0.00, 0.02, 1.00, 0.98)),
    (19, "lab_m18_pelvis_male",          (0.00, 0.02, 1.00, 0.98)),
    (20, "lab_m19_tooth_3d",             (0.00, 0.02, 1.00, 0.98)),
    (21, "lab_m20_tooth_section",        (0.00, 0.02, 1.00, 0.98)),
    (22, "lab_m21_sagittal_head_c",      (0.00, 0.02, 1.00, 0.98)),
    (23, "lab_m22_cecum_ileum_vessels",  (0.00, 0.02, 1.00, 0.98)),
]

FONT_BOLD = r"C:\Windows\Fonts\segoeuib.ttf"

def make_grid_png(img_path: pathlib.Path, out_path: pathlib.Path, title: str):
    pix_src = pymupdf.Pixmap(str(img_path))
    w, h = pix_src.width, pix_src.height
    doc = pymupdf.open()
    page = doc.new_page(width=w, height=h)
    page.insert_image(pymupdf.Rect(0, 0, w, h), filename=str(img_path))
    # Draw 0.05 minor, 0.10 major grid lines
    for i in range(1, 20):
        t = i * 0.05
        is_maj = (i % 2 == 0)
        col = (1.0, 0.95, 0.0) if is_maj else (0.2, 0.9, 1.0)
        lw = 1.6 if is_maj else 0.7
        page.draw_line(pymupdf.Point(w * t, 0), pymupdf.Point(w * t, h), color=col, width=lw, stroke_opacity=0.65 if is_maj else 0.35)
        page.draw_line(pymupdf.Point(0, h * t), pymupdf.Point(w, h * t), color=col, width=lw, stroke_opacity=0.65 if is_maj else 0.35)
        if is_maj:
            lbl = f"{t:.1f}"
            page.draw_rect(pymupdf.Rect(w * t - 18, 2, w * t + 18, 22), fill=(0, 0, 0), color=None, fill_opacity=0.65)
            page.insert_text(pymupdf.Point(w * t - 14, 17), lbl, fontsize=14, fontname="b", fontfile=FONT_BOLD, color=(1, 0.95, 0.2))
            page.draw_rect(pymupdf.Rect(2, h * t - 10, 36, h * t + 10), fill=(0, 0, 0), color=None, fill_opacity=0.65)
            page.insert_text(pymupdf.Point(5, h * t + 5), lbl, fontsize=14, fontname="b", fontfile=FONT_BOLD, color=(1, 0.95, 0.2))
    page.draw_rect(pymupdf.Rect(40, h - 30, 420, h - 4), fill=(0, 0, 0), color=None, fill_opacity=0.72)
    page.insert_text(pymupdf.Point(48, h - 12), f"{title} ({w}x{h})", fontsize=15, fontname="b", fontfile=FONT_BOLD, color=(1, 1, 1))
    out_pix = page.get_pixmap(dpi=72)
    out_pix.save(str(out_path))

def main():
    doc = pymupdf.open(str(PDF_PATH))
    seen = {}
    total_bytes = 0
    for pnum, pid, crop in PAGES:
        page = doc[pnum - 1]
        im = page.get_images(full=True)[0]
        ex = doc.extract_image(im[0])
        h = hashlib.md5(ex["image"]).hexdigest()[:10]
        if h in seen:
            print(f"SKIP duplicate p{pnum} == p{seen[h]}")
            continue
        seen[h] = pnum

        pix = pymupdf.Pixmap(ex["image"])
        if pix.n > 3:
            pix = pymupdf.Pixmap(pymupdf.csRGB, pix)
        iw, ih = pix.width, pix.height
        x0, y0, x1, y1 = crop
        clip = pymupdf.IRect(int(iw * x0), int(ih * y0), int(iw * x1), int(ih * y1))
        cropped = pymupdf.Pixmap(pix.colorspace, clip, 0)
        cropped.copy(pix, clip)

        # Save JPEG optimized (quality=82, max edge ~1150px stays sharp yet light for GitHub Pages)
        out_jpg = OUT_IMG_DIR / f"{pid}.jpg"
        cropped.save(str(out_jpg), output="jpeg", jpg_quality=80)
        size = out_jpg.stat().st_size
        total_bytes += size
        print(f"  p{pnum:02d} -> {out_jpg.name:36s} {cropped.width:4d}x{cropped.height:<4d}  {size/1024:6.1f} KB")

        make_grid_png(out_jpg, GRID_DIR / f"{pid}.png", pid)

    print(f"\nTOTAL: {len(PAGES)} images | {total_bytes / (1024*1024):.2f} MB")

if __name__ == "__main__":
    main()
