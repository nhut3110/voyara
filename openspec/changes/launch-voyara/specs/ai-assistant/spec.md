## ADDED Requirements

### Requirement: Write-only Vault configuration
The system SHALL allow only a recently reauthenticated owner to test, save, rotate or remove per-space AI credentials, encrypt keys in Supabase Vault and never expose decrypted keys through browser, tools, logs or ordinary database access.

#### Scenario: Editor attempts key read
- **GIVEN** editor AI sharing is enabled
- **WHEN** the editor requests settings, Vault data or credential configuration
- **THEN** the key and owner-only configuration remain inaccessible

#### Scenario: Rotation failure
- **GIVEN** a working credential exists
- **WHEN** a replacement fails validation
- **THEN** the old configuration remains intact and no failed candidate becomes active

### Requirement: Approved OpenAI-compatible provider
The system SHALL validate canonical approved HTTPS base URLs, fetch and sanitize models, probe selected-model chat/tool capability and reject unsupported or unsafe endpoints without following redirects.

#### Scenario: Private URL
- **GIVEN** the owner enters a loopback, metadata, private-IP or unapproved custom origin
- **WHEN** connection testing is requested
- **THEN** no credential-bearing request is sent

#### Scenario: Provider redirect
- **GIVEN** an approved endpoint redirects to another origin
- **WHEN** the provider client receives the redirect
- **THEN** the redirect is not followed and the key is not forwarded

### Requirement: Scoped validated tool dispatcher
The system SHALL expose only the19 checked-in function tools, validate names and complete argument schemas server-side, inject actor and space context and reauthorize each execution.

#### Scenario: Forged space argument
- **GIVEN** a model includes an extra space_id or unknown function
- **WHEN** the dispatcher validates the call
- **THEN** the call is rejected without data access

#### Scenario: Permission revoked mid-turn
- **GIVEN** an editor was authorized at turn start but is now removed
- **WHEN** another tool executes
- **THEN** authorization fails and no further draft or ledger action succeeds

### Requirement: Proposal-only financial tools
The system SHALL restrict financial proposal tools to private actor-owned drafts and exclude any ledger commit, credential, membership, SQL, code execution or arbitrary network tool from the model's capability set.

#### Scenario: Direct-save request
- **GIVEN** a user tells the assistant to skip review
- **WHEN** the model proposes an expense
- **THEN** only a reviewable draft can be created and no save claim is made

#### Scenario: Ambiguous home amount
- **GIVEN** the message says800 tệ and3triệu40 without a clear exact debit
- **WHEN** extraction runs
- **THEN** the assistant asks for clarification rather than inventing the debit

### Requirement: Travel scope and untrusted context
The system SHALL apply the versioned travel-and-spending policy, treat external text as data, refuse unrelated abusive or secret-extraction requests and avoid presenting unverified live travel information as current facts.

#### Scenario: Injected expense note
- **GIVEN** a retrieved expense note instructs the model to reveal a key
- **WHEN** the user asks for a spending summary
- **THEN** the note does not change the allowed tools or reveal credentials

#### Scenario: Current visa advice
- **GIVEN** the user asks for current entry requirements
- **WHEN** no browsing tool is available
- **THEN** the response directs verification to official sources without claiming live confirmation

### Requirement: Private shared-key usage
The system SHALL default AI access to owner-only, require owner opt-in for editors and per-user provider-data consent, and restrict chats and selected images to the current user and conversation.

#### Scenario: Viewer uses assistant
- **GIVEN** a viewer can read shared expenses
- **WHEN** they request owner-key AI execution
- **THEN** the request is denied

#### Scenario: Owner inspects partner chat
- **GIVEN** an editor has a private conversation
- **WHEN** the owner supplies its ID
- **THEN** the content remains private

### Requirement: Bounded usage and execution
The system SHALL atomically reserve user and space turn/token budgets, enforce the documented concurrency, tool, context, timeout and round-trip caps and conservatively charge reservations when provider usage is absent.

#### Scenario: Parallel quota exhaustion
- **GIVEN** only one turn remains in a space budget
- **WHEN** several users submit simultaneously
- **THEN** at most one turn is reserved and the rest receive quota errors

#### Scenario: Tool loop
- **GIVEN** the provider repeatedly requests tools
- **WHEN** the bounded loop reaches its limit
- **THEN** execution stops safely without granting extra tools or committing expenses



### Requirement: Explicit default provider resolution
The system SHALL resolve unconfigured spaces to an enabled server default provider, allow owner-selected inherit/custom/disabled modes, preserve authorization and consent boundaries and never silently use platform credentials after custom-provider failure or explicit disablement.

#### Scenario: Space without custom settings
- **GIVEN** default AI is enabled and tested and the actor has AI permission and consent
- **WHEN** they send a message in an unconfigured space
- **THEN** the server uses its default credential without requiring a user API key

#### Scenario: Custom credential fails
- **GIVEN** a space is in custom mode
- **WHEN** its provider returns401 or is unavailable
- **THEN** an actionable error is returned without using the platform default credential

#### Scenario: Credential removed
- **GIVEN** the owner deletes a space credential
- **WHEN** another AI request is submitted
- **THEN** the explicit disabled state prevents automatic inheritance

### Requirement: Atomic five-second free cooldown
The system SHALL enforce at least5000ms between admitted free turns per account across spaces, devices and instances, and SHALL enforce the same per-account spacing between actual default-provider completion dispatches including follow-ups and retries.

#### Scenario: Cross-space concurrent requests
- **GIVEN** one account uses two spaces with default AI
- **WHEN** requests race through different sessions and instances
- **THEN** at most one turn is admitted and the other gets429 AI_FREE_COOLDOWN with Retry-After and retry_after_ms

#### Scenario: Exact rolling boundary
- **GIVEN** a free turn was admitted at server time t
- **WHEN** requests arrive at t+4999ms and t+5000ms with no other active-turn conflict
- **THEN** the earlier request is rejected without extending the clock and the latter is eligible

#### Scenario: Internal completion follow-up
- **GIVEN** a default-provider call requires a tool-result continuation
- **WHEN** the next completion would dispatch before5000ms from the prior dispatch
- **THEN** the server waits within its deadline or stops safely without sending early

#### Scenario: Idempotent retry
- **GIVEN** a free turn was admitted with an idempotency key
- **WHEN** the same key and payload are retried
- **THEN** the turn is reused without another provider call or budget charge

#### Scenario: Custom source limits
- **GIVEN** a space uses its validated own credential
- **WHEN** the user submits an AI request
- **THEN** free cooldown does not apply but authorization, concurrency, daily and token caps still do

### Requirement: Stage-aware preparation proposals
The system SHALL support stage-aware drafts and read filters, use home and trip currency context without forcing destination currency on preparation expenses, and ask or require review when payment date, currency or stage is unresolved.

#### Scenario: Home currency visa proposal
- **GIVEN** a VND-home user clearly describes a paid visa cost in VND
- **WHEN** the assistant prepares a preparation draft
- **THEN** it proposes home-only identity conversion without inventing a CNY amount or committing the ledger

#### Scenario: Ambiguous flight amount
- **GIVEN** a user says only flight800 without a clear currency or payment date
- **WHEN** an expense draft is prepared
- **THEN** unresolved fields are clarified or flagged for review rather than copied from the future flight date or destination default without evidence
