## ADDED Requirements

### Requirement: Prove the current login
The client SHALL allow private recovery only after a fresh private response matches the persisted owner and login for the current transport and the request is still current.

#### Scenario: Restart and rotation
- **WHEN** an existing login restarts or rotates its credential
- **THEN** the binding is retained and recovery stays closed until proof succeeds

#### Scenario: Different issuance
- **WHEN** the account or login changes, including in another browser tab during a read
- **THEN** the previous binding and delayed responses cannot restore a record

#### Scenario: Legacy or unavailable protocol
- **WHEN** proof is unavailable
- **THEN** ordinary login remains supported with recovery disabled

### Requirement: Confirm retirement
The client SHALL revoke the specific login or durably retire local recovery before acknowledging sign-out.

#### Scenario: Double failure
- **WHEN** local retirement and remote revocation both fail
- **THEN** recovery stays closed and the user sees a localized retryable error

#### Scenario: Account deletion
- **WHEN** the server already revoked the account
- **THEN** cleanup proceeds without a second logout request
