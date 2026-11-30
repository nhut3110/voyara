# Service readiness — 2026-11-30

**Triển khai mới nhất — 2026-11-30:** https://voyara-nhut3110.vercel.app đã Ready, GitHub nhut3110/voyara main tại 11dbb1c. Supabase có 5 migrations, RLS và private buckets; production runtime dùng keyring v2 và transaction pooler6543 với TLS xác minh. Turnstile đã có localhost + hostname production. Google Branding có home/privacy đúng URL; Audience vẫn Testing, hộp thoại Publish chờ xác nhận cuối. AI mặc định và Sheets tắt. Bằng chứng: [deployment](evidence/production-deployment-2026-11-30.json), [security review](29-security-review-and-deployment.md). Các đoạn bên dưới là lịch sử trước triển khai.

**Bổ sung local PostgreSQL:** DATABASE_URL session pooler đã kết nối TLS thành công bằng explicit read-only transaction; DIRECT_URL cũng lưu từ dashboard nhưng chưa probe IPv6. Credentials ở ignored .env.local0600. Chưa apply migration/DDL; [docs28](28-local-postgres-connection.md) và [evidence](evidence/postgres-local-connection-2026-11-30.json).

**Trạng thái mới nhất — Google-only v1:** Google Web client đã tạo và provision; Supabase chỉ enable Google, Email/OTP/Phone/anonymous/manual linkingOFF; Site URL/callback devHTTPS đã save. Credential trong private services env0600. Public publishing **chưa xong**: Google External/Testing, Publish app disabled yêu cầu complete Branding; không tester workaround. SMTP/password/username là roadmap theo docs25, không còn là thiếu service v1. Các mục dưới là lịch sử có thời điểm cập nhật; [docs24](24-auth-provisioning-and-public-launch.md) và [evidence](evidence/google-only-auth-config-2026-11-30.json) phản ánh lần xác minh hiện tại.


## Đã cấu hình tại máy dev

- `.env.local`: public frontend values, chưa có Turnstile site key.
- `.env.server.local`: project URL/ref Supabase `xpvdekrjktbhxjkmmbxv`, existing publishable/secret keys và legacy keys tương thích, application key rings độc lập cho session/invite-context/recovery/cursor; file mode0600, ignored, không có secret trong template.
- `.env.services.local`: checklist SMTP/CAPTCHA/redirect, chưa có sender/password/secret thực.

Key hiện đại đã được lấy từ UI của đúng project và lưu trực tiếp vào file, không đưa key vào transcript. Các bước truy cập chỉ đọc và tạo env cục bộ; chưa deploy Edge Functions, apply schema/policies hoặc tạo bucket.

## Supabase đã kiểm chứng

Project Free, healthy, Tokyo (`ap-northeast-1`). Auth health200; publishable key gọi Auth settings200, email/password provider bật và signup không bị disable. Secret key gọi REST metadata200; legacy service role cũng hoạt động. REST root/introspection từ public key bị từ chối vì endpoint đó yêu cầu secret; đây không phải bằng chứng public key bị sai.

Storage list buckets200, hiện có0bucket. Các bucket private, Vault grants, RLS/RPC, session enforcement, SMTP/CAPTCHA và schema trong spec vẫn cần triển khai/kiểm thử. Kiểm tra health/API key không chứng minh các quyền ứng dụng đã có.

Supabase dashboard cảnh báo legacy API keys sẽ retired đầu2027. Modern publishable/secret keys đã lưu và kiểm chứng, ưu tiên khi implement SDK. Sau quyết định dùng Next.js/Vercel, keys được cấu hình tường minh trên Vercel, không trông đợi Supabase Edge built-ins. User-JWT/RLS path vẫn bắt buộc; không dùng secret key cho mọi tenant query.

## NVIDIA — ứng viên cho default AI thử nghiệm

- Model: `nvidia/nemotron-3.5-bolt-e4b`.
- Base URL: `https://integrate.api.nvidia.com/v1`.
- [Model page](https://build.nvidia.com/nvidia/nemotron-3.5-bolt-e4b) hiển thị Free Endpoint available, function calling supported, structured output supported.
- Account UI tại thời điểm kiểm tra hiển thị **up to40requests/minute**, có thể thay đổi theo model/tải. Đây là hạn mức account/provider, không phải40RPM riêng cho mỗi user của Voyara.
- Local env đã chọn URL/model/registry NVIDIA; `AI_DEFAULT_ENABLED=false`, key riêng do user tự tạo đã được lưu vào root .env.local với quyền0600. Không tạo key mới, không thay hai key cũ. Live probe connectivity đã chạy; kết quả behavioral gate bên dưới chưa đạt.
- Free user cooldown vẫn5000ms/account; bổ sung đề xuất account-wide provider budget30RPM để có headroom dưới40RPM upstream, dùng chung mọi user/space và bao gồm internal follow-up. Các giá trị này hiện là env/spec, chưa có limiter runtime.

Env thử nghiệm thêm `AI_DEFAULT_ALLOWED_ENVIRONMENTS=development,test`, `AI_DEFAULT_DATA_POLICY=synthetic_only`, `AI_DEFAULT_MAX_REQUESTS_PER_MINUTE=30`. Khi code, startup/execution phải enforce policy, không coi việc có các biến env là đã enforce.

[NVIDIA terms](https://developer.nvidia.com/legal/terms), mục6–7: user-content restrictions có confidential/personal/sensitive data nếu không được cho phép qua Product Agreement; trial/promotional offering có thể dừng/đổi điều kiện. Vì vậy chỉ test bằng dữ liệu giả, không mặc định gửi chi tiêu cá nhân thật hoặc coi đây là nguồn production miễn phí vô hạn. Tính năng provider phù hợp production phải được review điều khoản/cam kết dữ liệu trước khi bật cho dữ liệu thật.

Live probe còn phải thực hiện: `/models` có model được chọn; chat phản hồi tiếng Việt; function calling với schema expense của Voyara; xử lý strict-schema/capability chính xác. Đã chạy smoke trên dữ liệu giả ở cập nhật dưới; không claim tất cả probes PASS.

## Còn thiếu để chạy toàn bộ sản phẩm

1. NVIDIA credential đã có và connectivity được xác nhận; model cần vượt behavioral validation về stage/currency/money trước bật default.
2. Email sender của Supabase Auth cho verify/reset: dev có thể dùng sender mặc định trong giới hạn Supabase; public launch cần sender/SMTP phù hợp. Không cần Resend API hoặc email invite nữa.
3. Turnstile site key/secret và host allowlist.
4. Hosting/domain HTTPS cho redirect và same-origin BFF; local HTTPS khi dựng app.
5. Implement/deploy schema, RLS, private buckets, Vault privileges và BFF theo OpenSpec. Nếu dùng CLI migration/deploy sẽ cần project-link authentication phù hợp; không đưa CLI access token/DB password vào frontend env.

Chưa mua dịch vụ, nâng plan, tạo user/member, gửi email hoặc thay đổi cấu hình auth/database của project trong bước này.

## Cập nhật stack Next.js/Vercel

Các tên file trong bản ghi cấu hình ban đầu ở trên là lịch sử. Current source là **root `.env.local`** gồm public NEXT_PUBLIC values và server-only keys; `.env.services.local` là checklist. File `.env.server.local` cũ đã được backup riêng và bỏ khỏi project. Không tạo Vercel deployment, đổi cloud project hoặc bật NVIDIA trong bước chuyển stack này. Xem docs/19-nextjs-vercel.md.

## Native Turnstile và Google — trạng thái hiện hành

Giữ Turnstile native, không chuyển sang reCAPTCHA v2. Chưa có site key/secret thực, chưa bật CAPTCHA protection hoặc cấu hình Google provider trên Supabase; các biến AUTH_* trong services checklist chỉ mô tả cấu hình cần provision. Không coi AUTH_CAPTCHA_ENABLED=true là đã bật bảo vệ.

Cần Turnstile keys/host allowlist và Google Cloud OAuth Web client ID/secret. Google Cloud redirect URI là `https://xpvdekrjktbhxjkmmbxv.supabase.co/auth/v1/callback`; Supabase redirect allowlist dùng app callback `https://localhost:3000/auth/callback` ở dev và exact HTTPS production callback khi có domain. Google client secret chỉ provision ở Supabase provider, không public env. AUTH_GOOGLE_ENABLED=false cho đến khi cấu hình và kiểm chứng.

Username/password vẫn cần email verification/reset delivery. Trước public launch phải chạy AUTH-01..06, đặc biệt direct Supabase signup thiếu/giả/reuse token, native rate limits và Google PKCE/linking; hiện chưa có bằng chứng runtime cho các gate này.

## Optional Google Sheets — chưa provision

Chưa tạo integration OAuth client, enable Sheets/Drive/Picker APIs, lấy Picker key/app ID, grant user Google, file spreadsheet hoặc scheduler secret. Chưa enable Cron/pg_net hoặc deploy worker/outbox. Nhóm env mới chỉ ở templates, GOOGLE_SHEETS_ENABLED=false; private runtime env và cloud không bị sửa trong bước docs. Nguồn/provider có khả năng hỗ trợ không đồng nghĩa project hiện có đã sẵn sàng. Xem docs23 cho credential/callback riêng và release gates.


## NVIDIA credential và synthetic probe — cập nhật2026-11-30

User tự tạo key Voyara trong NVIDIA dashboard và yêu cầu copy vào env. Đã lưu AI_DEFAULT_API_KEY trong ignored root .env.local, mode0600; không dùng clipboard, không đưa key vào docs/evidence hoặc template, không tạo/rotate/revoke key. UI chỉ đọc key đã cấp và đóng modal sau lưu.

/models trả200 và có nvidia/nemotron-3.5-bolt-e4b; chat tiếng Việt200 với nội dung khớp. Tool call với schema propose_expense strict trả200, đúng tool name và đầy đủ keys. Tuy nhiên hai trial không bảo toàn expense_stage; trial thứ hai tiền CNY38 và debit145000VND đúng nhưng trả after_trip thay vì during_trip. Đây là behavioral failure, không lỗi credential. Giữ AI_DEFAULT_ENABLED=false; development/test + synthetic_only policy và cooldown5000ms giữ nguyên. Không thay provider/model hoặc tự bật production.

Bài test tiếp theo định gửi đầy đủ prompt nội bộ bị automatic approval review từ chối do disclosure risk; request đó không được chạy. Không thử đường vòng. [Sanitized smoke evidence](evidence/nvidia-provider-smoke-2026-11-30.json) chỉ có status/metrics/checks, không credential hay full prompt. Chưa có BFF/dispatcher/human-review UI runtime để claim provider integration hoàn chỉnh.


## Turnstile cloud / Google project — cập nhật mới nhất2026-11-30

Đã tạo Voyara Auth widget Managed/localhost/no pre-clearance; keys lưu private env0600. Đã bật native CAPTCHA Turnstile trên đúng Supabase project; missing/fake token direct signup đều400/captcha_failed, không session. Các ghi chú “chưa có key/chưa bật CAPTCHA” phía trên là lịch sử, được cập nhật bởi mục này. Chưa test valid token/replay hoặc app UI.

Đã tạo project Google Voyara (voyara-516307) theo lựa chọn user vì project cũ thiếu quyền. Consent form External đã chuẩn bị nhưng automatic approval review từ chối accept User Data Policy dù user đã xác nhận; cần user thực hiện bước này trực tiếp. Chưa có OAuth client/secret, chưa publish production hoặc enable Google provider. Callback/danh sách steps và deployment matrix ở [docs24](24-auth-provisioning-and-public-launch.md). Domain production chưa có; không claim public Google Login sẵn sàng.

## Live integration update 2026-11-30

Google OAuth audience is External/In production. Sheets/Drive APIs and local3100/production callbacks are configured. Local drive.file grant created a real test spreadsheet; backfill, AI expense insert and owner edit v2 reached five stable rows, pending0. Picker existing-file flow is not provisioned. Local default AI Mistral generated/committed a synthetic38CNY manual-rate draft; production integration env and retry scheduler still require release verification. Earlier disabled/testing notes above describe the prior milestone.
