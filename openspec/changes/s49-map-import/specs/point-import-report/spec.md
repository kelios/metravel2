## Purpose

Путешественник может найти проблемные записи и сохранить их локально.

## ADDED Requirements

### Requirement: Distinct import phases
The client SHALL distinguish preview and commit, accepting snake and camel field names and preserving explicit zero.

#### Scenario: Ambiguous response
- **WHEN** phase markers conflict or a required value is unavailable
- **THEN** the client does not infer a successful import or a duplicate count from unknown fields

#### Scenario: Partial success
- **WHEN** a preview or a commit returns six or more errors
- **THEN** every supplied error can be reached by scrolling and the result offers a local report with available row, name and reason, distinct from skipped duplicates

### Requirement: Private import lifetime
An import and its report SHALL be associated with the selected file and the initiating local session only.

#### Scenario: Slow response
- **WHEN** the local account or selection changes before a response arrives
- **THEN** the obsolete result cannot be shown or saved

#### Scenario: Interrupted submission
- **WHEN** an import times out, returns a transient server error or receives two simultaneous taps
- **THEN** there is no automatic second submission
