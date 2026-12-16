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

### Requirement: Bounded request recovery

The planner SHALL retain a packed plan within request pins and MAY retry a failing plan once under the same budgets and reserve.

#### Scenario: An alternative grouping satisfies all request pins
- **WHEN** the original grouping exceeds a hard request pin and the retry meets every request pin
- **THEN** the alternative proceeds to the existing byte checks

#### Scenario: A pin remains unmet
- **WHEN** the retry still exceeds any hard request pin
- **THEN** the planner retains the original grouping and its diagnostics
