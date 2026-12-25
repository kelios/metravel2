## ADDED Requirements
### Requirement: Quest protocol negotiation
The client SHALL advertise protocol 2 only on addressed bundle, answer-check and quest progress requests, including retries.
#### Scenario: Legacy server mode
- **WHEN** a server ignores the capability header
- **THEN** existing quest behavior is preserved.
#### Scenario: Upgrade response
- **WHEN** HTTP 426 returns the exact quest upgrade code
- **THEN** show localized update recovery, retain progress and drafts, and do not render the cached legacy bundle or accept the answer.
#### Scenario: Other errors
- **WHEN** another failure is returned
- **THEN** existing retry and rejection semantics remain unchanged.
