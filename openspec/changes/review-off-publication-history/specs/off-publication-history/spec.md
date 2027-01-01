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

### Requirement: Preserve the interrupted local dry run
The release validator SHALL account for the exact independently recorded dry-run objects at the 4034fa5cc boundary. The validator SHALL obtain a fresh complete current admission within the same invocation before returning a verified lineage.

#### Scenario: An unpublished pair is replayed
- **WHEN** both recorded commits are absent from the registry and their exact object history and evidence match
- **THEN** the next source can reuse their objects once without adding a published release

#### Scenario: A dry-run root appears on the server
- **WHEN** either old root has a receipt, release directory or dangling link
- **THEN** the observation fails before admission

#### Scenario: Live binding changes during historical traversal
- **WHEN** a caller observes a changed current binding or supplies historical facts alone
- **THEN** verification fails without issuing a current admission

### Requirement: Preserve an interrupted pre-push after a successful dry run
The validator SHALL bind the second unpublished pair to the previous inventory and verify the exact additional objects. A new admission SHALL require the continued absence of all four unpublished roots.

#### Scenario: An interrupted push has no receipt
- **WHEN** the dry build passed but the push stopped without a complete test receipt
- **THEN** the release history remains on the last published revision and verification requires fresh evidence

#### Scenario: A previously local object changes
- **WHEN** an earlier object or its required metadata differs from the verified inventory
- **THEN** reject the next candidate even if all its own files match

### Requirement: Preserve source identity during concurrent budget reports
Budget reports SHALL read the actual dirty state without refreshing the index. The validator SHALL still reject directory metadata changes and authenticate each failed native run against the preceding inventory.

#### Scenario: An independent report runs alongside source verification
- **WHEN** a report reads a clean or dirty Git worktree
- **THEN** the report states the actual dirty flag and leaves Git directory metadata unchanged

#### Scenario: A test fails after the local dry run
- **WHEN** the third local pair fails its native test run
- **THEN** the validator verifies the recorded failure, the 29 additional objects and absence of all six local commits before a new admission
