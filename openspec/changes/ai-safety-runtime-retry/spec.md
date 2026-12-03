# Safety runtime and safe retries

- Operator safety classification MUST disable thinking for NVIDIA Nemotron adapters so a bounded JSON decision is emitted. The classifier MUST retain strict JSON validation and fail closed. It MUST NOT parse hidden reasoning as an approval, switch to the custom provider as judge, or skip input/output checks.
- A server retry-safe marker MUST be issued only for safety unavailability before message persistence and any tool execution. Later errors and unknown outcomes MUST NOT receive the marker.
- Client retry MUST rotate the attempt key only on the trusted marker. All unknown/financially uncertain retries MUST retain idempotency keys. Failed job tombstones and usage accounting MUST be retained.
- Diagnostic probes MUST require operator auth, have fixed non-user input and expose only readiness/stage/status/decision metadata, never secrets or raw content. Unauthorized probes MUST return404 before spending model tokens.
- Acceptance MUST include production correct calculation, real aggregate tool use, a bounded test expense create and authorized cleanup, as well as focused regression tests/build/bundle secret scan.
