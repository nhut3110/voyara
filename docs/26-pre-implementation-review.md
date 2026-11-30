# Review trước implementation — 2026-11-30

Phạm vi: đọc workspace/docs/contracts/OpenSpec, kiểm env theo tên biến và presence (không in secret), đọc evidence đã lưu và chạy lại strict validator. Không sửa cloud, không re-test Google consent trên tài khoản khác, không gọi model hay apply migrations. Cloud facts dưới đây là **lần xác minh gần nhất trong evidence**, không phải lượt live inventory tất cả dashboard. Không thay scope hoặc hạ security gate trong bản review này.

## Kết luận

Đủ tốt để bắt đầu một vertical slice có kiểm thử: Google login → tạo space → thêm chi prep/home-only và during-trip/FX → tổng chi → quyền owner/editor/viewer. **Chưa đủ để coi bản thiết kế triển khai production đã được chốt.** Cần xử lý các mâu thuẫn tài liệu và technical spikes bên dưới trước khi nhân rộng UI/backend. OpenSpec PASS chứng minh cấu trúc hợp lệ, không chứng minh feasibility của mọi security promise.

Các phần đã chắc: integer minor units + immutable saved-home totals, FX input precedence, same-space references, quota transaction, payer không cấp quyền, AI chỉ tạo draft, provider key isolation, Google-only với stable Auth UUID, shadcn semantic tokens và checklist failure/accessibility. Giữ các quyết định này.

## Service/config matrix

| Phần | Đã có | Còn thiếu / thời điểm |
|---|---|---|
| Supabase platform/Auth | URL/keys, GoogleON; email/phone/anonymousOFF, nonce checks giữ nguyên; local callback đã lưu | App schema/migrations/RLS/RPC, private buckets, Vault grants, rate-limit/session/retention jobs chưa triển khai; đây là implementation/provisioning, không phải thiếu API key |
| Google Login public | Web client và Supabase provider đã provision; authorize302 đúng Google/callback | External nhưng vẫn Testing; Publish disabled yêu cầu complete Branding. Cần resolve đúng branding requirements, public URLs khi có, rồi In production và E2E non-tester evidence. Không giả định chỉ nhập homepage là chắc đủ, không tester workaround |
| Local dev | Env0600, server provider allowlist | Chưa scaffold/package.json, pin dependencies, trusted local HTTPS/callback/PKCE và session smoke. Không bypass certificate warnings để test |
| Turnstile | Managed localhost, native Auth protection; missing/fake token rejected | Google OAuth không tự được widget bảo vệ; risk-based OAuth CAPTCHA chưa nằm trong baseline. Thêm production host khi có URL; valid/replay tests chỉ cần theo flow thực sự dùng token |
| NVIDIA AI default | Key đã lưu, models/chat/tool-schema transport hoạt động | Hai trial sai stage; defaultOFF. Cần eval đúng runtime prompt/dispatcher với synthetic fixtures và provider data-policy review trước dữ liệu thật; không kết luận một model vô dụng từ2trial |
| Custom AI | OpenAI-compatible/Vault/endpoint registry design | Chưa implement/probe approved origins, Vault rotation, per-call auth và source-aware budget; không tự nhận arbitrary base URL được hỗ trợ |
| Google Sheets (optional) | Docs/projection/env templates | Dedicated integration OAuth/scopes/production consent, APIs/Picker key/app ID, Vault grant, outbox/worker/Cron/pg_net/secret chưa provision; không dùng login client grant thay thế |
| Hosting/deployment | Next/Vercel architecture và env plan | Chưa có deployment evidence trong workspace; cần project/env scopes, stable HTTPS URL, local/production callbacks, limits/logs và deploy preview strategy. Chưa cần mua domain để code; public URLs/policy thực vẫn phải đáp ứng Google |
| SMTP/mail | Không cần trong Google-only v1 | Chỉ quay lại khi chủ động mở credential/OTP roadmap |

Private runtime env chưa chứa nhóm Sheets mới dù template đã có; điều này hợp lý khi featureOFF. Khi thêm env loader, optional section phải có defaults + conditional validation, không fail toàn app vì thiếu Sheets/AI credentials đang tắt. TURNSTILE_SECRET_KEY rỗng không phải thiếu native secret: native secret đã provision tại Supabase; biến runtime này dành cho optional app challenge khác.

## Findings theo ưu tiên

### R-01 — High: thứ tự khóa DB có thể xung đột (Đã chốt trước code)

[Data model](05-data-model.md), Transaction boundaries trước đây ghi edit/delete khóa expense trước; save insert/freeze-home khóa space ở bước sau, trong khi [Sheets design](23-google-sheets-sync.md), mục 4 quy định space trước expense/connection.

**Quyết định chuẩn hóa:** Mọi RPC dùng chung thứ tự khóa bất biến: `private.idempotency_keys` → `private.user_space_quotas` (theo thứ tự tăng dần UUID khi khóa nhiều user) → `public.spaces` → resource rows (`expenses`, `space_invitations`, `owner_transfer_requests`, `google_sheet_connections`) → `private.sheet_sync_outbox`. Đã đồng bộ vào `docs/05-data-model.md` và kiểm chứng bằng SQL integration/concurrency tests.

### R-02 — High: Google recent reauth/MFA recovery chưa có mechanism được chứng minh (Đã chốt trước code)

[Auth foundation](25-auth-extensibility-and-roadmap.md), mục 1 và [security](04-security-and-permissions.md) đòi verified fresh Google proof trước sensitive changes/recovery.

**Quyết định chuẩn hóa:** `POST /api/v1/auth/reauth` tạo `private.oauth_contexts` với `intent='reauth'`, gắn `session_hash`, `expected_user_id` và `expected_provider_sub` đã xác minh, gọi Google OAuth PKCE (`prompt=consent select_account`, `max_age=0`). Tại `/auth/callback`, server chỉ ghi nhận `reauth_verified_at = now()` (hiệu lực 5 phút, rotate cookie) khi PKCE exchange thành công, khớp đúng `auth.uid()` + Google `sub`, và Auth session được phát/cập nhật sau thời điểm khởi tạo `oauth_context`. Với tài khoản bật MFA, thao tác nhạy cảm đòi hỏi đồng thời `reauth_verified_at <= 5 phút` và `aal = 'aal2'` (riêng luồng MFA recovery dùng verified Google reauth + one-time recovery code để cấp `recovery_in_progress` session chỉ cho phép enroll/challenge factor mới). Đã đồng bộ vào `docs/04` và `docs/25`.

### R-03 — Medium: “trạng thái hiện hành” bị lẫn với lịch sử

[Service readiness](18-service-readiness.md) còn ghi chưa có Turnstile keys/Google credentials, cầnSMTP và .env.server.local ngay sau phần current Google-only đã nói ngược lại. [Next/Vercel guide](19-nextjs-vercel.md) còn ghi chưa đổi cloud redirects dù docs24/evidence đã xác nhận save. Rate limits ở [security](04-security-and-permissions.md) vẫn login-IP+email-hash và reset/resend dù v1 chỉ OAuth. Delivery phase có leaked-password protection gate dù credential đã defer.

Cần một current readiness matrix duy nhất, đưa old snapshots vào changelog có mốc thời gian; không append liên tục các section cùng tên “hiện hành”. Rà active docs/tasks/OpenSpec theo Google-only; lịch sử không được trở thành input implementation. Các core docs đã có quyết định mới nhưng cấu trúc hiện tại buộc coder tự giải quyết mâu thuẫn.

### R-04 — Medium: Sheets giữ tiền dạng text làm UX spreadsheet kém tiện

[Sheets projection](23-google-sheets-sync.md), mục3 và contracts/sheets-projection.json ép tất cả columns stringValue, kể cả tiền và Summary. Giữ exact canonical values và ngăn formula injection là đúng, nhưng người dùng cần convert text trước SUM, filter numeric và chart; CSV fallback không giải quyết trải nghiệm Sheets mong muốn.

Đề xuất giữ exact minor/major text làm canonical, thêm numeric analysis columns **chỉ khi** nằm trong safe precision/rounding policy đã định nghĩa; trường không thể biểu diễn an toàn để trống kèm warning, không silent rounding. Text không tin cậy vẫn explicit stringValue; không dùng USER_ENTERED hàng loạt. Chốt projection schema/version và acceptance tests trước implement; review này chưa sửa contract hoặc tự hy sinh accuracy.

### R-05 — Medium: Sheets scope quá rộng cho lần tích hợp đầu và repair UX còn yếu

Fixed slots + staging generations + snapshot rows + tombstones + daily reconcile + OAuth Picker cho file có sẵn là solution có cơ sở, nhưng lớn so với một ứng dụng chưa có ledger chạy. Chưa có UX cụ thể giải thích khi nào đang backfill, bao giờ delete thật sự biến mất, user sort sai thì khôi phục ra sao và trường hợp API đã write nhưng timeout. Không thể bảo đảm chống mọi concurrent edit từ chủ file bằng preflight check.

Đề xuất chia milestone mà giữ mục tiêu sản phẩm: trước tiên app-created workbook/managed tabs + full-space backfill + one-way CRUD/retry/status; sau đó existing workbook Picker/structural repair nâng cao. Nếu giữ full scope ngay, phải làm spike staged publish và unknown-outcome retry bằng workbook giả trước app integration. Không đổi sang two-way hoặc gọi append mù để giảm effort.

### R-06 — Medium: quota từng space chưa thành operational budget cho toàn app

[Media quota](08-media.md)200MiB/space, [AI limits](16-environment-and-services.md) và [Sheets capacity](23-google-sheets-sync.md) có giới hạn riêng, nhưng chưa có dashboard/runbook cụ thể cho project-wide storage/egress/DB growth, worker backlog và quota tới gần ngưỡng.2spaces/user không giới hạn tổng số user hoặc chi phí toàn app.

Cần operation matrix: đo metric nào, cảnh báo ở ngưỡng nào theo plan thực, ai nhận, degraded mode gì, rollback/disable feature khi nào. Giới hạn media/AI/Sheets trong env phải thống nhất với thực tế plan và có enforcement, không chỉ con số tài liệu. Không cần mua thêm service ngay; ưu tiên logs/usage của Supabase/Vercel và private counters trước.

### R-07 — Medium: design system chưa phải thiết kế các màn

[Design system](21-design-system.md) có token/typography/shadcn/accessibility tốt, nhưng chưa có composition/wireframe + review trên6flow: sign-in, spaces/setup, overview, expense capture, analytics, sharing/settings. Chỉ tuân token sẽ không tự tạo UX đẹp hoặc dễ nhập FX.

Cần mobile composition states trước khi dựng đồng loạt: prepVND/identity, foreign+actual debit, foreign+manual rate, missing FX, external payer, keyboard, long amount/name và conflict. Chốt một vertical slice nhìn/chơi thử được rồi mở rộng. Có thể làm trực tiếp bằng shadcn runtime; không bắt buộc thêm Figma hoặc dịch vụ design.

### R-08 — Medium: AI chưa có bộ eval hành vi và latency budget tổng thể

[NVIDIA evidence](evidence/nvidia-provider-smoke-2026-11-30.json) cho thấy transport/schema pass nhưng semantic stage fail; chưa có test với exact runtime context. [AI guide](07-ai.md) có19tools/2model round-trips và free dispatch≥5giây; các flow phải đọc context/quote rồi propose cần xác định khi nào kết thúc UI mà không cần model call thứ3. Không chỉ dùng schema strict để đánh giá thông minh.

Đề xuất30–50synthetic cases tiếng Việt có expected facts/ambiguities: home-only prep, explicit stage, actual-debit/rate conflict, ngày trả khác ngày bay, CNY/JPY ambiguity, malformed amounts và injection. Chốt server/tool-vs-model trách nhiệm, inject safe static context để không lãng phí lượt gọi, đo end-to-end time/quota/calls và human-review UX. Không tự sửa stage từ model nếu không có evidence đủ rõ từ input hoặc user confirm.

## Thứ tự nên làm

1. Chuẩn hóa current docs và giải quyết R-01/R-02 bằng technical spikes.
2. Scaffold/pin Next/React/shadcn; local HTTPS; Google callback + profile/session thật, RLS matrix và minimal migrations.
3. Một vertical slice manual: space → prepVND + during-tripCNY → save/list/total/edit/delete; verify money/permission/rollback/concurrency và mobile UI.
4. Collaboration/analytics/media cùng bộ budget/retention monitoring tối thiểu.
5. AI và Sheets theo phase riêng với feature flags, synthetic eval và consent/security gate; không cho optional feature chưa provision chặn manual ledger.
6. Public HTTPS pages/branding, Google In production và E2E non-tester trước public rollout. Nếu thiếu public URL, ghi pending; không cần mua domain chỉ để bắt đầu code.

Review này không tự cắt tính năng, đổi security policy, thay money/schema/projection hoặc bật services. Các đề xuất cần được resolve trước khi implement phần liên quan; chưa có app để gọi chúng là runtime regressions.
