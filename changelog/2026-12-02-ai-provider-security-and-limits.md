# AI provider: chia sẻ và hạn mức

- Owner có thể chia sẻ AI cho Editor và Viewer. Viewer chỉ tra cứu, không thêm/sửa/xóa khoản chi; hội thoại riêng của mỗi người không bị chia sẻ.
- Sửa “Không giới hạn” cho cả provider mặc định và custom. Có thể giới hạn lượt, token, hoặc cả hai; để trống một mục để không giới hạn mục đó.
- Hạn mức dùng chung toàn space, tính theo ngày ở múi giờ chuyến đi. Chỉ owner được đổi; server kiểm tra PIN, quyền hiện tại và phiên bản cài đặt.
- Giữ chỗ token cho từng lần gọi model, kể cả retry/tool round; tính cả lượng đang chạy. Worker bị ngắt được thu hồi giữ chỗ, không tính trùng.
- Tăng bảo vệ key/endpoint khi provider phản chiếu giá trị trong text/tool/stream; kiểm tra usage bất thường và đóng stream đúng lúc.
- API key vẫn mã hóa trong Vault và không có API đọc lại. URL đầy đủ chỉ owner xem trong app; domain được hiện ở bước đồng ý gửi dữ liệu. Không hứa bảo vệ khi chính runtime/khóa mã hóa hoặc upstream bị chiếm quyền.

Migration: `20261202000100_ai_sharing_and_budget.sql`. Không cần env mới. Khi provider không báo usage, quota token được tính bảo thủ; muốn trần chi phí tuyệt đối cần đặt thêm ở provider.
