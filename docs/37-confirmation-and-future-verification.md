# Confirmation PIN and authentication

Voyara uses a **user-chosen six-digit confirmation PIN** for sensitive API mutations. Set it in **Account & security → Confirmation PIN**. This is a static PIN; Authenticator TOTP remains a separate optional second factor.

Changing or forgetting a configured PIN requires fresh same-account Google reauthentication. Its five-minute proof is consumed once, atomically, on reset. Enabled MFA must still complete TOTP. Ordinary actions do not request Google reauthentication.

Sensitive mutations prompt for PIN individually: credentials/provider changes, Sheets connections/settings, access sharing/ownership, account/space/expense deletion, archive/restore/leave and MFA disable/recovery-code regeneration. AI delete confirmations also use PIN. Expense entry/edit and AI creation stay fast. A user who has not configured PIN is directed to account settings before proceeding. Existing confirmation dialogs describe the operation; PIN proves knowledge server-side.

The server stores only salted, user-bound scrypt hashes in a restricted private table. Its pepper is domain-derived from the existing `MFA_RECOVERY_PEPPERS_JSON` root; no new env key is required. Old pepper versions must remain available until dependent PINs are reset or migrated. Never send these roots to AI workers. Do not log PIN request headers/bodies or persist them in browser storage, telemetry, service worker or query caches.

After five failures the PIN locks for 15 minutes. A separate daily budget allows 20 failed guesses; correct confirmations do not spend that budget. A Google-verified PIN reset clears failed-guess lockout and restores access. These limits are account-wide and atomic. Failed attempts persist even though the protected operation is rejected. PIN knowledge applies to one actual request, without a reusable unlocked session; normal authorization and concurrency controls still apply. PIN protection is enforced by the opaque-session application API; it does not add PIN claims to Supabase JWTs or change existing direct-JWT RPC contracts. The existing memory-only Realtime user-JWT exception remains governed by database RLS; it never carries provider credentials.

TOTP setup displays a locally generated QR, selects the verified factor automatically and shows ten one-time recovery codes immediately after activation. Codes stay only in UI memory and should be saved by the user. MFA session rotation preserves the original Google proof age and revokes the old session.

`private.require_recent_reauth()` still validates live sessions for legacy RPC callers; it is not the PIN verifier. Do not edit applied migrations. See [the specification](../openspec/changes/account-confirmation-pin/spec.md).

Verification commands:

```sh
npx vitest run tests/unit/confirmation-pin.test.ts tests/unit/confirmation-pin-service.test.ts tests/unit/pin-confirmation-ui.test.tsx tests/unit/mfa-enrollment.test.ts
npx vitest run tests/db/confirmation-pin.test.ts
# Explicit cloud test: creates and removes one isolated temporary Auth user; requires local server env.
VOYARA_TEST_CLOUD_AUTH=1 node --env-file=.env.local node_modules/vitest/vitest.mjs run tests/integration/mfa-cloud.test.ts
```
