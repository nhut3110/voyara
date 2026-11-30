## ADDED Requirements

### Requirement: Versioned ISO catalog
The system SHALL use the checked-in current ISO4217 factual catalog and selectable policy for new currency choices, preserving minor-unit snapshots and historical codes in existing ledger entries.

#### Scenario: Yuan alias
- **GIVEN** a user chooses Chinese yuan
- **WHEN** the currency is persisted
- **THEN** the canonical code is CNY rather than RMB or a custom code

#### Scenario: Non-travel ISO unit
- **GIVEN** a metal or testing code exists in the factual catalog
- **WHEN** the user creates a new travel expense
- **THEN** the code is not offered or accepted as selectable currency

### Requirement: Exact financial arithmetic
The system SHALL use integer minor-unit amounts and decimal arithmetic with a single HALF_UP home-currency rounding step, rejecting invalid precision, zero resulting home amounts and overflow.

#### Scenario: VND half unit
- **GIVEN** the amount is0.01 CNY and rate3550 VND per CNY
- **WHEN** conversion is previewed and committed
- **THEN** the saved home amount is36 VND

#### Scenario: Different currency scales
- **GIVEN** the amount is12.345 KWD and rate3.25 USD per KWD
- **WHEN** conversion is computed
- **THEN** the home amount is40.12 USD without intermediate rounding

### Requirement: One authoritative input source
The system SHALL represent actual home debit, manual rate, API quote and identity as distinct mutually exclusive FX modes, with rate direction always HOME major units per FOREIGN major unit.

#### Scenario: Actual debit
- **GIVEN** 800 CNY and3040000 VND actual debit are supplied
- **WHEN** the expense is resolved
- **THEN** the home amount stays3040000 VND and the derived rate is3800

#### Scenario: Conflicting manual sources
- **GIVEN** a request provides both authoritative home debit and manual rate
- **WHEN** the server validates it
- **THEN** the conflict is rejected instead of silently choosing one

### Requirement: Default dated provider quote
The system SHALL resolve default rates server-side from Frankfurter v2 with scoped quote grants and immutable rate, observation date, provider and fetch-time provenance.

#### Scenario: No manual override
- **GIVEN** a user records800 CNY with VND home and neither optional field entered
- **WHEN** a valid dated quote is available
- **THEN** the preview uses that quote and records it as reference rather than actual debit

#### Scenario: Foreign quote grant
- **GIVEN** a quote was issued for another space or currency pair
- **WHEN** it is submitted with an expense
- **THEN** the request is rejected

### Requirement: Freshness and outage behavior
The system SHALL expire preview grants after15 minutes, require explicit stale acceptance beyond72 hours observation lag, require manual input beyond7 days lag and never fabricate fallback rates during provider failure.

#### Scenario: Four-day-old cache
- **GIVEN** the provider is unavailable and a four-day-lag quote exists
- **WHEN** the user has not accepted stale data
- **THEN** the expense cannot commit using that quote

#### Scenario: Historical weekend
- **GIVEN** an expense is dated in the past
- **WHEN** a prior eligible observation is returned
- **THEN** the source date is retained and lag is measured against the requested day

### Requirement: Immutable historical amounts
The system SHALL retain saved home amounts when current API rates change or descriptive fields are edited and SHALL apply explicit FX review when financial inputs or an API-mode expense date changes.

#### Scenario: Provider rate changed
- **GIVEN** an expense was saved at rate3800
- **WHEN** the provider now returns4000 and its title is edited
- **THEN** the saved home amount remains unchanged

#### Scenario: Amount change in actual mode
- **GIVEN** 800 CNY and3040000 VND actual debit were entered
- **WHEN** foreign amount changes to1000 CNY
- **THEN** the actual home debit is retained and the derived rate becomes3040



### Requirement: Flexible original currency across stages
The system SHALL allow home currency and any selectable catalog currency for an expense independently of configured trip currencies, record usage atomically without changing trip defaults and force identity conversion when original currency equals home.

#### Scenario: Home-only preparation
- **GIVEN** a space has VND home and CNY trip currency
- **WHEN** a user records a1500000 VND preparation expense
- **THEN** the saved home amount is1500000 VND at rate1 without requiring CNY input or an FX provider call

#### Scenario: Third currency without settings privilege
- **GIVEN** an editor records a10 USD expense in that space
- **WHEN** valid conversion is confirmed
- **THEN** USD usage is recorded without granting settings authority or changing CNY as trip default

#### Scenario: First preparation locks home
- **GIVEN** the first committed ledger entry is a preparation expense
- **WHEN** it is subsequently soft-deleted
- **THEN** home currency remains frozen just as for other expense stages
