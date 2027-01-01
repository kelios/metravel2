## ADDED Requirements

### Requirement: Authenticate each OFF predecessor
A web release SHALL replay every approved OFF publication after the third anchor in order and SHALL reject changes to accepted evidence or the dormant ON history.

#### Scenario: Sequential successors
- **WHEN** a second publication is appended with a new independently verified descriptor
- **THEN** the committed prior list and previous reference match exactly and the two OFF artifacts replay in order

#### Scenario: Invalid history
- **WHEN** an archive is missing, a parent is skipped, a publication is replaced, or the dormant ON identity changes
- **THEN** verification fails before publication

### Requirement: Require a fresh live observation
Each direct child SHALL have independently reviewed live evidence for its own tree, dependencies, owner, backend and registry.

#### Scenario: Historical proof reused
- **WHEN** the current record points to a different source or presents only a historical receipt
- **THEN** preflight rejects the record even for documentation-only changes
