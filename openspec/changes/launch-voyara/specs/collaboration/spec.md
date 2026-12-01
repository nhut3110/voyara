## ADDED Requirements

### Requirement: Role-based tenant isolation
The system SHALL independently enforce current owner, editor and viewer permissions in BFF, RLS, RPC, export, media and AI paths, returning no cross-space resource details to non-members.

#### Scenario: Known foreign expense ID
- **GIVEN** a non-member knows a valid expense and space ID
- **WHEN** they request its detail, aggregate or image
- **THEN** the system returns a non-disclosing denial without tenant data

#### Scenario: Creator versus payer
- **GIVEN** an editor paid for an expense created by another member
- **WHEN** the editor attempts to modify it
- **THEN** payer status does not grant edit permission

### Requirement: Secure link and QR invitations
The system SHALL issue owner-created hashed single-use seven-day invitation tokens scoped to a space, role and creator, display the same bearer link as a locally generated QR code, default role to viewer and require authenticated verified-account acceptance without target-email binding.

#### Scenario: Unauthenticated link holder
- **GIVEN** a person opens or scans a valid link without an authenticated account
- **WHEN** they attempt to access space data or accept directly
- **THEN** no membership or space data is returned until verified login and explicit join confirmation

#### Scenario: Expired invite
- **GIVEN** the seven-day token expiry has passed
- **WHEN** the intended recipient accepts it
- **THEN** acceptance is rejected without consuming another slot

### Requirement: Atomic invite acceptance
The system SHALL atomically validate and consume invitations, rechecking current owner, space state and the twenty-member capacity including reserved pending slots.

#### Scenario: Concurrent replay
- **GIVEN** a valid invite is submitted twice by its intended recipient
- **WHEN** the requests race
- **THEN** only one membership is created and safe same-user retry is idempotent

#### Scenario: Owner changed
- **GIVEN** an invitation was created by a prior owner
- **WHEN** it is accepted after ownership transfer
- **THEN** acceptance is rejected unless a new current-owner invitation exists

### Requirement: Immediate subsequent-request revocation
The system SHALL check active membership and current role on every request and tool execution rather than relying on a stale JWT membership claim.

#### Scenario: Open tab after removal
- **GIVEN** an editor is removed while an expense draft is open
- **WHEN** the tab submits the draft or requests another image
- **THEN** the new requests are denied

#### Scenario: Viewer downgrade
- **GIVEN** an editor is downgraded to viewer
- **WHEN** their existing session requests another ledger mutation
- **THEN** the mutation is denied while authorized reads remain available

### Requirement: Accepted ownership transfer
The system SHALL require current-owner initiation and designated active-editor acceptance within24 hours, lock recipient quota, maintain exactly one owner and detach the previous owner's AI credential.

#### Scenario: Recipient full quota
- **GIVEN** the intended recipient owns ten spaces
- **WHEN** they accept an ownership transfer
- **THEN** the transfer fails atomically and the original owner remains

#### Scenario: Successful transfer
- **GIVEN** the recipient has capacity
- **WHEN** they accept a valid transfer
- **THEN** ownership and memberships update atomically and AI is disabled pending a new credential

### Requirement: Private conversations
The system SHALL restrict each AI conversation and draft to its author within the authorized space, without giving a space owner automatic access to another member's private chat.

#### Scenario: Owner reads partner chat
- **GIVEN** an editor has an authorized private conversation
- **WHEN** the owner requests that conversation by ID
- **THEN** the request is denied



### Requirement: Bearer invitation safeguards
The system SHALL keep link and QR grants equivalent, prevent concurrent token replay or existing-member role escalation, and distinguish recipient cancellation from owner revocation.

#### Scenario: Link and QR equivalence
- **GIVEN** an owner creates a viewer invitation
- **WHEN** the UI displays the link and QR
- **THEN** both encode the same scoped token without calling a third-party QR service

#### Scenario: Two recipients race one link
- **GIVEN** two verified accounts have the same unused single-use invitation
- **WHEN** they accept concurrently
- **THEN** only one new membership is committed and the second account cannot replay the consumed token

#### Scenario: Already joined member receives the link
- **GIVEN** an existing viewer opens an editor invitation
- **WHEN** the viewer accepts the link
- **THEN** no role elevation or token consumption occurs and owner role management remains a separate action

#### Scenario: Declining does not revoke for others
- **GIVEN** a user has a pending link context
- **WHEN** they decline the invitation preview
- **THEN** only their context is cleared and the owner link remains valid for an eligible recipient
