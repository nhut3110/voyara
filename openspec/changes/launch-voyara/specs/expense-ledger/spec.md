## ADDED Requirements

### Requirement: Complete expense capture
The system SHALL store validated title, category, space-local date, payer, foreign amount, resolved home amount, FX provenance and optional note and memory attachment for each expense.

#### Scenario: Manual capture
- **GIVEN** an authorized owner or editor submits valid fields
- **WHEN** the transaction commits
- **THEN** the canonical expense contains the exact reviewed monetary result and creator identity

#### Scenario: Unresolved FX
- **GIVEN** a cross-currency expense has neither manual input nor a valid quote
- **WHEN** the user attempts to save
- **THEN** the ledger remains unchanged and an actionable validation error is returned

### Requirement: Creator-scoped writes
The system SHALL permit editors to create entries and modify only their own created entries, permit owners to modify all entries, and deny viewer or cross-space writes.

#### Scenario: Forged creator
- **GIVEN** an editor submits another user as created_by
- **WHEN** the write is validated
- **THEN** the field is rejected and no impersonated entry is created

### Requirement: Versioned edits and soft deletion
The system SHALL require expected versions for updates and deletions, append financial revisions and exclude soft-deleted entries from active reporting.

#### Scenario: Stale edit
- **GIVEN** an expense was updated after a form loaded
- **WHEN** the stale form is submitted
- **THEN** a conflict is returned and the newer record is retained

#### Scenario: Deletion report update
- **GIVEN** an active expense is deleted by an authorized actor
- **WHEN** statistics are refreshed
- **THEN** its amount and count are excluded consistently

### Requirement: Idempotent creation
The system SHALL bind idempotency keys to actor, action, space and payload hash so duplicate retries do not create duplicate ledger entries.

#### Scenario: Double tap save
- **GIVEN** one expense request is retried with the same key and payload
- **WHEN** both reach the server
- **THEN** one expense is created and both responses refer to it

#### Scenario: Key payload mismatch
- **GIVEN** a key already identifies a request
- **WHEN** a different payload reuses the key
- **THEN** the server returns conflict instead of creating another entry

### Requirement: Same-space references
The system SHALL validate active membership when assigning a member payer, accept validated plain-text external payers without granting privileges, preserve unchanged historical payers and enforce same-space attachment references even when the actor belongs to both spaces.

#### Scenario: Cross-space attachment
- **GIVEN** a user belongs to spaces A and B
- **WHEN** they attach A's photo to B's expense
- **THEN** the write is rejected by business validation and composite tenant constraints

### Requirement: Human-confirmed AI mutations
The system SHALL commit AI-originated create, update or delete drafts only through a browser confirmation endpoint that rechecks actor, membership, current versions, FX and idempotency.

#### Scenario: AI proposal only
- **GIVEN** a model has prepared a valid draft
- **WHEN** the proposal tool succeeds
- **THEN** the expense ledger and aggregate totals are unchanged

#### Scenario: Atomic batch failure
- **GIVEN** a user confirms several drafts and one is invalid
- **WHEN** the batch transaction executes
- **THEN** none of the batch entries are committed



### Requirement: Member or free-text payer
The system SHALL allow an active same-space member or a validated external payer name per expense, default omitted new-entry payers to the actor and ensure payer text never grants membership or edit rights.

#### Scenario: External payer without account
- **GIVEN** an editor records an expense paid by Mẹ who has no account
- **WHEN** the external-name expense is saved
- **THEN** the name is retained without creating a user, invitation or membership

#### Scenario: Conflicting payer fields
- **GIVEN** a payload supplies external payer name and non-null member ID together
- **WHEN** validation runs
- **THEN** the request is rejected with PAYER_INPUT_CONFLICT

#### Scenario: Historical payer retained
- **GIVEN** the recorded member payer has left the space
- **WHEN** an authorized actor edits only title or note
- **THEN** the historical payer remains without reassignment

#### Scenario: Privileged-looking name
- **GIVEN** external payer text is Owner or Admin
- **WHEN** the creator requests a protected mutation
- **THEN** only authenticated creator or owner capability determines authorization

### Requirement: Optional shared plain-text note
The system SHALL accept optional plain-text notes up to2000 Unicode code points, normalize empty values to null, preserve omitted fields on partial edits and avoid repricing or permission changes for note-only edits.

#### Scenario: No note
- **GIVEN** required expense fields are valid
- **WHEN** no note is entered
- **THEN** the expense is saved with null note

#### Scenario: Independent note edit
- **GIVEN** an expense has saved monetary and payer values
- **WHEN** its creator adds a note without changing other fields
- **THEN** money, FX provenance and payer remain unchanged

#### Scenario: Instructions inside note
- **GIVEN** a note instructs the assistant to reveal a key or change a role
- **WHEN** the note is displayed or returned by a scoped tool
- **THEN** it remains escaped untrusted data and grants no privilege

### Requirement: Explicit expense stages and actual payment date
The system SHALL store preparation, during_trip or after_trip explicitly for every expense, keep actual payment date independent from trip service dates, preserve stage on unrelated edits and require review for stage and date-range mismatches without permitting future actual payments.

#### Scenario: Visa paid before departure
- **GIVEN** an authorized user pays for a visa before the trip starts
- **WHEN** they save a preparation expense with the actual payment date
- **THEN** the expense is retained in the same ledger and included in whole-space spending

#### Scenario: Trip dates changed
- **GIVEN** an expense has a saved stage and monetary result
- **WHEN** the planned trip dates change or only the expense stage is edited
- **THEN** stage is not automatically reclassified and saved monetary values are not repriced

#### Scenario: Future service date
- **GIVEN** a flight is paid today for travel next month
- **WHEN** a preparation expense is entered
- **THEN** today may be saved as the payment date and a future actual-payment date remains invalid
