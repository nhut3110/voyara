# Trợ lý: skill và vòng công cụ

- Bổ sung hướng dẫn trích xuất chi tiêu, thống kê và tư vấn vào system prompt thực sự gửi cho model; xử lý định dạng `None` từ provider ở một số trường tùy chọn trước khi kiểm tra schema.
- Bỏ trần số lần gọi model/tool và thời gian chờ 5 giây của AI miễn phí. Thời hạn provider/lượt, giới hạn đồng thời, quota tùy chọn, kiểm tra quyền và bảo vệ chống lặp lại cùng một tool lỗi vẫn áp dụng.
- Giao diện chat được làm lại theo dạng hội thoại, ngắn gọn hơn trên điện thoại. Lịch sử tool không còn giới hạn 18 bước.
- Đã thử trên space kiểm thử: nháp 38 CNY với rate 3550, nháp 500 CNY trả 2.000.000 VND và câu hỏi tổng chi. Các nháp chưa được ghi vào sổ.
- Model mặc định vẫn từng trả sai địa điểm cho câu hỏi du lịch; prompt không thể bảo đảm kết quả đúng. Cần tiếp tục đánh giá model/provider trước khi xem tư vấn là đáng tin cậy.
