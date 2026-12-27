## ADDED Requirements

### Requirement: Bounded quest corpus admission

The private builder SHALL accept at most 700 quest identities in both the catalog and source receipt and SHALL apply every existing validation, scoring, output page and byte limit independently.

#### Scenario: Catalog beyond the previous admission limit

- **WHEN** a private snapshot with 501 to 700 valid distinct quest identities fits all other bounds
- **THEN** the builder produces the complete validated projection, without truncating quest identities

#### Scenario: Quest identity admission overflow

- **WHEN** the catalog or source receipt contains more than 700 quest identities
- **THEN** the builder rejects it with the fixed capacity unit `quests` and emits no page records

#### Scenario: Independent page limit

- **WHEN** an admitted quest corpus exceeds another existing projection bound
- **THEN** the corresponding bound still rejects it, with no partial publication
