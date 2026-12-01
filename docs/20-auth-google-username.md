# Google Login v1 và auth mở rộng

Bản đầu chỉ đăng nhập **Google qua Supabase OAuth**, theo quyết định mới nhất. Username/email/password, emailOTP/magic link, provider khác và quản lý link account chuyển sang [tiềm năng](future/auth-providers.md), không triển khai hoặc show UI trong v1. [Auth foundation và roadmap](25-auth-extensibility-and-roadmap.md) quy định module/identity/activation gates.

## Flow hiện hành

Browser POST `/api/v1/auth/google/start` với pre-auth CSRF → server-managed Supabase authorization-code PKCE → Google → Supabase callback → app `/auth/callback` → server validate browser correlation/code/verifier/expected provider và trusted verified identity → upsert profile theo Auth UUID → opaque HttpOnly session. Không implicit flow hoặc token trong localStorage. Không ép username/password hay gửi email verify/reset của app.

Google Cloud callback: `https://xpvdekrjktbhxjkmmbxv.supabase.co/auth/v1/callback`. App callback dev: `https://localhost:3000/auth/callback`; hai loại callback khác nhau. Client ID/secret ở Supabase provider, private provisioning checklist; không NEXT_PUBLIC/client props. Giữ nonce checks và require provider email hợp lệ.

Only Google allowlisted ở BFF và enabled ở Supabase; email/password, magic links, phone/anonymous/other providers tắt. Giữ new-user signupON để Google user mới vào được. Display name không phải login identity, không bắt claim unique username. Membership/quota theo Auth UUID, không email/Google sub từ client.

## Security

Giữ session/CSRF/revocation/RLS/MFA/recovery controls của docs04. Sensitive reauth dùng Google proof hợp lệ cùng identity và required MFA/recovery factor; không dùng password chưa có hoặc email reset. Linking/unlinking/add password không có v1 endpoint. Manual linkingOFF; không merge UUID chỉ vì email giống nhau.

Turnstile native đã bật nhưng chủ yếu áp dụng credential endpoints đang tắt; không claim OAuth được CAPTCHA gate tự động hoặc consume widget token hai lần. BFF auth-start rate limits và PKCE/state/provider checks bảo vệ OAuth. Nếu sau này mở credential thì activation gates ở tài liệu future bắt buộc trước bật.

## Provisioning thực tế

Project Google Voyara `voyara-516307`, Web client Voyara Web đã tạo; Google provider Supabase đã bật, email provider/OTP đã tắt. Credential lưu private services env0600. Public Google audience **vẫn Testing**: Publish app bị disabled kèm yêu cầu complete Branding. Không thêm tester làm giải pháp public và không điền URL giả. Chưa có homepage/privacy/terms URLs public hoặc deployed app; hoàn thiện public branding rồi publish In production trước public launch. Không cần mua domain nếu hạ tầng cung cấp HTTPS subdomain phù hợp policy, nhưng việc đăng ký/verification domain của Google cần kiểm thực tế.

[Provisioning và deployment checklist](24-auth-provisioning-and-public-launch.md) ghi evidence và phần chưa hoàn tất. Chưa code app, chưa E2E login hoặc chứng minh freshness của reauth/MFA trên runtime.

Nguồn: [Supabase Google](https://supabase.com/docs/guides/auth/social-login/auth-google), [Supabase CAPTCHA](https://supabase.com/docs/guides/auth/auth-captcha).

### Trạng thái Google Cloud được kiểm chứng 2026-11-30

Voyara audience hiện External / In production. Local Google login đã thành công cho cả owner và partner tại localhost3100 sau khi thêm exact Supabase redirect allowlist. Chỉ Google login; không bật credential/SMTP.

### OAuth branding review — 2026-12-01

The current Google adapter authorizes through the Supabase project endpoint. Google therefore
shows the Supabase callback host on its account chooser. The host/project reference is public
OAuth routing information, not an exposed secret; nevertheless it is a branding/trust issue.
Changing the app-side redirect URL or concealing the first redirect does not change Google's
actual callback destination.

Official reference checked live: https://supabase.com/docs/guides/platform/custom-domains .
Custom domains require a paid Supabase plan and paid add-on, plus a domain/subdomain the owner
controls. Update Google redirect allowlists before activation. No domain or paid add-on was
provisioned during this UI change.

An alternative that can retain Supabase Free is direct Google authorization through the app,
followed by server-side Supabase ID-token sign-in. This is a separate auth-adapter change, not
implemented by the sign-in redesign. It must preserve one-use state/browser correlation,
nonce, authorization-code PKCE, server-only token exchange, verified issuer/audience/expiry,
canonical Supabase user identity, reauth identity binding, MFA/session policies and CSRF.
Google's exact app callback and supported client audiences must be configured before rollout.
