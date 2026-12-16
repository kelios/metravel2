## ADDED Requirements

### Requirement: Quest registration acknowledgement
The client SHALL replace email registration from a quest with a localized check-inbox view for both new and existing addresses, keep the quest return path for sign-in and offer a password setup email without replaying registration.

#### Scenario: Accepted guest request
- **WHEN** a guest receives registration_requested
- **THEN** the form disappears, credentials are cleared and no automatic redirect fires

#### Scenario: Repeat or existing address
- **WHEN** an existing mailbox receives the same acknowledgement or an explicit email_exists rejection
- **THEN** both sign-in and a guarded request for a password setup link are available without disclosing mailbox state

### Requirement: Single attempt and safe registration errors
The client SHALL submit at most once while busy and briefly after completion. Email registration failures SHALL preserve error_type and include only email_exists, validation, throttled, network or server as reason.

#### Scenario: Repeated taps during a rejected request
- **WHEN** submission is repeated while pending or during cooldown
- **THEN** only one request is sent and the user may retry after cooldown

#### Scenario: Unknown response
- **WHEN** the server returns an unrecognized rejection
- **THEN** the event includes reason server and no email or response text
