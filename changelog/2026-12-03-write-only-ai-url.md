# 2026-12-03 — Base URL AI chỉ ghi

- Base URL chỉ nhập khi tạo/thay cấu hình, không cho owner hoặc thành viên xem lại sau lưu.
- Bỏ URL/origin khỏi API settings, profiles, status, page-data, test/save và consent; che tên profile cũ chứa hostname.
- Consent đổi sang HMAC token, không encode URL; vẫn kiểm tra quyền và cấu hình hiện tại ở server.
- Lưu xong xóa URL/key/model/proof của form. Kích hoạt profile bằng ID vẫn hoạt động.
- Migration mới thu hồi SELECT connection settings khỏi authenticated, chặn đọc trực tiếp qua Supabase REST kể cả owner.
- Triển khai cùng đợt AI hardening theo xác nhận push/deploy ngày 03/12. Migration chỉ thay đổi quyền SELECT; giữ nguyên keyring và dữ liệu provider.
