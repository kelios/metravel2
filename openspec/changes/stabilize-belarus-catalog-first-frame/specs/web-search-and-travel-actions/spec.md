## ADDED Requirements

### Requirement: Stable first frame of the Belarus catalog

The public Belarus catalog SHALL render its heading and guide links in the responsive results column before JavaScript runs. The interactive catalog SHALL use the resolved viewport width from its first render and SHALL preserve the initial column position and the guide content when it replaces the server frame.

#### Scenario: Cold desktop visit

- **WHEN** a guest opens `/travelsby` at a width with embedded filters
- **THEN** the first frame already reserves the filter column
- **AND** hydration keeps the catalog introduction in the same column with first-visit CLS at or below 0.1

#### Scenario: Narrow web visit

- **WHEN** a guest opens `/travelsby` at a width with overlay filters
- **THEN** the guide uses the available width and its links are present before hydration
- **AND** the catalog remains usable with overlay filters after hydration

#### Scenario: Delayed facet counts

- **WHEN** the filter dictionary is visible and facet counts arrive later
- **THEN** an option with a zero count, such as an empty category, is not painted before those counts
- **AND** the first remaining category and the guide heading keep their positions when the counts arrive
