# QA và definition of done

Đây là kế hoạch kiểm chứng. Chưa có app hoặc database deployment; các acceptance tests bên dưới chưa được coi là đã chạy.

## Test layers

1. Unit: money/decimal, locale parser, FX state machine, category aliases, date/timezone math, schemas và CSV escaping.
2. DB integration: local Supabase, pgTAP/SQL harness; RLS/grants/RPC, locks, constraints và concurrency.
3. API integration: Auth test users, cookie/CSRF, FX và OpenAI-compatible fixture servers, Storage, malicious payloads.
4. Browser E2E: Google login/new-user bootstrap → space → ghi chi → chart → invite → đổi quyền → AI review; mobile/tablet/desktop và nhiều tab.
5. Staging/device smoke: Google OAuth/public rollout, Vault rotation, FX CNY/VND thực, provider/model thực khi được cho phép, Android Chrome và iOS Safari camera/gallery. Mock PASS không thay bằng chứng hạ tầng/device thật.

## Financial tests — P0

- MONEY-01..18: mọi vector trong `contracts/money-vectors.json`; expected values tính độc lập, không copy công thức implementation để tự xác nhận chính nó.
- MONEY-19: last-edited source, xóa override, sửa amount/currency/date, trường computed không thành manual source.
- MONEY-20: quote của sai space/pair/date, client sửa rate/provenance đều bị từ chối.
- MONEY-21: timeout/429, weekend/history, observed date tương lai, invalid shape, stale consent và preview hết hạn.
- MONEY-22: sửa title/category không reprice; freeze home sau first commit kể cả đã xóa; failed transaction không freeze.
- MONEY-23: foreign amount nhỏ làm home round thành0 bị từ chối; kiểm tra overflow, quá minor digits, scientific notation và locale ambiguity.

## Authorization, sessions và concurrency — P0

Test users: Alice owner A, Bob editor A, Carol viewer A, Dana non-member A/owner B. Chạy qua BFF và direct Data API/RPC với user JWT, không chỉ kiểm tra nút UI.

- AUTHZ-01: Dana không đọc được detail/count/aggregate/CSV/thumbnail/chat/draft/members của A bằng UUID, nested ID, filter hoặc cursor thật.
- AUTHZ-02: Bob không sửa khoản Alice tạo, space cover/settings/roles/invites/key; Carol không ghi ledger hoặc tạo AI draft.
- AUTHZ-03: không tự nâng quyền, insert membership, đổi owner/creator/computed amount hoặc gọi definer routine với actor giả.
- AUTHZ-04: remove/downgrade Bob rồi thử bằng JWT/session cũ, open tab, pending AI draft/upload và queued export; request tiếp theo phải áp dụng quyền mới.
- AUTHZ-05: owner không đọc chat riêng Bob; editor không đọc key qua settings, Vault view, RPC, error, tool output, browser source hoặc log.
- AUTHZ-06: direct Auth JWT không qua BFF vẫn chịu RLS và MFA assurance.
- QUOTA-01: user có1 space gửi20 create requests đồng thời → đúng1request mới được commit, tổng2; same-key retries không tạo trùng.
- QUOTA-02: archive vẫn tính; delete giải phóng; restore hoặc nhận transfer không vượt2 dù race với create.
- INVITE-01: chưa login/verify, token sai/hết hạn/revoked, đổi owner, deleted space, replay và capacity20 có pending reservations; acceptance không còn target-email binding.
- INVITE-02: QR và link cùng token; token chỉ trong fragment, không referrer/log/analytics/browser persistence; tạo QR local; người có link hợp lệ chỉ nhận membership sau login và confirm.
- SESSION-01: CSRF/Origin/CORS, fixation, refresh race, expiry/revocation, Google reauth-scoped context và logout-all.
- SESSION-02: MFA enrollment/challenge/recovery/disable, recovery code replay/rate limit/partial failure; AAL1 bị chặn khi MFA đã bật.

## AI và ảnh — P0

- AI-01: validate cả19 tool schemas; unknown function, extra fields, coercion, số âm, sai ID không được chạy.
- AI-02: injection qua user/title/note/filename/model name không đổi quyền, đọc secret, fetch URL hoặc commit ledger.
- AI-03: VND/rate mâu thuẫn, “3 triệu40”, ¥ mơ hồ đều hỏi lại; dữ kiện rõ phải giữ đúng.
- AI-04: create/edit/delete/batch proposal không đổi ledger; human confirm kiểm tra CSRF/version/idempotency; batch rollback toàn bộ nếu một card lỗi.
- AI-05: private IP, loopback, link-local, mapped IPv6, userinfo/query/fragment/redirect và DNS rebinding; custom endpoint phải thử trên networking thật của deployment trước khi bật.
- AI-06: rotate fail giữ key cũ, rotate success đổi version, disable/removal/transfer ngăn key reuse; quota atomic khi nhiều requests.
- AI-07: no tools, unsupported strict mode, malformed JSON, loops, timeout, HTML, 401/429, model removed; error không echo Authorization; thiếu usage vẫn giữ reservation.
- MEDIA-01: spoofed MIME, SVG/polyglot, oversized chunked, decompression bomb, EXIF/GPS removal, timeout fail closed.
- MEDIA-02: browser không list/createSignedUrl/read object trực tiếp; proxy rechecks tenant/parent; replace fail giữ ảnh cũ.
- MEDIA-03: camera/library thật, HEIC unsupported UX, explicit save-without-image và idempotent orphan cleanup.

## Analytics, accessibility và performance

Tổng/count khớp ledger sau filters/edit/delete; native totals không cộng lẫn code; API rate mới không reprice. Kiểm tra empty/zero/no budget/before-trip/after-trip/overbudget/previous-period0/removed payer/large values. CSV formula injection và revoked queued download phải bị chặn.

Viewport:360×800, 390×844, 430×932, 768×1024, 1024×768, 1440×900; zoom200%, keyboard, screen reader, reduced motion, tên dài và tiền lớn. Targets cần đo trên staging: LCP≤2.5s, INP≤200ms, CLS≤0.1 ở p75 mobile đại diện; ledger API p95≤700ms; analytics≤1s cho10kentries. Các target này chưa được đo hay cam kết là kết quả đã đạt.

## Release gate

Mọi P0 qua; không có critical/high authorization hoặc secret-exposure finding; migration/backup restore và key rotation có bằng chứng; Google/callback/disabled-provider controls/MFA recovery được cấu hình; privacy/retention đúng thực tế; physical Android/iOS smoke; OpenSpec validation. Phân biệt rõ mocked/local/staging/device evidence. Spec PASS không phải app PASS.

## Bổ sung acceptance — env, default AI, payer và note

- ENV-01: build chỉ dùng public template; scan bundle/sourcemap/network không có platform key, service-role, SMTP hoặc encryption secret; actual env files ignored, templates includable.
- ENV-02: default enabled nhưng thiếu model/key, sai key-ring version/length, interval<5000 hoặc endpoint không approved đều fail closed; default disabled không chặn ledger hoặc custom AI đã cấu hình hợp lệ.
- ENV-03: kiểm tra provision Google provider/Turnstile standby/redirect; invite không gọi mail provider; không verify cùng Auth CAPTCHA token hai lần; Vercel phải nhận Supabase env tường minh; không giả định auto-injected values.
- AI-08: space chưa settings dùng server default khi enabled; explicit disabled và custom401/429 không fallback; transfer/delete/restore không làm bật free ngoài ý muốn.
- AI-09: cùng user, khác space/tab/device/backend instance gửi đồng thời → một admission; t+4999ms bị429, t+5000ms eligible nếu không concurrency conflict; rejected request không đẩy clock; Retry-After/remaining ms chính xác.
- AI-10: internal completion follow-up/retry default cách nhau≥5giây; deadline/usage reservations có hiệu lực; same-key retry không gọi provider hai lần. Custom source không chịu free gate nhưng vẫn có daily/token/concurrency caps.
- PAYER-01: member hợp lệ, member tenant khác, cả name+ID, name rỗng/quá80/control chars; backend kiểm tra đúng từng mode.
- PAYER-02: default actor khi tạo và không chọn; external name không tạo account/invite/role; tên Owner không nâng quyền.
- PAYER-03: member rời space vẫn giữ historical payer khi chỉ sửa note/title; profile rename không đổi snapshot ngoài explicit privacy erasure.
- PAYER-04: cùng display name giữa member và external không gộp; external case/whitespace variants normalize theo contract; charts/CSV/filter/drilldown cùng tổng.
- NOTE-01: omitted/empty→null, multiline plain text, quá2000 rejected; note-only edit không đổi amount/rate/payer.
- NOTE-02: note/payer name chứa HTML, prompt injection hoặc CSV formula được xử lý như untrusted text; note shared theo expense permission, CSV note cần opt-in.

## Next.js/Vercel acceptance

- ENV-04: root .env.local dùng NEXT_PUBLIC cho public values; unprefixed secrets chỉ ở server-only modules; scan JS/sourcemaps/HTML/RSC Flight không chứa keys/tokens. NODE_ENV=test không đọc real local credentials.
- ENV-05: user A rồi B qua server rendering, navigation/prefetch và cùng deployment không bị shared-cache leak; direct Route Handler/Server Action vẫn kiểm tra quyền; user-scoped Supabase client không reuse session của request khác.
- MEDIA-04: original10MiB được prepare≤3MiB hoặc báo lỗi chọn file nhỏ; server enforce3MiB+multipart budget và decode/EXIF rules; không assume large-body beta. Private image không qua public optimizer/cache.

- INVITE-03: hai verified users race cùng link chỉ1join; existing member không consume link hoặc nâng role; decline không revoke link toàn cục.
- INVITE-04: revoke/rotate/expiry/ownership change làm link và QR hết hiệu lực đồng thời; QR encode local đúng URL, không truyền token tới external QR service; clone QR không tạo grant mới.

## Google-only authentication — P0

AUTHV1-01..07 trong docs25 thay AUTH-01..06 credential/username coverage trước đây. Test Google-only UI và cloud allowlist, direct unsupported Auth routes, UUID profile bootstrap không cần username, PKCE/state/callback/replay, same-email spoof, provider-independent domain authorization và verified Google reauth/MFA. Email/password/OTP/SMTP checks chỉ kích hoạt khi roadmap credential change được duyệt. Native CAPTCHA missing/fake đã có cloud evidence; không dùng kết quả đó để claim OAuth đã qua CAPTCHA hoặc valid/replay token tests đã chạy.

## Design system acceptance

- DS-01: primitives dùng shadcn/ui, feature không hardcode màu/font hoặc thêm bộ UI nền tảng khác; components.json/lockfile thống nhất, token JSON và CSS mapping khớp.
- DS-02: gallery local có states và usage của primitive/domain components; production route404; external imports có source/license/dependency review, không import global demo theme hoặc tracker.
- DS-03: kiểm tra contrast của token pair và rendered UI, focus/control boundary,44px targets, input16px, keyboard focus/restore/trap, reduced motion và zoom200%.
- DS-04: mobile/desktop screenshot review, loading/error/empty/read-only states, tiếng Việt dài, foreign/home amount và currency labels không cắt số; chart có legend/labels/table và stable slug color mapping.

## Preparation / Google Sheets

PREP-01..07 trong docs22 và SHEET-01..12 trong docs23 là các release gates của scope bổ sung. Bao gồm home-only expense, identity/no quote, stage/date independence, shared budget totals, AI context, OAuth least privilege, fixed-row idempotence, unknown write outcome, outbox rollback, worker authorization, quota/backpressure, external ACL/copy disclosure và browser Picker token exception. Chưa test runtime; Google test workbook dùng synthetic data.
