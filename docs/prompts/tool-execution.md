# Server execution policy — not a user-editable prompt

1. Verify opaque web session, MFA/session assurance, current membership, role, conversation owner and AI-sharing consent before accepting a turn.
2. Reserve user+space turn/token budget transactionally. Resolve inherit/custom/disabled source and current config/credential version; reject disabled/deleted settings. Inherit uses server default secret only when enabled. Custom failures never silently fall back. Reserve free per-account rolling5000ms admission and upstream-dispatch gates across all spaces when source is platform_default.
3. Build bounded trusted context and messages. Do not include Vault secret, session token, provider raw errors or arbitrary previous tenant data.
4. Call approved provider with no redirects, bounded timeout/bytes. Parse only supported response shape. Validate every tool name and arguments against the checked-in tool catalog; reject extra fields. Provider `strict:true` is not authorization.
5. Bind actor+space server-side. Recheck membership and write capability per tool; resolve all IDs within bound space. Execute read tools in bounded parallelism; draft mutations sequentially. Cap8 tools/2 model round-trips and60s whole turn.
6. Sanitize and bound tool output. Treat text fields as untrusted data. Keep financial calculations in the shared deterministic ledger service. Validate member versus external-name payer mode and optional note without deriving privileges from either. Return safe typed errors, not stack traces.
7. Proposal tools can modify only private drafts owned by the actor. They cannot commit ledger mutations, configure keys, send invitations or change membership. The browser-only confirm route revalidates permission/FX/version/idempotency at commit time.
8. When settings/key/membership is revoked mid-turn, stop subsequent tools and prevent commit. Do not “retry” using a different credential or a broader role.
9. Reconcile usage; if provider usage is absent retain conservative reserved charge. Store sanitized conversation content for declared retention only. Log request ID/latency/outcome/token counts, never raw key/header/body.
10. Distinguish proposal-ready, needs-clarification, unsupported request, temporary provider failure and saved-confirmation events. The UI alone does not determine success; ledger RPC result does.
