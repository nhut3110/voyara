# Analytics, chart và CSV

## Một nguồn dữ liệu

Chỉ active expenses (`deleted_at IS NULL`) trong authorized space; tổng tiền dùng **saved `amount_home_minor`**, không quy đổi lại từ API hiện tại. Server aggregate bằng numeric, gửi strings về frontend. UI chart chuyển số sang representation để vẽ chỉ sau bounded scale normalization; tooltip/table giữ số canonical. Không cộng 800 CNY với 100 USD thành “900”. Tất cả native breakdown nhóm riêng currency.

Filter contract thống nhất: date_from/date_to inclusive theo expense date, category slugs, payer keys (member hoặc normalized external name), creator IDs, currency codes, FX modes, expense_stages (omitted=all); validate mọi filter thuộc catalog/space. Overview và aggregate analytics mặc định cả space/cả ba stage, mọi ngày; daily trip chart mặc định during_trip + trip range với nhãn rõ. Cùng filter → cùng count/tổng ở cards, charts, expense drilldown và CSV; response có filter fingerprint, data_version/as_of để frontend không trộn responses trước/sau mutation. Pending AI drafts/failed uploads không tính vào expense count.

## Bộ chart bản đầu

| Chart/card | Nội dung và hành vi |
|---|---|
| Overview KPIs | Tổng home, số khoản, trung bình/khoản, budget còn lại nếu có, ngày đã trôi qua; exact numbers với currency code |
| Category distribution | Horizontal bar + optional donut; amount/%/count, top8 + “Khác” gộp phần còn lại; click drilldown; “Khác” tổng hợp không thay category Other thực |
| Spending by day | Bars theo expense day, zero-fill ngày không chi; chọn category stack nếu cần; ngày ngoài trip range đánh dấu |
| Cumulative spend vs budget | Running saved home total; budget line và planned linear guideline chỉ khi có budget/range; actual không được làm mượt gây hiểu sai |
| Budget pace | Remaining budget = budget − total active-space spending (kể cả trước/sau lịch trình); daily remaining guide chỉ khi còn ngày; hiển thị giả định |
| Payer breakdown | Tổng theo người chi: member, member đã rời space với snapshot label và external name theo normalized group riêng; không gộp member với free text chỉ vì trùng tên, không diễn giải thành nợ |
| Currency breakdown | Native totals riêng mỗi code + home subtotal; “800 CNY ≈ 3.040.000 VND” theo saved amounts, không live conversion |
| FX provenance | Số lượng/tổng theo actual home paid/manual/API/identity; ngày nguồn; không gán “bank fee” từ chênh lệch rate khi không có dữ liệu phí |
| Category trend | Daily/weekly stacked bars; tuần ISO Monday theo date-only; nhóm quá nhiều ngày sang weekly có nhãn aggregation rõ |
| Compare periods | Hai range cùng space, delta amount và count, % nếu previous>0; previous0 thì “Không có mốc so sánh”, không Infinity |
| Largest expenses | Top10 saved home amounts, title/category/payer/day, link detail; ties theo date/id ổn định |
| Optional country breakdown | Chỉ khi expense được gắn destination country cụ thể trong extension; **không có chart giả từ quốc gia mặc định của space** ở v1 |

Default trip length `N=(end-start)+1`. `elapsed = clamp(today_space-start+1,0,N)`; `remaining_days = N-elapsed` tính từ ngày mai. Nếu gợi ý “còn lại mỗi ngày” bao gồm hôm nay chưa kết thúc thì dùng `remaining_including_today = clamp(end-max(today,start)+1,0,N)` và ghi nhãn “từ hôm nay”; không trộn hai công thức. V1 chọn **bao gồm hôm nay** cho guide. Before trip guide=remaining budget/N; after end guide không hiển thị. Không budget thì tất cả budget metrics là null/“Chưa đặt ngân sách”, không 0. Budget vượt thì remaining âm, daily guide không gợi ý số tiền chi âm, hiện “Đã vượt …”.

Filter stats và overall budget không được trộn: dashboard budget card toàn space có nhãn, analytics filtered subtotal card khác; nếu budget reference line vẫn hiện với filtered chart phải ghi rõ budget toàn chuyến. Daily average default = filtered total / số ngày inclusive của selected range, kể cả ngày0; “trung bình ngày có chi” là metric riêng khi được chọn, không cùng nhãn.

## Quyền, performance và UX

Aggregate RPC chạy với user JWT/RLS hoặc SECURITY INVOKER; không aggregate bằng service_role rồi filter UI. User không có quyền không được biết count/tổng/tên category tùy chỉnh của tenant khác. Concurrent edits: mỗi response snapshot transaction nhất quán; sau mutation invalidate scoped query keys. Realtime có thể thêm sau, không thay authorization/check freshness.

Mobile ưu tiên bars, không chartlegend 20 mục chen chúc; table toggle cho screen reader; tooltip tap-to-pin; không dùng màu như tín hiệu duy nhất. Empty, loading, no-match, long title, >100% budget và huge amounts đều có layout. Max query366 ngày, range ngoài trip cho phép trong limit; export cả space capped50k. Mục tiêu p95 aggregate≤1s cho10k expenses/space trên staging được benchmark, chưa phải kết quả.

## Export

CSV gồm expense id, expense_stage, payment date, title, category, payer kind và display snapshot, original currency/amount, home currency/amount, FX mode/rate/observed date/provider, note (user opt-in), attachment presence; không có AI key/chats/invite tokens/email. CSV decimal canonical dấu chấm, currency code riêng, UTF-8 (BOM nếu option Excel); escape quotes/newlines và neutralize formula prefixes `=`, `+`, `-`, `@`, tab, CR ngay cả khi cell được quote. CSV amount canonical numeric chỉ được emit sau validate; user title/note/payer name luôn text-safe. Export metadata ghi timezone/filter/as_of/currency catalog version. Download reauthorize member; no public link; revoked member không tải queued result mới.

## Preparation và Sheets thống kê

Tổng toàn space=preparation+during_trip+after_trip; budget remaining trừ tất cả. Average trong chuyến chỉ dùng đúng during scope được gắn nhãn. Aggregate không date range cho toàn space không bị cap366ngày; daily chart vẫn chọn window≤366ngày. Cùng stages/date filters phải khớp count/totals/drilldown/CSV. Sheets mặc định full-space projection, không âm thầm dùng current UI filter; Google Summary lấy exact saved home values, không formula tái quy đổi. Chi tiết docs22/23.
