## ADDED Requirements

### Requirement: Google-only verified accounts
The system SHALL offer only Google OAuth for v1 account creation and login, validate trusted provider identity before application access, disable email/password, email OTP, anonymous and other login providers at both application and Supabase boundaries, and avoid requiring an application password or unique username.

#### Scenario: New Google user
- **GIVEN** a verified Google identity completes the trusted callback
- **WHEN** the account first enters Voyara
- **THEN** its profile is bootstrapped idempotently by Auth UUID without SMTP verification, password setup or username claim

#### Scenario: Direct unsupported login
- **GIVEN** a caller bypasses the UI to use email credentials, OTP or an unsupported provider
- **WHEN** the request reaches application or public Auth endpoints
- **THEN** no unsupported login or registration path grants application access and no Admin-create fallback is used

### Requirement: Protected server sessions
The system SHALL keep Auth tokens in encrypted private server sessions and expose only a Secure HttpOnly host-only opaque cookie to the browser, with bounded idle and absolute expiry and serialized refresh.

#### Scenario: Concurrent refresh
- **GIVEN** two tabs share an expiring session
- **WHEN** both request authenticated data
- **THEN** refresh is serialized without token loss and both responses retain the correct user identity

#### Scenario: Browser storage
- **GIVEN** a user signs in successfully
- **WHEN** browser storage and session responses are inspected
- **THEN** no refresh token, elevated key or AI credential is present

#### Scenario: Unexpired token after logout
- **GIVEN** an access JWT remains cryptographically valid after its app session is revoked
- **WHEN** it is used directly against protected database tables or RPCs
- **THEN** trusted session-revocation checks deny access before JWT expiry

### Requirement: CSRF and request origin
The system SHALL verify exact Origin and session-bound CSRF tokens for mutations and pre-auth nonces for OAuth start and reauthentication mutations.

#### Scenario: Foreign-origin mutation
- **GIVEN** an authenticated browser has a valid session cookie
- **WHEN** a different origin submits an expense or changes settings
- **THEN** the request is rejected without changing state

### Requirement: MFA assurance
The system SHALL support TOTP enrollment and challenge and enforce required assurance at both BFF and direct database-access boundaries for MFA-enabled users.

#### Scenario: AAL1 direct request
- **GIVEN** a user has enabled MFA but holds only an AAL1 Auth token
- **WHEN** the token is used directly against tenant tables or RPCs
- **THEN** protected application data and mutations remain denied

### Requirement: MFA recovery codes
The system SHALL support one-time high-entropy recovery codes protected by keyed hashes, require verified recent Google reauthentication for v1 recovery and fail closed during factor reset until fresh MFA enrollment and challenge complete.

#### Scenario: Recovery code replay
- **GIVEN** a code was successfully consumed
- **WHEN** the same code is submitted again
- **THEN** recovery is rejected without weakening assurance

#### Scenario: Partial factor reset
- **GIVEN** recovery has started but factor removal or session revocation fails
- **WHEN** the user requests application data
- **THEN** access remains blocked until recovery is safely completed

### Requirement: Google authorization-code flow
The system SHALL use Supabase authorization-code PKCE with browser-bound callback correlation, server-side exchange, exact redirect allowlists and expected-provider checks while keeping OAuth secrets and Auth tokens off the client.

#### Scenario: Forged callback
- **GIVEN** callback state, code, verifier, provider or return URL does not match its initiating context
- **WHEN** the callback is processed
- **THEN** no application session or unsafe redirect is issued

#### Scenario: Repeat Google login
- **GIVEN** the Google identity already belongs to an Auth user
- **WHEN** that identity logs in again
- **THEN** the same UUID, memberships, history and ownership quota are retained

### Requirement: Stable identity and sensitive reauthentication
The system SHALL authorize domain actions by trusted Auth UUID, never merge accounts from client-supplied email and require valid recent Google proof with required MFA or recovery factors for sensitive changes without credential fallback.

#### Scenario: Matching email without proof
- **GIVEN** a caller submits another user's email or provider metadata
- **WHEN** identity or space access is resolved
- **THEN** no user, membership or quota is transferred from matching text

#### Scenario: Unsupported credential addition
- **GIVEN** a Google-only user calls a future password-add or identity-link endpoint
- **WHEN** the v1 application handles the request
- **THEN** the unsupported route remains unavailable instead of adding an authentication method

#### Scenario: False freshness claim
- **GIVEN** a callback is recent but has no verified evidence sufficient for the sensitive reauthentication policy
- **WHEN** MFA recovery or a sensitive mutation is requested
- **THEN** access fails closed without accepting a callback timestamp, account chooser or nonexistent password as proof

### Requirement: Extensible provider boundaries
The system SHALL isolate provider-specific start, callback and reauthentication code behind a typed server registry, normalize trusted identity into shared session and profile services and keep provider-specific fields out of tenant authorization, ledger and ownership logic.

#### Scenario: Deferred provider activation
- **GIVEN** a future provider or username/password design exists in roadmap documentation
- **WHEN** v1 is built or deployed
- **THEN** no deferred endpoint, UI, credential mapping or cloud provider is enabled merely because that design exists

#### Scenario: New provider design
- **GIVEN** a later change introduces another verified provider adapter
- **WHEN** it uses the shared auth boundary
- **THEN** existing domain authorization and session contracts continue to use the same canonical Auth UUID

### Requirement: Public Google deployment gate
The system SHALL require observed External audience and In production publishing with valid branding and redirects before claiming unrestricted public Google Login, and SHALL not use tester enrollment as a substitute for production readiness.

#### Scenario: Publishing blocked
- **GIVEN** Google still displays Testing and disables publishing until Branding is completed
- **WHEN** service readiness is reported
- **THEN** public access is recorded as incomplete rather than claimed from client creation or Supabase enablement alone
