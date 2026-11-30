# Realtime collaboration and a reproducible local workflow

Replace polling with authenticated private WebSocket notifications; retain drafts and optimistic version checks. Fix filter/invite API contract mismatches. Provide fixed-port Google OAuth local development, isolated database fixtures, reusable/email-bound invitations and metadata editing.

No new authentication provider. Supabase user JWT is exposed only in SDK memory as an explicit Realtime exception; all direct access remains constrained by RLS/RPC. No secrets in browser storage or logs.
