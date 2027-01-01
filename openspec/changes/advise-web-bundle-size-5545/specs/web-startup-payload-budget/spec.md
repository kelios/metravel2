## ADDED Requirements

### Requirement: Advisory numeric web budget

The web release SHALL continue on measured byte, file and initial request overages while preserving the original thresholds, measurements and growth result. This supersedes the former blocking outcome for numeric growth in #5279.

#### Scenario: Oversized complete delivery
- **WHEN** a complete, verified release exceeds one or more numeric limits
- **THEN** its report contains exact warnings and the release can continue
- **AND** the release records one application optimization task or updates the existing task, retaining pending delivery on failure

#### Scenario: Invalid output
- **WHEN** required evidence is absent or forbidden code is present
- **THEN** release fails even if the same report contains size warnings

#### Scenario: Diagnostics
- **WHEN** a developer runs tests or a dry export
- **THEN** measured warnings remain visible without any board mutation
