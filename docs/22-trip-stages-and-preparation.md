# Chi phí chuẩn bị và các giai đoạn chuyến đi

Trạng thái: bổ sung scope trước implementation, chưa có schema/UI chạy thật. Tất cả giai đoạn dùng chung ledger, permissions, money contract và category catalog; không tạo sổ tiền riêng khó cộng tổng.

## 1. Trải nghiệm và ví dụ

Trong Khoản chi có segmented filter shadcn: **Tất cả / Chuẩn bị / Trong chuyến đi / Sau chuyến đi**. Trong mỗi nhóm vẫn xem được theo ngày thanh toán thực tế. Overview có tổng toàn chuyến và breakdown ba giai đoạn. Chuyến đi tương lai vẫn thêm khoản chuẩn bị ngay được.

Ví dụ home VND, trip CNY:

| Khoản | Giai đoạn | Ngày ghi | Input | Lưu |
|---|---|---|---|---|
| Visa | Chuẩn bị | Ngày thanh toán visa | 1.500.000 VND | Identity; home=original, rate1 |
| Vé máy bay | Chuẩn bị | Ngày mua vé | 6.200.000 VND | Không phải nhập CNY hoặc gọi FX |
| Khách sạn trả trước | Chuẩn bị | Ngày ngân hàng trừ | 800 CNY + 3.040.000 VND thực trả | home_paid, effective rate3800 |
| eSIM mua bằng USD | Chuẩn bị | Ngày mua | 10 USD + rate25.000 VND/USD | 250.000 VND; không đổi trip default CNY |
| Ăn lẩu | Trong chuyến đi | Ngày trả tiền | 800 CNY | Quote theo ngày hoặc nguồn tay |
| Phí hành lý bổ sung | Sau chuyến đi | Ngày thực sự thanh toán | 200.000 VND | Identity; vẫn tính tổng chuyến |

Đây là các khoản **đã trả**. Chi phí dự kiến/chưa thanh toán, hoàn tiền, khoản âm, đặt cọc cần theo dõi hoàn trả và nghĩa vụ nợ là extension riêng. Không gán ngày tương lai để giả lập dự toán. Mua vé hôm nay cho lịch trình tháng sau: expense_date là hôm nay, không phải ngày bay; tên/note có thể ghi ngày sử dụng.

## 2. Expense stage và ngày

Thêm `expense_stage` enum `preparation | during_trip | after_trip` bắt buộc ở canonical record. Đây là phân loại ý nghĩa do người dùng xác nhận, độc lập với category và ngày. Không suy ra stage mỗi lần query; đổi lịch trình/ngày không tự chuyển stage hoặc reprice tiền.

Default khi mở form từ tab cụ thể là stage của tab; từ Tất cả dùng ngày đã chọn so với lịch trình: trước start→preparation, trong range→during_trip, sau end→after_trip. Luôn hiện chip/Select để sửa. Chỉ gợi ý một lần khi tạo; đổi expense_date hiện gợi ý chuyển nhóm, không tự ghi đè lựa chọn tay. Stage nằm ngoài quan hệ ngày dự kiến vẫn cho lưu sau warning có review; ví dụ quyết toán phí sau chuyến đi có thể được gán “Trong chuyến đi”. Direct API có `acknowledge_stage_date_mismatch` explicit cho trường hợp warning, không thể bypass date≤today hoặc financial validation.

PATCH bỏ qua stage→giữ nguyên; đổi stage-only không đổi FX/grant/amounts. Khi chỉnh ngày: home_paid/manual_rate giữ nguồn như docs03; API quote phải resolve lại. Currency/home freeze bắt đầu từ **bất kỳ khoản chi đầu tiên**, kể cả chuẩn bị. Chuẩn bị không phải đường né quota, permissions hoặc immutability.

Vì chưa có baseline deployed, create API mới yêu cầu expense_stage; dữ liệu fixture/migration nếu có phải backfill một lần theo ngày và record migration version, không thực hiện phân loại động. Giữ tên API `foreign_currency`/`amount_foreign_minor` để tương thích money contract, nhưng UI gọi là **Tiền tệ khoản chi / Số tiền**, vì original có thể chính là home.

## 3. Currency linh hoạt, không ép tiền nước đến

- Home currency luôn hợp lệ cho mọi khoản, kể cả không nằm trong danh sách trip currencies. Không tiêu hao giới hạn1–10 trip currencies.
- Stage preparation/after_trip mặc định home; during_trip mặc định trip default. Có nút chuyển nhanh “VND · tiền nhà” / “CNY · tiền chuyến đi” và combobox searchable toàn catalog selectable để chọn currency khác.
- Mọi stage đều có thể dùng **bất kỳ currency selectable**; stage không khóa tiền tệ. Server kiểm catalog/scale, không cho unknown code/metals/test units. Currency khác home/trip được ghi nhận là currency đã dùng của space trong cùng save transaction, không trao editor quyền sửa trip settings.
- `space_currencies` tách `is_trip_currency` và usage/history; home luôn thuộc allowed union. Setup cap10 chỉ đếm rows is_trip_currency=true, default phải thuộc nhóm này. Currency gắn với expense lịch sử không bị xóa; owner có thể bỏ trip flag khi không còn là default, usage vẫn giữ. Không loại currency từng dùng để làm expense mất render/không sửa được.
- Khi original=home: server bắt buộc identity, H=F/r1, không quote/API/provider metadata; ẩn cả hai dòng FX và hiện “Đã ghi bằng VND”. Số tiền vẫn phải dương, đúng minor units và bounds. Khi khác home dùng đủ home_paid/manual_rate/api_quote như cũ, không bỏ trường original currency ở DB.
- Currency vừa chọn trong form không âm thầm đổi default của space hoặc default theo stage. Chuyển currency reset dữ liệu FX không còn phù hợp và yêu cầu review, không tái diễn giải số tiền cũ mà không báo.

## 4. Data/API và quyền

`public.expenses` thêm expense_stage, stage_date_mismatch_acknowledged (bool); revision/audit ghi thay đổi stage/date/currency và version, không note raw. Index `(space_id,expense_stage,expense_date DESC,id DESC)` partial active. Save RPC tạo usage currency sau authorization trong cùng transaction; clients không INSERT currency rows trực tiếp. Category hoạt động ở mọi stage, không cần catalog mới. Editor vẫn chỉ sửa khoản mình tạo, viewer chỉ đọc.

Create/preview/PATCH nhận expense_stage; mismatch acknowledgement là write input được server kiểm theo ngày/lịch trình lúc submit, response có warning code. PATCH partial giữ nguyên field không gửi; expected_version/idempotency như cũ. GET expenses/analytics/drilldown/CSV thêm `expense_stages` array (omitted=all; empty/unknown→422); filter fingerprint/cursor bao gồm sorted stage list. Backend không mặc định loại prep chỉ vì nằm ngoài start/end.

AI19tools không cần thêm tool mutation: expense proposal shapes thêm nullable expense_stage (null→hỏi/đề xuất theo ngữ cảnh, không tự commit), read aggregate/list tools thêm stages filter. `get_space_context` trả home/trip defaults và stage semantics. “Mua visa1triệu5” có home VND rõ→draft preparation/VND/identity; “vé800” không rõ currency/ngày→hỏi, không đoán là CNY chỉ vì trip ở China. Ngày trả chưa rõ cũng không tự lấy ngày bay. Mọi proposal vẫn cần human confirmation, bao gồm warning review.

## 5. Analytics và ngân sách

Tổng chi toàn space và budget remaining mặc định gồm **cả ba stage**, mọi ngày thực trả. Overview có Preparation/During/After subtotals; sum chính xác bằng tổng toàn chuyến. User không phải chọn date range trip mới thấy khoản visa/máy bay. Category/payer/currency/FX breakdown dùng cùng stage filter.

Daily trip chart mặc định stage=during_trip + range start/end, ghi rõ “Chi trong lịch trình”. Trip daily average/pace dùng đúng during_trip subtotal cho metric ghi “Trong chuyến đi”; không chia tiền vé tháng trước vào chi trung bình từng ngày đang đi mà không nhãn. Global budget remaining vẫn trừ tất cả stages, kể cả trước/sau range. Guide = remaining global budget / remaining trip days với nhãn “Ngân sách còn lại từ hôm nay”, không gọi nó là trung bình thực chi.

Bộ lọc đổi stage không ngầm đổi date range; nếu range cũ loại prep, hiện chip phạm vi và CTA “Xem mọi ngày chuẩn bị”. Aggregate totals/category/payer toàn space cho phép không date range; daily chart có range≤366ngày như cũ, cần chọn window khi lịch sử dài hơn; không tự vẽ zero-fill hàng năm. CSV/Sheets xuất expense_stage và ngày thực trả. Pending planned costs không nằm trong ledger/totals.

## 6. Acceptance — PREP-01..07

1. PREP-01: space homeVND/tripCNY, visa1.500.000VND trước start→identity, không FX call; total/budget/CSV đều gồm khoản này.
2. PREP-02: editor chọnUSD từ catalog→save hợp lệ và usage được ghi; không đổi trip default/settings; invalid currencies hoặc tự insert rows vẫn bị chặn.
3. PREP-03: đổi ngày/lịch trình không tự stage change; stage-only PATCH không reprice; mismatched dates cần acknowledgement và future expense vẫn bị từ chối.
4. PREP-04: khoản prep đầu tiên freeze home currency; soft delete không mở khóa; owner/editor/viewer/tenant matrix vẫn nguyên.
5. PREP-05: total=prep+during+after theo saved home; stage/date filters, cursor, drilldown, CSV và Sheets khớp; budget không bỏ các khoản trước start.
6. PREP-06: AI nhận visa/VND, currency mơ hồ và ngày thanh toán khác ngày sử dụng; proposal null stage hỏi/review và human-confirmed save, không ledger write tự động.
7. PREP-07: mobile form đổi stage/currency, ẩn FX identity, keyboard và số lớn theo design system; daily average không trộn scope ngầm.
