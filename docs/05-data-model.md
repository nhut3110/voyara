# Data model và transaction design

Đây là schema design, chưa phải migration đã chạy. UUID server-generated, timestamps UTC `timestamptz`, expense/trip day là `date`; mọi tiền integer minor units dạng numeric, mọi ledger write versioned. Tên schema dưới đây là ranh giới quyền dự kiến, không được dùng tên schema để thay authorization.

## Tables

| Table | Key fields / invariants |
|---|---|
| `public.profiles` | `user_id` FK Auth, display_name 1–80, locale, onboarding_complete; không chứa credential; đọc profile của mình hoặc projection display name trong space được phép |
| `private.oauth_contexts` | state_hash, encrypted PKCE verifier, session/browser binding, intent sign-in/link/reauth, safe return path, expires_at, consumed_at; reuse versioned session encryption, no browser token storage |
| `public.currency_catalog` | code PK char(3), numeric_code char(3), name, minor_units, selectable, catalog_version; read-only, migration-managed |
| `public.spaces` | id, owner_id, name, description≤2000, start_date, end_date, timezone, home_currency_code, home_currency_scale, default_currency_code, budget_home_minor nullable, status active/archived, cover_attachment_id nullable, ledger_started_at nullable, version, created_at, deleted_at |
| `public.space_currencies` | PK `(space_id,currency_code)`, is_trip_currency, added_at; default references a trip-flagged row, max10 trip flags; home always allowed, any selectable expense currency gets historical usage without changing trip settings; used rows retained |
| `public.space_destinations` | id, space_id, country_code, city_label≤120; max 10/space |
| `public.space_members` | PK `(space_id,user_id)`, stored role editor/viewer, joined_at, removed_at; owner API role derived from spaces.owner_id |
| `public.space_invitations` | id, space_id, role editor/viewer (default viewer), token_hash unique, max_uses=1, created_by, expires_at, consumed_by/at, revoked_at; hash never in normal list projection |
| `private.owner_transfer_requests` | id, space_id, from_user_id, to_user_id, expected_space_version, expires_at, accepted_at/revoked_at; pending only one/space |
| `public.categories` | stable slug PK, label keys, icon_name allowlist, color_token, group, aliases, sort_order, active; global read-only catalog |
| `public.fx_snapshots` | id, provider, base_code, quote_code, requested_date nullable, observed_date, rate numeric(38, 18)>0, fetched_at, provenance json bounded, immutable; contains no user ledger |
| `private.fx_quote_grants` | opaque id, snapshot_id, space_id, requested_for_expense_date, expires_at, stale_acceptance_required; scoped resolver only |
| `public.expenses` | id, space_id, category_slug, title≤120, note≤2000, expense_date, expense_stage preparation/during_trip/after_trip, stage_date_mismatch_acknowledged, payer_kind, payer_user_id nullable, payer_name nullable, payer_name_normalized nullable, payer_display_name_snapshot, created_by, foreign_currency_code/scale, home_currency_code/scale, amount_foreign_minor, amount_home_minor, fx_mode, rate_home_per_foreign, fx_snapshot_id nullable, fx_observed_date/provider nullable, attachment_id nullable, version, created/updated/deleted_at |
| `private.expense_revisions` | id, space_id, expense_id, version, actor, operation, minimum before/after financial/category/date fields; no notes/images/key; append-only |
| `public.attachments` | id, space_id, expense_id nullable, purpose expense_memory/space_cover, uploader_id, quarantine_key nullable, object_key, thumb_key, MIME, bytes, width, height, state pending/processing/ready/failed/deleted, expires_at, created_at, deleted_at |
| `public.space_ai_settings` | space_id PK, mode inherit/custom/disabled (absent row means inherit), provider_registry_id nullable, base_url canonical nullable, selected_model_id≤200 nullable, allow_editors=false, daily_turn_limit, version, last_tested_at, key_present, credential_version; owner-safe projection, no secret IDs in browser |
| `private.ai_credentials` | space_id PK, vault_secret_id, credential_version, created_by, rotated_at; no public select/grant |
| `public.ai_conversations` | id, space_id, user_id, title≤120, created_at, expires_at, deleted_at; owner of space does not inherit access to others' chats |
| `public.ai_messages` | id, conversation_id, space_id, user_id, role, safe_text, model_id, request_id, created_at; compound FK conversation/user/space; retention 30 days |
| `private.ai_drafts` | id, space_id, actor_user_id, source conversation/message IDs, normalized expense proposal JSON, expiry≤24h, version, committed_expense_id nullable; user review state |
| `private.ai_usage_buckets` | source platform_default/space_custom, scope account/space/platform, space_id nullable, user_id nullable, day, turns_reserved/used, token_budget_estimated/used; source-aware atomic limits including failures and concurrency |
| `private.ai_free_cooldowns` | user_id PK, next_admission_at, next_dispatch_at, version; atomic strict≥5000ms gates across spaces/devices/instances, DB time; private backend-only mutations |
| `private.user_space_quotas` | user_id PK; row to lock for create/restore/transfer; count query canonical rather than stale cached counter |
| `private.web_sessions` | session_hash PK, user_id, auth_session_id, ciphertext auth tokens, encryption_key_version, csrf_hash, auth_time, aal, idle/absolute expiry, refresh lease, revoked_at |
| `private.account_security` | user_id PK, mfa_required, recovery_in_progress, recovery_operation_id, factor_state_version; backend-only trusted state, no user metadata authority |
| `private.revoked_auth_sessions` | auth_session_id PK, user_id, revoked_at, reason; trusted deny list checked by RLS even before JWT expiry; account_security also carries tokens_revoked_before for global revocation |
| `private.mfa_recovery_codes` | user_id, code_hash, pepper_version, generation_id, consumed_at; hashed single-use codes, locked transactionally |
| `private.idempotency_keys` | actor_user_id, route/action, key, payload_hash, space_id, response_ref, created_at, expires_at; unique tuple; no raw secret payloads |
| `private.invite_contexts` | handle_hash, encrypted invite token, encryption_key_version, expires_at≤15minutes; HttpOnly pre-auth context only, purge after consume/expiry; no email delivery queue |
| `private.security_events` | actor/action/resource/outcome/request_id minimal immutable metadata; no raw request bodies |

`private` schema is not exposed through PostgREST. Vault schema never exposed. App tables RLS enabled; explicit projection views use security_invoker where appropriate. Service-owned routines and views must not accidentally defeat RLS.

## Financial constraints

Expense space/home must match canonical space currency and its frozen scale. Original currency must be selectable in the versioned catalog; home is always allowed and usage is recorded atomically even outside configured trip currencies. Two amounts are >0 and ≤10^15 minor units. Rate >0 and ≤10^12. Mode identity iff foreign=home; identity amounts equal/rate1/snapshot null. Mode API requires matching immutable snapshot and quote grant at write time; manual modes have no fake provider. Every mode has exactly its valid source fields. category FK global active catalog; deactivation preserves old expense rendering.

`ledger_started_at` set atomically at first successful expense insert and never reset by delete/restore. Check home currency immutability against this field, not `COUNT(active_expenses)`. Validate expense date ≤today in space timezone using DB clock; expense dates may lie outside planned trip range normally for preparation/after_trip; explicit review is required only for stage/date mismatch. Owner updating dates must not rewrite expense records.

Same-space FKs and unique `(space_id,id)` on referenced tenant tables prevent cross-space attachment/conversation association. Payer is a tagged member/external value. Newly assigned member payer must be active in the same space; unchanged historical payer persists after removal. External name is plain text, has no identity privileges and is grouped by a space-scoped normalized key; enforce exact-one-mode CHECK constraints. See docs17. User account erasure replaces profile display name with a neutral label after ownership handled; financial audit author IDs are tombstoned/pseudonymized per retention policy, not reassigned to a different user.

## Transaction boundaries

Canonical DB lock order across all RPCs (resolving R-01): `private.idempotency_keys` → `private.user_space_quotas` (ordered ascending by `user_id` UUID when locking multiple users) → `public.spaces` → resource rows (`public.expenses`, `public.space_invitations`, `private.owner_transfer_requests`, `private.google_sheet_connections`) → `private.sheet_sync_outbox`. Never lock an expense, invitation or connection row before its parent `public.spaces` row.

- Create space: idempotency lock → quota row lock → count → insert space+currencies+destinations+owner membership → audit → commit.
- Save expense: idempotency lock → lock space row & recheck active space/member/role → validated FX/grant → check attachment ownership/same-space/state if present → insert expense+revision → freeze home + increment `export_sequence` + outbox marker if connection active → audit → commit. Return normalized monetary values and version.
- Edit/delete: lock space row first, then lock expense row, recheck member+creator/owner, `expected_version`, validate changed fields, snapshot revision, increment version + `export_sequence` + outbox marker if connection active, audit in one transaction. Category/title-only edits reuse saved FX. Deleting expense unlinks but does not immediately delete shared storage objects outside transaction; enqueue cleanup.
- Invite create/accept: lock space and invite rows, enforce pending+active member cap, verified authenticated actor, valid single-use bearer token and explicit acceptance; consume atomically. No target-email binding or email side effect. QR encodes the same link locally.
- Quota ownership transfer/restore: quota locks ordered by user UUID, space lock, constraints; serialize races with create.
- AI credential rotate: recent reauth → validate/test new candidate without committing → lock settings → create Vault secret and new reference in DB transaction → atomically swap version and model settings → purge old secret or enqueue reliable retry. Failed validation preserves old credential. Clear/revoke sets mode disabled immediately; no keep-using-old or platform-default fallback. Switching back to inherit is a separate owner-confirmed mutation.
- Free AI admission: verify caller/source/consent and idempotency → lock account cooldown and usage rows in fixed order → reject early request or reserve turn/tokens and advance next_admission_at atomically. Each actual outbound completion reserves next_dispatch_at separately and waits server-side within the turn deadline if needed; rejected requests do not advance either clock. Recheck source/version/authorization just before outbound.
- Media upload processing is a saga: reserve pending attachment → validate bytes/reencode/store private processed image → mark ready and attach via mutation with expected parent version → cleanup orphan on failure. DB transaction cannot roll back an external storage upload.

## Indexes và query boundaries

Expenses: `(space_id,expense_date DESC,id DESC)` partial `deleted_at IS NULL`; `(space_id,category_slug,expense_date)`; `(space_id,payer_kind,payer_user_id,expense_date)` và `(space_id,payer_name_normalized,expense_date)` cho external groups; indexed trigram search on normalized title/note only if needed after measurement. Members: `(user_id,space_id)` active. Invitations: token_hash unique, `(space_id,created_at)` for owner management plus expiry/consumption indexes; no target-email uniqueness or raw-token readback. Chats `(space_id,user_id,created_at)`; audit `(space_id,created_at)`.

Use cursor pagination with opaque signed cursor including space/filter hash; default 30/max100. Analytics/export are user-JWT scoped RPCs, stable snapshot per request, query limits; cursor from other space rejected. CSV export bound to requested authorized space, maximum 50k rows synchronous or queued authorized job; quota/member checks repeated at download, no public artifact URL.

## Deletion và retention

Space logical delete blocks all access immediately, retains recoverable data 30 days and then scheduled purge of expenses/media/chats/invites/credentials. Vault secret detached/revoked immediately on logical delete; restore keeps AI explicitly disabled until the owner chooses inherit/custom and never restores the old credential. Pending uploads expire after 24h. Private AI chats/drafts default purge after30 days/24h; user can clear earlier. Cleanup jobs are idempotent and must not traverse into a live space by untrusted object paths. Backups follow actual hosting retention, documented before launch.

## Auth onboarding invariants

Google v1 tạo/upsert profile idempotently theo trusted Auth UUID; display_name sanitized, không required unique username. Không tạo username→email mapping, credential trigger hoặc password column trong v1 migrations. account-security/RLS không cho incomplete required onboarding nếu có, nhưng không buộc claim username. Future provider/credential schema chỉ thêm qua additive migration theo docs25; membership/quota/history không đổi theo email hoặc provider subject client-supplied.

## Preparation và Google projection additions

Stage semantics, indexes và currency usage transactions theo docs22. Thêm private Google connections/grants/OAuth contexts, row slot/run tables và transactional sheet_sync_outbox theo docs23; token refresh chỉ Vault. spaces.export_sequence tăng dưới space row lock cùng ledger commit. Tất cả stage/date/currency writes, soft delete và relevant metadata changes tạo outbox marker nếu connection active; không lưu raw expense content trong queue. Delete/transfer invalidation cùng DB transaction; restore không reconnect tự động. Integration worker dùng narrow privileged projection RPC với current owner/consent checks, không thay user-JWT/RLS paths.
