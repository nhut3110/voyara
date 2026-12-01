# Confirmation and future verification

Current product decision: do not require Google reauthentication before ordinary authenticated actions. Confirm potentially consequential actions in a clear shadcn AlertDialog; a confirmation modal communicates intent but does not prove identity or protect against a stolen active session or direct API calls.

Continue to enforce live session validity, CSRF, tenant membership/role, owner checks, AAL2 where MFA is enabled, recovery-code rate limits, optimistic concurrency and ledger idempotency server-side. OAuth consent or reconnect required by Google Sheets itself remains distinct from Voyara reauthentication.

`private.require_recent_reauth()` now retains live-session validation for legacy RPC callers; the five-minute Google proof check is disabled by migration. Do not edit applied migrations. Existing MFA recovery codes remain one-time, rate-limited secrets. Future sensitive-operation verification may use email OTP or another factor, with server-side proof bound to actor, action and expiry; a modal is never an authentication factor. This future capability is not implemented.
