# AI provider profiles and durable execution

## Requirements

- Owner MUST manage multiple write-only OpenAI-compatible credentials with proof-bound saves and recent reauthentication; switching off MUST preserve profiles, deleting the active profile MUST revoke its runtime credential.
- Credentials MUST be application-encrypted before Vault using a dedicated versioned keyring and owner/space/URL/model-bound HKDF/AES-GCM. The product MUST NOT claim zero knowledge or protection from an operator controlling the compute environment.
- Every outbound provider request MUST validate URL, resolve and pin public DNS on Node, or enforce Cloudflare global_fetch_strictly_public at connection time, refuse redirects, and block internal addresses. A fixed localhost exception MUST be impossible in production.
- Expense capture MUST execute clear creates with trusted defaults when auto-execute is enabled. Missing required/contradictory facts MUST be clarified; model output cannot bypass evidence, money, RLS or idempotency checks.
- Chat MUST display real progress/tool calls, stream answer text, show concise, factual user-friendly progress instead of raw reasoning or payloads, and use a mobile composer that grows from 44px to a bounded height.
- Background mode MUST acknowledge with 202 after durable enqueue and run provider/tool work outside the Vercel request. WebSocket events MUST be private to the actor and replayable by sequence after reconnect.
- Enqueue retry MUST be idempotent; competing workers MUST claim at most once. Expired running leases MUST NOT replay uncertain financial actions. Payload credentials MUST be scrubbed on terminal state.
- Client MUST NOT poll HTTP on a timer for realtime. A missing worker MUST produce an explicit error. Deployment docs MUST name the required independent compute service. Cloudflare Workers + Queues Free is the selected production runtime; Containers and paid upgrades are not required.
- Queue messages MUST contain only the job UUID, never credentials or financial content. Job payloads MUST use a dedicated AI_JOB keyring, separate from login/session keys. Worker runtime MUST NOT require login/invite/MFA encryption roots or Supabase service keys.
- GitHub Actions MUST deploy on relevant worker/shared backend/prompt/schema changes, serialize releases, run AI regressions and preserve platform runtime secrets. CI tokens MUST be scoped to the operator account and stored in GitHub secrets, not source.

## Verification scenarios

- Database/Vault envelope cannot be opened with a different owner, space, endpoint, model or root key; tampering fails.
- Loopback/private/mapped/metadata DNS addresses and redirects are blocked; production rejects the development exception.
- Partner cannot authorize another actor's AI topic; authenticated roles cannot directly read private job/profile tables.
- Concurrent claims produce one winner; missing/duplicate events replay once; reconnect does not enqueue again; expired running jobs become interrupted with scrubbed payload.
- Clear expense creates run proposal/commit tools without optional questions; simple math answers without ledger writes. Mobile input is 44px idle, bounded at 160px, with no horizontal page overflow.
