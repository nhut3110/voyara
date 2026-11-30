# Provisioning Auth và chuẩn bị Google Login public

Ngày2026-11-30. Đây là trạng thái cloud đã quan sát và checklist tiếp tục; không phải bằng chứng ứng dụng login đã chạy.

## Đã thực hiện

- User xác nhận tạo Cloudflare widget **Voyara Auth**, Managed, hostname `localhost`, pre-clearanceOFF. Widget đã tạo; site key lưu root .env.local, secret lưu .env.services.local, cả hai0600. Không dùng clipboard hoặc đưa secret vào docs/templates.
- Supabase project `xpvdekrjktbhxjkmmbxv`: Enable Captcha protectionON, provider Turnstile by Cloudflare, secret đã lưu. Widget token phải forward đúng một lần cho native Auth; root TURNSTILE_SECRET_KEY vẫn rỗng vì optional app challenge khác, không cần duplicate native secret vào runtime BFF.
- Direct public signup probe bằng publishable key: missing token và forged token đều HTTP400/captcha_failed; không access_token/session. Probe chỉ dùng example.invalid/password rỗng, không submit credentials tạo user hợp lệ. [Evidence](evidence/supabase-captcha-probe-2026-11-30.json).
- Project Google ban đầu sharp-sled-428803-k9 không đủ quyền dưới tài khoản đang mở (resourcemanager.projects.get, serviceusage.services.list missing). Theo lựa chọn user, đã tạo project riêng **Voyara**, ID `voyara-516307`, number `208940405372`. Không sửa IAM/billing/project cũ.

Chưa kiểm valid Turnstile token, expiry/replay hoặc actual signup/login UI vì chưa có app và không tự giải CAPTCHA. Native protection đã có bằng chứng deny missing/fake; không suy diễn chống abuse tuyệt đối.

## Google consent/client — trạng thái hiện hành

User đã tự accept policy và Create consent app rồi trả quyền điều khiển; blocker policy trước đó đã được giải quyết. Đã tạo Web OAuth client Voyara Web trong project voyara-516307, callback đúng Supabase. Client ID/secret lưu private .env.services.local0600 và đã provision vào Supabase Google provider. GoogleON; Email provider/password/magicOTP, Phone, anonymous và manual linkingOFF; new signupON cho Google user mới. App allowlist server AUTH_ENABLED_PROVIDERS=google. Không public secret, không cần SMTP trong v1.

Supabase Site URL đã save https://localhost:3000, redirect allowlist chỉ https://localhost:3000/auth/callback. Auth settings trả200, enabled_providers=[google]; authorize probe không follow trả302 tới accounts.google.com với đúng Supabase callback và scopes email/profile. [Evidence](evidence/google-only-auth-config-2026-11-30.json). Chưa end-to-end login vì app chưa code.

Google Data Access đã lưu đúng3non-sensitive scopes (userinfo.email/userinfo.profile/openid), không Drive/Sheets. Audience vẫn External/**Testing**, Publish app disabled với thông báo “To publish your app, you must complete your configuration on the Branding page”. Branding đã có tên/support/contact/authorized Supabase callback domain; homepage/privacy/terms public URLs chưa có. Không ép click nút disabled, thêm tester để giả public, điền URL giả hoặc coi Supabase GoogleON là production publishing. Phải hoàn thiện branding/URL public phù hợp yêu cầu Google rồi publish trước public rollout; root cause chi tiết của mọi branding gate chưa được Google UI liệt kê riêng.

## Cấu hình và gate public cần giữ

1. Audience **External**, publishing **In production**; không thêm danh sách tester làm giải pháp public. Không chọn Internal hoặc để Testing rồi claim public-ready.
2. Web OAuth client **Voyara Web**, authorized redirect URI `https://xpvdekrjktbhxjkmmbxv.supabase.co/auth/v1/callback`.
3. Login chỉ dùng `openid`, `email`, `profile`; không add Drive/Sheets permissions vào sign-in. Không upload logo/domain/privacy URL giả để tránh verification. Domain thực, privacy/terms/support pages và Google verification nếu bị yêu cầu phải chuẩn bị trước public launch; Production status không tự chứng minh mọi policy/verification đã đạt.
4. Client ID/secret provision trong Supabase Google provider; secret chỉ .env.services.local khi cần checklist, không NEXT_PUBLIC hoặc Client Components. Preserve nonce checks; không bật skip nonce check.
5. Supabase URL Configuration dùng app origin thật: dev `https://localhost:3000`; exact allowed path `/auth/callback` trong Google-only v1. Đây là app callbacks, khác Google→Supabase callback ở mục2. URL dev đã được save và quan sát trong đợt Google-only này.
6. Save provider và probe public Auth settings để thấy Google enabled; kiểm authorize redirect không cấp session hoặc thực hiện consent/login thay user. End-to-end app PKCE/onboarding/session/MFA còn phụ thuộc implementation và user test.

Đăng nhập public không phải quyền đọc space public: verified account vẫn phải qua onboarding, tenant membership/RLS và max2owned spaces. Vercel preview không được wildcard rộng trên production Supabase redirect allowlist.

## Khi đã có domain deploy

| Vị trí | Giá trị cần thêm/đổi |
|---|---|
| Cloudflare Turnstile | Exact deployed hostname, không path/port; giữ localhost cho dev hoặc tách widget/proj staging theo vận hành |
| Next.js/Vercel env | APP_ORIGIN theo deployment; template hiện không có NEXT_PUBLIC_APP_ORIGIN và không cần thêm chỉ để login; NEXT_PUBLIC_TURNSTILE_SITE_KEY của đúng widget; rebuild khi public env đổi |
| Supabase Auth URLs | Site URL productionHTTPS; allowlist exact app OAuth callback cho production và localhost nếu giữ dev; verify/reset chỉ thêm khi kích hoạt credential roadmap |
| Google OAuth Web client | Google→Supabase callback giữ nguyên nếu cùng Supabase project; không thay bằng callback app hoặc wildcard Vercel |
| Google branding/verification | Domain user sở hữu, homepage/privacy/terms thật và verification khi Google yêu cầu; không giả định domain supabase.co là domain của user |

Không cần tạo key Google mới chỉ vì deploy domain khác nếu redirect Supabase không đổi. Turnstile hostname allowlist và Supabase app redirect phải được cập nhật trước dùng domain mới. Hiện user chưa có domain nên không thêm hostname đoán hoặc mở mọi domain.

## Google Sheets là integration riêng

Dedicated integration OAuth client/scopes/offline grant theo docs23, không dùng login client secret/refresh token làm credential mặc định để sync. Nếu cùng Google project/consent screen thì Data Access và publishing policy có thể bị tác động chung dù tách client; cân nhắc project riêng cho Sheets khi provision để tránh mở rộng consent surface của login. Chưa enable Sheets/Drive/Picker APIs hoặc tạo grant trong lượt này.

## Observed update 2026-11-30

Google Cloud Voyara audience now shows In production; Sheets/Drive APIs enabled and exact redirect URIs retained for Supabase login plus Sheets localhost3100 and production callbacks. Local login owner/partner and drive.file authorization succeeded. No password provider or SMTP enabled. Picker has not been configured.
