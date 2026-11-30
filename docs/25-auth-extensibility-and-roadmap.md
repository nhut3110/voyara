# Auth foundation: Google-only v1 và khả năng mở rộng

Quyết định mới nhất của user ngày2026-11-30: bản đầu **chỉ Google Login**. Username/email/password, magic link/emailOTP, Apple/GitHub/other OAuth providers và UI quản lý/link nhiều phương thức là **tiềm năng**, không phải launch checklist. Không cần SMTP hoặc mua domain gửi mail để chạy Google-only. [Thiết kế credential tương lai](future/auth-providers.md) được giữ để tham khảo, không tự triển khai trong v1.

## 1. Scope v1

Một entry “Tiếp tục với Google” cho cả người mới và người quay lại; không register form riêng, không password input/reset/verify-by-mail page hoặc nút provider chưa hỗ trợ. Lần đầu tạo Auth UUID và profile idempotently; lấy display_name đã sanitize từ trusted Auth result hoặc cho user chỉnh tên hiển thị. **Không bắt claim username** để vào space. Email Google xác minh dùng cho identity/contact private; không gửi mail xác minh của app lần nữa và không dùng email làm khóa membership.

Supabase bật Google, tắt Email (password/magic link/OTP), Phone, anonymous và các provider khác; manual linkingOFF. Không disable “Allow new users to sign up” toàn cục vì sẽ chặn người dùng Google mới. BFF cũng có allowlist server `AUTH_ENABLED_PROVIDERS=google`, không tin query `provider` do client tự gửi. Đường BFF credential tương lai không triển khai và trả404 nếu gọi; không tạo placeholder endpoint dùng Admin createUser.

Google-only vẫn có session lifecycle, logout/all sessions, TOTP/recovery code, account deletion, recent reauth cho thao tác nhạy cảm, CSRF, rate limits và RLS. Reauth chuẩn hóa (R-02): `POST /api/v1/auth/reauth` lưu `private.oauth_contexts` (`intent='reauth'`, gắn session hiện tại, `expected_user_id = auth.uid()` và `expected_provider_sub` của Google identity), điều hướng qua Google PKCE (`prompt=consent select_account`, `max_age=0`), và tại callback kiểm tra đồng thời PKCE exchange thành công, đúng `auth.uid()`, đúng Google `sub`, và Auth session được làm mới sau thời điểm yêu cầu reauth trước khi cập nhật `reauth_verified_at` (hiệu lực 5 phút; kèm AAL2 nếu account bật MFA). Không đồng nhất callback sign-in thông thường hoặc `prompt=select_account` đơn độc làm fresh proof; fail closed nếu thiếu bằng chứng, không fallback sang email reset/password không tồn tại.

Turnstile widget/native protection đã cấu hình được giữ, không xóa hoặc tắt. Native CAPTCHA không tự bảo vệ Google OAuth bằng captchaToken; không bắt user giải widget cho mọi Google login hoặc claim đã có OAuth CAPTCHA gate chỉ vì email Auth protection bật. OAuth có server-bound PKCE/state, provider verification và BFF/provider rate limits. Risk-based app CAPTCHA nếu muốn thêm cần contract rõ và verify riêng ở BFF, không tự bật implicit.

## 2. Modules khi code

Tách các phần nhỏ theo domain, không dựng framework plugin phức tạp:

- `src/server/auth/providers/registry.ts`: typed provider definitions, enabled allowlist server, safe label/icon, scopes/callback policy; v1 chỉ đăng ký Google adapter. Client chỉ nhận safe enabled descriptors, không secret/URL tùy ý.
- `src/server/auth/providers/google.ts`: Supabase OAuth start/callback và provider-specific identity checks. Interface tối thiểu `start(context)`, `completeCallback(context)` và `reauth(context)` nếu verified flow hỗ trợ; adapters sau này có thể loại credential với validation/verify riêng, không ép mọi provider vào cùng OAuth shape.
- `src/server/auth/identity.ts`: normalize trusted result thành `{authUserId, providerId, providerSubject, verifiedEmail, assurance, reauthEvidence}`. Domain/business services chỉ nhận verified Auth UUID/capabilities, không đọc Google sub/email để phân quyền.
- `src/server/auth/session.ts`: opaque encrypted sessions, refresh/revoke, CSRF và MFA state; dùng chung cho mọi adapter. Auth tokens không serialize qua RSC/Client Components.
  Ngoại lệ bổ sung cho Realtime: endpoint có CSRF protection trả user access JWT hiện hành chỉ vào memory của SDK để xác thực private WebSocket; không refresh token hoặc browser storage. Xem [docs30](30-realtime-collaboration.md) về scope và RLS.
- `src/server/auth/profile.ts`: bootstrap/upsert theo Auth UUID trong transaction; display name không phải login handle, không unique bắt buộc. Có thể giữ onboarding_complete cho required profile/consent trong tương lai, v1 không gắn nó với username.
- `src/components/auth/`: một provider button và trạng thái callback/error/cancel theo design system; render từ safe enabled descriptors. Không show disabled buttons “Sắp ra mắt” mặc định.

Allowlist và adapter kiểm server cho cả Route Handlers, Server Actions nếu có và callback. V1 có thể giữ route `/auth/google/start` để rõ; route này chỉ delegate registry/service. Khi thêm adapter mới, dùng `/auth/providers/:provider/start` sau khi có change riêng và không đổi session/domain contracts. Unknown/disabled provider→404, không redirect theo arbitrary base URL.

## 3. Identity và dữ liệu

Identity canonical là `auth.users.id` UUID; spaces.owner_id, members.user_id, quota, payer, creator/audit đều FK UUID này. Google identity (provider+subject) thuộc Supabase Auth identities; không tự tạo user namespace theo email hoặc Google ID trong app. Không viết `if user.googleId` ở ledger/permission helpers.

public.profiles v1 chỉ user_id/display_name/locale/onboarding state tối thiểu; **không tạo** private username→email mapping hoặc username-required insert trigger trong migration v1. Future username_normalized nullable field/mapping có thể thêm bằng additive migration riêng, không giữ logic credential “ngủ” đang được cấp quyền trên cloud. User input/app_metadata giả không thay provider, membership hoặc canonical profile identity.

Không auto-merge hai user theo email. Future linking chỉ qua verified provider proof và current authenticated user + recent reauth/MFA; phải thử pre-account takeover/collision và revalidate quota/membership khi migration. Provider subject/identity change không reset2-space quota hoặc gán lại expense creator.

## 4. Roadmap activation gates

| Phần tiềm năng | Cần trước khi kích hoạt | Giữ ổn định |
|---|---|---|
| Username/email/password | Verified senderSMTP, native CAPTCHA/direct-API tests, password/leak policy, private lookup/unique trigger, verification/recovery UI và schema migrations | Auth UUID, session/RLS/quota |
| EmailOTP/magic link | SMTP, deliverability/expiry/replay/rate limits và callback isolation | Session/assurance checks |
| OAuth provider khác | Provider credentials, scopes/terms, verified subject/email mapping, callback/state tests | Normalized trusted identity contract |
| Account linking/unlinking | Proof/reauth/MFA, collision/takeover tests, retain last usable method | Same UUID/spaces/history/quota |

Mỗi mục cần OpenSpec change riêng, migrations/tests và operator enablement; không chỉ thêm icon hoặc biến env=true. Không trì hoãn release Google-only vì thiếu SMTP, password controls hoặc username mapping; vẫn phải hoàn tất các security tests áp dụng Google/MFA/session/tenant.

## 5. Acceptance — AUTHV1-01..07

1. UI chỉ Google, người mới không cần app password/unique username/emailOTP; profile bootstrap idempotent và tên tiếng Việt được render an toàn.
2. Supabase public settings GoogleON/EmailOFF/PhoneOFF/anonymousOFF; direct credential/OTP không tạo được tài khoản hay session. BFF provider không allowlisted và future credential routes đều fail closed.
3. Google PKCE/state/nonce/callback expiry/replay/mismatch và unknown provider không mint session; token/key không vào browser storage/log/RSC.
4. Repeat Google login giữ cùng Auth UUID, quota và membership; cùng email client-supplied không merge/transfer identity.
5. Google reauth/MFA/recovery không dựa password/email fallback; direct JWT session revocation/AAL rules vẫn hiệu lực.
6. Adapter registry/domain boundaries có review evidence: thêm fixture adapter trong isolated test chứng minh domain service không cần Google-specific fields; không enable provider mới ở production hoặc viết test mirror class names.
7. Deployment gate: External/In production thực sự quan sát được trước public rollout, đúng callbacks và sample login bằng tài khoản không nằm trong tester list khi app chạy. Testing status hoặc Google enabled trong Supabase không đủ để claim public-ready.
