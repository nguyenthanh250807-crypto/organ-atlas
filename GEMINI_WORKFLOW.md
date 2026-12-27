# Quy trình phối hợp: Antigravity (Điều phối) ↔ Gemini Web (Thực thi)

## 1. Phân chia vai trò
- **Antigravity (Đọc repo thật, lập kế hoạch, tích hợp, kiểm thử):**
  - Đọc mã nguồn thực tế trên máy để đóng gói ngữ cảnh chính xác.
  - KHÔNG tự viết code dài ở Pha 1 để tiết kiệm quota.
  - Nhận code từ Gemini Web ở Pha 3, ghi vào đúng vị trí, sửa xung đột import/type, chạy build/test và dọn file tạm.
- **Gemini Web (Nhiều tài khoản xoay vòng — Viết code nặng, làm UI, tạo dữ liệu):**
  - Không truy cập trực tiếp được repo trên máy; chỉ làm việc dựa trên `CONTEXT.md` và `task_brief.md`.
  - Viết code đầy đủ, dựng UI (Canvas), viết test hoặc nén kết quả thành `.zip`.

## 2. Hai file cầu nối
1. `CONTEXT.md` (lưu lâu dài ở thư mục gốc, tối đa ~100 dòng): Tóm tắt tech stack, cây thư mục cốt lõi, quy ước code, các type/interface chính, tính năng đã hoàn thiện.
2. `task_brief.md` (file tạm cho từng nhiệm vụ, không commit lên Git): Bản đặc tả tự đủ để Gemini Web hiểu đúng hiện trạng các file cần sửa mà không cần đọc cả repo.

## 3. Phân loại công việc
- **Antigravity làm thẳng:** Sửa nhanh 1–2 dòng, chỉnh config môi trường, debug lỗi terminal dây chuyền.
- **Đẩy sang Gemini Web:** Viết component/module dài, làm giao diện UI phức tạp, sinh dữ liệu JSON/dịch thuật số lượng lớn, viết bộ unit test.
