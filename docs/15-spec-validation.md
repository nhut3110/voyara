# Kết quả kiểm tra bộ tài liệu

Ngày: **2026-11-30**. Đây là bằng chứng kiểm tra **tài liệu và contracts**, không phải kiểm thử ứng dụng.

## Đã kiểm tra

| Check | Kết quả |
|---|---|
| OpenSpec CLI | 1.13.1 |
| `openspec validate --all --strict --no-interactive` | PASS:1 change, 0 failure |
| Artifacts `launch-voyara` | proposal/specs/design/tasks đầy đủ; chưa archive |
| Formal requirements | 12 capabilities, 81 requirements, 160 scenarios |
| Implementation checklist | 90 tasks, toàn bộ unchecked |
| Local Markdown links | Không có liên kết local bị thiếu tại thời điểm kiểm tra |
| JSON syntax | Cả8 contract files parse thành công |
| Currency catalog | 178 unique ISO codes, 155 selectable; VND0/CNY2/JPY0/KWD3 minor digits đúng snapshot |
| Category catalog | 44 unique slugs; 43 unique icon names được kiểm chứng từ repository Lucide |
| AI tool schema structure | 19 unique tools; strict=true, object schemas reject extra properties và required fields khớp properties; không có ledger commit tool |
| Money examples | 18 documented vectors; 9 numeric conversion examples được tính lại độc lập bằng Python Decimal với60-digit precision; error/state vectors là acceptance plan cho implementation |
| Research | SIX, Frankfurter, TravelSpend, Supabase, Lucide và OWASP được fetch từ nguồn chính thức; CNY/VND API trả rate thực tại thời điểm nghiên cứu |

## Chưa được kiểm chứng vì chưa code

RLS/grants thực tế, Auth/MFA/session recovery, concurrent quota enforcement, Supabase Vault và Storage runtime, SSRF egress của deployment, provider AI tools, browser/device UX, camera/gallery, chart reconciliation, performance và retention jobs. Các nội dung này có requirement/scenario/QA/task, nhưng chưa phải tính năng đã chạy.

Trong đợt soạn spec ban đầu chưa tạo app source code, npm dependencies, Supabase cloud project, database migration, user credential, Git commit/push hay deployment. Trạng thái đợt cấu hình env tiếp theo được ghi riêng tại docs/18-service-readiness.md. Các file JSON là specification data, không phải runtime service.

## Bổ sung đã kiểm tra — env/default AI/payer/note

Ba env templates parse đúng, không duplicate keys; public template chỉ có NEXT_PUBLIC fields; secret placeholders rỗng và default AI tắt cho đến khi operator cấu hình. Cooldown mẫu là5000ms. JSON key-ring/registry placeholders có cú pháp hợp lệ.19tool schemas vẫn strict;4expense proposal shapes có member/external payer và note,2read filters dùng payer_keys. Link local và OpenSpec strict validation được chạy lại.

Chưa có runtime env loader, network provider, database limiter hoặc payer/note UI để claim đã hoạt động. Các test concurrency/cooldown ở server và secret exclusion trong build nằm ở implementation checklist.

## Next.js/Vercel migration validation

Public template đã dùng NEXT_PUBLIC; root .env.local hợp nhất đủ public/server values, quyền600. So sánh với backup xác nhận toàn bộ credential/application keys và AI disabled state giữ nguyên; chỉ localhost origin chuyển3000. Ignore rules kiểm tra bằng Git metadata tạm ngoài project: real env/.next/.vercel ignored, ba templates includable. JSON/local links và OpenSpec strict validation qua. Chưa next build, benchmark, deploy hoặc browser runtime vì chưa scaffold app.

## Link/QR collaboration update

Invite contract đã chuyển sang hashed single-use bearer link và QR tạo local, không recipient-email binding hoặc invitation sender. Templates/runtime env bỏ RESEND_API_KEY/MAIL_FROM; key outbox được giữ bytes và chuyển tên INVITE_CONTEXT_* cho pre-auth token context. Kiểm tra env syntax/keys, JSON và local links qua; OpenSpec strict validation chạy lại. Chưa có QR/UI/runtime code để claim acceptance tests đã qua.

## Native Turnstile / Google / username update

OpenSpec strict validation PASS sau khi đồng bộ auth requirements, design, QA, readiness và checklist: 11 capabilities,67requirements,134scenarios,73tasks toàn bộ unchecked. JSON contracts parse, local Markdown links tồn tại, năm env files/templates không duplicate key hoặc sai tên biến; hai private env files có mode0600. Không in secret, không thay cloud Auth settings hoặc chạy runtime Auth tests. Các case AUTH-01..06 vẫn là acceptance plan, không phải bằng chứng Turnstile/Google đã hoạt động.

## Design system v1 validation

OpenSpec strict validation PASS; current totals: 11 capabilities, 69 requirements, 138 scenarios, 77 unchecked tasks. Cả5 JSON contracts parse và local Markdown links hợp lệ. 15 semantic foreground/background/control pairs trong design-tokens.json đạt ngưỡng WCAG số học (text4.5:1, control/focus3:1). Đây chỉ là kiểm tra solid token pairs; chart combinations, disabled/hover/overlay/image states và rendered UI vẫn phải kiểm tra ở runtime qua DS-01..04. Chưa init shadcn, cài font/dependencies hoặc dựng gallery.

## Trip stages / Google Sheets solution validation

Đã fetch tài liệu chính thức Google Sheets scopes/limits, OAuth web-server/expiration/production, Picker overview/sample, RAW input options, Supabase Cron/Queues/schedule-functions và Vercel cron pricing; links ở docs23. Không tạo grant, file, cron hoặc gọi authenticated Google APIs.

Current totals: 12 capabilities, 81 requirements, 164 scenarios, 88 implementation tasks toàn bộ unchecked. OpenSpec strict validation PASS. Cả7 JSON contracts parse;19tool schemas giữ strict/no extra fields/required đầy đủ,4expense proposal shapes có stage và không có commit tool.25Sheet columns unique, typed text và scope drive.file không broad-drive;7stage vectors,4numeric examples được tính lại độc lập bằng Decimal60digits. Local Markdown links và env syntax/duplicate checks PASS; hai private env files vẫn0600, không in values. GOOGLE_SHEETS_ENABLED=false trong template, mọi credential mới rỗng; actual runtime/services env không bị thay đổi trong bước này.

Chưa có code/schema/worker để chạy PREP-01..07 hoặc SHEET-01..12; số học/token/schema PASS không chứng minh sync latency, OAuth/privacy/runtime permissions hoặc exactly-once effects.

## Google-only scope / provisioning validation

OpenSpec strict PASS: 12 capabilities,80requirements,158scenarios,88unchecked implementation tasks. Credential/password/username/SMTP release requirements moved to future reference, active account-auth covers Google-only/shared adapter boundaries; local Markdown links,7JSON contracts and env syntax/duplicates/private mode0600 PASS.

Cloud configuration evidence: Supabase settings200 with only google enabled, email/phone/anonymous false; no-follow authorize302 to accounts.google.com and correct Supabase callback. UI confirmed emailOTP/manual linkingOFF, Google client saved with nonce checks retained, HTTPS localhost Site URL and app callback allowlist saved. Google Data Access basic3non-sensitive scopes saved; Google Audience still External/Testing and Publish disabled pending Branding completion. Public publishing and E2E login are NOT verified. SMTP no longer required for v1, no app credential or password UI/code was created.

## User-supplied brand assets

SVG XML và local mask references hợp lệ, không script/external-resource payload; supplied path/transform/colors giữ nguyên, chỉ bỏ chat escaping và chuẩn hóa whitespace. OG PNG1376×768 copy byte-for-byte từ attachment, SHA-256 khớp registry. Brand paths/dimensions,8JSON contracts và local Markdown links PASS; OpenSpec strict PASS. Current totals:12capabilities,81requirements,160scenarios,90unchecked tasks. Chưa có runtime metadata/head, favicon variants hoặc social crawler preview vì chưa scaffold app.
