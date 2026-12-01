# Giao diện mới, welcome và đăng nhập

## Thay đổi

- Phát hành bộ giao diện Spatial Frosted Bento: màu sáng/tối/theo thiết bị, Geist, component và icon đồng nhất; cải thiện bố cục trên điện thoại.
- Bổ sung tiếng Việt/Anh, bộ chuyển ngôn ngữ và tìm nhanh màn hình/thao tác.
- Làm lại welcome với minh hoạ SVG riêng, các phần giới thiệu tính năng, CTA cho web và timeline có tiến độ theo cuộn.
- Animation kích hoạt khi từng khối vào màn hình; marker rõ hơn, bố cục riêng cho mobile/tablet/desktop và hỗ trợ reduced motion.
- Footer là cảnh cắm trại ban đêm, có sao băng đuôi sáng chạy so le. Hiệu ứng tạm dừng khi footer ngoài viewport, giảm trên thiết bị yếu và tắt theo reduced motion.
- Login gọn hơn: minh hoạ, tiêu đề và nút Google; bỏ phần giải thích dư thừa và khung kính lồng nhau. Sửa vị trí cuộn khi chuyển từ cuối welcome sang login, chuyển trang chỉ dùng fade.
- Đưa bộ UI/i18n đã chỉnh ở các màn chuyến đi, khoản chi, thống kê, trợ lý, cài đặt và chia sẻ vào cùng bản phát hành.
- Thêm manifest/PWA; service worker chỉ cache tài nguyên tĩnh công khai, không cache API, dữ liệu khoản chi, chat hay HTML riêng tư.

## Sửa lỗi

- Tách hàm định dạng bản dịch khỏi module client để các trang server không crash.
- Truyền CSP nonce tới script khởi tạo theme; giữ CSP production nghiêm ngặt và khai báo nguồn worker/manifest rõ ràng.
- Sửa cách căn và giữ tỉ lệ minh hoạ footer trên mobile; bỏ dây cờ bị cắt mép, không thêm badge minh hoạ vào UI.

## Kiểm tra và phạm vi

- Lint, TypeScript, production build và bundle secret scan.
- Bộ 93 kiểm tra đã qua với production build và database fixture local; kiểm tra HTTP/CSP được chạy lại sau khi sửa nonce của theme.
- Đã xem welcome/login/footer trên mobile, tablet và desktop; kiểm tra điều hướng từ CTA cuối welcome tới login trong phiên chưa đăng nhập.
- Không có migration, thay đổi secret hoặc cấu hình provider trong bản này. Chưa kiểm thử lại toàn bộ thao tác nghiệp vụ ở mọi màn app sau bộ sửa giao diện.

## Còn lại

- Google vẫn hiển thị miền callback Supabase theo luồng OAuth hiện hành. Đổi auth domain hoặc chuyển sang Google OAuth trực tiếp là công việc riêng.
- Tiếp tục rà soát và hoàn thiện UI trong app ở các bước sau.
