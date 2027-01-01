## ADDED Requirements

### Requirement: Explicit import decisions
The wizard SHALL commit only a current, confirmed preview with the same file and options.

#### Scenario: Duplicates
- **WHEN** three new points and two matches are reported
- **THEN** the wizard displays both counts and requires a fresh preview for the selected skip, merge or duplicate policy before explicit import

#### Scenario: Match appears after a clean preview
- **WHEN** no policy was selected and a point starts matching after preview
- **THEN** both phases explicitly use skip and no existing point is updated

#### Scenario: Planning status
- **WHEN** the default is Planning
- **THEN** preview and commit explicitly send planning for missing statuses and legacy planned rows retain their Planning label

#### Scenario: Mixed metadata
- **WHEN** the default status or color changes
- **THEN** a fresh dry run supplies effective values including explicit file values, and stale or failed responses cannot authorize writes
- **AND** the focused option stays mounted while pending, with stale pins and rows hidden

### Requirement: Private map
The wizard SHALL display local projected pins and coordinates without writing or sending locations to a map provider.

#### Scenario: Large file
- **WHEN** a user selects a row outside the bounded sample
- **THEN** its location is highlighted within the full extent and all reported errors remain inspectable

### Requirement: Independent import attempts
Each opening SHALL start at file selection for the current owner and session.

#### Scenario: Done or Cancel in a retained modal
- **WHEN** the user finishes or cancels an attempt and opens the wizard again
- **THEN** the new attempt has no previous file, options or result
- **AND** prior responses and close handlers cannot affect it or start an import
