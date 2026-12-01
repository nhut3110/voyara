# Nhập chi phí nhanh

Ba chế độ trên cùng màn thêm khoản chi: Một khoản, Nhiều khoản, Nhập tệp. Đổi tab giữ bản nháp trong màn hiện tại; rời màn hoặc tải lại không giữ nháp. Không ghi dữ liệu tài chính vào localStorage.

## Nhập liệu trên điện thoại

- Một khoản giữ đầy đủ ảnh, FX, người chi, ngày, giai đoạn và ghi chú. Bật “Lưu xong nhập tiếp” để giữ ngày, tiền tệ, người chi và danh mục; xóa số tiền, tên, ảnh, ghi chú và FX nhập tay sau khi lưu.
- Nhiều khoản dùng dòng dọc: tên, tiền, danh mục bằng icon; nhấn tiêu đề để mở ngày, tiền tệ, FX, người chi và ghi chú. Có nhân bản và xóa dòng. Tổng hiển thị riêng từng tiền tệ, không cộng lẫn đơn vị.
- Ngày/tiền tệ mặc định chỉ áp dụng dòng mới, không sửa ngầm các dòng có sẵn. Danh mục gợi ý xếp theo tần suất trong 100 khoản gần đây của space mà tài khoản có quyền đọc, bổ sung danh mục thông dụng khi chưa đủ sáu.
- Dùng shadcn/Radix, target 44px, label danh mục đang chọn luôn hiện. Không dùng gesture làm cách duy nhất để sửa/xóa. Animation CSS nhẹ, tôn trọng reduced motion.

## Mẫu v1

CSV UTF-8 hoặc Excel `.xlsx`, tối đa 2 MB và 25 dòng/lần; không hỗ trợ `.xls`. CSV tải xuống có BOM. Đọc worksheet đầu tiên. Parser tải động khi cần, không upload tệp lên kho lưu trữ.

Cột: `title,amount,currency,category,date,stage,home_paid,rate,payer_name,note`.

Bắt buộc `title`, `amount`. Thiếu currency/date dùng mặc định; category mặc định `other`. Category dùng slug catalog, currency dùng ISO code. Ngày ISO `YYYY-MM-DD`; stage là `preparation`, `during_trip`, `after_trip`, mặc định suy ra theo ngày chuyến đi. Số thập phân dùng dấu chấm hoặc một dấu phẩy, không phân cách hàng nghìn, không ký pháp khoa học. Không thực thi công thức. Text bắt đầu `=` vẫn là text.

`home_paid` và `rate` loại trừ nhau. Bỏ trống cả hai dùng quote API; tiền cùng home currency dùng identity. `payer_name` tùy chọn là người ngoài space; bỏ trống là người nhập. Sau import có thể đổi sang thành viên trong form. Ghi chú tùy chọn. Ảnh chỉ hỗ trợ ở chế độ một khoản.

Import không tự lưu, không tự loại các dòng giống nhau. Upload lại thay bản xem trước; người dùng cần chủ động lưu. Không có dedup toàn cục cho hai lần import độc lập: các khoản giống nhau có thể là chi phí hợp lệ.

## Google Sheets

Đọc một lần qua Google Picker và endpoint riêng `POST /expenses/import-sheet`, không đổi destination đồng bộ và không đồng bộ hai chiều. Chỉ owner đã kết nối Google cho space, với quyền `drive.file` hiện hữu, được mở Picker. Editor dùng CSV/Excel. Đọc range A1:K27 của worksheet đầu, gồm một cột/dòng dư để phát hiện vượt mẫu. Dữ liệu ngày trong sheet phải ở định dạng ISO; số không có dấu hàng nghìn. HTTP timeout 15s, redirect bị chặn, response tối đa 256 KiB. Không lưu token browser ngoài bộ nhớ. Không cấp thêm scope.

## Lưu nhóm và bảo mật

`POST /expenses/batch`, JSON tối đa 128 KiB, 1–25 dòng, session+CSRF+idempotency bắt buộc. Server xác minh JWT, membership, active space, payer, tiền/FX rồi chạy các RPC ledger hiện hữu trong một PostgreSQL transaction dưới role authenticated và claims JWT đã xác minh. Một dòng thất bại rollback cả nhóm. RLS/session/MFA vẫn do ledger kiểm tra; không có service-role bypass. Không migration/env mới.

Request đang chạy bị khóa ở client. Retry cùng payload trong màn dùng cùng key và khóa riêng từng dòng; sửa payload sinh key mới. Nếu mất phản hồi sau commit, giữ nguyên dữ liệu và bấm lưu lại. Reload/rời màn không bảo toàn key; không hứa chống trùng xuyên phiên. Server không trả SQL nội bộ cho người dùng.

Cache màn nhập dùng TanStack key user/space/expense-new hiện hữu, stale 30s/gc 10 phút. Giữ navbar/dock, skeleton nằm trong content. Thành công invalidate cache space/trips qua apiFetch, phát WebSocket ledger như ghi lẻ; schedule Sheets một lần sau commit. Không prefetch mutation/import provider calls.

## Avatar

AvatarGroup chồng ảnh thật với viền nền, tối đa ba ảnh và +N, bấm mở danh sách đầy đủ. Chỉ hiển thị cạnh tiêu đề Expenses. Ý tưởng thị giác từ Shadcn Studio; triển khai riêng trên Radix Avatar của dự án, không lấy Base UI hay theme ngoài.
