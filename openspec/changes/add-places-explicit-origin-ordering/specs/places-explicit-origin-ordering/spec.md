## ADDED Requirements
### Requirement: Explicit city ordering
Places SHALL request server distance ordering only with a valid explicit origin and identify the selected city.
#### Scenario: Origin changes
- **WHEN** a reader changes the city while distance ordering is active
- **THEN** the catalog reloads from page one without displaying the prior city's ordering
