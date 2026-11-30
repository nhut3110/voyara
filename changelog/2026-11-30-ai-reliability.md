# Trợ lý AI và giới hạn theo chuyến đi

- Bổ sung công tắc giới hạn lượt và token hàng ngày cho AI mặc định; mặc định không áp dụng quota theo ngày. Khoảng nghỉ giữa các lượt và giới hạn đồng thời vẫn được giữ.
- Tự thử lại một lần khi kết nối provider gặp lỗi tạm thời; trạng thái kết nối lại được hiển thị trong chat. Tool chỉ được chạy sau khi nhận đủ phản hồi.
- Chủ chuyến đi có thể bật tự lưu khoản chi mới đủ thông tin; khi không đủ dữ liệu hoặc không đối chiếu được số tiền, ứng dụng giữ bản nháp. Chế độ này mặc định tắt; sửa hoặc xóa vẫn cần xác nhận.
- Rút gọn prompt và tăng thời gian chờ AI. Model NVIDIA mới có hỗ trợ streaming và tool calling, nhưng từng xảy ra timeout hoặc sai bộ lọc khi thử thực tế; cần theo dõi thêm trên production. Kiểm tra bằng chứng số tiền không bảo đảm model luôn hiểu đúng nội dung.
