# Voyara — product specification

Ngày chuẩn bị: 2026-11-30. Phiên bản đặc tả: 0.2.0. Đối tượng chính: người Việt đi nước ngoài, dùng điện thoại để ghi chi phí; có thể mời bạn đồng hành cùng theo dõi.

## Mục tiêu

Ghi một khoản chi trong vài thao tác; hiểu ngay số tiền bằng tiền nước sở tại và tiền quen dùng; lưu kỷ niệm; xem ngân sách và thống kê; dùng câu tự nhiên để chuẩn bị khoản chi. Dữ liệu từng space phải được cô lập ở database, file storage, API và AI.

Tham khảo TravelSpend về ghi nhanh, ngân sách, quy đổi và biểu đồ. Giao diện, tài sản thương hiệu và nội dung của Voyara được thiết kế riêng. Website TravelSpend công khai mô tả offline, đa tiền tệ, thống kê theo ngày/category/quốc gia và ghi chi phí chung; không suy diễn tính năng chưa kiểm chứng trong app của họ.

## Mô hình sản phẩm

- User có tài khoản và danh sách space sở hữu/được mời, phân biệt rõ vai trò.
- Space đại diện một chuyến đi hoặc một sổ chi tiêu du lịch: tên, ảnh bìa, mô tả, khoảng ngày, múi giờ IANA, quốc gia/điểm đến, home currency, danh sách trip currencies, tiền tệ giao dịch mặc định và ngân sách tùy chọn.
- Một space có một owner; partner nhận vai trò editor hoặc viewer. Owner không có nghĩa là quản trị toàn hệ thống.
- Mỗi user sở hữu tối đa **mười space chưa bị xóa**, tính cả space archived. Tham gia space người khác không tiêu hao quota sở hữu. Việc khôi phục hoặc nhận chuyển quyền sở hữu cũng phải kiểm tra quota.
- Khoản chi thuộc một space; ghi người tạo, người chi (chọn thành viên hoặc tên tự nhập), ngày thanh toán thực tế, stage chuẩn bị/trong/sau chuyến đi, category, tên, tiền gốc linh hoạt (kể cả home không cần FX), tiền home đã xác định, nguồn FX, note optional và tối đa một memory image.
- AI có ba mode: inherit (dùng default provider server env khi space chưa cấu hình), custom (owner nhập URL/key, test và chọn model), disabled. Dùng default là free đối với user, giới hạn1request/5giây/account; operator vẫn chịu phí upstream. Mặc định chỉ owner được sử dụng; editor cần owner opt-in. Custom lỗi không tự fallback sang free. Xem docs16 và07.

## Phạm vi bản đầu hoàn chỉnh

1. Google OAuth qua Supabase: cùng một nút cho tạo tài khoản/đăng nhập, session/logout, TOTP/recovery và account deletion. Không username/email/password/emailOTP hoặc SMTP trong v1; provider khác là roadmap. Xem docs20/25.
2. Space CRUD, archive/restore, giới hạn quota, owner settings, mời bằng link/QR, nhận/từ chối/hủy invitation, đổi quyền, thu hồi thành viên, chuyển ownership hai bước.
3. Ghi/sửa/xóa mềm khoản chi; search/filter/pagination; category phong phú với icon; quy đổi xác định; ảnh upload/chụp.
4. Dashboard và bộ thống kê chi tiết với bộ lọc, drill-down về khoản chi, bảng dữ liệu tương đương và CSV export được bảo vệ.
5. AI chat giới hạn du lịch/chi tiêu; NL → draft khoản chi; read tools và proposal tools; chỉ lưu khi người dùng bấm xác nhận; lưu key bằng Vault.
6. Optional owner-connected Google Sheets: one-way near-real-time expense CRUD projection, per-file Google consent, durable retry và trạng thái đồng bộ; không two-way import. Xem docs23.
7. Mobile 360 px trở lên; tablet/desktop; loading/empty/error/offline states; hỗ trợ bàn phím và screen reader.

Chia khoản nợ, quyết toán/chuyển tiền thật, OCR hóa đơn, đồng bộ ngân hàng, đặt vé/khách sạn, public space link và offline đồng bộ chỉnh sửa đa thiết bị nằm ngoài bản đầu. Thành viên vẫn có thể ghi người trả để phân tích chi theo người. Không quảng cáo số liệu này như nghĩa vụ nợ.

## Các trường setup

| Trường | Quy tắc |
|---|---|
| Tên | Bắt buộc; trim, 1–80 Unicode code points; không HTML |
| Ngày đi/về | Date-only, bắt đầu ≤ kết thúc; inclusive; tối đa 366 ngày; không giới hạn phải nằm ở tương lai |
| Múi giờ | IANA; gợi ý theo điểm đến, người dùng xác nhận; không tự đổi theo điện thoại khi đi qua biên giới |
| Home currency | Một ISO code được catalog cho phép; mặc định VND; bất biến sau khoản chi đầu tiên, kể cả khoản chi đã xóa mềm |
| Trip currencies | 1–10 currency selectable; có thể bao gồm home; chọn một default nằm trong danh sách |
| Destination | 0–10 country codes ISO 3166-1 alpha-2 và nhãn thành phố tự nhập; không dùng cờ làm currency |
| Budget | Optional; số tiền dương theo home currency; tối đa giới hạn tài chính chung |
| Cover | Optional; ảnh riêng tư; không có ảnh vẫn có gradient/illustration gốc của Voyara |

Owner sửa tên/cover/date range/budget/mô tả/currencies. Currency đã dùng được giữ trong usage history; owner có thể bỏ trip flag khi không phải default, không xóa lịch sử. Home luôn hợp lệ và currency selectable khác có thể được ghi nhận khi lưu expense, không đổi trip settings. Đổi date range không xóa hay tự dời ngày khoản chi; hiển thị các nhóm/ngày liên quan và cảnh báo stage/date mismatch, không coi mọi khoản chuẩn bị trước lịch trình là lỗi. Mỗi sửa đổi có version chống ghi đè.

## User stories chính

- Tôi tạo space “Chengdu · Winter 2026”, home VND, trip CNY, chọn lịch trình và ngân sách bằng VND.
- Tôi nhập “Lẩu Trùng Khánh”, 800 CNY, thêm số 3.040.000 VND ngân hàng đã trừ; app suy ra 3.800 VND/CNY.
- Một lần khác tôi chỉ nhập 800 CNY và rate 3.800; app tính 3.040.000 VND. Không nhập cả hai thì app đề xuất quote API có ngày nguồn.
- Tôi chụp món ăn trong cùng form, vẫn lưu được khoản chi nếu ảnh thất bại và thử lại riêng.
- Tôi mời partner làm editor; họ thấy cùng bảng chi tiêu nhưng không đọc được API key hoặc thay settings owner.
- Tôi nhắn “ăn lẩu trùng khánh 800 tệ, ngân hàng trừ 3 triệu 40 nghìn”; AI chuẩn bị thẻ khoản chi để tôi kiểm tra. Nếu chỉ viết “3 triệu40” còn mơ hồ thì AI hỏi lại, không tự đoán hoặc tự lưu.

## Chỉ số nghiệm thu sản phẩm

Người dùng mới hoàn thành setup đầu tiên không cần tài liệu; người dùng quen lưu khoản không có ảnh trong ≤20 giây qua thử nghiệm usability; các flow chính dùng được bằng một tay ở mobile. Mục tiêu thời gian cần đo với người dùng thử, không được công bố như kết quả đã đạt. Chấp nhận release khi mọi case P0 trong QA qua, không có truy cập chéo space và không có credential lộ qua browser/AI/log.

## Auth tiềm năng

Username/email/password, emailOTP/magic link, provider OAuth khác và account linking không thuộc v1; [docs25](25-auth-extensibility-and-roadmap.md) giữ activation gates và ranh giới module để bổ sung không đổi Auth UUID hoặc tenant model.
