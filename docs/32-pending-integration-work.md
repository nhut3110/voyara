# Công việc để tiếp tục sau — 2026-11-30

Người dùng yêu cầu dừng đào sâu integration/manual test và chỉ sửa UI mobile + build để tự test.

Đã kiểm chứng trước khi dừng: hai Google accounts login local3100; WebSocket INSERT thật và presence; stale save bị chặn, partner giữ draft; Google Sheet nhận5rows và owner expense v2; AI Mistral tạo/lưu38CNY x3800=144400VND; metadata/budget, archive và unarchive space test. Build và77tests đã pass trước đợt chỉnh UI mobile cuối; không chạy lại test theo yêu cầu.

Còn lại:

- Chưa push/deploy đợt sửa hiện tại. Production vẫn commit6dcbe92; không coi local env là env Vercel.
- Vercel env import12biến tích hợp đang là bản nháp CHƯA Save. Menu đã bị đổi thành Preview trong lúc thao tác; tuyệt đối không Save trước khi chọn chỉ Production. File tạm0600 `/private/tmp/voyara-integration-production.env`; không commit file. Có thể bỏ form và import lại.
- Chưa chạy scheduler production `scripts/configure-sheets-scheduler.mjs`; chỉ chạy sau deploy worker/env cùng secret. Local retry worker đã được dừng trong build.
- Vercel CLI token cũ không hợp lệ. Auto-review từ chối mở CLI login mới; dùng browser đã đăng nhập hoặc xin xác nhận riêng nếu cần CLI. Không đổi Git global hay tài khoản gh toàn cục.
- Chờ xác nhận riêng để thử ghi đè tiêu đề khoản giả `[TEST RT] Trà · owner chỉnh` v2 bằng bản partner; auto-review đã chặn. Không tự ghi đè. Conflict detection đã xác minh.
- Lời mời Viewer email `jatsu3110@gmail.com` của space `[TEST] Lifecycle và lời mời` chỉ chuẩn bị form, chưa tạo; cần xác nhận rồi manual test inbox. Multi-use/email restrictions đã có SQL tests; chưa đủ manual coverage.
- Space lifecycle test ID826bb4aa-e3c7-4c33-994b-2edc39d695ef hiện active, metadata/budget đã sửa. Chưa manual soft-delete/restore. UI Đã xóa gần đây mới bổ sung, chưa manual test.
- Chưa manual custom AI credential/probe/Vault roundtrip, FX API automatic quote, Sheets delete tombstone/note toggle/structure conflict, reconnect/JWT renewal/revoked membership. Không tuyên bố các luồng này đã test.
- Google Picker cho tệp có sẵn chưa provision; UI Sheets hiện tạo tệp mới.
- Cần review khả năng tải/quota, cleanup presence cũ và production readiness trước phát hành rộng.

Bản UI mobile: header icon-first,5mục bottom nav, settings tabs1hàng, control48px/chevron20px centered, optional metadata collapse, filter gọn. Chỉ build; người dùng tự test browser/mobile.

## Cập nhật sau yêu cầu chỉ code và chuẩn bị cấu hình

- Đã thêm UI chọn spreadsheet có sẵn bằng Google Picker; cần bật Google Picker API, cấp browser key giới hạn referrer/API và điền `GOOGLE_PICKER_API_KEY`. `GOOGLE_PICKER_APP_ID` local đã được chuẩn bị từ OAuth client ID khi có tiền tố project number. Chưa provision key/cloud và chưa chạy Picker.
- Quota/HTTP429 cho Sheets được trì hoãn mà không tiêu hao số lượt thử; resync chủ động đưa dead letter về hàng đợi. Cron script có thêm cleanup presence, endpoint heartbeat có giới hạn theo user/space.
- Chưa chạy test, build, deploy hay cron sau các thay đổi trên theo yêu cầu hiện tại. Những bước manual trong danh sách trên vẫn cần thực hiện ở lượt sau.
- `npm run env:prepare-integrations` đã được thêm để tạo env production riêng, không ghi đè tệp đã tồn tại và dùng chính worker secret hiện có; tệp import cũ vẫn cần kiểm tra/cập nhật thủ công trước khi dùng.

## Cập nhật cấu hình dịch vụ

- Google Picker API đã bật trong project `voyara-516307`. Key `Voyara Picker Browser` đã tạo với giới hạn Google Picker API và HTTP referrer localhost:3100 + voyara-nhut3110.vercel.app.
- Vercel Production đã lưu các biến tích hợp AI/Sheets cùng Picker key và project number; flags AI/Sheets đã bật. Vercel yêu cầu deployment mới để env có hiệu lực; chưa deploy trong lượt cấu hình.
- Supabase Vault đã nhận worker secret. Cron `voyara-sheets-retry` tạo trạng thái paused; `voyara-presence-cleanup` đang active 15 phút/lần. Chỉ kích hoạt retry sau khi deploy worker và xác nhận env tương ứng.
- `.env.local` đã có Picker project number nhưng chưa điền Picker API key. Công cụ tự động từ chối quyền điều khiển VS Code khi đang chuẩn bị cập nhật; không coi local Picker là đã cấu hình đầy đủ.
