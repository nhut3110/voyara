# Voyara — cộng tác và giao diện di động

## Mới

- Làm mới điều hướng trên điện thoại: thanh dưới có năm mục, nút thao tác gọn và tên chuyến đi có thêm không gian hiển thị. Form, bộ lọc, tab cài đặt và các ô chọn được căn chỉnh lại.
- Cộng tác trong space qua Supabase Realtime WebSocket: trạng thái kết nối, thành viên đang trực tuyến và cập nhật dữ liệu khi có thay đổi. Khi sửa cùng một khoản, bản nháp được giữ và người dùng được báo nếu có phiên bản mới.
- Chia sẻ bằng link hoặc QR có số lượt và thời hạn; hỗ trợ lời mời gắn với địa chỉ email trong ứng dụng, không gửi email.
- Kết nối Google Sheets để tạo bảng tính hoặc chọn bảng có sẵn, xuất một chiều và cập nhật các khoản chi. Ghi chú chỉ xuất khi được bật; lỗi tạm thời được đưa vào hàng đợi thử lại.
- Trợ lý AI hỗ trợ nhà cung cấp mặc định và cấu hình riêng cho space. Các khoản đề xuất được tạo thành thẻ nháp chờ người dùng xác nhận.
- Cài đặt space có thêm mô tả và ảnh bìa, lưu trữ, xóa mềm và danh sách khôi phục.

## Sửa lỗi

- Sửa các bộ lọc danh sách và thống kê, yêu cầu lấy tỷ giá và xử lý lời mời.
- Giữ đúng các chữ số không ở cuối tỷ giá: ví dụ 3.800 không còn bị hiển thị và nạp vào form thành 38.
- Giảm khả năng tạo bản nháp AI trùng và cải thiện thông tin quy đổi trên thẻ xác nhận.

## Lưu ý

- Google Sheets đồng bộ từ Voyara sang Sheets. Sửa trong Sheets không cập nhật ngược về Voyara; quyền chia sẻ của file do Google Drive quản lý.
- Google Picker, AI custom, khôi phục space và một số tình huống mất kết nối hoặc xóa khoản chi vẫn cần được kiểm thử thực tế sau triển khai. Key Picker cho local chưa được điền.
- Các hướng dẫn chạy local, kiểm thử SQL cô lập và cấu hình tích hợp được lưu trong thư mục `docs/`.
