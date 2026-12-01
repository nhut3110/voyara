# Security, authentication và authorization

## Trust boundaries

Browser, URL IDs, model output, file upload, provider response, invitation link và mọi field từ user đều không đáng tin. Frontend không giữ service-role key, AI API key, decrypted Vault secret hay refresh token. Mỗi đường dữ liệu phải có kiểm tra tenant: UI → BFF → user-scoped DB/RLS; Storage; analytics/export; AI tool dispatcher. UUID khó đoán không phải authorization.

## Auth và session

V1 chỉ dùng Supabase Auth Google OAuth qua same-origin BFF (Next.js Route Handlers dưới `/api/*`, Node.js runtime trên Vercel). Browser giữ **opaque session cookie** ngẫu nhiên 256 bit: `__Host-voyara_session`, Secure, HttpOnly, SameSite=Lax, Path=/, không Domain. Session ID được hash SHA-256 ở private session store; access/refresh tokens được mã hóa authenticated AES-256-GCM bằng key version nằm ở Vercel server environment secrets, không trong DB. Không trả Supabase token cho browser, không lưu token/key trong localStorage/IndexedDB. Supabase Vault dùng riêng cho credential AI; không cho browser quyền đọc vault.

BFF session lookup kiểm tra revoked/expiry/verified user; refresh được serialize theo session qua row lock/lease có hạn, không để nhiều tab rotate refresh token cạnh tranh. Token do Auth cấp được verify issuer/audience/signature/exp và subject=session user, cập nhật refresh token atomically; Auth từ chối refresh → revoke session. Session tuyệt đối 30 ngày, idle 7 ngày; cookie max-age không kéo dài vượt absolute cap. Cookie được rotate khi login, sensitive reauth, đổi privilege của session/MFA. GET `/session` chỉ trả user/profile/CSRF token, không trả credential.

Mọi mutation same-origin kiểm tra Origin chính xác + CSRF token ràng buộc session; CORS không wildcard với credentials. OAuth start/reauth cũng kiểm tra Origin và dùng pre-auth CSRF nonce. CSP chặn script tùy ý, không unsafe-eval; sanitize Markdown, không HTML raw. HSTS, Referrer-Policy `strict-origin-when-cross-origin`, frame-ancestors none; route invite dùng `no-referrer` và không tải third-party analytics.

Google provider proof và verified identity từ Auth server là nguồn tin cậy; không tin email_verified/provider client metadata. V1 tắt Email/password/OTP/phone/anonymous/other providers cả BFF và Supabase, manual linkingOFF; new-user signupON dành cho Google. Không có SMTP/email verification/reset của app, không username-required trigger hoặc add-password endpoint. Auth UUID ổn định, không merge qua email. Credential/password policy nằm ở docs/future/auth-providers.md và không là v1 release gate. Ranh giới adapter/session/domain theo docs25.

TOTP MFA có enrollment/challenge/unenroll/recovery flow và AAL validation ở server. Khi MFA đã bật, session AAL1 không được đọc dữ liệu ứng dụng trước challenge. Thao tác key AI, kết nối/ngắt kết nối Google Sheets, ownership transfer, xóa space/account, unenroll MFA và tạo lại recovery codes yêu cầu recent reauth trong 5 phút (`reauth_verified_at >= now() - interval '5 minutes'`) và AAL2 nếu account bật MFA. Cơ chế Google recent reauth (R-02): `POST /api/v1/auth/reauth` tạo `private.oauth_contexts` (`intent='reauth'`, gắn `session_hash`, `expected_user_id`, `expected_provider_sub` từ Google identity đã xác minh), khởi tạo Supabase Google PKCE với `prompt=consent select_account` và `max_age=0`; callback xác minh PKCE code exchange thành công, đúng `auth.uid()`, đúng Google `sub`, và fresh Auth session `updated_at/created_at` sau thời điểm tạo `oauth_context`, sau đó mới rotate session cookie và ghi `reauth_verified_at = now()`. Không coi callback thường hoặc account chooser đơn độc là reauth proof; không dùng email reset như đường bỏ qua MFA.

### MFA recovery cụ thể

Sau khi xác minh factor đầu tiên, server ghi `mfa_required=true` trong private account-security record, phát mười recovery codes, mỗi code có160 bit ngẫu nhiên (base32, format nhóm để chép); chỉ hiển thị một lần. DB lưu HMAC-SHA256 của normalized code với pepper version nằm ngoài DB, không lưu code gốc. Tạo lại bộ code yêu cầu AAL2 và reauth≤5 phút, vô hiệu toàn bộ bộ cũ atomically.

Recovery cần recent authenticated proof (verified fresh Google reauthentication đúng identity; không coi callback timestamp hoặc account chooser đơn độc là proof) và một code hợp lệ, giới hạn5 lần/ngày/user và IP. Sau reauth verification server khóa account-security và code row, consume code một lần, đánh dấu `recovery_in_progress=true`, revoke mọi app session và các Auth sessions theo API được triển khai, rồi dùng admin Auth path giới hạn để xóa factor cũ. Không phát token tự xưng AAL2. Chỉ cấp recovery-scoped session để enroll và challenge TOTP mới; chỉ khi Auth trả AAL2 mới clear trạng thái recovery và cấp ordinary session. Nếu một bước thất bại, trạng thái bị khóa vẫn giữ và retry idempotent; không tự hạ `mfa_required`. Nếu mất cả code lẫn factor, không có self-service bypass bằng email; support không được mở khóa bằng một field client hoặc chỉ bằng email reset.

RLS assurance helper kiểm tra trusted `mfa_required/recovery_in_progress` và verified Auth factors bằng fixed-search-path function tối thiểu quyền; không tin user metadata hoặc flag từ browser. Khi factor đã tồn tại, AAL1 direct Auth JWT cũng bị chặn. Bật/tắt MFA qua BFF đồng bộ trusted state, direct Auth factor removal không tự clear app's assurance requirement. Unenroll bình thường yêu cầu recent provider-appropriate reauth + AAL2 và revoke sessions/codes. Khả năng Auth admin factor/session API phải được thử thật trên local/staging trước public release; lỗi không được chuyển thành bypass.

## Ma trận quyền

| Action | Owner | Editor | Viewer | Non-member |
|---|---|---|---|---|
| Read space/expenses/ảnh/charts/export | Có | Có | Có | Không |
| Add expense | Có | Có | Không | Không |
| Edit/delete expense của mình tạo | Có | Có | Không | Không |
| Edit/delete expense người khác tạo | Có | Không | Không | Không |
| Sửa space metadata/budget/currency/cover | Có | Không | Không | Không |
| Invite/đổi role/remove member | Có | Không | Không | Không |
| Archive/restore/delete/transfer ownership | Có | Không | Không | Không |
| Leave space | Phải transfer/delete trước | Có | Có | — |
| Cấu hình/read status AI key | Có, key write-only | Không | Không | Không |
| Dùng AI key chung | Có | Khi owner bật editor access | Không | Không |
| Xem hội thoại AI | Chỉ hội thoại của chính mình | Chỉ của chính mình nếu được dùng | Không | Không |

Payer là field báo cáo, không quyết định ai được sửa. Có thể chọn thành viên active cùng space hoặc nhập external name plain text; server không nhận member ID tenant khác, không tạo quyền/invite từ string. Unchanged historical payer được giữ khi member rời space. User rời space vẫn có attributed historical expense, không còn quyền đọc nó. Không có public read-only space mode; link/QR chỉ là invitation để tạo membership sau login và user xác nhận, không cho xem dữ liệu trực tiếp.

## RLS và RPC

Enable và FORCE RLS trên mọi bảng tenant có thể tới qua Data API; revoke quyền mặc định của anon; audited grants rõ ràng cho authenticated. Queries nghiệp vụ của BFF dùng **user JWT**, không service-role. DB helper `private.is_space_member(space_id,user_id)` kiểm tra membership active và `spaces.deleted_at IS NULL`; helper SECURITY DEFINER có search_path cố định, owner role tối thiểu, không dynamic SQL, không recursive RLS lookup và không cấp caller quyền lấy membership tùy ý. Helper xác định actor từ `auth.uid()` trong wrapper, không tin user_id request.

Owner canonical là `spaces.owner_id`. `space_members` chứa active owner row với stored role editor; role owner ở API được suy ra từ owner_id, không phải field client sửa. Ràng buộc deferred bảo đảm owner có membership active. Không cho direct INSERT/UPDATE/DELETE vào spaces, members, invites, expenses, quota, credentials từ client; read có RLS, writes qua narrow RPC kiểm tra auth.uid, role và invariant rồi transaction. BFF bypass không làm RPC an toàn hơn: routine vẫn phải enforce quyền với user JWT.

RLS/RPC cũng gọi trusted `private.access_session_allowed()` trước membership: kiểm tra user active, JWT `session_id` khớp live Auth session và không có trong `private.revoked_auth_sessions`, cùng required AAL/recovery state. Logout/reauth-sensitive revocation ghi app deny record trước khi gọi Auth revoke; không giả định Auth sign-out tự làm access JWT còn hạn vô hiệu ngay. BFF lưu Auth session ID trong private web session để revoke đúng; global revoke dùng user-level `tokens_revoked_before` và session/auth timestamps, áp dụng cho direct JWT. Helper chỉ đọc Auth schema qua function tối thiểu quyền, không expose bảng Auth. Public release phải có tests với access JWT còn hạn sau logout/reauth revocation để chứng minh enforcement này.

Composite foreign keys `(space_id, expense_id/category_id/attachment_id)` chặn gắn resource khác tenant. Expense read/update/delete phải đồng thời match `expense_id` và `space_id`; không chỉ kiểm tra space URL rồi thao tác resource ID độc lập. Những read không có quyền trả 404 chung, không tiết lộ tên space/member qua error. Membership không nhúng cố định vào JWT; kiểm tra DB mỗi request để role/removal có hiệu lực từ request kế tiếp. In-flight read đã được cho phép và nội dung đã tải xuống không thể thu hồi ngược thời gian.

## Giới hạn mười space và concurrency

`create_space` transaction khóa một `private.user_space_quotas` row có sẵn theo user, đếm owned spaces `deleted_at IS NULL`, từ chối nếu ≥10; insert space+owner membership+settings trong cùng transaction. Không dùng COUNT trước INSERT ngoài transaction, trigger đơn thuần không lock, hay rate limit để thay quota. Revoke direct table creation path cho authenticated và kiểm tra cả RPC/Admin server route.

Archived vẫn tính quota. Delete mềm giải phóng quota khi commit; mọi RLS/media/AI read từ đó bị chặn. Restore trong 30 ngày phải quota-lock và recheck như tạo mới, có thể 409 nếu đã tạo mười space khác. Chuyển ownership: request do owner tạo, recipient là active editor, người nhận chấp nhận trong 24 giờ; lock quota rows của hai user theo thứ tự UUID, lock space và recheck quota recipient. Old owner thành editor, key AI cũ bị detach/xóa và AI bị disable để không vô tình chuyển credential cá nhân; recipient cấu hình key mới. Không có mutation trực tiếp owner_id.

## Invite lifecycle — link và QR

Owner tạo link cho editor/viewer (mặc định viewer), token random256bit, DB chỉ hash, gắn space/role/creator/expiry7ngày/max_uses1. Không gắn email người nhận. Link là bearer capability: bất kỳ verified user nào có link hợp lệ đều có thể nhận role sau khi chủ động xác nhận. Chỉ mở/scanning link không cấp quyền đọc space.

URL dùng `/invites/accept#token=...`; fragment không gửi tới HTTP logs. Client đọc token rồi clear URL trước analytics; `no-referrer`, không third-party scripts trên route. QR được tạo local từ đúng link này, không gửi token tới dịch vụ QR bên ngoài. Owner chỉ nhận token/link/QR khi tạo; DB hash không cho copy lại token cũ. “Tạo link mới” rotate atomically và vô hiệu link/QR cũ.

Nếu chưa login, lưu token trong pre-auth context server-side được mã hóa, hạn15phút, browser chỉ giữ opaque HttpOnly handle; không localStorage/sessionStorage. Sau login phải hiện preview space/role tối thiểu rồi user bấm Tham gia. Accept yêu cầu verified account theo Auth policy, khóa space+invite, recheck creator vẫn owner/space active/expiry/capacity20, insert membership+consume atomically. Pending unexpired invite giữ1slot; cap tính owner+members+reserved slots. Hai người race cùng link chỉ một người join; retry cùng recipient sau success idempotent. Existing member không được nâng role hay consume link bằng accept lại. Decline chỉ xóa context của người đó, không revoke link cho người khác.

Owner revoke/rotate link không tự kick thành viên đã join; remove member là thao tác riêng. Thay owner/xóa space revoke links còn lại. Sửa role của invitation cần rotate token, không đổi quyền dưới một QR đã chia sẻ. Mọi membership/RLS/media/AI permission sau join vẫn theo ma trận; không có anonymous/public space access. Audit không lưu raw token hoặc QR payload.

## Operational limits và privacy

Rate limit mặc định: login 5 lần/15 phút/IP+email hash và global IP cap; reset/resend 3/giờ/email; create space 5/phút/user ngoài quota; tạo link10/giờ/owner và rotate5/giờ/invitation; expense write 60/phút/user/space; media 20/giờ/user; AI theo quota tài liệu AI. Distributed rate limits ở Postgres shared state, không memory một instance. Default/free AI thêm strict cooldown5000ms/account xuyên space và per-outbound-call dispatch gate, cùng daily/global budget; custom không chịu free cooldown nhưng không bỏ qua các cap khác.

Audit append-only actor/action/resource/version/request ID, thay đổi field names và các financial snapshots tối thiểu; không key/token/password/raw prompt/image/notes/recipient token. Owner xem audit của space nhưng không xem private chat người khác. Logs có retention 30 ngày; audit financial version giữ theo lifetime space, purge tối đa 30 ngày sau logical delete. Backups theo retention hạ tầng có thể tồn tại lâu hơn; phải công bố thực tế trước release, không hứa xóa tức thì khỏi backup.

Trước public release: security adversarial suite, DB grants review, Google OAuth/callback/provider policy được cấu hình, secrets rotation drill, recovery test, access logs redaction và SSRF egress gate. Đây là yêu cầu triển khai, không phải tuyên bố hệ thống đã an toàn chỉ nhờ có spec.

## Next.js server boundary và cache

RSC, Route Handlers và Server Actions nếu dùng đều phải gọi cùng server authorization service trước DB/AI/media; layout guard hoặc routing middleware không thay enforcement. Tenant queries qua user-JWT client, service-role chỉ dùng privileged paths đã kiểm tra. Không serialize credential/token/decrypted Vault value vào props, HTML, RSC Flight payload hoặc error. Private pages/API/media dùng dynamic/no-store và không ISR, CDN public cache hoặc shared `use cache`; fetch mặc định không được giả định là an toàn. Shared FX cache chỉ lưu normalized reference rates không chứa user data. Test hai user liên tiếp qua navigation, prefetch và cache để phát hiện lộ tenant.

## Optional Google Sheets export boundary

Only owner with recent auth controls persistent Sheet destination/consent. Sheets OAuth tách Supabase login, per-file drive.file grant; refresh tokens Vault-only. Web Picker cần Google access token memory-only là ngoại lệ giới hạn, không Supabase token/client secret; explicit review/CSP ở docs23. Worker export path là narrow audited privileged RPC, kiểm current owner/active consent trước dispatch, không tin queue IDs. Exported copies dùng Google ACL: remove member/disconnect/delete không thu hồi bản sao hoặc in-flight request đã gửi; UI disclosure là bắt buộc. Không auto-share file, không export ảnh/chat/key/invite tokens và note mặc địnhOFF.
