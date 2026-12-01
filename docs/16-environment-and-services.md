# Environment và các service cần chuẩn bị

Trạng thái 2026-11-30: Next.js App Router đã triển khai trên Vercel tại https://voyara-nhut3110.vercel.app. Runtime env chỉ cho Production; application key rings đã chuyển sang v2. Templates giữ placeholder; xem [security/deployment review](29-security-review-and-deployment.md) và service readiness để biết giới hạn đã kiểm chứng.

## Danh sách dịch vụ

| Service | Chuẩn bị gì | Bắt buộc / mục đích |
|---|---|---|
| Supabase | Project URL, keys phù hợp server, region/plan; Auth, Postgres, Storage và Vault | Bắt buộc khi chạy bản có backend; local CLI có thể dùng trước |
| Hosting web | Vercel project, HTTPS domain, Next.js App Router và Node.js Route Handlers cùng origin | Bắt buộc khi deploy; Deploy native Next.js trên Vercel, không static export hoặc rewrite sang Supabase Edge Functions |
| Auth email sender (future) | Chỉ chuẩn bị khi mở username/email/password hoặc emailOTP trong roadmap | Không bắt buộc cho Google-only v1; không cần mua domainSMTP |
| Cloudflare Turnstile | Public site key, secret, allowed app hosts | Auth chống abuse và app challenge khi áp dụng; không cần mua CDN để chỉ dùng Turnstile |
| Default AI provider | OpenAI-compatible HTTPS base URL, API key, model ID hỗ trợ tools | Operator chuẩn bị để user dùng AI khi space chưa có provider riêng; tắt vẫn dùng ledger thủ công được |
| Frankfurter v2 | Không cần API key theo tài liệu đã kiểm chứng | FX mặc định; server cache/provenance, không phải dịch vụ trả phí bắt buộc |

Không cần Cloudinary hoặc Redis trong thiết kế hiện tại: ảnh dùng Supabase Storage, cooldown/quota dùng Postgres transactions. Không cần tự cung cấp một vault service khác; Vault được enable và giới hạn grants trong Supabase. Invite dùng link/QR tạo trong app nên không cần transactional email API. Google-only v1 không gửi Auth verify/reset mail; SMTP là future gate.

## Ba template và một runtime env

- [`.env.example`](../.env.example): bốn biến public `NEXT_PUBLIC_*`; được inline lúc build nên đổi cần rebuild/redeploy.
- [`.env.server.example`](../.env.server.example): biến server không public, gồm Supabase, application key rings, AI default và FX. **Merge hai template vào root `.env.local`**, Next.js tự đọc file này; `.env.server.local` không phải filename autoload của Next.js.
- [`.env.services.example`](../.env.services.example): checklist Supabase Auth SMTP/CAPTCHA/Site URL, không phải runtime app config; actual checklist vẫn ở `.env.services.local`, không upload hoặc import vào frontend.

Vercel không tự inject Supabase keys. Cấu hình `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` tường minh trong **Vercel Environment Variables**; legacy anon/service-role chỉ giữ cho compatibility nếu thực sự cần. Không dùng elevated key cho tenant queries: server query vẫn dùng user JWT và RLS. Các quy tắc reserved names của Supabase Edge không áp dụng cho Vercel env; baseline không deploy BFF lên Supabase Edge.

Server modules dùng `server-only`, không đưa secrets vào `next.config` mục env, client props, HTML/RSC payload hoặc logs. Trên Vercel tách Development/Preview/Production values; không dùng production data/key cho preview không được bảo vệ. `APP_ENV` và `APP_ORIGIN` là authority server, không suy ra từ biến public. Dùng local HTTPS port3000 khi triển khai secure-cookie flow; ghi đúng app origin cho từng deployment, không wildcard redirect.

## Tạo và xoay application keys

Các key session encryption, pre-auth invite-context encryption, MFA recovery pepper và cursor signing là **độc lập**. Ví dụ tạo mỗi key bằng `openssl rand -base64 32`, chạy riêng từng lần rồi đưa vào secret store; không tái sử dụng một key cho mọi mục đích. Không chạy lệnh này vào file có thể commit. Các `*_KEYS_JSON`/`*_PEPPERS_JSON` chứa key ring versioned, active version phải tồn tại và decode đúng32bytes. Giữ các version cũ đủ thời gian migrate/re-encrypt, không xóa làm mất session/invite-context/recovery data đang tồn tại.

Default AI key là application secret ở Vercel server environment. Key riêng do owner nhập trong space vẫn lưu Supabase Vault, không ghi vào env. Cả hai đều server-only, không có read-back API. Rotate platform key/config tăng `AI_DEFAULT_CONFIG_VERSION`; pending turn phải xác minh version hiện hành, không tiếp tục dùng secret cũ sau revoke.

## Startup validation và deployment gates

- Production `APP_ORIGIN` phải HTTPS origin chính xác, không path/wildcard, khớp Vercel deployment và Auth site/redirect settings. Local secure-cookie flow dùng local HTTPS khi implement.
- Thiếu session/invite-context/pepper/cursor key hoặc sai length/version → server không khởi động tính năng phụ thuộc; không tự sinh random replacement mỗi boot.
- `AI_DEFAULT_ENABLED=true` đòi đủ provider ID/base URL/key/model/version và endpoint trong registry. Probe model/tool capability trước bật; thiếu thì AI mặc định unavailable, không hạ cấp sang provider khác hoặc lấy một space key bất kỳ.
- `AI_DEFAULT_ENABLED=false` cho phép app chạy không AI mặc định. Space `custom` vẫn dùng được nếu đã cấu hình và có quyền; space `inherit` thấy thông báo AI tạm chưa có và dùng form thủ công.
- `AI_FREE_MIN_INTERVAL_MS`, `AI_MAX_MODEL_CALLS_PER_TURN` và `AI_MAX_TOOL_CALLS_PER_TURN` không còn được áp dụng; thông tin cũ ở các tài liệu V1 chỉ có giá trị lịch sử. Thời hạn provider/lượt, giới hạn đồng thời, quota tùy chọn của owner và các ràng buộc quyền vẫn được áp dụng.
- FX URL cố định approved; không cho user đổi thông qua request. Storage buckets private và grants đúng phải provision riêng; env tên bucket không tạo policy.
- Google/MFA/disabled-provider/redirect controls cần cấu hình Supabase thật; password/leaked/SMTP chỉ áp dụng roadmap credential. Token Turnstile của Auth được forward cho Auth verify một lần; không verify trước ở BFF rồi reuse cùng token vào Auth.

## Default AI và free cooldown

“Free” ở Voyara nghĩa là người dùng dùng **platform default credential**; operator vẫn có thể bị upstream tính phí. Không có billing/subscription trong phạm vi hiện tại. Chỉ membership+AI consent hợp lệ mới dùng được; đây không phải proxy AI công khai.

Config source thứ tự: `disabled` → từ chối AI; `custom` → chỉ key/model space; `inherit` hoặc chưa có settings → default env nếu enabled. Missing/broken custom key, provider401/429/outage hoặc unsupported model không kích hoạt fallback sang free. Owner phải chủ động chọn “Dùng AI mặc định”. Owner transfer/delete/restore vẫn disable AI cho đến khi owner quyết định bật lại; không vô tình bật default trong lúc detach key.

Free admission có strict rolling cooldown **1 user turn/5000ms/user account trên mọi space, thiết bị và instance**. Chấp nhận tại thời điểm `now >= next_allowed_at` và update atomically bằng DB clock/row lock; không phải fixed window, debounce client, per-space limiter hoặc IP-only limiter. Request quá sớm trả429 `AI_FREE_COOLDOWN`, `Retry-After` làm tròn lên và `retry_after_ms`; UI countdown chỉ hỗ trợ, không quyết định quyền. Rejected duplicate/rate-limited attempts không kéo dài cooldown; idempotent retry cùng turn không tạo một turn/provider call mới.

Để không lách bằng tool follow-up/retry, **mỗi outbound completion call** dùng default credential cũng phải qua per-account dispatch gate≥5000ms. Call tiếp theo trong cùng turn được xếp đợi server trong deadline60s; nếu không đủ thời gian trả trạng thái safe retry, không dispatch sớm. Client không gửi loop để đợi. Hai gate admission/dispatch tách biệt để call đầu không bị double delay. `/models` deployment probe không phải chat miễn phí do user gọi; user không có endpoint tùy ý để spam key platform.

Validation/quyền/config được kiểm tra trước reservation. Sau khi outbound đã gửi, timeout vẫn tiêu hao cooldown và reservation theo policy; không tự retry provider trước khoảng cách5giây hoặc vượt2calls/turn. Default provider có account daily cap30turns, global daily token cap1M và tối đa10requests upstream đồng thời theo template; giữ thêm per-space/per-user ceilings có sẵn. Custom space credential không chịu5s free gate nhưng vẫn chịu auth, user/space concurrency và daily/tool/token limits.

Cooldown tables/counters backend-only, không user-editable; không trả platform key/quota nội bộ nhạy cảm trong error. Thay IP, mở tab hoặc đổi space không bypass account gate.

## Trạng thái chuyển sang Next.js

Đã hợp nhất public values và server values vào **`.env.local`**, chuyển `VITE_*` cũ sang `NEXT_PUBLIC_*`, giữ nguyên mọi credential/application key và AI disabled state. Hai file cũ được sao lưu riêng trong `.personal-tools/env-backups/voyara/` ngoài project, quyền private; bỏ `.env.server.local` khỏi working folder để không có hai nguồn secrets dễ lệch nhau. `.env.services.local` còn nguyên checklist, localhost redirects chuyển sang port3000. Không đổi cấu hình Auth/dashboard ở cloud và chưa tạo Vercel project.

NVIDIA vẫn ở giai đoạn thử nghiệm, chỉ dữ liệu giả và chưa bật vì thiếu key được phép sử dụng. Chuyển framework không thay các yêu cầu provider consent,5giây cooldown, Vault và RLS.

## Turnstile và Auth email

Turnstile là dịch vụ chống bot/CAPTCHA của Cloudflare, thường chạy xác minh nền hoặc hiển thị thao tác nhẹ. Public site key dùng ở client, secret ở bên xác minh (Supabase Auth hoặc backend theo từng flow); CAPTCHA không thay CSRF/RLS/rate limits. Invite link/QR không cần email delivery provider. Auth email/password/OTP được defer; Google-only v1 không cần Auth sender/SMTP.

`INVITE_CONTEXT_*` thay cho `OUTBOX_*`: mã hóa token tạm trước login, không còn queue gửi invitation email. Runtime key bytes đang có được giữ nguyên dưới tên mới. Các env Resend API/MAIL_FROM đã bỏ vì app không gửi mail invite.

## Google-only runtime và future credentials

AUTH_ENABLED_PROVIDERS=google là server allowlist trong .env.local; khi code phải enforce ở registry và callback. Supabase Google client secret nằm ở provider và private services checklist, không cần Next runtime secret cho Supabase-owned exchange. Email/password/OTP/phone/anonymous/other providers tắt; new Google signup vẫnON. SMTP placeholders giữ trong service template với nhãn future-only, không startup/release requirement. AUTH_GOOGLE_ENABLED=true trong private checklist đã được cloud verification, nhưng publishing Testing khác In production và vẫn là public launch gap. Docs20/24/25 ghi cụ thể.

## Optional Google Sheets services

Google Cloud Sheets/Drive/Picker APIs, dedicated integration OAuth Web client+consent, Picker restricted API key/app ID và Supabase Cron/pg_net+Vault scheduler secret được bổ sung theo docs23. Env server template có nhóm GOOGLE_SHEETS_*, GOOGLE_PICKER_* và SHEETS_SYNC_*; disabled mặc định, không cần chúng để ghi expense thủ công. Refresh credentials từng owner không đưa env. Không cần Redis/Apps Script/service account. Current root .env.local chưa provision các keys này; templates không bật APIs hoặc cron.

## Local PostgreSQL migration credentials

Root .env.local dùng DATABASE_URL session pooler5432 cho local/migrations; DIRECT_URL là direct IPv6. Runtime hiện hành **cần DATABASE_URL** để truy cập opaque sessions và private services; Vercel dùng transaction pooler6543, đã xác minh TLS với CA Supabase chính thức. Tenant queries vẫn dùng user JWT qua REST/RLS. Không đưa DIRECT_URL hay provisioning checklist lên Vercel. Năm migration đã apply trên cloud; không chạy DDL tự động khi build. Xem [docs28](28-local-postgres-connection.md) và [review triển khai](29-security-review-and-deployment.md).
