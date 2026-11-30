## 1. Foundation and security boundaries — P1

- [x] 1.1 Scaffold Next.js App Router, React, TypeScript strict and accessible routing without embedding secrets.
- [x] 1.2 Configure lint, type checks, dependency lockfile and isolated CI environments.
- [x] 1.3 Create local Supabase schema, private schemas, explicit grants and RLS test harness.
- [x] 1.4 Implement opaque encrypted server sessions, cookie policy, CSRF and exact-origin protections.
- [x] 1.5 Implement Google-only PKCE login, idempotent UUID profile bootstrap, logout and disabled-provider enforcement without username/password or SMTP routes.
- [x] 1.6 Implement refresh serialization, session revocation and recent reauthentication.
- [x] 1.7 Implement TOTP MFA, one-time recovery codes and direct-JWT assurance enforcement.
- [x] 1.8 Implement profiles, space membership helpers and same-space foreign-key constraints.
- [x] 1.9 Implement transactional create-space quota, setup fields and initial owner membership.
- [x] 1.10 Prove denied direct REST/RPC requests and concurrent two-space quota invariants.

## 2. Ledger and FX — P2

- [x] 2.1 Version and seed reviewed ISO currency and category catalogs with license notices.
- [x] 2.2 Implement canonical amount parsing, decimal arithmetic and all financial vectors.
- [x] 2.3 Implement Frankfurter adapter, dated snapshots, cache/coalescing, quote grants and outage policy.
- [x] 2.4 Implement exclusive FX modes, exact home-debit preservation and home-currency freeze.
- [x] 2.5 Implement expense create/preview/update/delete RPCs, idempotency and revisions.
- [x] 2.6 Build mobile expense form with two optional conversion rows and source labels.
- [x] 2.7 Build expense list/detail, bounded search/filters, payer selection and version-conflict UI.
- [x] 2.8 Test bank-debit examples, small amounts, mixed scales, historical dates and quote tampering.

## 3. Private media — P2

- [x] 3.1 Configure private buckets with no direct browser object or signed-URL access.
- [x] 3.2 Implement upload reservations, stream limits and signature/decode validation.
- [x] 3.3 Implement resource-bounded reencoding, orientation normalization, EXIF removal and thumbnails.
- [x] 3.4 Implement authorized content proxy and same-space parent attachment mutations.
- [x] 3.5 Implement camera/gallery UI, optional-image failure recovery and safe replacement.
- [x] 3.6 Implement orphan/purge jobs and prove cross-space/file-format attack denials.

## 4. Collaboration and lifecycle — P3

- [x] 4.1 Implement owner/editor/viewer checks for every route, RPC and resource type.
- [x] 4.2 Implement expiring hashed invitation links, local QR rendering, one-time token display and safe rotation/revocation.
- [x] 4.3 Implement authenticated bearer-link acceptance, explicit join review, replay handling and capacity locks without target-email binding.
- [x] 4.4 Implement partner list, role changes, removal and non-owner leave.
- [x] 4.5 Implement accepted ownership transfer, ordered quota locks and credential detachment.
- [x] 4.6 Implement archive/unarchive, deletion/restoration and protected account deletion.
- [x] 4.7 Verify removal against stale sessions, pending drafts/uploads and queued exports.

## 5. Analytics and export — P3

- [x] 5.1 Implement user-scoped exact saved-home aggregate RPCs with common filter fingerprints.
- [x] 5.2 Build overview, category, daily, cumulative, budget, payer and currency views.
- [x] 5.3 Build FX provenance, trend, comparison and largest-expense views.
- [x] 5.4 Implement accessible chart tables, tap tooltips, drilldowns and all empty states.
- [x] 5.5 Implement safe CSV, row limits, reauthorized private download and formula neutralization.
- [x] 5.6 Verify totals reconcile and benchmark representative 10k-entry spaces.

## 6. Provider credentials and assistant — P4

- [x] 6.1 Configure Vault grants and restricted credential routines with write-only owner API.
- [x] 6.2 Implement approved endpoint registry, canonical URL checks and deployment egress gate.
- [x] 6.3 Implement sanitized model discovery, capability probe and bound connection-test proof.
- [x] 6.4 Implement atomic credential save/rotation/removal and key version invalidation.
- [x] 6.5 Implement owner-only default, editor opt-in, per-user provider consent and private chats.
- [x] 6.6 Implement schema validation and actor-bound dispatcher for all nineteen tools.
- [x] 6.7 Implement deterministic extraction drafts, clarification states and selected-media attachment.
- [x] 6.8 Implement browser-only confirm routes for create/update/delete and atomic batch commits.
- [x] 6.9 Implement atomic turn/token reservation, bounded loops, timeout and safe provider errors.
- [x] 6.10 Run prompt-injection, secret-leak, SSRF, stale-privilege and malformed-provider suites.
- [ ] 6.11 Verify an authorized actual provider/model path without conflating mocks with live evidence.

## 7. Product polish and release — P5

- [ ] 7.1 Review final mobile/tablet/desktop visual design and one-handed expense usability.
- [ ] 7.2 Test keyboard, screen reader, AA contrast, 200-percent zoom and reduced motion.
- [ ] 7.3 Test physical Android Chrome and iOS Safari camera, keyboard and weak-network flows.
- [ ] 7.4 Verify Google public publishing/branding/callbacks, disabled unsupported providers and Google-appropriate MFA recovery deployment requirements.
- [ ] 7.5 Exercise retention/purge, backup restore and Vault/session-encryption key rotation runbooks.
- [ ] 7.6 Complete privacy/provider disclosures, brand/domain checks and production operational limits.
- [ ] 7.7 Collect all P0 acceptance evidence, security review and staging performance results.
- [ ] 7.8 Archive this change and promote baseline specs only after implemented acceptance passes.

## 8. Follow-up requirements — env, free AI and payer/note

- [x] 8.1 Implement public/server/provisioning env validation and service setup from the three templates.
- [x] 8.2 Prove secret exclusion from frontend bundles and actual env ignore rules.
- [x] 8.3 Implement member/external payer, snapshot identity, optional notes and unchanged-field edit behavior.
- [x] 8.4 Extend payer-key grouping, filters, CSV and AI schemas with denial/injection tests.
- [x] 8.5 Implement inherit/custom/disabled resolution and platform-secret config/version checks without silent fallback.
- [x] 8.6 Implement atomic per-account5000ms free admission and per-completion dispatch gates across spaces/instances.
- [x] 8.7 Test exact cooldown boundaries, concurrency, idempotency, free/global budgets and source revocation.

## 9. Next.js and Vercel architecture update

- [x] 9.1 Scaffold App Router with Server Components, explicit Client Components and server-only Node.js Route Handlers instead of a separate Edge BFF.
- [x] 9.2 Configure Vercel environment scopes and verify root dotenv loading, secret exclusion from RSC/client output and tenant cache isolation.
- [x] 9.3 Implement client image preparation plus3MiB server-upload cap and authorized unoptimized private delivery.
- [ ] 9.4 Validate function duration, streaming export and durable background-job constraints against the actual deployment plan.

## 10. Google-only authentication and extensibility — P1/P5

- [x] 10.1 Verify Google-only settings through direct Auth APIs; retain existing Turnstile protection without claiming it gates OAuth automatically.
- [x] 10.2 Implement typed server provider registry, Google start/callback adapter and distributed auth-start limits with disabled-provider denial.
- [x] 10.3 Implement shared UUID identity/session/profile services without mandatory username or credential lookup schema.
- [ ] 10.4 Complete OAuth branding/public publishing and exact callback configuration; preserve nonce checks and minimal login scopes.
- [x] 10.5 Implement verified Google reauthentication and MFA recovery with no password/email fallback or v1 linking routes.
- [x] 10.6 Run AUTHV1-01..07 and session/MFA/RLS suites, recording current cloud state separately from app runtime evidence.

## 11. Design system foundation — P1/P5

- [x] 11.1 Initialize compatible shadcn/ui, Tailwind and Radix configuration with components.json and lockfile; map approved semantic tokens and self-host Be Vietnam Pro.
- [x] 11.2 Add shared shadcn primitives and development-only component gallery with responsive, keyboard and state examples; production gallery returns404.
- [x] 11.3 Build domain components from shared primitives, enforcing typed APIs, token-only styling, money readability and source/license records for external imports.
- [ ] 11.4 Verify actual rendered contrast, mobile keyboard/safe areas, long Vietnamese content and amounts, chart tables, zoom and reduced motion across required viewports.

## 12. Expense stages and preparation — P1/P2/P3/P4

- [x] 12.1 Add explicit expense_stage, stage/date warning acknowledgement, atomic currency usage separate from trip settings and backfill policy for any fixtures.
- [x] 12.2 Implement stage-aware defaults, flexible currency picker and identity home-only flow without changing financial invariants or permissions.
- [x] 12.3 Implement stage filters/totals/daily metrics/CSV, stage-aware AI draft schemas and PREP-01..07 acceptance evidence.

## 13. Optional Google Sheets — P3-S/P5

- [ ] 13.1 Provision dedicated OAuth client, consent screen, Sheets/Drive/Picker APIs and exact callback/key restrictions with integration disabled until tested.
- [x] 13.2 Implement owner-bound OAuth/Picker/file validation, Vault refresh grants and consent/disconnect/settings endpoints.
- [x] 13.3 Implement space-serialized export sequence, transactional outbox coverage and connection lifecycle invalidation in ledger/ownership RPCs.
- [x] 13.4 Implement exact-text projection, fixed slots, staged snapshot backfill/publish, deletes, note clearing and metadata/structure checks.
- [x] 13.5 Implement narrow privileged worker RPC, authenticated bounded Next worker, leases, quota/backoff and outcome-unknown reconciliation.
- [ ] 13.6 Provision Supabase Cron/pg_net with Vault scheduler secret, immediate best-effort kick, durable recovery and operational monitoring.
- [x] 13.7 Implement owner-only shadcn integration UI, sync lag/reconnect/rebuild controls and Google ACL/copy/in-flight disclosures.
- [ ] 13.8 Execute SHEET-01..12 on synthetic workbook and verify browser token boundaries, failure recovery, per-file scopes and measured latency before enabling.

## 14. Supplied brand assets and metadata — P1/P5

- [x] 14.1 Wire the canonical SVG logo and supplied OG PNG into shared branding and Next.js public metadata with actual dimensions and deployment origin.
- [x] 14.2 Prepare reviewed small-size favicon/app-icon derivatives and verify public asset delivery, crawler previews, accessibility and private-route metadata isolation.
