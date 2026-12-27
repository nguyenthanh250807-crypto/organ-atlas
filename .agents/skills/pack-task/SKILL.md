---
name: pack-task
description: Đóng gói ngữ cảnh từ repo thật thành CONTEXT.md và task_brief.md để giao cho Gemini Web viết code mà không sửa mã nguồn dự án.
---

# Hướng dẫn thực thi /pack-task

Khi người dùng gọi `/pack-task <mô tả nhiệm vụ>`:

1. **CHẾ ĐỘ CHỈ ĐỌC:** Tuyệt đối KHÔNG chỉnh sửa bất kỳ file mã nguồn nào của dự án.
2. Khảo sát các file liên quan trực tiếp đến nhiệm vụ trong repo.
3. Kiểm tra `CONTEXT.md` ở thư mục gốc:
   - Nếu chưa có: tạo mới `CONTEXT.md` ngắn gọn dưới 100 dòng (tech stack, cây thư mục cốt lõi bỏ qua `node_modules`/build/assets nặng, quy ước đặt tên, các data model/interface quan trọng, tính năng đã xong).
   - Nếu đã có nhưng cũ hơn hiện trạng repo: cập nhật ngắn gọn phần thay đổi.
4. Tạo (hoặc ghi đè) file `task_brief.md` ở thư mục gốc gồm đúng 5 mục:
   - **1. Mục tiêu:** Mô tả rõ yêu cầu đầu ra.
   - **2. Phạm vi file:** Liệt kê chính xác đường dẫn từng file cần tạo mới (`[NEW]`) hoặc chỉnh sửa (`[EDIT]`).
   - **3. Ngữ cảnh code hiện tại:** Trích nguyên văn các Interface/Type, hàm dùng chung, hoặc nội dung hiện tại của các file `[EDIT]` liên quan trực tiếp (bỏ qua phần không liên quan để tiết kiệm token).
   - **4. Ràng buộc kỹ thuật:** Các logic cũ không được phá vỡ, phiên bản thư viện đang dùng.
   - **5. Tiêu chí kiểm thử:** Cách xác nhận tính năng chạy đúng sau khi ghép lại.
5. Báo lại cho người dùng 1 câu ngắn gọn rằng đã xuất xong `CONTEXT.md` và `task_brief.md`, kèm gợi ý chọn chế độ xuất trên Gemini Web (`.zip` nếu nhiều file mới, hoặc Code Block nếu sửa file cũ).
