## ADDED Requirements

### Requirement: Authenticated WebSocket invalidation
The system SHALL use private WebSocket channels for committed space mutations and SHALL send only minimal invalidation metadata to authorized live member sessions.

#### Scenario: Partner adds an expense
- **WHEN** an editor commits a new expense
- **THEN** another connected member receives a WebSocket event and refetches authorized data with current filters

#### Scenario: Membership is revoked
- **WHEN** an owner removes a member
- **THEN** that member receives a final permission-change notification and receives no subsequent ledger notifications

### Requirement: Preserve concurrent drafts
The system SHALL retain in-progress forms and reject stale expected versions rather than silently overwriting concurrent changes.

#### Scenario: Two users edit one expense
- **WHEN** the second user saves against an obsolete version
- **THEN** the server rejects the write and the UI preserves that user's draft for explicit resolution

### Requirement: Reproducible local development
The system SHALL use an explicit local origin and exact OAuth callback, and SHALL keep destructive fixture tests restricted to an isolated loopback test database.

#### Scenario: Local Google login
- **WHEN** the developer runs the default dev command
- **THEN** the app uses localhost:3100 and Google authentication returns to its exact local callback

### Requirement: Bounded invitations
The system SHALL support single-use and bounded multi-user links/QRs, optional verified account email restriction, expiry, rotation and revocation.

#### Scenario: Link reaches its limit
- **WHEN** the final allowed distinct recipient accepts
- **THEN** further recipients are rejected atomically and retries do not consume an extra use
