## ADDED Requirements

### Requirement: Bounded registration retries

The native service SHALL limit automatic registration retries to the verified session and three delays of 5, 15 and 60 seconds, respecting any longer server delay.

#### Scenario: Temporary failure

- **WHEN** a permitted device receives HTTP 503 and remains in the same session
- **THEN** registration retries without requesting permission and stops on success

#### Scenario: Retired session or permanent refusal

- **WHEN** the session ends or permission is denied or the server returns HTTP 401
- **THEN** no automatic retry uses the prior registration and no stale result is published

### Requirement: Device-only notification check

Settings SHALL distinguish a local check from server delivery and limit repeated checks.

#### Scenario: Allowed device

- **WHEN** a signed-in user requests a check with notification permission
- **THEN** the system receives a local notification without a remote request or personal payload

#### Scenario: Denied permission

- **WHEN** permission is denied
- **THEN** settings offer system instructions without sending an alert
