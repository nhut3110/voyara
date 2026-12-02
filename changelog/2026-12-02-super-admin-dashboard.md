# 2026-12-02 — Super admin dashboard

- Thêm `/admin` cho duy nhất Google identity cố định của chủ dự án; không có chức năng cấp/chuyển role.
- PIN xác nhận mở dashboard trong 10 phút, gắn session và phiên bản PIN. Ban/unban cần PIN riêng; giữ MFA, CSRF, rate limit và chặn truy cập phía server.
- Thống kê người dùng/hoạt động/space/khoản chi/ảnh, xu hướng 14 ngày, AI usage và queue, Sheets, worker heartbeat, dung lượng/kết nối/bảng DB; tìm kiếm và phân trang người dùng/log.
- Ban/unban thu hồi session, chặn Supabase Auth, API/RLS/Realtime và worker guard; không cho tự ban super admin.
- Audit quản trị tối giản giữ 3 ngày, không chứa secret hoặc nội dung người dùng; cleanup bằng Cloudflare schedule và pg_cron nếu có.
- PIN dùng field sáu ô theo Bencho, che chữ số, hỗ trợ dán/keyboard và xác minh server thật; áp dụng cả setup và confirm PIN.
- Migration mới: `20261202000200_super_admin_dashboard.sql`. Không có env/secret mới; cần deploy worker để có cleanup dự phòng và ban guard.
