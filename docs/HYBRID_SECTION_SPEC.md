# SPEC: Nâng cấp Hybrid 3D Atlas → Panel mặt cắt 2D (Image Occlusion) + Organ Deep-Dive

## 0. Nguyên tắc bắt buộc (Rules & Negative Constraints)
- **KHẢO SÁT TRƯỚC, KHÔNG ĐOÁN API/CẤU TRÚC:** Trước khi sửa bất kỳ file nào, phải quét cây thư mục gốc, `package.json`, cơ chế chọn/raycast cấu trúc 3D, định dạng file metadata hiện có (`public/data/<system>.json` với `OrganItem.id` là FMA ID), bundler (`vite`), và đường dẫn gốc khi deploy (`import.meta.env.BASE_URL` / GitHub Pages `/organ-atlas/`).
- **KHÔNG phá vỡ tính năng cũ:** Giữ nguyên toàn bộ logic camera, raycasting, bộ lọc hệ cơ quan, Organ Bundles, `Ẩn nhanh (H)`, nén `meshopt` và giao diện chọn tạng hiện có. Không tự ý nâng cấp/thay đổi phiên bản Three.js hoặc React.
- **KHÔNG động vào Blender hay cài thư viện nặng không cần thiết:** Dùng đúng stack React 19 + TypeScript + Tailwind v4 + `lucide-react` sẵn có. Dùng `<svg>` phủ trên `<img>` cho các ô che nhãn (không thêm thư viện canvas nặng).
- **Hỗ trợ deploy đường dẫn tĩnh (GitHub Pages / Cloudflare R2):** Mọi đường dẫn ảnh/file JSON/file `.glb` phụ phải đi qua helper `resolveAssetUrl` dựa trên `import.meta.env.BASE_URL` (không hardcode `/sections/...` ở gốc `/` gây lỗi 404 trên GitHub Pages).
- **Phân tách dữ liệu cá nhân vs. bản quyền public:** Mặc định đưa `public/sections/local/` vào `.gitignore` cho ảnh cá nhân (`localOnly: true`, ví dụ ảnh trích từ Atlas thương mại như Netter/Sobotta), và chỉ bundle ảnh mở/tự tạo khi `license` hợp lệ để public.
- **Trung thực dữ liệu y khoa:** Không tự bịa nhãn giải phẫu, mô tả hay ghi chú lâm sàng. Plate trống hoặc chưa có dữ liệu phải hiển thị trạng thái chờ rõ ràng.
- **Tối ưu cho laptop & tablet:** Các ô che nhãn dùng tọa độ chuẩn hóa tỉ lệ `0..1` (không dùng pixel cứng), vùng bấm dễ chạm trên cảm ứng (khuyến nghị `>= 40x40px` khi hiển thị), và ảnh mặt cắt phải **lazy load** (chỉ tải khi người dùng mở tab mặt cắt của cơ quan đó).

## 1. Mục tiêu kiến trúc (Hướng 2: Hybrid)
Khi người dùng chọn một cơ quan/cấu trúc trên mô hình 3D:
1. Mô hình 3D vẫn giữ vai trò **định vị không gian & tương quan vị trí**.
2. `InfoCard.tsx` bổ sung tab **`"Mặt cắt & Nội tại"`** (kèm số lượng tấm ảnh khả dụng nếu có, ví dụ `Mặt cắt (2)`).
3. Bên trong tab mới hỗ trợ **3 chế độ**:
   - **Study (Xem & Tra cứu):** Hiện nhãn rõ, bấm vào ô xem tên tiếng Anh, liên hệ lâm sàng/mô tả nguồn.
   - **Quiz (*Hide All, Test One* / *Click-to-Reveal*):** Lưu tiến độ vào `localStorage`, phím tắt `Space` (lật đáp án), `1` (Nhớ), `2` (Quên / ôn lại).
   - **Editor (Chỉnh sửa tọa độ trực tiếp):** Vẽ / sửa / xóa box trực tiếp trên ảnh và **Export JSON** (kèm Empty State cho phép nạp ảnh cục bộ từ máy qua `URL.createObjectURL`).
4. **Hỗ trợ tùy chọn `deepDiveGlb` (Lazy Load):** Nếu plate/cơ quan có `deepDiveGlb`, hiện nút **"Mở mô hình cắt sâu 3D"** và giải phóng hoàn toàn geometry/material/texture/renderer VRAM khi đóng.

## 2. Thiết kế Schema Dữ liệu
Cấu trúc thư mục:
- `public/sections/index.json` — ánh xạ `fmaId` → danh sách `plateId` + metadata ngắn gọn (nhẹ, không tải ảnh trước).
- `public/sections/plates/<plateId>.json` — chi tiết 1 tấm mặt cắt (`labels[]` với `box: { x, y, w, h }`).
- `public/sections/images/<plateId>.webp` — ảnh mở/tự tạo được phép commit.
- `public/sections/local/` — **thêm vào `.gitignore`**, chứa ảnh/JSON cá nhân (`localOnly: true`).
- `public/models/deep-dive/` — tùy chọn, file `.glb` cắt sâu nén Meshopt.

Quy ước tọa độ `box`: `x, y, w, h` là số thực chuẩn hóa trong `[0, 1]` tính theo kích thước tự nhiên của ảnh (`x >= 0, y >= 0, w > 0, h > 0, x + w <= 1, y + h <= 1`).

## 3. Kế hoạch triển khai 5 giai đoạn
- **Giai đoạn 1:** Khảo sát repo & thiết kế hợp đồng dữ liệu (`src/types/sections.ts`).
- **Giai đoạn 2:** Tầng dữ liệu, script kiểm định `scripts/validate-sections.mjs`, helper `resolveAssetUrl`, cache `Map<plateId, PlateData>`, unit test Vitest.
- **Giai đoạn 3:** UI Component `<SectionPanel>` (3 chế độ Study / Quiz / Editor + Empty State tải ảnh cục bộ qua `URL.createObjectURL`) tích hợp vào tab trong `InfoCard.tsx`.
- **Giai đoạn 4:** Tích hợp optional `deepDiveGlb` (viewer gọn nhẹ lazy-load + cleanup VRAM).
- **Giai đoạn 5:** Kiểm thử build (`VITE_BASE="/organ-atlas/"` & `"/"`), `validate-sections`, unit tests, kiểm tra responsive & 0 request thừa, cập nhật `.gitignore` và `README.md`.
