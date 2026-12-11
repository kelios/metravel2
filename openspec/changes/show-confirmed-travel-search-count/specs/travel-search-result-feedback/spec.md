## ADDED Requirements

### Requirement: Web travel search reports confirmed counts

The public web travel search SHALL distinguish an unresolved active query from a confirmed count at every visible results counter.

#### Scenario: An active query is waiting for its response

- **WHEN** a new text query is waiting for debounce or its first matching response
- **THEN** the counters do not report zero for missing data
- **AND** the search presents its loading state without a confirmed-empty message

#### Scenario: An active query returns results

- **WHEN** the current search returns results
- **THEN** its visible counters report the confirmed count

#### Scenario: An active query returns no results

- **WHEN** the current search completes successfully without results
- **THEN** zero and the empty state are presented
- **AND** recommendations are visibly separate from matching results
