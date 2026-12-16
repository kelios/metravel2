## ADDED Requirements

### Requirement: Trip planner startup and continuous byte checks

The web planner MUST stay within the existing eager budget and defer the file preview map until a track is selected. Nightly checks SHALL fail on any current eager byte ceiling warning.

#### Scenario: Open a plan and import a track
- **WHEN** a visitor opens a plan without selecting a file
- **THEN** its initial scripts total at most 706611 Brotli bytes and exclude the import preview map
- **AND** selecting a valid track shows the route preview with its existing comparison lines

#### Scenario: Repeated byte warning
- **WHEN** two completed exports report the same eager byte ceiling violation
- **THEN** both runs return failure even if the second report has no new warnings
