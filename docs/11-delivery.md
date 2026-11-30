# Delivery plan — trước khi code

## P0 — Specification readiness (đợt hiện tại)

Chuẩn bị product, UX, money, data, security, API, AI, media, analytics và QA docs; currency/category catalog; prompt/tool JSON; financial vectors; OpenSpec proposal/design/specs/tasks. Kiểm tra JSON, liên kết, định dạng và tính nhất quán. Đợt này chưa scaffold ứng dụng, tạo cloud project hoặc nhận credential của user.

Exit: mỗi yêu cầu có requirement/scenario và phase triển khai; các giới hạn cần kiểm chứng được ghi thành release gate.

## P1 — Foundation, auth và tenant boundary

Scaffold Next.js App Router + React + TypeScript, lint/typecheck/CI và local Supabase migrations. Implement BFF session cookie, Google-only OAuth PKCE, shared provider registry/UUID profile bootstrap, disabled credential providers và TOTP/recovery, CSRF/CSP, quota và membership primitives. Khóa RLS/grants, Vault và private Storage trước khi kết nối UI. Dựng setup/list space responsive.

Exit: test bằng Auth users thật ở local, denial qua direct REST/RPC, concurrent quota tests; không token/key trong browser. Cần kiểm Google public publishing/callbacks, native protection hiện có và staging; không cần SMTP trong v1.

## P2 — Ledger, FX và ảnh

Seed catalog; implement locale parsing, decimal math, FX resolver/cache/snapshots và form hai dòng optional. Dựng list/detail/edit/delete, người trả, versioning, idempotency, audit. Implement cover/memory image, camera/gallery và cleanup quota.

Exit: toàn bộ financial vectors qua; CNY/VND API smoke; EXIF và file-validation tests; nhập khoản chi hoạt động trên mobile, kể cả API FX lỗi và ảnh thất bại. Chưa cần AI để dùng được app.

## P3 — Collaboration, settings và analytics

Invite link/QR, accept/decline/revoke, đổi quyền/leave và ownership transfer. Hoàn thiện archive/unarchive/delete/restore cùng quota. Dựng charts, filters, drilldown, private CSV export và space settings.

Exit: ma trận bốn test users qua các đường truy cập; thu hồi quyền có hiệu lực ở request tiếp theo; tổng chart bằng ledger; chart/table responsive. Quyền nền tảng đã phải có từ P1/P2.

## P4 — AI Vault và assistant

Provider registry và egress gate; test base URL/key/model, model capability probe, Vault save/rotate/delete. Consent owner/editor, usage limits, private chat, strict tool dispatcher, prompts, NL expense drafts và human-confirmed batch/create/edit/delete.

Exit: prompt-injection, SSRF, key isolation, cross-space, stale privilege và tool-validation tests. Có smoke với provider/model thực tế khi credential và chi phí test đã được cho phép. Không mở endpoint tùy ý khi chưa có kiểm soát egress.

## P5 — Polish, staging và release

Review thiết kế mobile, accessibility và usability; test camera/bàn phím/network trên Android Chrome và iOS Safari thật. Benchmark, security regression, account deletion/retention/purge, backup restore và credential/session-encryption rotation. Hoàn thiện privacy notice và AI provider disclosure theo hạ tầng thực tế.

Exit: tất cả release gates có bằng chứng. Chỉ archive OpenSpec change và promote baseline sau implementation/acceptance; task chưa làm phải giữ unchecked.

## Những thứ phải xác nhận khi deploy

Brand/domain availability; Supabase region/plan và leaked-password protection; Google Branding/External production và callbacks; native CAPTCHA standby; approved AI endpoints; Vault grants; ảnh có xử lý được trong Node.js function budget; MFA admin recovery APIs; Vercel env scopes, cookie headers và function limits; backup retention và operational budgets. Chưa xác nhận các mục này thì chưa được claim production-ready.

## Quản lý mở rộng

Debt settlement, OCR/vision, offline writes, bank integration hoặc public sharing cần OpenSpec change riêng với dữ liệu, quyền, chi phí và UX tương ứng. Không thêm ngầm vào runtime hoặc system prompt của bản đầu.

## Bổ sung theo yêu cầu tiếp theo

P1 chuẩn bị public/server/service env validation và provisioning checklist; P2 triển khai member/external payer và optional note; P3 hỗ trợ payer keys trong analytics/export; P4 triển khai inherit/custom/disabled, platform secret và distributed free gates. Tất cả đã có scenario và task, chưa có runtime enforcement để claim đã hoạt động.

## Design foundation theo docs21

P1 chuẩn bị theme tokens, Be Vietnam Pro, shadcn/ui primitives và dev-only component gallery trước khi nhân rộng màn hình. P2–P4 tái sử dụng domain components; component ngoài được kiểm tra source/license và theo token chuẩn. P5 nghiệm thu DS-01..04 bằng browser và accessibility checks, không chỉ static validation.

## Scope bổ sung: preparation và Google Sheets

P1 thêm stage/currency schema invariants và private integration/outbox boundaries; P2 implement stage-aware manual/AI draft fields và home-only identity; P3 stage analytics/CSV và Google connection UI, P4 hoàn thiện AI stage context; phase P3-S riêng sau ledger ổn định implement Google OAuth/Picker, staged backfill, worker/cron/reconcile. P5 kiểm PREP-01..07 và SHEET-01..12, benchmark near-real-time và review Google consent/ACL policy. Integration optional flagOFF không chặn release manual ledger; không quảng cáo Sheets available trước khi đủ evidence. Bổ sung này được user yêu cầu trước code, đồng bộ ngay trong launch-voyara change (chưa có baseline deployed).

## Auth scope override hiện hành

Google-only theo docs25 thay các kế hoạch username/email/password/SMTP trước đó; các provider khác/linking/credential verification/recovery nằm ở roadmap, không chặn v1. Giữ ranh giới adapter/session/identity để mở rộng bằng change riêng.
