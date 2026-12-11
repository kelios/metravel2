## ADDED Requirements

### Requirement: Overflow and empty results have usable controls

The public web route search SHALL make overflowing quick filters and recovery from a confirmed empty search discoverable.

#### Scenario: Quick filters extend out of view

- **WHEN** more quick filters are available on a clipped side
- **THEN** the row shows a directional cue on that side
- **AND** the filters remain reachable through existing pointer, touch and keyboard operations

#### Scenario: A query has no matches

- **WHEN** the current search returns a confirmed empty response
- **THEN** the empty result offers one prominent reset action
- **AND** reset clears the search conditions and their canonical URL parameters

#### Scenario: Opening collections

- **WHEN** the visitor opens the route collections
- **THEN** the localized collections control remains distinct from the search filters
