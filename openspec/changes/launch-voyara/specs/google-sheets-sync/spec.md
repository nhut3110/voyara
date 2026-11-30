## ADDED Requirements

### Requirement: Owner-authorized per-file destination
The system SHALL allow only the current space owner with recent authenticated proof to connect one active Google spreadsheet per space, using dedicated integration OAuth, drive.file scope, verified Google identity and server-validated file edit access.

#### Scenario: Signed-in owner connects a Google destination
- **GIVEN** an owner has an authenticated Voyara account
- **WHEN** they authorize a Google account and select an editable spreadsheet through Picker
- **THEN** the integration may be connected without granting access to every Drive file or conflating the login grant with the Sheets grant

#### Scenario: Untrusted destination or callback
- **GIVEN** a submitted file ID is not authorized or editable, or callback state no longer matches the owner session
- **WHEN** connection is attempted
- **THEN** no active export destination is created and no space data is sent

### Requirement: Private integration credentials
The system SHALL keep Google refresh tokens in Vault, bind one-use OAuth contexts to the initiating session and owner, and expose only a memory-only Google access token to the isolated web Picker when required without exposing Supabase tokens or OAuth client secrets.

#### Scenario: Picker credential boundary
- **GIVEN** an owner opens the file picker after valid authorization
- **WHEN** client storage, network responses and logs are inspected
- **THEN** no refresh token, Supabase token or client secret is exposed and the Picker access token is not persisted or captured by analytics

#### Scenario: Expired grant
- **GIVEN** Google rejects the refresh grant as invalid
- **WHEN** background synchronization attempts authorization
- **THEN** the connection enters needs_reauth without endless retries or breaking ordinary expense capture

### Requirement: Transactional change delivery
The system SHALL record a space-serialized export sequence and durable outbox marker atomically with every relevant committed ledger mutation, recover delivery without an open browser and avoid making Google availability part of financial commit success.

#### Scenario: Rollback and process failure
- **GIVEN** one expense transaction rolls back and another commits before its request process crashes
- **WHEN** the durable scheduler sweeps pending work
- **THEN** no rolled-back expense is exported and the committed change remains eligible for delivery

#### Scenario: Google outage
- **GIVEN** Google is unavailable during expense creation
- **WHEN** a valid financial transaction is saved
- **THEN** the ledger commit succeeds and pending synchronization is reported with a retry state

### Requirement: Idempotent latest-state projection
The system SHALL project expense creation, updates and deletions into stable row slots, use staged generations for backfill or rebuild, and reconcile unknown outcomes and stale writes without claiming distributed exactly-once or instantaneous consistency.

#### Scenario: Retried edit and deletion
- **GIVEN** multiple delivery attempts cover an expense edit followed by deletion
- **WHEN** retries and reconciliation complete successfully
- **THEN** one technical expense slot remains with deleted status, its content is cleared and summary totals exclude it

#### Scenario: Mutation during backfill
- **GIVEN** initial backfill captures watermark W while further expenses change
- **WHEN** the staged snapshot is published and subsequent events are replayed
- **THEN** latest committed expense state is retained without losing changes after W or overwriting unrelated user tabs

#### Scenario: Ambiguous upstream write
- **GIVEN** a Google request times out with unknown outcome
- **WHEN** the job is retried or a lease is replaced
- **THEN** technical state is rechecked, stale workers cannot advance local watermarks and reconciliation converges on latest committed state once errors cease

### Requirement: Exact and minimized spreadsheet data
The system SHALL export canonical text values for money, rates, dates and untrusted strings, include all expense stages, omit private credentials and image URLs, and export notes only under explicit current owner consent.

#### Scenario: Formula-like text and large amounts
- **GIVEN** an expense contains a formula-like title and a large canonical monetary value
- **WHEN** it is exported
- **THEN** text is not executed as a formula and every monetary digit is preserved without numeric coercion or FX recalculation

#### Scenario: Notes consent removed
- **GIVEN** notes were previously exported and the owner disables notes
- **WHEN** the clearing operation has been confirmed by Google
- **THEN** managed note cells and pending content-bearing snapshots no longer contain notes and synchronization status reflects any outstanding clearing work

### Requirement: Managed structure and quota recovery
The system SHALL validate managed tab metadata and row identity, pause unsafe structural drift, preserve unrelated file content and use bounded batches, distributed quotas and bounded retries.

#### Scenario: Physical row sorting
- **GIVEN** a user physically reorders managed expense rows
- **WHEN** a mismatch is detected before or after a write
- **THEN** ordinary slot writes pause and a confirmed managed-tab rebuild is offered without modifying unrelated tabs

#### Scenario: Rate limit and capacity
- **GIVEN** Google returns429 or a configured row limit is reached
- **WHEN** the worker processes the connection
- **THEN** bounded backoff or an explicit capacity state is shown without losing the ledger or silently discarding pending changes

### Requirement: Revocation and external sharing disclosure
The system SHALL invalidate future dispatch on disconnect, ownership transfer or space deletion, require fresh owner consent after restoration or transfer, and disclose that exported copies and in-flight Google writes follow external limitations.

#### Scenario: Ownership transfer during delivery
- **GIVEN** a connection belongs to the former owner and jobs remain queued
- **WHEN** ownership transfers
- **THEN** new dispatches are denied, the new owner receives no old Google credential and reconnection requires new consent

#### Scenario: Removed partner still has Google access
- **GIVEN** the spreadsheet owner separately shared the file with a partner
- **WHEN** that partner is removed from Voyara
- **THEN** the app does not claim to revoke Google ACLs or downloaded copies and the owner sees the external-sharing disclosure

### Requirement: Honest synchronization status
The system SHALL report backlog, last confirmed sync and actionable retry or reauthorization states, verify recovery and latency on synthetic workbooks, and never mark changes synchronized merely because the ledger commit succeeded.

#### Scenario: Pending write shown to owner
- **GIVEN** an expense was saved but its Google write has not been confirmed
- **WHEN** integration status is read
- **THEN** pending work or lag is visible instead of an up-to-date claim
