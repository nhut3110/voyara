# AI reliability (in progress)

- The platform-default provider does not enforce daily turn or token quotas unless the space owner enables a space quota. Initial field values use server defaults; concurrency safeguards remain enforced. A custom provider retains its existing limits.
- Retry at most once for connection failures, timeouts, 429 or provider 5xx, within the overall turn deadline. There is no application-level five-second dispatch gate. Do not retry tool execution or ledger writes. Clear partial live text before a retry; do not treat an incomplete stream as success.
- Tool calls pass the existing allowlist, schema validation and fresh authorization. Automatic creation also requires a complete draft, a literal user quotation and explicit numeric evidence. Other actions and missing, conflicting or ungrounded facts remain drafts.
- The quotation and numeric checks are partial grounding, not proof of semantic accuracy. Date, category and intent errors, duplicate user messages and provider behavior require further end-to-end tests before enabling automatic writes in production.
- Automatic execution remains off by default pending the prior automatic approval review; no existing space is silently opted in.

- Model and tool call counts are not capped per turn; the configured turn/provider deadlines, provider limits, output/transport bounds, optional owner quota, authorization and repeated-failure protection still apply.
