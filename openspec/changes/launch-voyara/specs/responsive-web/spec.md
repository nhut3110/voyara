## ADDED Requirements

### Requirement: Mobile-first responsive navigation
The system SHALL support readable one-handed mobile flows from360 px widths and adapt to tablet and desktop navigation without hiding core expense or statistics functionality.

#### Scenario: Mobile keyboard
- **GIVEN** the amount field is focused on a narrow phone
- **WHEN** the software keyboard opens
- **THEN** required inputs, validation and save actions remain reachable

#### Scenario: Desktop space view
- **GIVEN** the app is opened at1440 px width
- **WHEN** the user navigates within a space
- **THEN** layout adapts without stretching the expense form beyond a readable width

### Requirement: Transparent conversion form
The system SHALL show optional home-paid and rate rows with explicit currency direction, identify computed versus user-entered fields and make the last manually edited source authoritative in the draft.

#### Scenario: Home field then rate field
- **GIVEN** a user has entered actual home paid
- **WHEN** they manually replace the rate
- **THEN** the draft switches to manual-rate mode and marks the home amount as computed

### Requirement: Accessible presentation
The system SHALL provide44 px touch targets, keyboard focus, labels, AA contrast checks, non-color-only chart meaning, readable tables and reduced-motion behavior.

#### Scenario: Screen reader chart access
- **GIVEN** a user cannot interpret the visual chart
- **WHEN** they open its data view
- **THEN** the same authorized values are accessible with labels and units

### Requirement: Explicit failure and offline states
The system SHALL provide clear loading, empty, denied, conflict, expired-session, provider-failure and offline states and SHALL not promise automatic offline ledger synchronization in this launch.

#### Scenario: Offline expense draft
- **GIVEN** a user loses network while filling a draft
- **WHEN** they attempt to save
- **THEN** the app reports offline state, keeps in-tab draft values where possible and does not claim the expense was saved

### Requirement: Consistent shadcn design foundation
The system SHALL use shadcn/ui for all basic UI components, a consistent primitive foundation, approved semantic design tokens and typography, and custom components composed according to the same typed API, variant and accessibility conventions.

#### Scenario: New expense component
- **GIVEN** a feature needs a new money input or expense card
- **WHEN** the component is implemented
- **THEN** it composes shared shadcn primitives and approved tokens without introducing a separate palette, font or basic UI library

#### Scenario: External component adoption
- **GIVEN** an existing project component does not meet a new UI need
- **WHEN** an external component is selected
- **THEN** official or compatible shadcn sources are prioritized, source and license are reviewed before installation and styles are adapted to project tokens with provenance recorded

### Requirement: Design system verification
The system SHALL verify rendered responsive states, readable monetary values, keyboard accessibility and contrast against the versioned design system and keep any component gallery development-only.

#### Scenario: Long amounts on mobile
- **GIVEN** a360px viewport with long Vietnamese text and a large expense amount
- **WHEN** a financial screen is rendered
- **THEN** currency codes and all significant digits remain available with approved typography, reachable actions and no obstructing navigation

#### Scenario: Gallery deployment boundary
- **GIVEN** a component gallery exists for development review
- **WHEN** the production route is requested
- **THEN** it returns404 without exposing samples, private data or diagnostics

### Requirement: Supplied brand assets and safe social metadata
The system SHALL use the user-supplied canonical Voyara SVG logo and PNG social image, preserve original artwork, declare accurate image dimensions and use the actual deployment origin for public metadata while keeping private tenant details out of social previews.

#### Scenario: Public link preview
- **GIVEN** a public Voyara route is deployed
- **WHEN** a crawler reads metadata without authentication
- **THEN** the declared OG image is publicly accessible with its actual1376by768 dimensions and the canonical URL uses the real deployment origin

#### Scenario: Private route metadata
- **GIVEN** a space, expense or assistant route contains private tenant data
- **WHEN** its metadata is rendered or inspected
- **THEN** social fields remain generic Voyara branding without financial, member or private cover details and the route is excluded from public indexing
# Welcome footer

The public welcome page MUST end with a full-width illustrated CTA continuous with the footer.
The illustration MUST sit below the CTA on mobile and beside it on desktop without obscuring
copy or controls. Footer links MUST point to implemented routes or page sections. The footer
MUST use the shared contrast-checked footer token pair in both themes, preserve 44px touch
targets, and retain the existing theme/language controls without visible implementation badges.


### Requirement: Predictable navigation loading
Every route and asynchronous data flow SHALL provide safe-route prefetch, an explicit cache scope/lifetime/invalidation policy, and a layout-matched skeleton using shared semantic tokens. Security-sensitive reads SHALL retain no-store where required; these exceptions SHALL be documented. State-changing routes SHALL NOT be prefetched.

#### Scenario: Cold navigation
- **WHEN** a route is waiting for authorized server data
- **THEN** a clearly visible skeleton matching header, cards/fields and responsive action bar is shown without fake delay, tenant data or focusable fake controls

#### Scenario: Warm navigation and mutations
- **WHEN** users navigate via safe internal links
- **THEN** prefetch and correctly scoped cache are used where safe, and mutations, permission changes and sign-out invalidate affected cached data


### Requirement: Persistent shared navigation shells
Sibling routes with the same navbar SHALL render it in their nearest shared persistent layout. Loading boundaries SHALL replace only pending route content and preserve the mounted shell, its interaction state and focus where applicable. Initial loads may show a shell fallback until shell data is available. Every sensitive read and mutation SHALL continue server-side authorization; account or session changes SHALL refresh the shell and clear stale private data.

#### Scenario: Trips to New trip and back
- **WHEN** an authenticated user navigates between Trips and New trip
- **THEN** the same navbar stays mounted while only the page content loads, and authorization and quota checks remain enforced.
