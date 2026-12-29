import json
import pathlib
import re
import unicodedata
import pymupdf

REPO = pathlib.Path(r"C:\Users\LENOVO\.gemini\antigravity\scratch\organ-atlas")
IMG_DIR = REPO / "public" / "sections" / "images"
PLATES_DIR = REPO / "public" / "sections" / "plates"
INDEX_PATH = REPO / "public" / "sections" / "index.json"
PROOFS_DIR = pathlib.Path(r"C:\Users\LENOVO\.gemini\antigravity\brain\168f2549-a72c-4a32-a2d2-fed6d6d1ca22\scratch\lab_proofs")
PROOFS_DIR.mkdir(parents=True, exist_ok=True)
FONT_BOLD = r"C:\Windows\Fonts\segoeuib.ttf"

def norm(s: str) -> str:
    s = s.replace("đ", "d").replace("Đ", "D")
    s = "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\s]+", " ", s.lower())).strip()

# Helper to convert old x-coord from cropped (0.03..0.97) to full-width (0.00..1.00)
def shift_box_03(x, y, w, h):
    nx = max(0.0, min(1.0, x * 0.94 + 0.03))
    nw = max(0.01, min(1.0 - nx, w * 0.94))
    return {"x": round(nx, 4), "y": round(y, 4), "w": round(nw, 4), "h": round(h, 4)}

def box(x, y, w, h):
    x = max(0.0, min(0.99, x))
    y = max(0.0, min(0.99, y))
    w = max(0.01, min(1.0 - x, w))
    h = max(0.01, min(1.0 - y, h))
    return {"x": round(x, 4), "y": round(y, 4), "w": round(w, 4), "h": round(h, 4)}

def pin(x, y):
    return {"x": round(max(0.01, min(0.99, x)), 4), "y": round(max(0.01, min(0.99, y)), 4)}

# Load verified FMA map from public/data/alimentary.json + supplemental
FMA_BY_NORM = {}
for fn in ["alimentary.json", "arterial.json", "venous.json", "skeletal.json", "muscular.json"]:
    p = REPO / "public" / "data" / fn
    if not p.exists():
        continue
    data = json.loads(p.read_text(encoding="utf-8"))
    for it in data.get("items", []):
        id_ = it.get("id", "")
        if not id_.startswith("FMA"):
            continue
        for c in [it.get("nameVi", "")] + (it.get("aliases") or []):
            nc = norm(re.sub(r"\s*\([^)]*\)\s*", " ", c))
            if nc and nc not in FMA_BY_NORM:
                FMA_BY_NORM[nc] = id_

def find_fma(text, synonyms=None):
    cands = [text] + (synonyms or [])
    for c in cands:
        nc = norm(re.sub(r"\s*\([^)]*\)\s*", " ", c))
        if nc in FMA_BY_NORM:
            return FMA_BY_NORM[nc]
    return None

def L(pid, idx, text, b=None, p=None, core=False, sg="Tiêu hóa", syn=None, note=None, hint=None, fma=None):
    out = {
        "id": f"{pid}_l{idx}",
        "text": text,
        "box": b,
        "core": core,
        "sourceGroup": sg,
    }
    if p is not None:
        out["pin"] = p
    if syn:
        out["synonyms"] = syn
    if note:
        out["note"] = note
    if hint:
        out["hint"] = hint
    fid = fma or find_fma(text, syn)
    if fid:
        out["fmaId"] = fid
    return out

# Strictly digestive-focused catalog for all 22 unique lab model images
# (Dropped p5 pure respiratory larynx & p24 exact duplicate of p18)
def build_all():
    plates = []

    # 1. lab_m01_head_salivary (p1 — labeled, skip Cơ nhẫn giáp)
    pid = "lab_m01_head_salivary"
    plates.append({
        "plateId": pid,
        "title": "Mô hình lab 01 · Tuyến nước bọt mang tai, dưới hàm & cơ hầu",
        "sourcePage": 1,
        "fmaIds": ["FMA55093"],
        "system": "alimentary",
        "labels": [
            L(pid, 1, "Cơ cắn", box(0.328, 0.436, 0.145, 0.036), core=True, sg="Miệng – Tuyến nước bọt", syn=["M. masseter"]),
            L(pid, 2, "Tuyến mang tai", box(0.735, 0.448, 0.245, 0.038), core=True, sg="Miệng – Tuyến nước bọt", syn=["Tuyến nước bọt mang tai"], note="Trên mô hình in số 8."),
            L(pid, 3, "Tuyến dưới hàm", box(0.200, 0.525, 0.210, 0.034), core=True, sg="Miệng – Tuyến nước bọt", syn=["Tuyến nước bọt dưới hàm"], fma="FMA55093"),
            L(pid, 4, "Cơ nhị thân (bụng trước)", box(0.148, 0.556, 0.255, 0.026), core=False, sg="Miệng – Tuyến nước bọt", syn=["Bụng trước cơ hai thân", "Bụng trước cơ nhị thân"]),
            L(pid, 5, "Cơ khít hầu giữa", box(0.690, 0.576, 0.295, 0.036), core=True, sg="Hầu"),
            L(pid, 6, "Cơ khít hầu dưới", box(0.618, 0.742, 0.305, 0.034), core=False, sg="Hầu", note="Nhãn có sẵn trên mô hình (ngoài 5 PDF tiêu hóa)."),
        ],
    })

    # 2. lab_m02_sagittal_head_a (p2 — labeled, ONLY digestive/pharynx/esophagus labels)
    # Also includes missing 2D label: Cơ dọc thực quản!
    pid = "lab_m02_sagittal_head_a"
    plates.append({
        "plateId": pid,
        "title": "Mô hình lab 02 · Thiết đồ đứng dọc miệng – hầu – cơ dọc thực quản",
        "sourcePage": 2,
        "fmaIds": ["FMA7131", "FMA54640"],
        "system": "alimentary",
        "labels": [
            L(pid, 1, "Hạnh nhân hầu", box(0.190, 0.240, 0.190, 0.028), core=True, sg="Hầu", syn=["Hạnh nhân hầu (VA)", "VA"]),
            L(pid, 2, "Gờ vòi", box(0.285, 0.268, 0.110, 0.026), core=False, sg="Hầu"),
            L(pid, 3, "Lỗ vòi tai", box(0.295, 0.296, 0.115, 0.030), core=False, sg="Hầu", syn=["Lỗ hầu của vòi tai"]),
            L(pid, 4, "Khẩu cái mềm", box(0.430, 0.290, 0.105, 0.075), core=True, sg="Miệng"),
            L(pid, 5, "Thân lưỡi", box(0.562, 0.278, 0.155, 0.032), core=True, sg="Lưỡi", syn=["Lưỡi"]),
            L(pid, 6, "Cơ cằm lưỡi", box(0.540, 0.340, 0.180, 0.030), core=True, sg="Lưỡi"),
            L(pid, 7, "Hạnh nhân lưỡi", box(0.535, 0.376, 0.180, 0.030), core=True, sg="Lưỡi"),
            L(pid, 8, "Cơ cằm móng", box(0.540, 0.408, 0.180, 0.030), core=False, sg="Lưỡi", note="Nhãn có trên mô hình (ngoài 5 PDF tiêu hóa)."),
            L(pid, 9, "Hạnh nhân khẩu cái", box(0.165, 0.406, 0.250, 0.034), core=True, sg="Hầu", syn=["Amidan"]),
            L(pid, 10, "Cơ hàm móng", box(0.768, 0.438, 0.220, 0.034), core=True, sg="Miệng"),
            L(pid, 11, "Nắp thanh môn", box(0.290, 0.444, 0.175, 0.028), core=True, sg="Hầu", syn=["Sụn nắp thanh môn"]),
            L(pid, 12, "Hạ hầu", box(0.415, 0.470, 0.050, 0.076), core=True, sg="Hầu", syn=["Thanh hầu", "Phần thanh quản của hầu"]),
            L(pid, 13, "Cơ dọc thực quản", box(0.068, 0.774, 0.290, 0.036), core=True, sg="Thực quản", syn=["Lớp cơ dọc thực quản", "Lớp cơ thực quản"], note="Bổ sung từ ảnh gốc — chi tiết trước đây chưa có trên Atlas 2D (PDF 1 gọi là lớp cơ dọc ở nông của lớp cơ thực quản)."),
        ],
    })

    # 3. lab_m03_sagittal_head_b (p3 — cropped landscape, ONLY digestive/oral/pharynx labels)
    pid = "lab_m03_sagittal_head_b"
    plates.append({
        "plateId": pid,
        "title": "Mô hình lab 03 · Thiết đồ đứng dọc miệng – lưỡi – hầu (cận cảnh)",
        "sourcePage": 3,
        "fmaIds": ["FMA54640"],
        "system": "alimentary",
        "labels": [
            L(pid, 1, "Phần nền xương chẩm", box(0.220, 0.372, 0.175, 0.030), core=False, sg="Hầu"),
            L(pid, 2, "Hạnh nhân hầu", box(0.158, 0.436, 0.185, 0.038), core=True, sg="Hầu", syn=["VA"]),
            L(pid, 3, "Mảnh ngang xương khẩu cái", box(0.542, 0.464, 0.072, 0.026), core=False, sg="Miệng", syn=["Mảnh ngang"]),
            L(pid, 4, "Mỏm khẩu cái xương hàm trên", box(0.618, 0.456, 0.088, 0.026), core=False, sg="Miệng", syn=["Mỏm khẩu cái"]),
            L(pid, 5, "Lỗ vòi tai", box(0.430, 0.495, 0.032, 0.095), core=False, sg="Hầu", syn=["Lỗ hầu vòi tai"]),
            L(pid, 6, "Khẩu cái mềm", box(0.458, 0.502, 0.048, 0.105), core=True, sg="Miệng"),
            L(pid, 7, "Thân lưỡi", box(0.568, 0.514, 0.125, 0.040), core=True, sg="Lưỡi"),
            L(pid, 8, "Các cơ khít hầu", box(0.145, 0.558, 0.200, 0.036), core=True, sg="Hầu"),
            L(pid, 9, "Ngách hầu", box(0.402, 0.548, 0.028, 0.092), core=False, sg="Hầu", note="Nhãn có trên mô hình (ngoài 5 PDF tiêu hóa)."),
            L(pid, 10, "Lỗ tịt", box(0.545, 0.640, 0.075, 0.040), core=False, sg="Lưỡi", syn=["Lỗ tịt lưỡi"]),
            L(pid, 11, "Hạnh nhân lưỡi", box(0.118, 0.664, 0.230, 0.038), core=True, sg="Lưỡi"),
            L(pid, 12, "Hạnh nhân khẩu cái", box(0.125, 0.716, 0.240, 0.038), core=True, sg="Hầu"),
            L(pid, 13, "Xương hàm dưới", box(0.818, 0.712, 0.178, 0.034), core=False, sg="Miệng"),
            L(pid, 14, "Nắp thanh môn", box(0.125, 0.768, 0.230, 0.038), core=True, sg="Hầu", syn=["Sụn nắp thanh môn"]),
            L(pid, 15, "Cơ cằm lưỡi", box(0.768, 0.766, 0.125, 0.110), core=True, sg="Lưỡi"),
            L(pid, 16, "Cơ cằm móng", box(0.728, 0.806, 0.120, 0.118), core=False, sg="Lưỡi"),
            L(pid, 17, "Cơ hàm móng", box(0.692, 0.840, 0.115, 0.118), core=True, sg="Miệng"),
            L(pid, 18, "Xương móng", box(0.665, 0.882, 0.108, 0.110), core=False, sg="Lưỡi"),
        ],
    })

    # 4. lab_m04_pelvis_female (p4 — labeled, ONLY digestive: Trực tràng, Hậu môn, Cơ thắt ngoài hậu môn)
    pid = "lab_m04_pelvis_female"
    plates.append({
        "plateId": pid,
        "title": "Mô hình lab 04 · Thiết đồ đứng dọc chậu nữ (chỉ trực tràng & hậu môn)",
        "sourcePage": 4,
        "fmaIds": ["FMA14544"],
        "system": "alimentary",
        "labels": [
            L(pid, 1, "Trực tràng", box(0.002, 0.460, 0.130, 0.034), core=True, sg="Trực tràng – Hậu môn"),
            L(pid, 2, "Hậu môn", box(0.056, 0.678, 0.088, 0.095), core=True, sg="Trực tràng – Hậu môn", syn=["Ống hậu môn"]),
            L(pid, 3, "Cơ thắt ngoài hậu môn", box(0.115, 0.730, 0.098, 0.115), core=True, sg="Trực tràng – Hậu môn", note="Chú thích gốc trên mô hình (chỉ lấy chi tiết hệ tiêu hóa)."),
        ],
    })

    # 5. lab_m05_liver_anterior (p6 — unlabeled/faint nums 1,2 -> PIN)
    pid = "lab_m05_liver_anterior"
    plates.append({
        "plateId": pid,
        "title": "Mô hình lab 05 · Gan mặt hoành (mặt trước)",
        "sourcePage": 6,
        "fmaIds": ["FMA7197"],
        "system": "alimentary",
        "labels": [
            L(pid, 1, "Thùy gan phải", p=pin(0.41, 0.56), core=True, sg="Gan – Mật", syn=["Thùy phải gan"], note="Số 2 mờ in trên mặt trước mô hình."),
            L(pid, 2, "Thùy gan trái", p=pin(0.74, 0.56), core=True, sg="Gan – Mật", syn=["Thùy trái gan"], note="Số 1 mờ in trên mặt trước mô hình."),
            L(pid, 3, "Dây chằng liềm", p=pin(0.598, 0.55), core=True, sg="Gan – Mật"),
            L(pid, 4, "Tĩnh mạch chủ dưới", p=pin(0.545, 0.255), core=True, sg="Gan – Mật", syn=["IVC", "TM chủ dưới"]),
        ],
    })

    # 6. lab_m06_liver_posterior (p7 — bare region/posterior liver -> PIN)
    pid = "lab_m06_liver_posterior"
    plates.append({
        "plateId": pid,
        "title": "Mô hình lab 06 · Gan mặt sau (vùng trần & thùy đuôi)",
        "sourcePage": 7,
        "fmaIds": ["FMA7197"],
        "system": "alimentary",
        "labels": [
            L(pid, 1, "Vùng trần của gan", p=pin(0.40, 0.26), core=True, sg="Gan – Mật", syn=["Vùng trần"]),
            L(pid, 2, "Tĩnh mạch chủ dưới", p=pin(0.47, 0.445), core=True, sg="Gan – Mật", syn=["TM chủ dưới"]),
            L(pid, 3, "Dây chằng vành", p=pin(0.36, 0.355), core=False, sg="Gan – Mật", note="Viền trắng giới hạn vùng trần."),
            L(pid, 4, "Thùy đuôi", p=pin(0.62, 0.37), core=True, sg="Gan – Mật", syn=["Thùy đuôi gan"]),
            L(pid, 5, "Dây chằng tĩnh mạch", p=pin(0.65, 0.51), core=False, sg="Gan – Mật", syn=["Khe dây chằng tĩnh mạch"]),
            L(pid, 6, "Thùy gan trái", p=pin(0.80, 0.34), core=True, sg="Gan – Mật"),
            L(pid, 7, "Thùy gan phải", p=pin(0.24, 0.50), core=True, sg="Gan – Mật"),
        ],
    })

    # 7. lab_m07_colon_lateral (p8 — lateral ascending colon & small intestine -> PIN)
    pid = "lab_m07_colon_lateral"
    plates.append({
        "plateId": pid,
        "title": "Mô hình lab 07 · Kết tràng lên, dải cơ dọc & quai ruột non",
        "sourcePage": 8,
        "fmaIds": ["FMA14545"],
        "system": "alimentary",
        "labels": [
            L(pid, 1, "Kết tràng lên", p=pin(0.42, 0.34), core=True, sg="Ruột già", syn=["Đại tràng lên"]),
            L(pid, 2, "Dải cơ dọc", p=pin(0.565, 0.40), core=True, sg="Ruột già", syn=["3 dải cơ dọc", "Taenia coli"]),
            L(pid, 3, "Các quai ruột non", p=pin(0.33, 0.45), core=True, sg="Ruột non", syn=["Hỗng hồi tràng"]),
            L(pid, 4, "Manh tràng", p=pin(0.51, 0.68), core=True, sg="Ruột già"),
        ],
    })

    # 8. lab_m08_colon_posterior (p9 — KM7 posterior colon & mesocolon -> PIN)
    pid = "lab_m08_colon_posterior"
    plates.append({
        "plateId": pid,
        "title": "Mô hình lab 08 · Mặt sau khung kết tràng & mạc treo (KM7)",
        "sourcePage": 9,
        "fmaIds": ["FMA14545", "FMA14546", "FMA14547"],
        "system": "alimentary",
        "labels": [
            L(pid, 1, "Kết tràng xuống", p=pin(0.25, 0.38), core=True, sg="Ruột già", syn=["Đại tràng xuống"]),
            L(pid, 2, "Kết tràng ngang", p=pin(0.52, 0.145), core=True, sg="Ruột già", syn=["Đại tràng ngang"]),
            L(pid, 3, "Kết tràng lên", p=pin(0.79, 0.38), core=True, sg="Ruột già", syn=["Đại tràng lên"]),
            L(pid, 4, "Mạc treo kết tràng", p=pin(0.39, 0.42), core=True, sg="Phúc mạc – Mạc treo", syn=["Mạc treo"]),
            L(pid, 5, "Dải cơ dọc", p=pin(0.845, 0.42), core=False, sg="Ruột già", syn=["3 dải cơ dọc"]),
            L(pid, 6, "Bó mạch mạc treo tràng trên", p=pin(0.505, 0.455), core=False, sg="Mạch máu tiêu hóa", syn=["ĐM và TM mạc treo tràng trên"]),
            L(pid, 7, "Đoạn cuối kết tràng (cắt)", p=pin(0.49, 0.78), core=False, sg="Ruột già"),
        ],
    })

    # 9. lab_m09_small_large_ant (p10 — anterior small intestine + open cecum -> PIN)
    pid = "lab_m09_small_large_ant"
    plates.append({
        "plateId": pid,
        "title": "Mô hình lab 09 · Ruột non & cửa sổ mở manh tràng",
        "sourcePage": 10,
        "fmaIds": ["FMA7200", "FMA14541"],
        "system": "alimentary",
        "labels": [
            L(pid, 1, "Kết tràng ngang", p=pin(0.48, 0.085), core=True, sg="Ruột già", syn=["Đại tràng ngang"]),
            L(pid, 2, "Dải cơ dọc", p=pin(0.60, 0.058), core=False, sg="Ruột già", syn=["3 dải cơ dọc"]),
            L(pid, 3, "Hỗng tràng", p=pin(0.45, 0.33), core=True, sg="Ruột non"),
            L(pid, 4, "Hồi tràng", p=pin(0.56, 0.70), core=True, sg="Ruột non"),
            L(pid, 5, "Manh tràng", p=pin(0.28, 0.67), core=True, sg="Ruột già"),
            L(pid, 6, "Lỗ ruột thừa / Ruột thừa", p=pin(0.312, 0.805), core=True, sg="Ruột già", syn=["Ruột thừa"]),
            L(pid, 7, "Kết tràng xuống", p=pin(0.75, 0.82), core=True, sg="Ruột già", syn=["Đại tràng xuống"]),
        ],
    })

    # 10. lab_m10_rectum_anal (p11 — coronal rectum & anal canal — 2 MISSING 2D ITEMS!)
    pid = "lab_m10_rectum_anal"
    plates.append({
        "plateId": pid,
        "title": "Mô hình lab 10 · Thiết đồ trán trực tràng & ống hậu môn",
        "sourcePage": 11,
        "fmaIds": ["FMA14544"],
        "system": "alimentary",
        "labels": [
            L(pid, 1, "Trực tràng", p=pin(0.53, 0.16), core=True, sg="Trực tràng – Hậu môn"),
            L(pid, 2, "3 nếp ngang trực tràng (nếp Houston)", p=pin(0.425, 0.275), core=True, sg="Trực tràng – Hậu môn", syn=["Nếp ngang trực tràng", "Van Houston", "3 nếp ngang hình lưỡi liềm trong trực tràng"], note="Bổ sung từ ảnh mô hình thực hành — PDF 1 (tr. 11) mô tả '3 nếp ngang hình lưỡi liềm trong trực tràng (trên, giữa, dưới)'."),
            L(pid, 3, "Cơ nâng hậu môn", p=pin(0.26, 0.56), core=True, sg="Trực tràng – Hậu môn"),
            L(pid, 4, "Cột hậu môn (Morgagni)", p=pin(0.54, 0.42), core=True, sg="Trực tràng – Hậu môn", syn=["Cột hậu môn"]),
            L(pid, 5, "Đường lược", p=pin(0.50, 0.45), core=True, sg="Trực tràng – Hậu môn"),
            L(pid, 6, "Van hậu môn", p=pin(0.44, 0.475), core=False, sg="Trực tràng – Hậu môn"),
            L(pid, 7, "Xoang hậu môn", p=pin(0.59, 0.475), core=False, sg="Trực tràng – Hậu môn"),
            L(pid, 8, "Cơ thắt trong hậu môn", p=pin(0.355, 0.65), core=True, sg="Trực tràng – Hậu môn", syn=["Cơ thắt hậu môn trong"], note="Bổ sung từ ảnh mô hình thực hành — trước đây Atlas 2D chỉ mới có Rãnh gian cơ thắt."),
            L(pid, 9, "Cơ thắt ngoài hậu môn", p=pin(0.315, 0.72), core=True, sg="Trực tràng – Hậu môn"),
            L(pid, 10, "Đám rối tĩnh mạch hậu môn", p=pin(0.655, 0.665), core=True, sg="Trực tràng – Hậu môn", syn=["Đám rối tĩnh mạch niêm mạc hậu môn"]),
            L(pid, 11, "Ống hậu môn", p=pin(0.525, 0.66), core=True, sg="Trực tràng – Hậu môn"),
            L(pid, 12, "Búi trĩ (minh họa bệnh lý)", p=pin(0.468, 0.722), core=False, sg="Trực tràng – Hậu môn", note="Mô hình có minh họa tổn thương bệnh lý đi kèm (loét đỏ ở trên, búi trĩ tím, ổ áp xe vàng)."),
        ],
    })

    # 11. lab_m11_duodenum_pancreas (p12 — TTG1 numbered duodenum-pancreas & vessels -> PIN)
    pid = "lab_m11_duodenum_pancreas"
    plates.append({
        "plateId": pid,
        "title": "Mô hình lab 11 · Khối tá tụy & mạch máu lớn (TTG1)",
        "sourcePage": 12,
        "fmaIds": ["FMA7198", "FMA7206"],
        "system": "alimentary",
        "labels": [
            L(pid, 1, "Đầu tụy", p=pin(0.335, 0.42), core=True, sg="Tá tụy", note="Số 14 in trên mô hình."),
            L(pid, 2, "Thân tụy", p=pin(0.68, 0.305), core=True, sg="Tá tụy", note="Số 15 in trên mô hình."),
            L(pid, 3, "Đuôi tụy", p=pin(0.865, 0.19), core=True, sg="Tá tụy", note="Số 16 in trên mô hình."),
            L(pid, 4, "Ống tụy chính (Wirsung)", p=pin(0.54, 0.385), core=True, sg="Tá tụy", syn=["Ống tụy chính", "Ống Wirsung"]),
            L(pid, 5, "Mỏm móc tụy", p=pin(0.34, 0.505), core=False, sg="Tá tụy"),
            L(pid, 6, "Phần trên tá tràng (D1)", p=pin(0.24, 0.31), core=True, sg="Tá tụy", syn=["Tá tràng D1"]),
            L(pid, 7, "Phần xuống tá tràng (D2)", p=pin(0.20, 0.47), core=True, sg="Tá tụy", syn=["Tá tràng D2"]),
            L(pid, 8, "Ống mật chủ", p=pin(0.285, 0.22), core=True, sg="Gan – Mật"),
            L(pid, 9, "Cung ĐM tá tụy trước dưới (nhánh trước)", p=pin(0.33, 0.555), core=False, sg="Mạch máu tiêu hóa", syn=["ĐM tá tụy trước dưới", "ĐM tá tụy dưới"], note="Số 23 in trên mô hình TTG1 (cung mạch trước bờ dưới đầu tụy — đối chiếu bảng số TTG1 tại phòng lab nếu cần)."),
            L(pid, 10, "Nhánh ĐM tá tụy dưới (bờ dưới đầu tụy)", p=pin(0.46, 0.52), core=False, sg="Mạch máu tiêu hóa", syn=["ĐM tá tụy dưới", "Nhánh sau ĐM tá tụy dưới"], note="Số 24 in trên mô hình TTG1 (gần chỗ xuất phát từ SMA — đã sửa ghi chú tránh nhầm với ĐM tá tụy trước trên)."),
            L(pid, 11, "ĐM mạc treo tràng trên (SMA)", p=pin(0.435, 0.478), core=True, sg="Mạch máu tiêu hóa", syn=["ĐM mạc treo tràng trên"]),
            L(pid, 12, "TM mạc treo tràng trên (SMV)", p=pin(0.382, 0.470), core=True, sg="Mạch máu tiêu hóa", syn=["TM mạc treo tràng trên"]),
            L(pid, 13, "Động mạch chủ bụng", p=pin(0.43, 0.735), core=True, sg="Mạch máu tiêu hóa", note="Số 29 in trên mô hình."),
            L(pid, 14, "Tĩnh mạch chủ dưới", p=pin(0.315, 0.695), core=True, sg="Mạch máu tiêu hóa", note="Số 30 in trên mô hình."),
        ],
    })

    # 12. lab_m12_stomach_pancreas_post (p13 — posterior stomach + pancreas -> PIN)
    pid = "lab_m12_stomach_pancreas_post"
    plates.append({
        "plateId": pid,
        "title": "Mô hình lab 12 · Mặt sau dạ dày, tụy & tá tràng",
        "sourcePage": 13,
        "fmaIds": ["FMA7148"],
        "system": "alimentary",
        "labels": [
            L(pid, 1, "Đáy vị", p=pin(0.36, 0.16), core=True, sg="Dạ dày"),
            L(pid, 2, "Thực quản (đoạn bụng)", p=pin(0.65, 0.21), core=True, sg="Thực quản", syn=["Đoạn bụng thực quản"]),
            L(pid, 3, "Thân vị", p=pin(0.44, 0.34), core=True, sg="Dạ dày"),
            L(pid, 4, "Bờ cong vị nhỏ", p=pin(0.585, 0.41), core=True, sg="Dạ dày"),
            L(pid, 5, "Đuôi tụy", p=pin(0.145, 0.49), core=True, sg="Tá tụy"),
            L(pid, 6, "Thân tụy", p=pin(0.40, 0.625), core=True, sg="Tá tụy"),
            L(pid, 7, "Đầu tụy", p=pin(0.71, 0.70), core=True, sg="Tá tụy"),
            L(pid, 8, "Ống tụy chính (Wirsung)", p=pin(0.48, 0.665), core=True, sg="Tá tụy", syn=["Ống tụy chính"]),
            L(pid, 9, "Ống tụy phụ (Santorini)", p=pin(0.71, 0.675), core=False, sg="Tá tụy", syn=["Ống tụy phụ"]),
            L(pid, 10, "Ống mật chủ", p=pin(0.77, 0.775), core=True, sg="Gan – Mật"),
            L(pid, 11, "Tá tràng", p=pin(0.865, 0.68), core=True, sg="Tá tụy"),
        ],
    })

    # 13. lab_m13_stomach_lesser_curve (p14 — lesser curvature view -> PIN)
    pid = "lab_m13_stomach_lesser_curve"
    plates.append({
        "plateId": pid,
        "title": "Mô hình lab 13 · Lỗ tâm vị & bờ cong vị nhỏ dạ dày",
        "sourcePage": 14,
        "fmaIds": ["FMA7148"],
        "system": "alimentary",
        "labels": [
            L(pid, 1, "Lỗ tâm vị", p=pin(0.575, 0.145), core=True, sg="Dạ dày", syn=["Đoạn bụng thực quản"]),
            L(pid, 2, "Bờ cong vị nhỏ", p=pin(0.44, 0.51), core=True, sg="Dạ dày"),
            L(pid, 3, "Vòng mạch bờ cong vị nhỏ", p=pin(0.495, 0.45), core=False, sg="Mạch máu tiêu hóa", syn=["Vòng động mạch bờ cong vị nhỏ"]),
            L(pid, 4, "Môn vị / Tá tràng", p=pin(0.54, 0.76), core=True, sg="Dạ dày", syn=["Tá tràng"]),
            L(pid, 5, "Tụy (mặt sau)", p=pin(0.35, 0.55), core=False, sg="Tá tụy"),
        ],
    })

    # 14. lab_m14_liver_visceral (p15 — visceral surface of liver -> PIN)
    pid = "lab_m14_liver_visceral"
    plates.append({
        "plateId": pid,
        "title": "Mô hình lab 14 · Gan mặt tạng & cửa gan",
        "sourcePage": 15,
        "fmaIds": ["FMA7197", "FMA7202"],
        "system": "alimentary",
        "labels": [
            L(pid, 1, "Thùy gan trái", p=pin(0.24, 0.47), core=True, sg="Gan – Mật"),
            L(pid, 2, "Thùy gan phải", p=pin(0.80, 0.52), core=True, sg="Gan – Mật"),
            L(pid, 3, "Thùy đuôi", p=pin(0.44, 0.42), core=True, sg="Gan – Mật"),
            L(pid, 4, "Thùy vuông", p=pin(0.52, 0.72), core=True, sg="Gan – Mật"),
            L(pid, 5, "Dây chằng tròn", p=pin(0.46, 0.73), core=True, sg="Gan – Mật", syn=["Khe dây chằng tròn"]),
            L(pid, 6, "Dây chằng tĩnh mạch", p=pin(0.39, 0.44), core=False, sg="Gan – Mật"),
            L(pid, 7, "Tĩnh mạch chủ dưới", p=pin(0.52, 0.395), core=True, sg="Gan – Mật", syn=["TM chủ dưới"]),
            L(pid, 8, "Cửa gan (TM cửa / ĐM gan riêng / ống gan)", p=pin(0.515, 0.56), core=True, sg="Gan – Mật", syn=["Cửa gan", "Cuống gan"]),
            L(pid, 9, "Túi mật", p=pin(0.615, 0.76), core=True, sg="Gan – Mật"),
            L(pid, 10, "Ống túi mật", p=pin(0.58, 0.60), core=True, sg="Gan – Mật"),
        ],
    })

    # 15. lab_m15_stomach_external (p16 — external stomach muscle layers -> PIN)
    pid = "lab_m15_stomach_external"
    plates.append({
        "plateId": pid,
        "title": "Mô hình lab 15 · Dạ dày mặt ngoài (lớp cơ & mạch bờ cong)",
        "sourcePage": 16,
        "fmaIds": ["FMA7148"],
        "system": "alimentary",
        "labels": [
            L(pid, 1, "Thực quản (đoạn bụng)", p=pin(0.285, 0.29), core=True, sg="Thực quản"),
            L(pid, 2, "Đáy vị", p=pin(0.54, 0.25), core=True, sg="Dạ dày"),
            L(pid, 3, "Thân vị", p=pin(0.55, 0.55), core=True, sg="Dạ dày"),
            L(pid, 4, "Lớp cơ dọc", p=pin(0.60, 0.285), core=True, sg="Dạ dày"),
            L(pid, 5, "Lớp cơ vòng", p=pin(0.52, 0.385), core=True, sg="Dạ dày"),
            L(pid, 6, "Bờ cong vị nhỏ", p=pin(0.365, 0.53), core=True, sg="Dạ dày"),
            L(pid, 7, "Bờ cong vị lớn", p=pin(0.66, 0.66), core=True, sg="Dạ dày"),
            L(pid, 8, "Hang môn vị / Ống môn vị", p=pin(0.28, 0.77), core=True, sg="Dạ dày", syn=["Ống môn vị", "Hang môn vị"]),
            L(pid, 9, "Cơ thắt môn vị", p=pin(0.115, 0.76), core=True, sg="Dạ dày", syn=["Môn vị"]),
            L(pid, 10, "Tá tràng (D1)", p=pin(0.145, 0.875), core=True, sg="Tá tụy", syn=["Tá tràng"]),
        ],
    })

    # 16. lab_m16_stomach_internal (p17 — opened stomach mucosa -> PIN)
    pid = "lab_m16_stomach_internal"
    plates.append({
        "plateId": pid,
        "title": "Mô hình lab 16 · Dạ dày bổ đôi (niêm mạc & môn vị)",
        "sourcePage": 17,
        "fmaIds": ["FMA7148"],
        "system": "alimentary",
        "labels": [
            L(pid, 1, "Lỗ tâm vị", p=pin(0.295, 0.295), core=True, sg="Dạ dày"),
            L(pid, 2, "Đáy vị", p=pin(0.54, 0.22), core=True, sg="Dạ dày"),
            L(pid, 3, "Nếp niêm mạc dạ dày", p=pin(0.58, 0.42), core=True, sg="Dạ dày", syn=["Nếp gấp dọc niêm mạc dạ dày"]),
            L(pid, 4, "Bờ cong vị nhỏ", p=pin(0.45, 0.49), core=True, sg="Dạ dày"),
            L(pid, 5, "Bờ cong vị lớn", p=pin(0.76, 0.60), core=True, sg="Dạ dày"),
            L(pid, 6, "Hang môn vị", p=pin(0.42, 0.76), core=True, sg="Dạ dày"),
            L(pid, 7, "Cơ thắt môn vị / Lỗ môn vị", p=pin(0.20, 0.755), core=True, sg="Dạ dày", syn=["Lỗ môn vị", "Cơ thắt môn vị"]),
            L(pid, 8, "Tá tràng", p=pin(0.165, 0.88), core=True, sg="Tá tụy"),
        ],
    })

    # 17. lab_m17_altay_hepatobiliary (p18, deduped against p24 — ALTAY MCG13.1 -> PIN)
    pid = "lab_m17_altay_hepatobiliary"
    plates.append({
        "plateId": pid,
        "title": "Mô hình lab 17 · Thiết đồ gan – mật – tá tụy – dạ dày – lách (ALTAY MCG13.1)",
        "sourcePage": 18,
        "fmaIds": ["FMA7197", "FMA7202", "FMA7148"],
        "system": "alimentary",
        "labels": [
            L(pid, 1, "Gan", p=pin(0.24, 0.34), core=True, sg="Gan – Mật"),
            L(pid, 2, "Túi mật", p=pin(0.30, 0.62), core=True, sg="Gan – Mật"),
            L(pid, 3, "Ống túi mật", p=pin(0.305, 0.45), core=True, sg="Gan – Mật"),
            L(pid, 4, "Ống gan phải", p=pin(0.365, 0.37), core=True, sg="Gan – Mật"),
            L(pid, 5, "Ống gan trái", p=pin(0.425, 0.35), core=True, sg="Gan – Mật"),
            L(pid, 6, "Ống mật chủ", p=pin(0.48, 0.51), core=True, sg="Gan – Mật"),
            L(pid, 7, "Tĩnh mạch cửa", p=pin(0.435, 0.33), core=True, sg="Mạch máu tiêu hóa"),
            L(pid, 8, "Dạ dày (cắt ngang)", p=pin(0.62, 0.295), core=True, sg="Dạ dày"),
            L(pid, 9, "Lách", p=pin(0.755, 0.36), core=True, sg="Gan – Mật"),
            L(pid, 10, "Tá tràng D2", p=pin(0.385, 0.55), core=True, sg="Tá tụy", syn=["Phần xuống tá tràng"], note="Số 11 in gần phần xuống tá tràng (D2) trên mô hình ALTAY MCG13.1."),
            L(pid, 11, "Nhú tá lớn", p=pin(0.42, 0.61), core=True, sg="Tá tụy"),
            L(pid, 12, "Tá tràng D4", p=pin(0.695, 0.635), core=False, sg="Tá tụy", note="Số 14 in trên mô hình."),
            L(pid, 13, "Ống tụy chính (Wirsung)", p=pin(0.60, 0.50), core=True, sg="Tá tụy", syn=["Ống tụy chính"]),
            L(pid, 14, "Tụy (đầu / thân / đuôi)", p=pin(0.55, 0.56), core=True, sg="Tá tụy", syn=["Tụy"]),
            L(pid, 15, "ĐM mạc treo tràng trên (SMA)", p=pin(0.59, 0.72), core=True, sg="Mạch máu tiêu hóa"),
            L(pid, 16, "TM mạc treo tràng trên (SMV)", p=pin(0.555, 0.72), core=True, sg="Mạch máu tiêu hóa"),
        ],
    })

    # 18. lab_m18_pelvis_male (p19 — simplified/ambiguous paint scheme -> honest DRAFT pending lab key check!)
    pid = "lab_m18_pelvis_male"
    plates.append({
        "plateId": pid,
        "title": "Mô hình lab 18 · Thiết đồ đứng dọc chậu nam (chờ đối chiếu chìa khóa)",
        "sourcePage": 19,
        "fmaIds": ["FMA14544"],
        "system": "alimentary",
        "labels": [
            L(pid, 1, "Trực tràng", None, p=None, core=True, sg="Trực tràng – Hậu môn", note="Mô hình chậu nam sơn màu giản lược không có số — để dạng draft chờ bạn đối chiếu chìa khóa phòng thực hành trong Masking Studio."),
            L(pid, 2, "Ống hậu môn", None, p=None, core=True, sg="Trực tràng – Hậu môn", syn=["Hậu môn"], note="Để dạng draft tránh gắn pin sai vị trí."),
            L(pid, 3, "Cơ thắt ngoài hậu môn", None, p=None, core=False, sg="Trực tràng – Hậu môn", note="Để dạng draft tránh gắn pin sai vị trí."),
        ],
    })

    # 19. lab_m19_tooth_3d (p20 — molar 3D front open -> PIN)
    pid = "lab_m19_tooth_3d"
    plates.append({
        "plateId": pid,
        "title": "Mô hình lab 19 · Răng cối mở mặt trước",
        "sourcePage": 20,
        "fmaIds": [],
        "system": "alimentary",
        "labels": [
            L(pid, 1, "Men răng", p=pin(0.64, 0.08), core=True, sg="Răng"),
            L(pid, 2, "Ngà răng", p=pin(0.64, 0.17), core=True, sg="Răng"),
            L(pid, 3, "Buồng tủy (Tủy răng)", p=pin(0.50, 0.30), core=True, sg="Răng", syn=["Tủy răng", "Buồng tủy"]),
            L(pid, 4, "Thân răng", p=pin(0.24, 0.25), core=True, sg="Răng"),
            L(pid, 5, "Cổ răng", p=pin(0.26, 0.46), core=True, sg="Răng"),
            L(pid, 6, "Chân răng", p=pin(0.41, 0.67), core=True, sg="Răng"),
        ],
    })

    # 20. lab_m20_tooth_section (p21 — molar vertical section, printed 4,5,6,7 -> PIN)
    pid = "lab_m20_tooth_section"
    plates.append({
        "plateId": pid,
        "title": "Mô hình lab 20 · Răng cối cắt dọc (có số 4–7)",
        "sourcePage": 21,
        "fmaIds": [],
        "system": "alimentary",
        "labels": [
            L(pid, 1, "Men răng", p=pin(0.275, 0.125), core=True, sg="Răng", note="Số 4 in trên mô hình."),
            L(pid, 2, "Xương răng", p=pin(0.275, 0.425), core=True, sg="Răng", note="Số 5 in trên mô hình."),
            L(pid, 3, "Ngà răng", p=pin(0.29, 0.215), core=True, sg="Răng", note="Số 6 in trên mô hình."),
            L(pid, 4, "Tủy răng / Buồng tủy", p=pin(0.515, 0.315), core=True, sg="Răng", syn=["Buồng tủy", "Tủy răng"], note="Số 7 in trên mô hình."),
            L(pid, 5, "Ống chân răng", p=pin(0.325, 0.65), core=True, sg="Răng"),
            L(pid, 6, "Lỗ đỉnh chân răng", p=pin(0.33, 0.885), core=False, sg="Răng"),
        ],
    })

    # 21. lab_m21_sagittal_head_c (p22 — labeled model 2, ONLY digestive/oral/pharynx)
    pid = "lab_m21_sagittal_head_c"
    plates.append({
        "plateId": pid,
        "title": "Mô hình lab 21 · Thiết đồ đứng dọc miệng – lưỡi – hầu (mô hình 2)",
        "sourcePage": 22,
        "fmaIds": ["FMA54640"],
        "system": "alimentary",
        "labels": [
            L(pid, 1, "Lỗ hầu vòi tai", box(0.525, 0.376, 0.056, 0.032), core=False, sg="Hầu", syn=["Lỗ vòi tai"]),
            L(pid, 2, "Khẩu cái mềm", box(0.520, 0.448, 0.050, 0.048), core=True, sg="Miệng"),
            L(pid, 3, "Cơ cằm lưỡi", box(0.258, 0.484, 0.162, 0.060), core=True, sg="Lưỡi"),
            L(pid, 4, "Hạnh nhân khẩu cái", box(0.505, 0.502, 0.048, 0.042), core=True, sg="Hầu", note="Chữ xanh nhỏ chồng nền sáng trên ảnh gốc."),
            L(pid, 5, "Hạnh nhân lưỡi", box(0.476, 0.568, 0.048, 0.046), core=True, sg="Lưỡi"),
            L(pid, 6, "Cơ cằm móng", box(0.228, 0.592, 0.200, 0.036), core=False, sg="Lưỡi"),
            L(pid, 7, "Cơ hàm móng", box(0.186, 0.634, 0.198, 0.036), core=True, sg="Miệng"),
            L(pid, 8, "Cơ khít hầu", box(0.618, 0.592, 0.046, 0.052), core=True, sg="Hầu"),
            L(pid, 9, "Nắp thanh môn", box(0.504, 0.636, 0.080, 0.056), core=True, sg="Hầu", syn=["Sụn nắp thanh môn"]),
        ],
    })

    # 22. lab_m22_cecum_ileum_vessels (p23 — MT2 cecum, ascending colon, appendix/taenia -> PIN)
    pid = "lab_m22_cecum_ileum_vessels"
    plates.append({
        "plateId": pid,
        "title": "Mô hình lab 22 · Manh tràng, kết tràng lên & ĐM hồi kết tràng (MT2)",
        "sourcePage": 23,
        "fmaIds": ["FMA14541", "FMA14545"],
        "system": "alimentary",
        "labels": [
            L(pid, 1, "Kết tràng lên", p=pin(0.32, 0.25), core=True, sg="Ruột già", syn=["Đại tràng lên"]),
            L(pid, 2, "Manh tràng", p=pin(0.32, 0.72), core=True, sg="Ruột già"),
            L(pid, 3, "Dải cơ dọc", p=pin(0.33, 0.42), core=True, sg="Ruột già", syn=["3 dải cơ dọc"]),
            L(pid, 4, "Túi thừa mạc nối", p=pin(0.285, 0.38), core=False, sg="Ruột già", syn=["Bờm mỡ ruột thừa"]),
            L(pid, 5, "Đoạn cuối hồi tràng", p=pin(0.62, 0.68), core=True, sg="Ruột non", syn=["Hồi tràng"]),
            L(pid, 6, "Động mạch hồi kết tràng", p=pin(0.555, 0.43), core=True, sg="Mạch máu tiêu hóa", syn=["ĐM hồi kết tràng", "ĐM hồi đại tràng"]),
            L(pid, 7, "Cung mạch kết tràng phải", p=pin(0.67, 0.39), core=False, sg="Mạch máu tiêu hóa"),
        ],
    })

    return plates

def render_proof_sheet(batch, out_path):
    TW, TH = 390, 410
    COLS = 3
    ROWS = (len(batch) + COLS - 1) // COLS
    doc = pymupdf.open()
    page = doc.new_page(width=COLS * TW + 20, height=ROWS * TH + 20)
    page.draw_rect(pymupdf.Rect(0, 0, page.rect.width, page.rect.height), fill=(0.05, 0.07, 0.11))
    for i, plate in enumerate(batch):
        r, c = divmod(i, COLS)
        x0, y0 = 10 + c * TW, 10 + r * TH
        img_path = IMG_DIR / f"{plate['plateId']}.jpg"
        pix = pymupdf.Pixmap(str(img_path))
        iw, ih = pix.width, pix.height
        scale = min((TW - 12) / iw, (TH - 38) / ih)
        nw, nh = iw * scale, ih * scale
        ix0 = x0 + (TW - nw) / 2
        iy0 = y0 + 26 + ((TH - 32) - nh) / 2
        page.draw_rect(pymupdf.Rect(x0 + 3, y0 + 3, x0 + TW - 3, y0 + TH - 3), fill=(0.08, 0.11, 0.17), color=(0.25, 0.33, 0.45))
        page.insert_text(pymupdf.Point(x0 + 10, y0 + 19), plate["plateId"], fontsize=11, fontname="b", fontfile=FONT_BOLD, color=(0.5, 0.82, 1.0))
        page.insert_image(pymupdf.Rect(ix0, iy0, ix0 + nw, iy0 + nh), filename=str(img_path))
        for idx, l in enumerate(plate["labels"], 1):
            if l.get("box"):
                b = l["box"]
                rect = pymupdf.Rect(ix0 + b["x"] * nw, iy0 + b["y"] * nh, ix0 + (b["x"] + b["w"]) * nw, iy0 + (b["y"] + b["h"]) * nh)
                page.draw_rect(rect, fill=(0.86, 0.92, 1.0), color=(0.01, 0.52, 0.78), width=1.4, fill_opacity=0.82)
                page.insert_text(pymupdf.Point(rect.x0 + 2, rect.y0 + 10), str(idx), fontsize=8.5, fontname="b", fontfile=FONT_BOLD, color=(0.05, 0.15, 0.3))
            if l.get("pin"):
                pt = l["pin"]
                px, py = ix0 + pt["x"] * nw, iy0 + pt["y"] * nh
                page.draw_circle(pymupdf.Point(px, py), 8.5, fill=(0.94, 0.27, 0.27), color=(1, 1, 1), width=1.2)
                page.insert_text(pymupdf.Point(px - (4.5 if idx >= 10 else 2.5), py + 3), str(idx), fontsize=7.5, fontname="b", fontfile=FONT_BOLD, color=(1, 1, 1))
    page.get_pixmap(dpi=100).save(str(out_path))

def main():
    plates = build_all()
    index_data = json.loads(INDEX_PATH.read_text(encoding="utf-8"))
    existing = {p["plateId"]: i for i, p in enumerate(index_data["plates"])}

    for raw in plates:
        pid = raw["plateId"]
        img_path = IMG_DIR / f"{pid}.jpg"
        pix = pymupdf.Pixmap(str(img_path))
        full = {
            "plateId": pid,
            "title": raw["title"],
            "image": f"sections/images/{pid}.jpg",
            "width": pix.width,
            "height": pix.height,
            "fmaIds": raw["fmaIds"] if raw["fmaIds"] else ["FMA7152"],
            "system": raw["system"],
            "category": "anatomy",
            "atlasGroup": "lab_models",
            "localOnly": False,
            "license": "user-provided",
            "attribution": "Ảnh chụp mô hình giải phẫu thực hành do người dùng cung cấp",
            "sourceFile": "Mô hình thực hành tiêu hóa (PDF 24 tr.)",
            "sourcePage": raw["sourcePage"],
            "labels": raw["labels"],
        }
        (PLATES_DIR / f"{pid}.json").write_text(json.dumps(full, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

        summary = {
            "plateId": pid,
            "title": full["title"],
            "fmaIds": full["fmaIds"],
            "system": full["system"],
            "category": "anatomy",
            "atlasGroup": "lab_models",
            "sourceFile": full["sourceFile"],
            "labelCount": len(full["labels"]),
            "boxedCount": sum(1 for l in full["labels"] if l.get("box")),
            "pinnedCount": sum(1 for l in full["labels"] if l.get("pin")),
            "localOnly": False,
            "license": "user-provided",
        }
        if pid in existing:
            index_data["plates"][existing[pid]] = summary
        else:
            existing[pid] = len(index_data["plates"])
            index_data["plates"].append(summary)

    INDEX_PATH.write_text(json.dumps(index_data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Render 3 proof sheets to visually inspect all 22 plates
    render_proof_sheet(plates[:6], PROOFS_DIR / "proof_sheet_1.png")
    render_proof_sheet(plates[6:15], PROOFS_DIR / "proof_sheet_2.png")
    render_proof_sheet(plates[15:], PROOFS_DIR / "proof_sheet_3.png")

    tot_lbl = sum(len(p["labels"]) for p in plates)
    tot_box = sum(sum(1 for l in p["labels"] if l.get("box")) for p in plates)
    tot_pin = sum(sum(1 for l in p["labels"] if l.get("pin")) for p in plates)
    print(f"WROTE {len(plates)} lab_models plates | labels={tot_lbl} | boxed={tot_box} | pinned={tot_pin}")

if __name__ == "__main__":
    main()
