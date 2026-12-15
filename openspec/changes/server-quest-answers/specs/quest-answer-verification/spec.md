## Purpose
Keep quest feedback and completion trustworthy when public steps omit answer rules.

## ADDED Requirements

### Requirement: Public input verification
The wizard SHALL use public input metadata, check string answers of up to 512 characters by numeric step ID and exclude stale keys from cached packages.
#### Scenario: Keyless step
- **WHEN** a player submits an answer without a local rule
- **THEN** only a positive server result accepts it and transient failures allow retry respecting Retry-After
#### Scenario: Privacy
- **WHEN** a free response is checked
- **THEN** it stays out of telemetry and no hidden solution appears on screen or in print

### Requirement: Confirmed progress
The client SHALL preserve answers by step_id and wait for server confirmation before granting rewards.
#### Scenario: Pending finish
- **WHEN** progress is offline or completion is rejected
- **THEN** the user can resume or retry without a false reward
#### Scenario: Guest sign-in
- **WHEN** a guest transfers progress
- **THEN** the server receives strings and skip and early finish state under the same required-point policy
