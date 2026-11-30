## ADDED Requirements

### Requirement: Segregated environment templates
The system SHALL provide separate public Next.js, server Node.js/Vercel and service-provisioning example environments without real credentials, and SHALL prevent server secrets from entering frontend bundles or committed local env files.

#### Scenario: Public bundle configuration
- **GIVEN** frontend configuration is prepared from .env.example
- **WHEN** the browser bundle is built
- **THEN** only documented public NEXT_PUBLIC values are exposed and no AI, SMTP, session-encryption or elevated Supabase credential is included

#### Scenario: Actual local env files
- **GIVEN** a developer creates filled root .env.local and service-provisioning files
- **WHEN** repository ignore rules are evaluated
- **THEN** real files are ignored while the three example templates remain includable

### Requirement: Service readiness and Vercel configuration
The system SHALL document Supabase, HTTPS hosting, Google OAuth/public publishing, retained CAPTCHA, AI and FX prerequisites, identify SMTP as a future credential-provider dependency, require explicit Supabase and server-secret configuration per Vercel deployment environment and require explicit provisioning of Auth and private Storage settings.

#### Scenario: Minimal service plan
- **GIVEN** the baseline service plan is followed
- **WHEN** the operator prepares services
- **THEN** Supabase Storage and Postgres supply image storage and rate-limit state without requiring Cloudinary or Redis

### Requirement: Fail-closed configuration validation
The system SHALL validate secret key lengths and versions, approved endpoints and limits, require complete tested default AI configuration when enabled and reject a free interval below5000ms without disabling manual expense use merely because default AI is off.

#### Scenario: Enabled default missing credentials
- **GIVEN** AI_DEFAULT_ENABLED is true but its model or API key is missing
- **WHEN** AI configuration is activated
- **THEN** the default provider remains unavailable with a safe configuration error

#### Scenario: Optional AI disabled
- **GIVEN** default AI is disabled and core Auth/session configuration is valid
- **WHEN** a user records a manual expense
- **THEN** the expense workflow remains available without any AI key

#### Scenario: Invalid free throttle
- **GIVEN** the environment interval is below5000ms
- **WHEN** production configuration is validated
- **THEN** the invalid throttle is rejected rather than granting faster or unlimited free access

### Requirement: Next.js server execution and tenant-safe rendering
The system SHALL use Next.js App Router and Node.js Route Handlers on Vercel for BFF, AI, FX and media calls, keep secrets in server-only modules, authorize server-rendered reads and prohibit shared public caching of tenant data.

#### Scenario: Server-rendered tenant isolation
- **GIVEN** user A and user B access different authorized spaces on the same deployment
- **WHEN** Server Components, navigation or prefetch load their pages
- **THEN** each response contains only authorized data and no cached content or credential from the other request

#### Scenario: Direct server endpoint invocation
- **GIVEN** a viewer or non-member bypasses client navigation
- **WHEN** they call a Route Handler or any enabled Server Action directly
- **THEN** server authorization and user-JWT RLS deny unauthorized data or mutations without relying on layout guards
