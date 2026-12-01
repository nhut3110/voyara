# Security review and deployment — 2026-11-30

Scope: generated Next.js app, server authentication, tenant SQL/RLS, media authorization,
provider URLs, secrets, runtime build and deployment configuration. This is an engineering
review with automated checks, not an independent penetration test.

## Remediations

- PostgreSQL now verifies certificate chain and hostname with the official public Supabase CA.
  URL query options cannot override TLS policy. Only exact loopback hosts permit plaintext.
- The migration compatibility bootstrap refuses anything except an isolated local `voyara_test` database.
  Migration execution uses a database advisory lock. Never run fixture DB tests against cloud.
- `pg` is a production dependency. Runtime pools are capped at three connections per instance.
- JWTs are verified using Supabase JWKS, expected issuer/audience, signature, expiry and session claims.
  The deployed Supabase JWKS was checked and uses ES256.
- OAuth nonce correlation is checked in the atomic state-consumption query. Redirect paths reject
  backslashes/control characters. Reauth verifies a newly created, different, live Auth session
  against the trusted OAuth context, rather than trusting a refreshed JWT's `iat`.
  App state and browser nonce travel in the same HttpOnly correlation cookie; `redirect_to`
  is the exact callback URL, so no wildcard query allowlist is needed.
- BFF session checks include revoked Auth sessions, live session existence and current verified MFA factors.
  MFA verification checks returned subject and AAL2. Pending MFA login can reach the challenge screen
  without trying a tenant/profile bootstrap that RLS correctly denies at AAL1.
- Additional migration `20261130000500_launch_security_hardening.sql` rejects missing session IDs/deleted
  users, explicitly denies anonymous RPC execution, requires Vault instead of plaintext fallback,
  and enforces recent reauth within sensitive public RPCs as well as at the BFF boundary.
- Account deletion checks the Auth API result and uses Auth soft deletion to preserve shared-ledger FKs.
  It revokes sessions and pseudonymizes the profile; it is not a physical purge of historical ledger records.
- Production script CSP uses a fresh per-request nonce with `strict-dynamic`; no script `unsafe-inline`
  or `unsafe-eval`. JSON bodies are bounded while streaming, before full allocation.
- Secret scanning covers encryption keyring entries, cursor/worker/client secrets, client assets and
  prerendered responses. Local environment files and Vercel metadata remain gitignored.

## Deployment boundaries

- Runtime requires `DATABASE_URL` because opaque sessions and private services use SQL. Use Supabase
  transaction pooler (port 6543) for Vercel. Keep the local session-pooler URL for migrations and
  `DIRECT_URL` out of hosting env unless an operator explicitly needs it there.
- Prefer a separate restricted runtime database role in a subsequent hardening change; the existing
  database URL is administrative. All database URLs and Supabase elevated keys are server-only.
- Deploy only required runtime env, not `.env.services.local`, Google provisioning secrets or
  DB fixture credentials. Preview deployments must not reuse production database/secrets by default.
- Keep `AI_DEFAULT_ENABLED=false` and `GOOGLE_SHEETS_ENABLED=false`. NVIDIA trial terms/quality are
  not approved for production personal data; Sheets OAuth and worker provisioning are separate work.
- GitHub identity/config must remain repository-scoped. No global Git or shared CLI account changes.
- Build and app deployment never run migrations automatically. Apply reviewed additive migrations
  independently, after inspecting the live migration ledger and table counts.
- Use exact production origin, Supabase callback allowlist and Turnstile hostname; no blanket preview
  wildcard. Google Cloud callback remains the Supabase Auth callback, not the app callback.

## Verification and release limits

Verified before deployment: production build, lint, TypeScript, isolated DB RLS/quota/concurrency,
JWT/security regressions, production HTTP/security headers, canonical assets and bundle secret scan.
Production npm audit reported zero advisories at review time.

Cloud preflight confirmed four foundation migrations already applied, zero spaces and one Auth user.
No fixture data is inserted into cloud. Deployment evidence should record the final Git SHA, URL,
applied migration versions and actual HTTP checks without credentials.

A real Google login by the project owner has succeeded on production, landing at `/spaces`
with no browser console errors. Public readiness still requires confirming Google Cloud Audience
is In production (not Testing); its final Publish dialog is prepared and awaiting user confirmation. MFA/recovery, account deletion, image storage lifecycle/cleanup,
provider billing limits and operational retention require additional live integration validation.
Do not infer those flows work end-to-end solely from unit tests. Optional integrations stay disabled.

## Cập nhật tích hợp đang kiểm thử 2026-11-30

Google audience đã quan sát External/In production; Sheets/Drive APIs và callbacks local3100/production đã lưu. Migrations006-008 đã áp dụng cloud, đồng thời 9 SQL fixture tests pass. Memory-only user JWT cho private Realtime là ngoại lệ BFF có tài liệu tại docs25/30. Hai Google accounts đã test private WebSocket, presence, expense INSERT và stale-write conflict giữ draft. Local NVIDIA mặc định đã thử model Mistral, tạo/lưu khoản38CNY x3800=144400VND; Sheets đã nhận đủ5rows. Không suy từ kết quả local sang production: env integrations/deploy/scheduler còn phải xác minh khi phát hành.

Đã sửa mapper rate làm mất integer trailing zeros khi PostgREST trả number3800; canonical decimal conversion giữ nguyên rate. Có regression tests cho numeric text và integer. Không có bằng chứng ledger cũ đã bị ghi sai do lỗi này; dữ liệu thử đã đối chiếu amount/rate.


## Release 2026-12-01: Cloudflare AI queue

See docs36 and changelog/2026-12-01-trips-expenses-and-ai-worker.md. AI default/Sheets readiness follows the later approved integrations, not the initial disabled defaults above. No global Git changes. The Worker uses dedicated AI_JOB encryption and AI_CREDENTIAL keyrings; do not copy web auth/invite/MFA roots or Supabase elevated keys. Provision secrets explicitly, verify authenticated health and a real queue turn, then enable the web background flag. Actions deploy only relevant changes and keep runtime vars. Paid Containers are not required.
