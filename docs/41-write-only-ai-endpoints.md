# Base URL chỉ ghi — 03/12/2026

Yêu cầu mới thay thế quyết định trước đây cho owner xem lại URL/origin: base URL chỉ hiện khi người dùng đang nhập cấu hình mới. Lưu thành công xóa URL, key, tên/model/proof khỏi state form và đóng form. Không có nút xem lại; đổi cấu hình phải nhập lại URL. Chọn/kích hoạt/xóa profile đã lưu vẫn làm được bằng ID, không cần trả URL về browser.

API test không echo canonical URL; API save/settings/profiles/status và page-data không trả base URL/origin/path. Các tên profile tự tạo trước đây có hostname được che khi serialize. Danh sách approved providers không còn chứa URL. Runtime server vẫn có thể đọc endpoint để gọi đúng provider và giải mã envelope hiện có; không xoay hoặc thay keyring.

Consent dùng token HMAC-SHA256 không chứa URL có thể decode. Token gắn với tài khoản, space, cấu hình và phiên bản default provider. API consent xác minh token với cấu hình hiện tại rồi lưu consent ở server; không chấp nhận origin tùy ý từ browser. UI mô tả việc gửi nội dung tới provider và bộ kiểm tra an toàn một cách tổng quát, không hiện hostname.

Migration `20261203000100_ai_endpoint_write_only.sql` thu hồi quyền SELECT bảng/cột space_ai_settings của PUBLIC/anon/authenticated, kể cả owner. Chỉ che JSON là chưa đủ vì owner trước đây có thể dùng JWT gọi Supabase REST trực tiếp. Các dịch vụ ứng dụng đã dùng server-only PG nên tiếp tục hoạt động. Private profile/Vault không cấp quyền đọc cho người dùng. RLS/membership/PIN/CSRF vẫn được giữ.

URL hiện vẫn là dữ liệu kết nối lưu phía database/server, không phải cam kết mã hóa end-to-end chống người kiểm soát hạ tầng. Không xóa được bản sao mà người dùng đã biết, tự ghi lại hoặc nhận trước khi thay đổi này được áp dụng. Phạm vi yêu cầu là không cho đọc lại qua giao diện/API hoặc quyền database của app user sau khi lưu.

Đã hoàn tất báo cáo/kiểm tra local; user xác nhận push và deploy ngày 03/12/2026. Migration Supabase đã áp dụng ngày 03/12 trước khi bản web mới nhận traffic. Không thay env AI production bằng cấu hình localhost.
