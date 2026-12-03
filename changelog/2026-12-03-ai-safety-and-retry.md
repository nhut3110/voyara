# 2026-12-03 — Sửa AI safety và retry

- Sửa NVIDIA Nemotron classifier trả content rỗng: tắt thinking riêng cho phân loại, budget512; giữ kiểm tra an toàn đầu vào/đầu ra và JSON nghiêm ngặt.
- Chỉ cấp lượt retry mới khi backend chứng minh chưa lưu tin nhắn/chạy tool; các lỗi không rõ kết quả giữ idempotency chống tạo trùng.
- Thêm operator-only fixed safety probe không trả URL/key/prompt.
- Đã kiểm tra chat quy đổi, tool thống kê và tạo khoản chi thật qua Luna gateway trên production. Bản ghi test được dọn theo PIN của app, không bypass bảo mật.
- Không có migration/env/key production mới.
