# 3D Human Organ Atlas (BodyParts3D + TA2)

Ứng dụng web học giải phẫu 3D đa hệ cơ quan người theo phương pháp Active Recall (`Study → Practice → Test → Practise the misses`), chạy trực tiếp trên trình duyệt từ dữ liệu **BodyParts3D** (`1,053` mesh `.obj` + 2 file GLB tham chiếu) và danh pháp **TA2 (Terminologia Anatomica 2)**.

## Tính năng chính

* **9 hệ cơ quan 3D thật (lazy-load theo hệ):**
  * **Ưu tiên Việt hóa kiểm chứng:** **Hệ tiêu hóa** (`147` concepts, `152` mesh `.obj`) và **Hệ tiết niệu** (`14` concepts, `19` mesh `.obj`) — tên tiếng Việt và mô tả ngắn đối chiếu trực tiếp từ giáo trình/PDF học tập của người dùng.
  * **Lớp cơ – mạc bổ sung:** **Cơ – Mạc & Thành bụng** (`muscles_fascia`: cơ hoành, cơ thắt lưng lớn P/T, cơ chậu P/T, cơ thắt ngoài hậu môn, hệ mạc sâu) — có thể chồng trực tiếp lên tiêu hóa / tiết niệu.
  * **Các hệ sẵn sàng mở rộng:** Xương (sọ, cột sống, xương sườn, ức, đòn, bả vai, chậu, **đùi & cánh tay**), Hô hấp, Tim mạch, Thần kinh, Nội tiết, Sinh dục — kèm tên chuẩn **English + Latin (`TA2`)**.
* **Khung xương mờ tham chiếu tốc độ cao (không da):** `context_skeleton.glb` (`13.11 MB`, 1 HTTP request) mặc định bật sẵn ở mức **Mờ**; tùy chọn `abdominal_wall.glb` (`4.02 MB`, cơ chéo bụng ngoài) lazy-load khi bật.
* **Khung `MCQ 2` & `NAME IT` kéo thả / đổi kích thước không che 3D:** Hỗ trợ 3 chế độ **`Cạnh`** (kéo đổi độ rộng), **`Dưới`** (kéo đổi chiều cao), **`Tự do`** (kéo thả & kéo góc đổi cỡ), cùng nút **`Thu gọn`** giữ nguyên trạng thái câu hỏi đang làm.
* **Chồng nhiều hệ cùng lúc** trên chung hệ tọa độ gốc BodyParts3D (không lệch vị trí giải phẫu).
* **Luồng học chủ động:**
  * `Study`: bấm vào mô hình 3D để xem tên Việt / Anh / Latin (`TA2`), mã `FMA`, gợi ý, mô tả kèm nguồn, `← / →` chuyển mục, phát âm **Voice** (`vi-VN` / `en-US`), và hàng nút **Luyện nhanh bộ phận này** (`Điền tên` / `MCQ 2 · Tên` / `Chức năng`).
  * `Name It (Ô chữ kiểu FA Quiz)`: hiển thị ô gạch chân `_` đúng số chữ cái chia theo từ kèm gợi ý chữ cái đầu mỗi từ; hỗ trợ gõ tiếng Việt IME (Telex/VNI) hoặc không dấu; tô xanh lá khi đúng và tự động chuyển câu (`Enter` bỏ qua, `Ctrl+A` gõ lại).
  * `MCQ 2` nội tại (**Hỏi Tên** & **Hỏi Chức năng**): đúng luồng 3 bước (chọn `A/B/C/D` → khóa nút tô xanh/đỏ & mở ô dự đoán giải thích → xem đối chiếu giải thích chuẩn lấy nguyên từ nguồn PDF đã kiểm chứng). Có thể **chuyển tự do giữa `Điền tên (Ô chữ)` ↔ `MCQ 2 · Tên` ↔ `MCQ 2 · Chức năng`** ngay trên thanh câu hỏi mà không mất tiến độ.
  * Tự động làm mờ cơ quan & xương xung quanh khi đang kiểm tra để nhìn rõ mục tiêu tô đỏ (chống lộ tên trên hover tooltip và khóa `Find`).
  * Màn hình tổng kết có **`Practise the misses`** (ôn lại đúng các mục sai/bỏ qua).
* **Công cụ 3D:** `Look from` (`Trước / Sau / Trái / Phải`), `X-ray`, `Peel inside` (ẩn lớp nông), `Bones` (khung xương mờ), zoom theo vùng bằng phím tắt **`0–9`**, **`R`** đặt lại góc nhìn.
* **Đa thiết bị & Responsive:** Giao diện mobile dạng drawer trái/phải, lưu tiến độ bằng `localStorage` kèm nút **Xuất / Nhập file `.json`** để mang điểm/kỷ lục giữa laptop, điện thoại và iPad.

## Chạy cục bộ trên máy

```bash
npm install
npm run dev      # mở dev server
npm run test     # chạy unit tests (Vitest)
npm run build    # build production ra dist/
```

*(Trên Windows PowerShell nếu `npm.ps1` bị chặn ExecutionPolicy, dùng `npm.cmd` thay cho `npm`.)*

Kiểm tra lại toàn vẹn dữ liệu 3D, GLB tham chiếu & JSON:

```bash
python scripts/build_index.py --verify
python scripts/build_context_glbs.py --verify
npm run sections:validate
```

## Mặt cắt 2D (Image Occlusion) & Deep-Dive GLB

* Chọn bất kỳ cơ quan nào trên 3D → chuyển sang tab **`Mặt cắt`** trong thẻ thông tin:
  * **Học (`Study`):** xem ảnh mặt cắt, bật/tắt lớp ô che và đọc chú thích kèm nguồn.
  * **Che nhãn (`Occlusion`):** chế độ *Hide All, Test One* & *Click-to-Reveal*, phím tắt `Space` (lật), `1` (Nhớ), `2` (Ôn lại), lưu tiến độ vào `localStorage`.
  * **Editor:** kéo chuột/chạm vẽ hoặc gắn ô che cho các nhãn `box: null`, sửa text/ghi chú/FMA, **Export JSON**, và hỗ trợ **Nạp ảnh / JSON cục bộ** (hoặc đặt riêng trong `public/sections/local/`, đã `.gitignore`).
* Đặc tả kỹ thuật: [docs/HYBRID_SECTION_SPEC.md](docs/HYBRID_SECTION_SPEC.md).
* Quy trình phối hợp Antigravity ↔ Gemini Web: [GEMINI_WORKFLOW.md](GEMINI_WORKFLOW.md).
```

## Đưa lên GitHub & Deploy HTTPS miễn phí

### 1. Đẩy code lên repo GitHub mới
1. Tạo repo trống trên https://github.com/new (tên gợi ý: `organ-atlas`, **không** tích *Add a README* hay *.gitignore*).
2. Chọn **Public** nếu dùng GitHub Pages miễn phí, hoặc **Private** nếu dùng Cloudflare Pages.
3. Chạy tại thư mục dự án:

```bash
git remote add origin https://github.com/<ten-tai-khoan>/organ-atlas.git
git push -u origin main
```

*(Repo đã cấu hình `.gitignore` để loại trừ `node_modules/`, `dist/`, `*.pdf`, `*.zip`, `*.7z`, `*.blend` và `scripts/vi_refs/`.)*

### 2. Deploy cách A — GitHub Pages (tự động build)
* Workflow `.github/workflows/deploy.yml` và `public/.nojekyll` đã có sẵn.
* Trên GitHub vào **Settings → Pages → Build and deployment → Source** → chọn **`GitHub Actions`**.
* Chờ 1–2 phút, mở link: `https://<ten-tai-khoan>.github.io/organ-atlas/`.

### 3. Deploy cách B — Cloudflare Pages (khuyên dùng cho repo Private & băng thông không giới hạn)
* Đăng nhập https://dash.cloudflare.com → **Workers & Pages → Create → Pages → Connect to Git** → chọn repo `organ-atlas`.
* Thiết lập:
  * **Framework preset:** `Vite`
  * **Build command:** `npm run build`
  * **Build output directory:** `dist`
  * **Environment variable:** `VITE_BASE` = `/` *(hoặc để trống)*
* Bấm **Save and Deploy** để nhận link HTTPS `https://organ-atlas.pages.dev`.

## Nguồn dữ liệu & Giấy phép

* **3D model:** `BodyParts3D, © The Database Center for Life Science` (giấy phép **CC BY 4.0**).
* **Danh pháp Latin:** `TA2 / Z-Anatomy` (giấy phép **CC BY-SA 4.0**).
* **Lưu ý:** Không bao gồm các tệp PDF giáo trình gốc trong repository này.
