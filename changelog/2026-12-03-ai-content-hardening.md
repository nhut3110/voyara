# 2026-12-03 — AI content hardening

- Thêm kiểm duyệt input/output/tool proposals bằng classifier operator kiểm soát; fail closed và không dùng custom provider tự phê duyệt.
- Chặn prompt/role injection, exfiltration, vượt quyền/space, yêu cầu ngoài phạm vi và nội dung nguy hại; giữ các khoản chi y tế/nhạy cảm hợp lệ.
- Bảo vệ text trước stream và phát hiện key/endpoint literal hoặc bị mã hóa/phân tách; giữ realtime progress, không phát raw reasoning.
- Consent rõ thêm safety origin nếu khác provider custom. Custom cần operator AI default sẵn sàng; không cần secret mới.
- Anti-spam 20 request/account/phút riêng với daily quota; chặn replay response cũ chưa qua policy và export nhầm localhost vào cloud.
- Chặn số tiền không có bằng chứng trước khi tạo draft/batch; thiếu tiền hỏi lại. Thêm ma trận audit local và live dry-run không ghi ledger.
- Đã chạy 59/59 ca live, 3/3 flow live, 81 unit tests, 18 DB tests. Một opt-in smoke không bật; local connectivity được xác minh bởi live suites.
- Triển khai theo xác nhận push/deploy ngày 03/12; không xuất cấu hình provider local lên cloud. Báo cáo: docs/security/ai-abuse-audit-2026-12-02.md.
