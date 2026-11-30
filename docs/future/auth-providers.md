# Tiềm năng: credential và provider bổ sung

**DEFERRED — không phải v1 hoặc release gate hiện hành.** Thiết kế dưới đây giữ lịch sử để kích hoạt qua OpenSpec change riêng sau này. Quyết định hiện hành: [Google-only foundation](../25-auth-extensibility-and-roadmap.md). Native CAPTCHA/password/email/username requirements dưới đây chỉ áp dụng khi thực sự mở credential registration, không phải cho Google OAuth. Không tạo bảng/route/SMTP hoặc bật provider dựa vào tài liệu này trong launch v1.

# Thiết kế tham khảo trước quyết định Google-only

Quyết định hiện hành: giữ **Cloudflare Turnstile native của Supabase**, không chuyển reCAPTCHA v2. Hỗ trợ hai cách tạo/đăng nhập tài khoản: Google OAuth và credential app username/password. Đây là spec, chưa implement hoặc bật provider/CAPTCHA trên cloud.

## Credential app

Đăng ký nhập **username, email, password và captchaToken**. Username là tên đăng nhập, email dùng nội bộ Supabase để xác minh và khôi phục. Không dùng email giả để biến Supabase thành username-only Auth. Password tiếp tục do Supabase Auth hash, app không lưu/hash password riêng.

Username chuẩn hóa lowercase ASCII, regex `^[a-z][a-z0-9_]{2,31}$`, unique toàn app; chặn reserved names như admin/system/support. Display name riêng, không phải login identity. Username lookup là backend-only, không trả email cho client. Username là nhãn có thể được người khác biết, không phải secret; email và credential vẫn private. Không có username-availability endpoint không giới hạn để enumerate.

Form gửi POST `/api/v1/auth/register` với username/email/password/**captchaToken** và pre-auth CSRF nonce. Next.js validate shape/rate limit/Origin, rồi gọi Supabase `auth.signUp` bằng publishable/anon client, truyền token qua `options.captchaToken`, username qua user metadata như input cần validate. **Supabase Auth server xác minh Turnstile trước khi tạo user.** Không verify token trước ở Next.js rồi gửi cùng token cho Supabase lần nữa; không dùng Admin `createUser` để public register vì đường admin không phải CAPTCHA gate.

Khi native CAPTCHA được bật ở đúng project với provider Turnstile và secret hợp lệ, direct request vào Supabase `/auth/v1/signup` không có token hoặc token giả/hết hạn/replay cũng bị chặn trước khi tạo user. Website widget/disabled button không phải enforcement. Cloudflare widget đặt hostname allowlist đúng app domains, production không dùng test keys; secret ở Supabase Auth settings, public site key ở frontend. Không nhận field skipCaptcha/clientVerified hoặc admin flags từ request.

Auth-user insert trigger tạo profile và private login mapping trong cùng DB transaction. Với provider email do Auth xác định, username bắt buộc được validate/normalize và unique ở DB; invalid/duplicate làm rollback user insert, không dựa client check. Provider Google có thể chưa chọn username và sẽ onboarding. Chỉ tin Auth-controlled provider provenance, không `user_metadata.provider` do client giả. Trigger không đọc role/owner từ user metadata. Username canonical không đổi khi user tự sửa Auth metadata; đổi username nếu được hỗ trợ phải qua narrow RPC, uniqueness và rate limit.

Đăng nhập app nhận username/password/captchaToken; BFF rate-limit trước, resolve username sang canonical Auth email qua private lookup, gọi `signInWithPassword` và forward token native một lần. Unknown username/wrong password cùng error generic, không lộ email. Chỉ tạo app session sau Auth thành công, verified email, MFA nếu bật và onboarding hợp lệ. Public Auth endpoint vẫn phải có native CAPTCHA và native rate limits; BFF limiter không đủ để bảo vệ direct requests.

## Google Sign-In

Nút “Tiếp tục với Google” dùng Supabase Google provider, **server-managed authorization-code PKCE flow**. Next.js start route tạo state/correlation + PKCE verifier ràng buộc browser, HttpOnly short-lived cookie hoặc encrypted server context. Callback `/auth/callback` kiểm tra state/correlation, expiry, code/verifier và expected provider, exchange code server-side và tạo opaque app session; không dùng implicit flow/token trong URL fragment. Token/code/verifier không log hoặc lưu browser storage. Return URL chỉ relative path được cho phép, không open redirect.

Google Cloud Web OAuth client cấu hình callback **của Supabase**: `https://<project-ref>.supabase.co/auth/v1/callback`. Supabase provider giữ Google client ID/secret; Supabase redirect allowlist có callback app `https://<app-origin>/auth/callback`. Đây là hai callback khác nhau. Không đưa Google client secret vào `NEXT_PUBLIC_*` hoặc Client Component. Giữ nonce checks phù hợp flow, không tắt để tránh lỗi integration.

Google user không bắt tạo app password. Lần đầu chọn username nếu chưa có; private app data/space creation bị chặn đến khi hoàn tất onboarding. Lần sau dùng lại Auth UUID, không tạo thêm user hoặc reset quota/spaces. Chỉ chấp nhận verified identity qua Supabase; trường email/provider do browser gửi không đủ để mint session. Nếu Google provider chưa cấu hình, hiển thị unavailable thay vì nút giả hoạt động.

## Linking và recovery

App identity luôn là Supabase Auth UUID, không merge hai app users theo string email/username. Dùng cơ chế verified-identity linking của Supabase khi phù hợp và kiểm chứng hành vi cùng-email để tránh pre-account takeover; không tự link unverified user hoặc copy memberships. Manual linking/unlinking hoặc thêm password yêu cầu recent authenticated proof, MFA nếu đã bật; không cho caller gắn Google account của người khác bằng submitted email.

Google-only user chỉ đăng nhập username/password sau khi chủ động thiết lập password qua luồng xác thực hợp lệ. Không tự sinh password, không cho password reset âm thầm vượt MFA. Sensitive reauth/recovery của credential user dùng password; Google-only dùng fresh server-validated Google OAuth flow cùng đúng Auth identity, cộng TOTP/recovery code khi required. Chỉ có một user/owner quota, dù đã link nhiều providers.

## Chống spam và deployment gate

Native CAPTCHA là bắt buộc trước public credential registration/sign-in/reset; verify action do Supabase thực hiện. BFF thêm distributed limits theo IP + normalized username/email hash, CAPTCHA token không log. Supabase native Auth rate limits áp dụng cả direct calls. Missing config, provider outage hoặc verify error không được tạo user/session như đường fallback; widget reset sau mỗi attempt vì token có thể đã consume. Google OAuth có provider/state/code checks và rate limits riêng, không giả định CAPTCHA chặn mọi OAuth request.

P0 tests phải dùng actual public Supabase Auth endpoint: missing/fake/expired/reused token không tạo user; valid token tạo đúng1user; malformed username hoặc collision không để orphan profile; spoofed provider metadata không bypass; direct API không bỏ qua native config. CAPTCHA có thể bị lạm dụng bằng token hợp lệ/human solving nên không được claim chống spam tuyệt đối; native limits, app limits, monitoring và RLS vẫn cần.

## Service cần chuẩn bị

1. Turnstile site key/secret + allowed domains; bật CAPTCHA protection trong Supabase Auth với provider Turnstile. Env checklist không tự bật cloud setting.
2. Google Cloud OAuth Web client ID/secret, consent-screen audience/testing users hoặc publishing phù hợp; enable Google provider trong Supabase và cấu hình hai callback đúng như trên.
3. Auth email delivery cho credential verify/reset. Link/QR invite vẫn không gửi mail.

Nguồn đã đối chiếu: [Supabase CAPTCHA](https://supabase.com/docs/guides/auth/auth-captcha), [Supabase Google Auth](https://supabase.com/docs/guides/auth/social-login/auth-google). Public release bị chặn nếu native CAPTCHA hoặc Google flow chưa kiểm chứng, không coi `AUTH_CAPTCHA_ENABLED=true` trong file checklist là đã enforce.
