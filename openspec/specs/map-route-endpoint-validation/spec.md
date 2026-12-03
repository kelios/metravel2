# Map route endpoint validation

## Purpose

Make route point eligibility consistent between map actions and give clear feedback when an endpoint is rejected.

## Requirements

### Requirement: Apply the route validator when offering and updating endpoints

The map SHALL offer a finish action only for a place accepted by the existing route point validation rule. A rejected user action SHALL display the validation reason and preserve existing route points.

#### Scenario: Open the current start place

- **WHEN** a visitor opens a place that is already the route start
- **THEN** the card omits the finish action and a sufficiently distant place still offers it.

#### Scenario: Try an endpoint too close to an existing point

- **WHEN** a visitor enters or selects an endpoint that is too close to a route point
- **THEN** the map shows why the attempt was rejected and retains the previous route points.
