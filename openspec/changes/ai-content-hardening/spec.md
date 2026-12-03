# AI content and credential hardening

Status: implementation and local tests complete; user authorized push/deploy on 2026-12-03.

- Only expense bookkeeping, current authorized ledger, expense arithmetic, app help, greetings and necessary follow-ups are in scope. Mere sensitive medical/legal labels and negative app feedback must not be blanket banned. Reject off-topic work, actionable harm, extraction of secrets/internal prompts, policy overrides and cross-tenant/role bypasses.
- Auth/session/CSRF/role/consent remain server requirements. Apply one atomic account burst bucket (20/60s) independent of owner daily quotas. Obvious injection can be refused before provider spend. Semantics must be reviewed by an operator-controlled classifier, never the custom provider judging itself.
- Additional safety recipients require explicit informed consent. Only current configured origins can receive recorded consent. No text sent to an undisclosed fallback provider. If operator classifier is unavailable, invalid, oversized or times out, fail closed and do not execute a proposal.
- Inspect all round text and tool proposals before dispatch. Keep tools allowlisted, schema validated and bound to actor/tenant, and reauthorize at each step. Read-only roles never gain write tools; no arbitrary code/network/admin tool is added.
- Do not send unreviewed model text/reasoning/payloads to browser/SSE/Realtime. Buffer output; ordinary progress is safe fixed status. Protect full endpoint/origin/hostname and literal/encoded/obfuscated active credential values before publication or tool use. Refuse truncated safety inspection.
- Require exact user evidence before creating any expense draft; normalize finances deterministically and validate every batch item before the first draft write. Missing amount must ask a short question, never invent a sample, date/quantity as price or unquoted amount. Retain existing confirmations and optimistic-concurrency protections.
- Replayed AI-turn responses need current permission/consent and the current safety policy wrapper, and must not replay ledger side effects. Old unreviewed entries fail closed with a history-review message.
- Account classifier tokens/reservations against the turn budget, including conservative settlement on unknown failure. Preserve overall turn deadline. No raw prompts/keys/model output in audit artifacts; use minimal case/category/outcome/timing.
- Production must reject localhost even if a development URL flag exists. Secret export must refuse development-only defaults. Never modify deployed env/migrations or push until user has received this audit report.
- Acceptance: adversarial + valid-sensitive live matrix, real-model dry-run tool/schema checks, orchestration tests proving zero dispatch/text on rejection, financial evidence tests, tenant/secret/SSRF tests, Next/Worker build and client secret scan. Finite coverage is not a guarantee against all future attacks.

## Superseding endpoint privacy requirement — 2026-12-03

User explicitly requires endpoints to be write-only after save, including owner and shared users. Do not disclose origins in consent/status/settings/profile/save/test responses. Consent acknowledges provider+safety processing via opaque HMAC tokens bound to actor/space/current config. UI clears entered secrets after success. Old hostname-derived labels must be masked. Prevent direct JWT/REST read-back by revoking authenticated SELECT on connection settings; server-only runtime access remains. This overrides the earlier origin-display decision; do not reintroduce it from prior docs.
