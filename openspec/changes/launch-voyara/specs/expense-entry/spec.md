# Expense entry

## Requirements

- MUST offer single, bulk and reviewed CSV/XLSX/Google Sheet import on the existing authenticated entry route.
- MUST preserve in-screen drafts across mode switches and never persist financial drafts to localStorage.
- MUST support editable title/amount/category/date/currency/payer/note and home-paid OR manual-rate per batch row.
- MUST use exact template columns, bounded parsing and no formula evaluation; never save automatically on import.
- MUST limit batch to 25 rows and commit all-or-nothing under verified user JWT/role using existing ledger assurance.
- MUST retain stable row idempotency on identical in-screen retries; changed payload obtains a new key. Cross-reload duplicate detection is not promised.
- MUST show selected category name plus accessible icon suggestions based on authorized recent history.
- MUST preserve shell, user/space-scoped caching and content skeleton; invalidate after writes.
- MUST show grouped presence avatars only at Expenses, with full member names accessible through the popup.

## Acceptance scenarios

- A quoted CSV cell with comma/newline remains intact, unknown/duplicate headers and excess rows fail.
- An invalid second row leaves zero newly committed rows. Retrying a committed batch with its original key returns original IDs.
- Viewer/outsider cannot save a batch. Owner-only Sheets read requires existing narrow Google authorization.
- At 360px, all primary controls remain reachable, names/amounts editable, category selection exposes text and no horizontal page overflow occurs.
