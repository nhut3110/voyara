# Architecture và API contract

## Stack quyết định

Full-stack: **Next.js App Router + React + TypeScript strict**, deploy **Vercel**. App Router thay React Router; Server Components cho page/layout và dữ liệu ban đầu, Client Components cho form/chart/chat tương tác; TanStack Query chỉ dùng khi cần state/refetch ở client. React Hook Form + Zod, decimal.js, lucide-react, Recharts giữ như cũ. Supabase cung cấp Auth, Postgres/RLS/RPC, Storage và Vault. BFF, AI/FX calls và media processing chạy Next.js Route Handlers với Node.js runtime; không cần Supabase Edge Functions cho baseline hoặc rewrite sang backend khác. Không dùng static export cho ứng dụng có auth/server routes. Private server modules đánh dấu `server-only`; secret không mang prefix `NEXT_PUBLIC_`.

Luồng: Browser(cookie+CSRF) → same-origin Next.js BFF → Auth/session validation → Supabase user-JWT client → RLS/RPC. Chỉ backend credential/media/session paths dùng elevated client sau authorization cụ thể. Server quyết định quyền, quota, math, AI tool dispatch và file access. Supabase project keys/endpoints không phải bí mật quyền: direct Data API với user JWT vẫn phải bị RLS/grants chặn mọi hành động trái phép. RLS cũng kiểm tra AAL nếu user đã bật MFA, không chỉ BFF.

AI: BFF → resolve inherit/custom/disabled → provider registry/egress check → default server secret or space Vault credential → free account/dispatch limiter when applicable → fixed model endpoint → strict tool dispatcher → actor-scoped DB. Provider không được gọi database/network tùy ý. API FX: server → fixed Frankfurter host → immutable quote/cache.

## API conventions

Prefix `/api/v1`. Dates `YYYY-MM-DD`, timestamps RFC3339 UTC, currencies uppercase ISO, amounts minor-unit **strings**, decimal rates strings. Responses `{data, request_id}` hoặc `{error:{code,message,field_errors?,retry_after?}, request_id}`. Error text không chứa stack, SQL, secret/provider raw body. Normalization/financial result trả từ server. `Idempotency-Key` UUID bắt buộc create expense, accept invite, commit AI draft, create space và AI chat turn; giữ 24h, actor/action/space/payload hash scoped. Same key+same payload trả result trước; different payload →409. Create retries sau network error phải giữ key. Version changes dùng `expected_version` hoặc If-Match bắt buộc.

HTTP: 400 malformed; 401 no valid session; 403 hành động không được phép trong space đã đọc được/reauth required; 404 resource không tồn tại hoặc không được đọc; 409 quota/conflict/idempotency; 413 upload; 422 validation/FX; 429 limits; 502 upstream invalid; 503 provider unavailable. `Cache-Control: no-store` cho authenticated APIs và media/chat. Auth generic responses không dùng status để lộ email existence. Body limits: JSON thường64KiB; chat8KiB gồm metadata (message≤4000 chars); upload file≤3MiB sau client preparation, tổng multipart dưới Vercel4,5MB, enforced streaming.

## Endpoint inventory

| Method/path | Behavior / gate |
|---|---|
| POST `/auth/google/start`, GET `/auth/callback` | Google-only PKCE/browser-bound callback, verified identity và opaque session; provider allowlist kiểm server |
| POST `/auth/sign-out`, `/auth/sign-out-all` | CSRF; revoke session(s), clear cookie |
| GET `/auth/session`, `/account/sessions` | Safe account/session metadata, no tokens |
| POST `/auth/reauth`, `/auth/mfa/enroll`, `/auth/mfa/challenge`, `/auth/mfa/unenroll` | Recent auth/AAL conditions; recovery gate documented separately |
| PATCH `/account/profile` | Own display name/locale only; không sửa canonical provider email/identity |
| DELETE `/account` | Recent auth; refuse while owning undeleted space; handle deletion confirmation |
| GET `/catalog/currencies`, `/catalog/categories` | Versioned non-sensitive fixed catalogs; cacheable ETag public |
| GET/POST `/spaces` | Member listing; create RPC/quota lock |
| GET/PATCH `/spaces/:s` | Active member read; owner metadata edit with version |
| POST `/spaces/:s/archive`, `/unarchive`, `/restore`, DELETE `/spaces/:s` | Owner; archive/unarchive toggle read-only state; restore is deleted-space recovery with quota recheck; reauth delete |
| GET/POST `/spaces/:s/invitations` | Owner, safe pending list / create single-use share link (raw token returned only once) |
| POST `/spaces/:s/invitations/:i/rotate`, DELETE same | Owner rotates or revokes; rotation invalidates old link/QR, returns new token once |
| POST `/invitations/inspect`, `/invitations/accept`, `/invitations/decline` | Token in POST body, not logs/query; inspect minimal preview only for authenticated verified users; explicit acceptance consumes bearer token; no target-email binding |
| GET `/spaces/:s/members`, PATCH/DELETE `/members/:u` | Member safe display read; owner role/remove; cannot remove owner |
| POST `/spaces/:s/leave`, `/ownership-transfers` | Leave non-owner; owner creates transfer to active editor |
| POST `/ownership-transfers/:id/accept`, DELETE same | Designated recipient accepts; owner cancels; quota locks and key detach |
| GET/POST `/spaces/:s/expenses` | Read member; create owner/editor through write RPC |
| GET/PATCH/DELETE `/spaces/:s/expenses/:e` | Same-space relation; editor own-created only mutation; version/idempotency |
| POST `/spaces/:s/fx/quotes` | Member; pair/date allowed; server cached provider and grant |
| POST `/spaces/:s/expense-previews` | Owner/editor; pure validated normalized monetary preview, no ledger write |
| GET `/spaces/:s/analytics`, `/analytics/drilldown` | Member scoped RPC/filter validation; no service-role aggregate |
| POST `/spaces/:s/exports`, GET `/exports/:id/download` | Member; creation and download reauthorize, safe CSV |
| POST `/spaces/:s/attachments` | Owner cover or owner/editor expense upload; size/MIME/tenant/reauth not required for ordinary image |
| GET `/spaces/:s/attachments/:id/content`, `/thumbnail` | Proxy authorized private file, no storage signed URL returned |
| DELETE `/spaces/:s/attachments/:id` | Parent edit permission, pending uploader ownership, version where attached |
| GET `/spaces/:s/ai/settings` | Owner safe status, mode and resolved provider metadata only; no credential |
| GET `/spaces/:s/ai/status` | Authorized AI user sees effective source/model/availability/free cooldown, never secret |
| POST `/spaces/:s/ai/test` | Owner recent auth; base URL+candidate key used transiently, sanitized model list; no key persist yet |
| PUT `/spaces/:s/ai/settings` | Owner recent auth; atomic Vault/config save after validation |
| DELETE `/spaces/:s/ai/credential` | Owner recent auth; disable and purge key/version, cancel pending provider use |
| POST `/spaces/:s/ai/conversations`, GET `/ai/conversations` | Authorized AI actor; own conversations only |
| POST `/spaces/:s/ai/conversations/:c/messages` | Authorized actor, current membership, own chat, quotas, bounded tool loop |
| DELETE `/spaces/:s/ai/conversations/:c` | Own chat; owner no special access to others' private chat |
| GET/PATCH `/spaces/:s/ai/drafts/:d` | Same actor+space; edit draft locally validated |
| POST `/spaces/:s/ai/drafts/:d/commit` | Human browser confirmation, CSRF, idempotency, user rights/version, current FX review |
| POST `/spaces/:s/ai/drafts/commit-batch` | Human selection of1–10own drafts with expected versions; atomic all-or-nothing commit, no model tool access |

## Expense create shape (illustrative)

```json
{
  "title": "Lẩu Trùng Khánh",
  "category_slug": "restaurants",
  "expense_date": "2026-11-30",
  "expense_stage": "during_trip",
  "payer": {"kind":"member","member_user_id":"<active-space-member-uuid>","name":null},
  "foreign_currency": "CNY",
  "amount_foreign_minor": "80000",
  "fx_input": {"mode": "home_paid", "home_paid_minor": "3040000"},
  "attachment_id": null,
  "note": null
}
```

`manual_rate`: `{mode:"manual_rate",rate_home_per_foreign:"3800"}`; `api_quote`: `{mode:"api_quote",quote_id:"<opaque grant>",accept_stale:false}`; `identity`: `{mode:"identity"}`. Server rejects unknown write fields (`created_by`, `owner_id`, computed amounts, foreign space_id, client rate source). API schemas will be generated/validated from this contract before frontend forms; examples here are not executable handlers.

## Deployment variables và observability

Public: only app version/origin and non-secret branding config; Supabase publishable key is not an elevated key but browser need not call DB directly in BFF mode. Server secrets: Supabase URL/publishable+service key, auth session encryption key ring, rate-limit configuration, provider registry allowlist, SMTP configuration through Auth, pre-auth invite-context encryption key. User AI keys belong in Vault, not deployment environment; the application default provider credential is server-only managed env. See docs16 and the three env templates.

Structured logs: request_id, route, outcome, latency, role, opaque user/space IDs, provider registry ID, token counts (no prompts); redact headers/cookies/query invite token/password/key and provider messages. Error monitoring disable form/body capture and session replay on auth/AI/chat/upload. Alert on repeated RLS denial, quota failures, 401 provider failures, orphan cleanup backlog, AI spend cap and FX outage. All operational retention must match privacy notice.

## API ownership boundaries

`auth/session`: login and cookie lifecycle; `spaces/membership`: quota/roles/invites; `ledger`: money + expense writes; `rates`: provider snapshots; `media`: private image pipeline; `analytics`: scoped aggregates/export; `assistant`: Vault/provider/tools/drafts. Shared server authorization helper, currency math and error vocabulary; never duplicate the financial formula inside an AI prompt as an alternative implementation.

## Bổ sung payer/note và trạng thái AI

Expense `payer` là member hoặc external-name object, nullable để default actor khi tạo. Chi tiết validation, historical snapshot và PATCH giữ nguyên field chưa sửa ở [payer/note contract](17-expense-payer-and-note.md). `note` nullable plain text≤2000 Unicode code points; không thay đổi FX hoặc quyền.

AI settings ghi mode inherit/custom/disabled; `GET /ai/status` trả source platform_default/space_custom, safe provider/model label, availability và cooldown của actor, không key. Đổi custom về inherit là mutation owner tường minh. AI_FREE_COOLDOWN trả HTTP429 với Retry-After seconds và `retry_after_ms`; idempotent retry không dispatch lại provider. Env templates và mapping nằm trong [environment guide](16-environment-and-services.md).

Settings update mode contract: `{mode:"inherit",allow_editors:false,expected_version:1}` hoặc `{mode:"disabled",...}` không nhận key/base URL/model overrides; default model do operator chọn. Mode custom mới nhận candidate URL/key/model và bound test proof. GET settings/status không trả các credential này. Nếu default đang unavailable, inherit vẫn là lựa chọn đã lưu nhưng execution trả trạng thái unavailable, không lấy key của một space khác.

## Next.js execution

Các page Server Components gọi server domain services trực tiếp sau authorization, không HTTP tự gọi chính /api để tải dữ liệu ban đầu. Route Handlers là boundary cho browser interactions. Chỉ forms/chart/chat dùng Client Components; client state/query keys phải scope space. Cookie mutations đặt trong handlers/actions, không set cookie trong render. User-JWT clients tạo theo request, không dùng global mutable session giữa nhiều user. Chi tiết cache, Vercel limits, media và deployment trong [Next.js/Vercel design](19-nextjs-vercel.md).

## Share-link API details

Create invitation nhận role viewer/editor, không nhận target email; trả invitation ID, expiry, role và raw URL token đúng một lần. QR tạo ngay tại client từ URL đó. Rotate là mutation owner atomic thay link/QR cũ; list không trả raw tokens. Pre-auth `/invitations/context` chỉ giữ encrypted token và trả opaque HttpOnly handle, hạn15phút; không trả space data trước verified login. Inspect sau login trả preview tối thiểu; accept cần user confirm và CSRF. Decline chỉ clear context, không revoke invitation cho mọi người. Owner remove member và owner revoke link là hai thao tác khác nhau.

## Google-only và provider extension

V1 chỉ `/auth/google/start` và `/auth/callback` cho login/registration; shared logout/session/reauth/MFA endpoints giữ nguyên. `/auth/register`, `/auth/sign-in` credential, verify/reset/password-add/username/link endpoints không triển khai và không có fallback admin user creation. Server provider registry chỉ enable Google; client không tự chọn arbitrary provider. Future provider/credential adapters theo docs25 giữ nguyên trusted Auth UUID, session và domain permission contract. Google client secret provision trong Supabase, không runtime frontend. No SMTP requirement v1.

## Preparation và Google Sheets endpoints

Expense create/preview/PATCH bổ sung expense_stage; read filters thêm expense_stages (omitted=all). Home original currency hợp lệ không cần nằm trong trip list, selectable currency mới được usage-record trong save RPC; không đổi owner settings. Warning acknowledgement theo docs22. API ví dụ cũ cần expense_stage khi generate schema implementation.

Google Sheet owner integration endpoints và private worker contract theo docs23 mục8. OAuth Sheets callback là `/api/v1/integrations/google-sheets/callback`, không sign-in callback. Transactional outbox và cron recovery xử lý Google bên ngoài ledger transaction; Google outage không làm save expense thất bại. BFF chỉ best-effort kick, không dùng fire-and-forget làm nguồn delivery duy nhất.
