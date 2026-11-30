## ADDED Requirements

### Requirement: Diverse versioned category catalog
The system SHALL provide the44 stable categories in the checked-in contract, including Vietnamese and English labels, groups, aliases, color tokens and allowed Lucide icon names.

#### Scenario: Category browsing
- **GIVEN** a user opens the category selector
- **WHEN** they search for lẩu or taxi
- **THEN** appropriate restaurant or taxi options are discoverable with label and icon

### Requirement: Safe category classification
The system SHALL validate category slugs server-side and treat aliases or AI classification as suggestions, not authorization or evidence sufficient to save an ambiguous expense.

#### Scenario: Invented model category
- **GIVEN** an AI tool submits an unknown category slug
- **WHEN** draft validation runs
- **THEN** the server rejects the slug or requests an allowed replacement

#### Scenario: Unclear receipt text
- **GIVEN** a category is ambiguous
- **WHEN** the assistant prepares a proposal
- **THEN** it asks a concise question or exposes an editable Other choice rather than silently saving

### Requirement: Stable identity and licensed icons
The system SHALL preserve category identifiers across label or icon changes, use only allowlisted icon mappings and retain applicable Lucide or inherited Feather license notices in distributions.

#### Scenario: Changed language
- **GIVEN** an expense references a stable category slug
- **WHEN** the UI changes from Vietnamese to English
- **THEN** the record remains in the same category and only its label changes


