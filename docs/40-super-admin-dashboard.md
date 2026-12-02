# Quản trị Voyara

Truy cập `/admin` hoặc menu tài khoản → Quản trị tại danh sách space. Chỉ tài khoản Google đã xác minh của vominhnhut31102002@gmail.com được vào; quyền khóa bằng UUID và Google subject cố định trong source. Không có API hay cấu hình chuyển quyền. Nhập PIN hiện tại; nếu chưa đặt PIN, vào Tài khoản & bảo mật. Mở khóa tối đa 10 phút, mỗi lần ban/unban xác nhận PIN riêng. Không cần env hay secret mới.

Dashboard đọc số liệu thật từ database, không đọc API key/provider endpoint, token, nội dung chat hay dữ liệu khoản chi của từng người. Dữ liệu hiển thị gồm người dùng, hoạt động 5 phút/24 giờ, space/khoản chi/ảnh, xu hướng 14 ngày UTC, AI trạng thái/thời gian/token, Sheets queue, worker heartbeat và dung lượng/kết nối/bảng DB. “Hoạt động” là request xác thực gần đây, không phải trạng thái online tuyệt đối. Token lấy bucket scope space để tránh đếm trùng các bucket account/platform. Tổng thời gian job bao gồm chờ queue, không phải tốc độ inference thuần.

Dùng Làm mới để cập nhật. Cache client chỉ trong bộ nhớ, tươi 15 giây và bị xóa khi khóa/rời dashboard; không persist. Server API luôn private/no-store và kiểm tra lại quyền. Biểu đồ có bảng tương đương, tables cuộn ngang trên điện thoại. Không polling liên tục. Số dòng DB là ước tính thống kê PostgreSQL; dung lượng DB không gồm ảnh Supabase Storage. CPU/RAM/hóa đơn nhà cung cấp chưa tích hợp và không được giả lập.

Ban thu hồi các phiên cũ và chặn Supabase Auth, API ứng dụng, RLS và quyền Realtime. Worker kiểm tra tại các bước thực thi. Mở lại tài khoản cần đăng nhập mới. Không thu hồi được nội dung đã tải, URL ảnh tạm đã cấp hoặc một yêu cầu upstream đã gửi trước thời điểm ban.

Migration `20261202000200_super_admin_dashboard.sql` tạo bảng trạng thái ban, audit tối giản và proof PIN phiên. Database chỉ được cấp quyền qua server; public/anon/authenticated không được đọc bảng admin hoặc gọi cleanup. Không chép các dữ liệu nhạy cảm vào dashboard logs.

Audit quản trị giữ 3 ngày; cron Supabase chạy mỗi giờ nếu có pg_cron, Cloudflare scheduler hiện có dọn theo phút dự phòng. Log từ chối truy cập được gộp mỗi account/giờ; metric API giới hạn 60 request/phút. Không thay đổi retention lịch sử chat/ledger hay security_events hiện hữu. Lý do ban tối đa 200 ký tự, không đưa vào audit log. Không ghi PIN trong log hoặc giữ PIN sau xác nhận.

Giới hạn bảo mật: server/infrastructure có quyền database cao vẫn là trust boundary. Không thể hứa chống người có quyền sửa code, đọc env hoặc chiếm runtime. Cấu hình không có chức năng thêm admin, nhưng người kiểm soát hạ tầng vẫn có thể đổi source. Không dùng quyền super admin để giải mã key của người dùng.

## Kiểm chứng trước phát hành

- 52 unit/UI tests trong 8 file liên quan: identity cố định, CSRF/PIN gate, chống role giả, grant khi PIN thay đổi, UI submit và PIN masked, queue contracts.
- 14 DB tests (9 admin + 5 PIN): quyền bảng/cleanup, ban/unban và JWT guard, session/PIN version, retention, audit từ chối đồng thời, truy vấn thống kê trên schema thật.
- Production build/TypeScript, ESLint, Worker bundle và kiểm tra client bundle không chứa secret.
- UI browser fixture tại 390px/1440px: submit PIN, charts, bảng và không tràn ngang; số liệu giả, không phải thao tác bằng PIN thật trên production.
- Cloud migration đã áp dụng; kiểm tra trực tiếp xác nhận authenticated không có SELECT bảng admin hoặc EXECUTE cleanup, session function đã có ban guard, pg_cron khả dụng.
- Không thử ban người dùng production; owner tự kiểm thử PIN và dashboard sau triển khai.
