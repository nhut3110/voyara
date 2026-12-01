## ADDED Requirements

### Requirement: Complete space setup
The system SHALL create a space with validated name, inclusive date range, IANA timezone, home currency, one to ten trip currencies, one default trip currency and optional destinations, budget and private cover.

#### Scenario: China trip setup
- **GIVEN** a verified user has an available ownership slot
- **WHEN** they create a space with home VND and trip CNY
- **THEN** the saved settings preserve VND as home and CNY as the default local currency

#### Scenario: Invalid dates
- **GIVEN** the end date precedes the start date or the range exceeds366 days
- **WHEN** space creation is submitted
- **THEN** validation rejects the request without consuming a slot

### Requirement: Transactional ownership limit
The system SHALL permit at most ten owned non-deleted spaces per user, counting archived spaces and serializing quota checks for creation, restoration and ownership receipt in the database.

#### Scenario: Concurrent creation
- **GIVEN** a user owns one space
- **WHEN** twenty distinct create requests execute concurrently
- **THEN** at most one new space commits and the owned total is two

#### Scenario: Shared membership
- **GIVEN** a user owns ten spaces
- **WHEN** they accept an otherwise valid invitation to another owner's space
- **THEN** membership can succeed without increasing their owned count

### Requirement: Owner metadata management
The system SHALL allow only the current owner to change space metadata, dates, budget, cover and allowed currencies with optimistic version checks.

#### Scenario: Editor changes cover
- **GIVEN** an editor is an active member
- **WHEN** they call a metadata or cover mutation directly
- **THEN** the server denies the operation

#### Scenario: Conflicting metadata
- **GIVEN** another update has advanced the space version
- **WHEN** the owner submits a stale expected version
- **THEN** the update returns conflict without overwriting the newer state

### Requirement: Home currency immutability
The system SHALL freeze the home currency and scale after the first committed ledger entry and retain that freeze after soft deletion of entries.

#### Scenario: All expenses deleted
- **GIVEN** a space previously had a committed expense
- **WHEN** the owner deletes all entries and attempts to change home currency
- **THEN** the change is rejected

### Requirement: Archive and deletion lifecycle
The system SHALL make archived spaces read-only for ordinary ledger and AI writes, keep them in quota, block access after logical deletion and recheck quota before a within-thirty-day restoration.

#### Scenario: Archive quota
- **GIVEN** a user owns two archived spaces
- **WHEN** they try to create another space
- **THEN** the quota request is rejected

#### Scenario: Restoration after replacement
- **GIVEN** a deleted space is recoverable but its owner now owns two other spaces
- **WHEN** the owner requests restoration
- **THEN** restoration is rejected without reviving data or credentials

### Requirement: Settings invariants
The system SHALL retain expenses when dates change, warn about entries outside the planned range and prevent removal of currencies already referenced by ledger history.

#### Scenario: Shorter trip range
- **GIVEN** some expenses will lie outside the revised dates
- **WHEN** the owner confirms a date change
- **THEN** expenses retain their dates and the UI reports the out-of-range entries


