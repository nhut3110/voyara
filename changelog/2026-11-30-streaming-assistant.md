# Trợ lý chat trên di động

- Thiết kế lại màn hình trợ lý cho điện thoại: lịch sử trong ngăn riêng, ô nhập gọn và nội dung dài tự xuống dòng.
- Truyền phản hồi AI theo luồng, hiển thị trạng thái xử lý và các bước công cụ; lưu tên và trạng thái bước để xem lại trong hội thoại.
- Khoản chi do AI đề xuất vẫn cần người dùng xác nhận. Nội dung suy luận riêng của mô hình và dữ liệu đầu vào/đầu ra của công cụ không được lưu trong lịch sử bước.
- Cần provider tương thích OpenAI hỗ trợ streaming và tool calls. Khi kiểm tra với provider mặc định, kết nối bị quá thời gian chờ nên chưa xác nhận được phản hồi thực tế đầu cuối.
- Database có migration bổ sung lịch sử bước công cụ, tương thích với các tin nhắn cũ.
