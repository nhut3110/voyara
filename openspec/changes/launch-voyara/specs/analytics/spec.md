## ADDED Requirements

### Requirement: Authoritative saved-home aggregates
The system SHALL compute statistics from active saved-home minor-unit amounts under current tenant permissions, without repricing historical expenses or summing native values across currencies.

#### Scenario: Mixed currencies
- **GIVEN** a space contains CNY and USD expenses with VND home
- **WHEN** statistics load
- **THEN** home totals sum saved VND values and native totals remain separated

#### Scenario: Non-member aggregate request
- **GIVEN** a caller knows another space ID
- **WHEN** they request totals or counts
- **THEN** no aggregate information is disclosed

### Requirement: Detailed chart suite
The system SHALL provide category, daily, cumulative budget, payer, currency, FX-source, category-trend, period-comparison and largest-expense views with exact accessible tables and expense drilldowns.

#### Scenario: Empty statistics
- **GIVEN** no expenses match the current filters
- **WHEN** charts load
- **THEN** zero and empty states are displayed without misleading percentages or fabricated trends

### Requirement: Consistent filters and budget semantics
The system SHALL use inclusive expense-date filters with shared fingerprints across cards, charts, drilldowns and CSV, and clearly distinguish filtered totals from the all-space budget.

#### Scenario: Filter reconciliation
- **GIVEN** category and date filters are selected
- **WHEN** the user compares chart totals, drilldown entries and export
- **THEN** all filtered counts and saved-home amounts reconcile

#### Scenario: No budget or prior period
- **GIVEN** a budget is absent or the comparison baseline is zero
- **WHEN** metrics are rendered
- **THEN** budget fields remain absent and percentage change does not produce Infinity

### Requirement: Safe authorized export
The system SHALL reauthorize CSV creation and download, omit credentials and private chat or invite data, enforce row limits and neutralize spreadsheet formulas in untrusted text cells.

#### Scenario: Formula in title
- **GIVEN** an expense title starts with a spreadsheet formula marker
- **WHEN** CSV is generated
- **THEN** the title is emitted as safe text rather than executable spreadsheet content

#### Scenario: Revoked queued export
- **GIVEN** a member starts an export then loses membership
- **WHEN** they request the queued result
- **THEN** download is denied



### Requirement: External payer reporting
The system SHALL include members, removed members and normalized external payer groups in charts, filters, drilldowns and CSV without merging member identity with equal free-text labels.

#### Scenario: Equal labels across kinds
- **GIVEN** a member and an external payer are both named Lan
- **WHEN** payer analytics load
- **THEN** they remain separate groups whose totals reconcile with the ledger

#### Scenario: Case variants
- **GIVEN** same-space external labels Mẹ and mẹ differ only by defined normalization
- **WHEN** expenses are grouped by payer key
- **THEN** their amounts group consistently without creating an account or crossing space scope

### Requirement: Stage-aware totals and declared daily scope
The system SHALL include all stages in whole-space totals and budget spending, expose consistent stage filters across ledger, aggregates, CSV and spreadsheet projection, and label daily-trip metrics with their actual stage and date scope.

#### Scenario: Preparation included in budget
- **GIVEN** preparation, during-trip and after-trip expenses exist outside and inside the planned date range
- **WHEN** whole-space spending and remaining budget are calculated
- **THEN** all active saved home amounts are included and stage subtotals sum exactly to the total

#### Scenario: Daily-trip metric
- **GIVEN** a flight was paid before departure and meals were paid during travel
- **WHEN** the default daily-trip chart or during-trip average is displayed
- **THEN** its declared during-trip scope is applied without silently blending preparation spending into that metric
