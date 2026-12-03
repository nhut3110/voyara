# 2026-12-03 — Trợ lý và xóa provider

- Trợ lý bootstrap hội thoại trước khi render, không lóe màn chào; skeleton riêng khi cold load, cache theo user/space/conversation và nhớ hội thoại đang chọn.
- Khung chat cuộn độc lập, header/composer ổn định, gợi ý gọn và chữ dễ đọc hơn; không cuộn cả page khi history trả về.
- Chặn response đến trễ ghi đè chat khác; lỗi tải có retry, không giả thành hội thoại rỗng.
- Xóa provider dọn thêm connection proofs/consent không còn dùng, tăng version và xóa payload job queued khi bỏ active provider. Giữ nguyên profile khác và dữ liệu chi tiêu/chat.
- Làm rõ giới hạn xóa: không thể xóa backup/log ngoài app; revoke key ở nhà cung cấp để vô hiệu bản sao cũ.
- Không có env/migration mới. Phát hành qua main: Vercel web và GitHub Actions cho Cloudflare worker; giữ nguyên secrets production.

- Dọn payload replay của AI jobs và cached ai_turn response khi gỡ provider; giữ ID/hash chống gửi trùng và quota chống lách giới hạn.
- Ngắt queued/running jobs và chặn late final writes bằng transaction/version fence; thông báo client qua socket, xử lý terminal snapshot không còn event.
- Reset cache cùng browser/tab và xóa form plaintext sau gỡ provider; tắt invocation logs/traces trong config Cloudflare worker (cần deploy).
