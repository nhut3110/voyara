# PIN xác nhận và sửa bật 2FA

- Thêm PIN 6 số do người dùng tự đặt trong Tài khoản & bảo mật; nhập lại PIN để tránh đặt nhầm.
- Thao tác nhạy cảm mở hộp nhập PIN. Chưa có PIN sẽ được dẫn đến trang thiết lập. Thêm khoản chi thông thường không bị gián đoạn.
- Đổi/quên PIN yêu cầu Google reauth; một lần xác thực chỉ đổi PIN một lần. PIN lưu dạng băm scrypt, salt riêng và pepper server, không lưu mã gốc.
- Nhập sai 5 lần khóa 15 phút; giới hạn thêm 20 lần đoán sai mỗi ngày; nhập đúng không hao lượt. Đặt lại PIN qua Google sẽ khôi phục quyền xác nhận. Phân quyền và kiểm tra phiên vẫn được giữ nguyên.
- Sửa QR 2FA không hiện do lệch cấu trúc response; hiển thị ngay 10 mã khôi phục sau khi bật, tự chọn factor thay vì yêu cầu nhập ID.
- Sửa lỗi Supabase từ chối xác thực khi hai bước challenge/verify dùng IP kết nối khác nhau; thêm thời gian chờ có giới hạn và thông báo lỗi phù hợp.
- Bổ sung tắt 2FA có xác nhận PIN và AAL2, skeleton trang bảo mật, sửa payload xác nhận xóa tài khoản.

## Database / env

Áp dụng migration `20261201001300_account_confirmation_pin.sql` trước deploy web. Không thêm env: pepper được dẫn xuất theo mục đích riêng từ keyring MFA hiện có, chỉ trên web server. Không chuyển keyring này sang Cloudflare AI worker.

## Kiểm chứng

Có test unit/UI và Postgres cho PIN, lockout/concurrency/reauth; test cloud bật TOTP thành công với tài khoản tạm, không thay đổi 2FA tài khoản chính.
