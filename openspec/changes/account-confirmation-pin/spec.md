# Account confirmation PIN and TOTP repair

## Account PIN
- Each authenticated account may initialize its own six ASCII digit PIN in `/account/security`. Leading zeroes are preserved. The client asks for a matching second entry; the server enforces the format independently.
- An existing PIN can only be changed/reset after same-account Google reauthentication within five minutes. The server consumes that exact web session's proof atomically. Concurrent resets cannot reuse it. Forgetting PIN uses the same Google flow; enabled TOTP still requires AAL2.
- Sensitive mutations require the PIN on the actual request. No browser-only check, reusable confirmation token, localStorage PIN, persisted PIN cache or global unlock window is allowed. Session, CSRF, AAL2, tenant authorization, role, version and idempotency checks continue independently.
- Explicit policy: account deletion; revoke all sessions; MFA disable/recovery-code regeneration; space deletion/archive/restore/leave; ownership transfers; invitation creation/rotation; member role/removal; AI provider/settings/credentials/auto-execute/quota changes; Sheets connection/destination/settings/picker access; expense deletion including AI delete draft commits. Normal expense entry/edit and AI create commits do not require PIN.
- An account without PIN must configure one before these operations. Merely opening a confirmation dialog does not count as a failed guess. Wrong attempts commit before returning an error, serialize under a database row lock, lock for 15 minutes on every fifth failure, and are constrained by a per-account budget of 20 failed well-formed guesses per day. Correct confirmations refund their reserved attempt. A same-account Google-verified PIN reset clears the failed-guess budget.
- The retry client only resubmits when the server says PIN_REQUIRED/PIN_INVALID/PIN_SETUP_REQUIRED, before any mutation has run. It preserves body/version/idempotency key. Unknown failures are not retried. Cancel and abort do not submit the mutation. A PIN is never shared between concurrent prompts.

## Storage / deployment
- Migration `20261201001300_account_confirmation_pin.sql` adds a private RLS-enabled table, with explicit denial of public, anon, authenticated and service_role reads/writes. Only the backend database connection accesses it.
- Salted scrypt (N=32768,r=8,p=1,32-byte output), random 128-bit salt, constant-time equality. Input is bound to account UUID and an HMAC-derived domain-separated pepper under the existing server-only MFA recovery keyring. Stored pepper version supports rotation. No new environment secret is needed. Never expose that root to AI workers or the browser. Keep old versions until affected PINs are reset/rehashed.
- This is a static confirmation PIN, not banking Smart OTP or a substitute for TOTP. Database-only compromise does not include the pepper; simultaneous application/key compromise can enable PIN guessing. Do not promise mathematical impossibility of compromise.
- PIN metadata and security routes use private/no-store; no public cache. Existing account links prefetch safely; the settings route has a geometry-matched skeleton. POST/PUT/OAuth are never prefetched.

## TOTP
- Enrollment QR and secret consume the real flat API contract. QR is generated locally, not by an external image service.
- Resolve the current verified TOTP factor from authenticated Auth user data; never ask the user for a factor UUID. Verify same user and AAL2 before session upgrade.
- Show the ten recovery codes immediately after enrollment; keep them only in memory. Session upgrade revokes the old opaque session.
- Challenge and verification share one Undici connection because Supabase binds them to source IP. Bound network calls to 15 seconds. Network change and rate limit errors must not masquerade as a wrong code.
- MFA rotation carries forward the original Google proof timestamp from the locked database source session; it must not refresh its age or restore an already consumed proof.

## Acceptance evidence
- Unit tests: PIN format/crypto/user/pepper separation, policy coverage, lockout/daily budget, proof consumption and UI cancel/retry behavior.
- Real isolated Postgres: persistent failures, concurrent guessing/reset, one-use Google proof, denied direct-role reads.
- Opt-in cloud integration: disposable Auth account, real enrollment, wrong-code rejection, successful AAL2/session rotation, ten hashed recovery codes, cleanup. Never silently enable MFA or choose PIN for the user's main account.
