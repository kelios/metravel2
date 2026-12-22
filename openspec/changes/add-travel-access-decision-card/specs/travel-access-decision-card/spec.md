## Purpose

Let a reader see what is confirmed, by whom and when, before going to a route.

## ADDED Requirements

### Requirement: Dated access block
The article SHALL show the access block only for a record that fully matches the known contract version, this article and one of its public points. Every known rule SHALL show its check date and source link. An unconfirmed rule SHALL be labelled as not confirmed and SHALL NOT read as permission. Our own visit SHALL be dated and labelled separately from official checks.

#### Scenario: Reviewed route
- **WHEN** a reader opens the map section of a pilot article
- **THEN** the block shows the start, the way to arrive, our visit and each rule with its state, date and source

#### Scenario: Invalid or missing record
- **WHEN** the field is absent, has another version or breaks the contract in any part
- **THEN** the article renders without the block

### Requirement: Start point action
The block SHALL let the reader show the record's start point on the article map by mouse, touch and keyboard.

#### Scenario: Reader opens the start point
- **WHEN** the reader activates the start action
- **THEN** the article map opens focused on that public point

### Requirement: No stale copy
The client SHALL NOT keep the record in offline, last-known-good or editor draft copies. An in-memory guest copy SHALL expire within 10 minutes.

#### Scenario: Article opens from a saved copy
- **WHEN** the network is unavailable and a saved article copy is shown
- **THEN** the block is absent
