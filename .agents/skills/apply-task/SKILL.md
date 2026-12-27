---
name: apply-task
description: Áp dụng code từ Gemini Web (từ khung chat hoặc file vừa giải nén), kiểm tra import/type, chạy build/test, xóa task_brief.md và cập nhật CONTEXT.md.
---

# Hướng dẫn thực thi /apply-task

Khi người dùng gọi `/apply-task` (kèm đoạn code dán từ Gemini Web hoặc thông báo vừa giải nén file `.zip`):

1. Đọc `task_brief.md` để đối chiếu phạm vi file và tiêu chí kiểm thử.
2. Nếu người dùng dán code trong chat: ghi code vào đúng các đường dẫn file tương ứng. Nếu người dùng đã giải nén `.zip`: rà soát các file vừa thêm/sửa xem có đúng cấu trúc không.
3. Kiểm tra xung đột import, kiểu dữ liệu (TypeScript/linter) và sửa các lỗi tích hợp nhỏ nếu phát sinh.
4. Chạy lệnh build / test trên terminal để xác nhận dự án biên dịch và chạy không lỗi theo tiêu chí trong `task_brief.md`.
5. Xóa file tạm `task_brief.md` sau khi kiểm thử thành công.
6. Nếu tính năng vừa tích hợp có thay đổi cấu trúc thư mục, thêm thư viện mới hoặc thêm Interface/Type cốt lõi, tự động cập nhật lại `CONTEXT.md`.
7. Báo cáo ngắn gọn danh sách file đã áp dụng và kết quả build/test.
