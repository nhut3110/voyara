# Proposal

## Why

Travelers need to record local-currency expenses quickly while retaining the exact home-currency debit when known. Shared trips, reference FX and AI capture require consistent financial semantics and enforceable tenant boundaries before a polished mobile web app can be built.

## What Changes

- Introduce Voyara: multiple named travel spaces with dates, destinations, cover, home/trip currencies and optional budget.
- Support deterministic three-source FX entry: actual home debit, manual rate, or dated reference quote; preserve saved home amounts.
- Add a fixed ISO4217 catalog, 44 categorized expense options, private memory photos and detailed scoped statistics.
- Provide verified account flows, server sessions, role-based collaboration and transactional two-owned-space quota.
- Add per-space OpenAI-compatible configuration with Vault credentials, approved egress endpoints, 19 validated tools, private conversations and human-reviewed expense drafts.
- Establish acceptance scenarios, delivery tasks and operational release gates. This change is currently specified, not implemented.

- Add server-default AI inheritance, strict five-second account-scoped free gating, environment templates, external payer names and optional shared notes.

## Capabilities

### New Capabilities

- `account-auth`: Google-only OAuth, shared provider/session boundaries, disabled unsupported methods, recovery and MFA; credentials and additional providers deferred.
- `spaces-quota`: space setup/settings/lifecycle and concurrent ownership quota enforcement.
- `collaboration`: role permissions, secure invitations, revocation and ownership transfer.
- `expense-ledger`: versioned expense capture, updates, deletion and human-confirmed writes.
- `currency-fx`: ISO currency catalog, deterministic conversion and dated FX snapshots.
- `categories`: versioned category/icon catalog and safe classification.
- `private-media`: image capture/upload/processing, tenant access and retention.
- `ai-assistant`: encrypted provider configuration, scoped tools, drafts, policy and quotas.
- `analytics`: exact saved-home aggregates, detailed charts, filters and safe exports.
- `responsive-web`: mobile-first navigation, form behavior, accessibility and explicit network states.

- `environment-config`: public/server/provisioning environment separation, service prerequisites and default-provider validation.

### Modified Capabilities

None. No application baseline exists yet.

## Impact

Future Next.js App Router + React + TypeScript frontend, Supabase Auth/Postgres/RLS/Storage/Vault with Next.js Node.js Route Handlers on Vercel, Frankfurter v2 FX integration and approved OpenAI-compatible providers. This preparation creates local documents/contracts and OpenSpec artifacts only; implementation, cloud provisioning, credentials and deployment follow the delivery phases.

## Additional pre-implementation scope

- Add explicit preparation/during-trip/after-trip expense stages, home-only input and flexible selectable original currencies without changing monetary invariants or trip settings.
- Add optional owner-authorized one-way Google Sheets near-real-time CRUD projection, per-file consent, durable outbox/worker recovery and external-copy disclosures.
- New capability `google-sheets-sync`; existing expense-ledger/currency-fx/analytics/ai-assistant gain stage semantics. This extends the same unimplemented launch change at the user's request; no deployed baseline migration has been applied.

## Latest authentication scope

Google-only v1 supersedes the earlier multi-provider credential launch design. Username/email/password, email OTP, extra login providers and manual linking move to a separately activated roadmap, with typed provider adapters and stable Auth UUID contracts retained. SMTP is not a launch prerequisite. Public Google publishing remains a verified deployment gate.
