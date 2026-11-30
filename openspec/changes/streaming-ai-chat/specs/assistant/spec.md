# Assistant chat

- Stream model text via bounded SSE, parse fragmented UTF-8 and tool-call argument deltas, and never transmit API credentials. Do not simulate streaming.
- Display authentic tool lifecycle events with safe labels, never unfiltered inputs, outputs, secret data or private model reasoning. Record only bounded tool name/status metadata per assistant message for its owner.
- A thinking indicator represents real in-flight work; reasoning content is only shown when safely available from a provider, never invented.
- Keep the existing CSRF, session, membership, consent, quota, tool-validation and human draft-confirmation checks. Disconnect must not create an unconfirmed ledger entry.
- Mobile viewport shows a compact header, chat, composer and an on-demand conversation drawer; all content is constrained to viewport width.
- Streaming errors do not claim a draft was saved. Persisted conversation can be recovered by reloading after disconnect.
