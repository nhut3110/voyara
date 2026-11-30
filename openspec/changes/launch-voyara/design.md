# Design

## Context

The project folder is empty of application code. Voyara must serve mobile travelers sharing expenses with partners, while retaining exact monetary provenance and preventing cross-space access. Requirements and examples are detailed in `docs/01-product.md` through `docs/13-categories.md`; contracts contain the frozen factual currency catalog, category mapping, tool definitions and financial vectors.

## Goals / Non-Goals

Goals: usable manual entry before AI, deterministic ledger, secure collaboration, mobile-responsive UI, private media, bounded AI support and comprehensive statistics. Non-goals for this launch: bank integration, payment execution, debt settlement, public sharing, OCR/vision and offline write synchronization.

## Decisions

### Architecture and authentication

Next.js App Router uses Server Components and same-origin Node.js Route Handlers under `/api/v1`, deployed on Vercel. Browser interactions use explicit Client Components; private server data is never publicly cached or serialized as credentials. An opaque HttpOnly cookie identifies an encrypted server session; Auth tokens do not enter browser storage. BFF business queries use the caller's verified user JWT, with RLS as an independent tenant boundary. Elevated clients are isolated to private sessions, Vault and authorized Storage operations. CSRF and exact Origin checks cover writes, including login. MFA assurance must also hold for direct Data API requests.

### Money and FX

Amounts are integer minor-unit strings; DB numeric and decimal arithmetic determine results. The displayed rate is always home major units per foreign major unit. `home_paid` preserves the exact debit; `manual_rate` multiplies once then HALF_UP rounds to home scale; `api_quote` uses a scoped dated server quote; `identity` uses1. A single tagged source prevents conflicting manual inputs. Saved home amounts never reprice when provider rates change. Changing home currency is forbidden after the first ledger entry, including later-deleted entries.

Frankfurter v2 is the default verified CNY/VND source. Latest/hourly cache and historical date semantics preserve observation provenance. Stale quotes require explicit review and older-than-seven-day lag requires manual input. API outage does not manufacture a rate. Full definitions live in `docs/03-money-and-fx.md`.

### Tenant and ownership invariants

`spaces.owner_id` is canonical. Stored member roles are editor/viewer; owner capability is derived. Reads use current active membership, no JWT-cached role. Editors edit their own created entries; owners may edit all. Two owned non-deleted spaces are enforced by serialized quota-row locks on create, restore and accepted transfer. Archived spaces count. Transfer requires recipient acceptance and removes the old personal AI credential.

### Private images

Supabase Storage private buckets have no browser/direct authenticated object access. An authorized BFF checks attachment metadata via user-JWT RLS then accesses bytes with a backend client. Proxy content responses do not expose reusable signed URLs. Raster files are decoded/reencoded, EXIF/GPS removed, sizes and resource budgets bounded. Cover and expense images share infrastructure with separate parent permissions.

### AI and tools

The effective AI source is inherit/custom/disabled. Unconfigured spaces inherit an enabled server default provider; owners may override with a tested approved base URL/key/model stored in Vault. Free/default usage is account-scoped at one turn per5000ms across spaces with an additional per-completion dispatch gate. Custom provider failures never silently use the platform key. No key is read back. Registry-only trusted origins and deployment egress controls prevent arbitrary SSRF; server fetch alone is not sufficient for custom endpoints. Model output is untrusted. Nineteen JSON-schema tools operate only in server-bound space/user context. No tool can commit ledger mutations, change roles or read credentials. Proposal drafts require browser confirmation with current authorization, version, idempotency and FX checks.

Private chats minimize data sent to providers, sharing of owner credentials with editors is opt-in, budgets are reserved atomically, and policy limits responses to travel/spending without claiming perfect prompt security or live travel verification.

### Analytics and UI

Charts aggregate saved home minor units under user-scoped queries. Filters and drilldowns reconcile exactly with the ledger. Native values are grouped by currency; payer totals do not imply debts. Expense payer is either a same-space member or a plain external name with scoped grouping; optional notes remain shared expense text and cannot change permissions. Mobile bottom navigation, accessible forms with two optional FX rows, exact source labels and image retry states form the core UX. Desktop scales to sidebar/layout changes rather than stretching a phone screen.

## Risks / Trade-offs

- Opaque BFF sessions add refresh/encryption/recovery complexity; release requires multi-tab and direct-JWT security tests.
- Trusted endpoint registry restricts arbitrary custom providers until real egress controls are available; this limit is visible rather than silently unsafe.
- Reference rates are not bank execution rates; exact debit mode and provenance labels address the difference.
- Image processing may exceed the measured Node.js function memory/time budget; a validated worker is a release gate if benchmarks demand it.
- Vault decrypt privileges and service-role paths are high-trust; migration grants review and secret-isolation tests are mandatory.
- No offline writes in this launch; UX must preserve in-tab draft state without promising later synchronization.

## Migration Plan

No production data exists. Introduce catalogs, private schemas/grants and tenant tables before the UI. Add financial constraints/RPCs and adversarial tests before connecting forms. Implement phases P1–P5 with local/staging evidence; do not archive this change or mark tasks complete from document validation alone. Future baseline is promoted only after implementation and acceptance.

## Open Questions / Deployment Gates

Brand/domain clearance, Supabase plan/region, Auth email delivery/CAPTCHA, actual MFA admin recovery APIs, image worker limits, approved provider origins/custom endpoint controls and backup retention require verification at deployment. Product semantics (FX source precedence, quota counting, roles, AI confirmation) are decided and not open-ended.

### Link and QR collaboration update

Invitations are owner-created bearer links, default viewer, single-use and seven-day expiry, hashed at rest. QR is generated locally from the same link. Verified-account login and explicit join are required; there is no recipient-email binding and scanning grants no anonymous read access. Existing members cannot elevate roles with the link. Rotation/revocation affects future acceptance, while removing joined members is separate. Pre-auth context uses encrypted short-lived server state; no email outbox or Resend app API is required. Auth verification and password-reset email delivery remain independent requirements.

### Google-only accounts and future extensions

V1 supports only Google through a typed server provider adapter and shared trusted identity/session/profile services. Email/password/OTP, other providers and manual linking are disabled at Supabase and BFF boundaries; new-user Google signup stays enabled. Bootstrap profiles by Auth UUID without mandatory username or SMTP verification. Additional providers/credential flows are future changes with migration and security gates, not dormant enabled code paths. Native Turnstile remains configured but is not assumed to gate OAuth. Google-sensitive reauthentication/MFA recovery has no password/email fallback. Public login requires observed External/In production status and correct branding/redirects. See docs20/24/25.

### Shared design system

Use shadcn/ui with a consistent Radix foundation for all basic components, semantic CSS variable tokens and Be Vietnam Pro typography. Domain components compose project primitives using typed APIs, CVA variants and cn(); external sources prioritize official and compatible shadcn registries with source/license/accessibility review. Light v1 tokens and component rules are specified in docs/21-design-system.md and docs/contracts/design-tokens.json. A development-only gallery, real responsive review and contrast/accessibility checks are required before shipping UI.

### Preparation and Google Sheets projection

Explicit stages use the same ledger; payment date and stage are independently reviewed. Home-only identity and any selectable original currency are allowed, with atomic historical usage tracking separate from trip settings. Totals include all stages; daily-trip metrics declare their scope.

Optional Sheets uses dedicated Google integration OAuth with drive.file, Picker/create-file selection and Vault refresh grants. The web Picker receives only an in-memory Google access token as an explicit isolated exception; Supabase tokens and refresh secrets remain server-only. A transactional outbox, fixed row slots, generation backfills, bounded Next workers and Supabase Cron recover background delivery. Google API atomic batches are not distributed exactly-once writes. External Sheets ACLs/copies and in-flight revocation limits require disclosure. See docs22/23 for data, schema, operations and acceptance gates.
