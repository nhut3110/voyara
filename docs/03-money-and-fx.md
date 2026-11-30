# Money và FX — hợp đồng bắt buộc

## Catalog tiền tệ

Nguồn mã chuẩn là danh sách hiện hành ISO 4217 do SIX duy trì, không phải danh sách currency mở rộng của một API FX. Snapshot lấy ngày 2026-11-30, XML ghi publication 2026-09-17. JSON fact catalog trong `docs/contracts/currencies.json` chứa toàn bộ mã hiện hành có trong nguồn, numeric code dạng chuỗi giữ số 0 đầu, minor units và territory names. Các đơn vị kim loại/fund/test/no-currency được giữ để nhận diện nhưng `selectable=false`; chỉ fiat/travel tender được chọn. Không tạo mã riêng `YUAN`, `RMB`, `CNH` trong ledger; tiền Nhân dân tệ là **CNY**. Alias nhập tự nhiên “tệ”, “yuan”, “nhân dân tệ”, “RMB” → CNY khi ngữ cảnh đủ rõ.

Snapshot là allowlist version hóa, không tải catalog mới vào frontend theo mỗi request. Mã mới/đổi minor units cần migration và review; giao dịch cũ giữ currency scale snapshot để không thay đổi giá trị lịch sử. Không xóa mã đã được dùng khi chuẩn thay đổi. Tên hiển thị dùng Intl.DisplayNames khi browser hỗ trợ, fallback tên trong catalog; tiền tệ luôn kèm ISO code.

## Kiểu dữ liệu và chiều rate

Tất cả **amount lưu bằng integer minor units**, JSON là decimal string; Postgres `numeric(20,0)` với check `0 < amount_minor <= 1000000000000000`. Không dùng JS float cho tính tiền; frontend dùng thư viện decimal được kiểm chứng và backend Postgres numeric là nguồn quyết định.

`F`: amount foreign theo major units; `H`: amount home theo major units; `r`: **home major / foreign major**. Luôn `H = F × r`, `r = H / F`. Với CNY/VND: `800 × 3800 = 3040000` VND. CNY có 2 minor digits, VND có 0. Rate input dương, tối đa 12 chữ số sau dấu thập phân, tối đa 10^12; lưu `numeric(38,18)` cho rate snapshot và dùng độ chính xác nội bộ ≥50 significant digits khi chia ở application layer. DB không dùng float.

Tính rate từ amount paid không được làm thay đổi H chính xác người dùng nhập: H là giá trị authoritative, r được làm tròn để hiển thị/lưu tham chiếu. Khi nhân từ r, chỉ round **một lần**, HALF_UP về minor units của home. Không round từng bước trung gian, không tính tổng bằng giá trị hiển thị đã rút gọn. Rate hiển thị tối đa 6 decimals có nút xem đủ; rate dùng tính giữ precision snapshot.

## FX modes

Payload gửi **một tagged source** trong `fx_input`, không gửi cả home paid và rate làm nguồn ngang hàng:

| Mode | Đầu vào người dùng | Kết quả server |
|---|---|---|
| `home_paid` | F, exact `home_paid_minor` | H đúng đầu vào; suy ra r = H/F; không gọi API |
| `manual_rate` | F, r | H = rounded(F×r); không gọi API |
| `api_quote` | F, quote ID hợp lệ do server cấp | H = rounded(F×r_quote); lưu provenance bất biến |
| `identity` | Currency foreign = home | H=F, r=1; override không được phép |

Trong form cả hai dòng trống → resolve quote qua server và chuyển thành mode `api_quote`; không để server nhận một rate do client tự gọi API rồi tự xưng là quote tin cậy. `api_quote` cần quote ID gắn với space/cặp currency/date context; server không tin con số rate client gửi.

Các computed fields không được tính là user override. Khi user sửa dòng home → `home_paid`; khi sửa dòng rate → `manual_rate`; “Dùng mặc định” xóa override → `api_quote`. Sửa F khi mode home_paid: giữ H và tính lại r; mode manual_rate: giữ r và tính lại H; mode api_quote: giữ quote còn hợp lệ của cùng cặp/ngày, tính lại H. Sửa currency/ngày làm vô hiệu quote cũ và cần resolve mới. Nếu API payload có hai nguồn hoặc mode/fields không khớp → 422 `FX_INPUT_CONFLICT`.

Không có F=0, H=0 trong expense bản đầu, âm, overflow, rate≤0, amount có quá minor digits. Khoản hoàn tiền/signed adjustment thuộc extension tương lai; không gán số âm vào expense để giả lập. Phí ngân hàng có thể nhập thành khoản riêng; nếu user nhập tổng debit trong home paid thì rate suy ra là **effective rate gồm phí**, không phải khẳng định rate niêm yết của ngân hàng.

## Provider mặc định

**Frankfurter v2**: `GET https://api.frankfurter.dev/v2/rates?base=CNY&quotes=VND&expand=providers`. Đã kiểm chứng trả CNY→VND với observed date và providers. Currency catalog v2 có cả VND và CNY; không dùng giả định v1 chỉ có currencies của ECB. Default blended feed là rate tham khảo, không phải rate giao dịch thẻ hay live quote. Không cần API key theo tài liệu chính thức tại thời điểm nghiên cứu; không có SLA đảm bảo.

Quote service chỉ gọi host/path provider cố định. Cache theo provider + base + quote + requested date + dataset policy; latest TTL 60 phút, coalesce request đồng thời, timeout 5 giây, tối đa 1 retry với jitter khi timeout/5xx. Không retry 4xx/429 liên tục; circuit breaker sau 5 failure/60 giây, mở 60 giây. Lưu response normalized rate, observed date, fetched_at, provider metadata, requested date, catalog version. Không cần giữ toàn bộ payload không giới hạn.

Ngày chi hôm nay theo timezone space → latest; ngày chi quá khứ → lịch sử `date=YYYY-MM-DD`, chỉ chấp nhận observation date ≤ ngày yêu cầu. Weekend/holiday có thể nhận ngày gần nhất trước đó; hiển thị ngày nguồn thực. Khoản chi thực tế không được ghi ngày tương lai theo timezone space; ngày chuyến đi có thể tương lai. Khoản ngoài trip date range được phép; preparation trước start và after_trip sau end là bình thường, không cảnh báo mỗi lần. Chỉ warning/review khi stage không khớp quan hệ ngày dự kiến theo docs22.

Freshness: latest fetched trong 60 phút và observed lag ≤72 giờ được dùng bình thường; fetched cache quá TTL có thể dùng stale trong outage chỉ khi observed lag ≤7 ngày và user xác nhận “Dùng tỉ giá cũ”; >7 ngày hoặc không có pair thì yêu cầu rate/home paid thủ công. Lịch sử dùng requested_date−observed_date, không lấy hôm nay làm tuổi; lag >72 giờ cũng cần xác nhận, >7 ngày yêu cầu nhập tay. Quote preview hết hạn sau 15 phút: submit yêu cầu quote mới và user review nếu số tiền thay đổi; không âm thầm thay H đã nhìn thấy. API observation ngày tương lai, giá trị không hữu hạn/≤0/sai cặp hoặc không đúng shape phải bị loại.

**Fallback vận hành**: cache có xác nhận rồi nhập tay. Không tự đổi sang provider khác trong bản đầu. ExchangeRate-API open endpoint đã kiểm chứng có CNY/VND nhưng yêu cầu attribution và cấm redistribution; chỉ là lựa chọn dự phòng qua ADR/terms review sau này, không bật ngầm. Nếu được tích hợp, giữ attribution bắt buộc và không làm public raw-rates API.

## Lưu ledger và chỉnh sửa

Mỗi expense lưu foreign/home currency, currency scale, hai integer amounts, rate, mode, quote ID nếu có, observed date/provider nếu API, created/updated timestamps và version. API rate đổi sau đó **không cập nhật giao dịch cũ**. Sửa tên/category/note/image không reprice; sửa amount/currency/ngày phải review FX theo mode. Nếu chuyển ngày nhưng giữ home_paid/manual_rate, nguồn tay giữ nguyên; api_quote phải resolve theo ngày mới. Owner không đổi home currency sau giao dịch đầu tiên, dù đã xóa mềm toàn bộ; tránh báo cáo trộn đơn vị.

Quote ID không phải permission token. Membership được kiểm tra lại khi đọc quote và khi save. Quote snapshot API mặc định là dữ liệu dùng chung không chứa expense; quote grant theo space có thời hạn, không cho caller tự tạo provenance.

## Vectors bắt buộc

Xem `docs/contracts/money-vectors.json`: 800 CNY/3.040.000 VND → r=3800; 800 CNY/r=3800 → 3.040.000 VND; 0, 01 CNY/r=3500 →35 VND; 0, 01 CNY/r=3550 →36 VND (HALF_UP); 1000 JPY/r=0, 0067 →6, 70 USD; 12, 345 KWD/r=3, 25 →40, 12 USD; identity VND; conflict; zero; quá minor digits; stale quote; tổng giữ nguyên khi FX API thay đổi.

## Original currency và stage bổ sung

`foreign` trong tên field là **original currency**, có thể bằng home và không phải luôn tiền nước đến. Mọi expense stage dùng home hoặc currency selectable; original=home bắt buộc identity, không quote/rate override. Prep/after mặc định home, during mặc định trip currency; stage-only edit không reprice. Usage currency ngoài trip được ghi nhận atomically, không sửa default/settings. Khoản chuẩn bị đầu tiên vẫn freeze home. Ngày quote là ngày thanh toán thực tế, không ngày bay/check-in tương lai; docs22 bổ sung nghĩa UX, giữ nguyên các công thức và bounds hiện tại.
