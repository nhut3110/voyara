# Custom AI provider review — 2026-12-02

## Result and trust boundaries

An owner can store a tested OpenAI-compatible HTTPS endpoint and key, activate one saved provider for the space, share AI with editors and optionally with viewers. Viewers receive only read tools; sharing never grants write access to the ledger, provider settings or quota. Conversations and WebSocket job topics stay private to their actor; members share provider capacity, not chat history or credentials.

API keys are random-salt HKDF-derived AES-256-GCM application envelopes inside Supabase Vault, bound to owner UUID, space UUID, exact endpoint and model. The separate application root lives in web/worker secret configuration, not database/Vault records. Stored keys have no read-back API, including for the owner. Only backend code decrypts immediately before a provider request. Changing a stored key's destination requires a new key/proof; profile activation cannot forward the old key to a URL supplied by the caller. Ownership transfer already deletes old provider profiles/Vault entries, detaches active credentials and disables AI; the new viewer-sharing flag is also revoked on transfer.

The full base URL is owner-only application metadata, not an encrypted credential. Database administrators can read URL metadata. Its **origin is intentionally disclosed to members in provider consent** so they know where chat data is sent. Do not describe the domain as a hidden secret. Keys never enter prompts/tool definitions. The existing memory-only Realtime JWT exception is a normal user JWT, not a provider key; RLS/grants were checked for that direct-JWT threat too.

## Verified defenses

| Attempt | Boundary / evidence |
| --- | --- |
| Editor/viewer requests saved provider config or profiles | Owner-only service check before private queries; explicit member roles tested |
| Reuse a member's Realtime JWT to read URL/key or disable quota through Supabase REST | Live cloud policy is `space_ai_settings_owner_select`; authenticated has no UPDATE and no Vault-read EXECUTE; isolated direct-role tests |
| DNS rebinding, loopback, metadata/private addresses or redirecting Authorization | Strict HTTPS parser, every DNS answer checked, actual socket pinned, redirects denied; transport tests |
| Move a Vault envelope between owners/spaces/endpoints/models | GCM context binding; crypto tests |
| Key/private endpoint echoed in streaming text, reasoning, tool arguments or IDs | Literal/common URL/base64/base64url/hex variants sanitized/blocked before events or draft persistence; complete-secret suffix held across chunks |
| Malformed/negative/infinite usage or endless stream after DONE | Reject invalid usage, cancel reader at completion/error; generic upstream errors, no raw provider error payload returned |
| Parallel turns/tool rounds/retries spend one token allowance repeatedly | Transactional per-provider-attempt reservation against used + all reserved tokens; dynamic completion cap; DB concurrency tests |
| Worker dies before settlement | Durable pending reservation, exact recovery charge, in-flight release and calendar-day bucket; repeated recovery is idempotent |
| Viewer injects a write tool or is demoted mid-turn | Read-only definitions for viewer plus fresh dispatcher authorization every call; test rejects valid write proposal before database mutation |
| Former owner races a quota write with ownership/version change | Live owner row lock plus expected version; owner/editor/viewer/stale tests |

## Fixed findings

- Custom-provider mode previously enforced a daily quota even when disabled, and ignored custom token settings in favor of env caps.
- A fixed 4,000-token reservation checked only used tokens, not other in-flight reservations. It did not budget each additional model round or retry; missing usage was always charged 2,000, regardless of work.
- Quota saves lacked an atomic owner recheck/version guard. Each new save now locks the current owner and rejects a stale settings version.
- Expired worker cleanup used a hardcoded token reservation and stringified a PostgreSQL DATE incorrectly in some runtimes. It now uses the exact pending amount and calendar date.
- Defense in depth expanded credential/endpoint echo detection to common encodings and tool IDs, validates provider usage and stops reading immediately at SSE DONE.

## Owner-managed usage settings

- One switch enables/disables daily quotas for both default and custom providers. Blank turns/day or tokens/day means unlimited for that metric; enabled requires at least one nonblank metric. Disabling removes daily caps, not concurrency, consent, membership, HTTP safety or execution timeouts.
- Limits are shared by the **whole space**, including every shared member and saved provider. The day resets at midnight in the trip timezone. Turns are admitted once, idempotent job retries do not create an extra turn; each upstream attempt/round has its own token reservation.
- Requested input is conservatively bounded by serialized UTF-8 bytes rather than assuming an arbitrary provider's tokenizer. Completion max_tokens is clipped to available capacity. Reported positive integer total_tokens reconciles reservation; missing usage, interruptions or unknown consumption conservatively charge the reservation. Known rejected 4xx requests release their reservation; an upstream rejecting the optional streaming usage field gets one compatible retry without that field.
- This is an application admission/accounting control, not a guarantee of the provider's invoice: custom upstreams may misreport usage, ignore max_tokens or use nonstandard accounting. For a hard monetary ceiling, also set the budget on the provider's own account. Requests may be denied conservatively near the application limit.
- Quota/provider changes require an authenticated owner, CSRF and confirmation PIN. Active turns stop when settings version or membership changes; already saved ledger operations are not repeated or undone.

## Release

Migration `20261202000100_ai_sharing_and_budget.sql` adds viewer permission, an optional turn cap and durable pending token counts. No new env/secrets/services. Deploy worker and web from the same commit after migration. Existing keyrings remain unchanged.

Tests: unit provider access/crypto/SSRF/streaming/echo checks, real isolated PostgreSQL concurrent quotas, owner-only updates, direct-JWT isolation and worker recovery; live cloud ACL/policy metadata. These tests do not simulate a full runtime takeover. An attacker who controls both the runtime and encryption root can decrypt keys; a provider necessarily receives its own Authorization credential. No claim of immunity to all compromise or malicious upstream encoding is made.
