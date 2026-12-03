# Local provider gateway

- A public tunnel MUST expose a dedicated loopback gateway, never the provider's full API or monitor.
- Authenticated model discovery MUST return only `wkm-ai/gpt-6-luna`; all other completion model IDs MUST fail before upstream dispatch. Unknown routing fields and upstream redirects MUST fail closed.
- A random gateway credential MUST be distinct from the original provider credential. It MUST be replaceable without printing either secret; rotation/pause MUST interrupt active requests within the local watcher interval and reject new unauthorized calls.
- Requests MUST have body/output/concurrency/rate/time bounds. Raw upstream errors/debug headers MUST NOT be exposed. A mismatched upstream model or literal credential echo MUST fail closed.
- Monitoring MUST be loopback-only, deny invalid Host/Origin, and push metadata-only changes. It MUST report requests/status/model/duration and provider-reported usage, distinguish unknown usage, and not claim billing equivalence or leak detection certainty.
- Logs MUST exclude content, credentials and raw IPs; retain at most3days/20,000 rows with short periodic pruning. All runtime artifacts MUST be gitignored with restrictive filesystem permissions.
- Public smoke MUST cover missing/wrong auth, forbidden model, monitor isolation and genuine JSON/SSE completion. Token missing/incomplete SSE MUST not be silently counted as zero/success.
- Quick Tunnel connectivity is temporary; app settings/secrets and deployments MUST NOT be changed implicitly. Operator must configure a space provider using its private connection file and refresh its URL after tunnel restarts.
