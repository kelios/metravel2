# place-links-and-search-filters Specification

## Purpose
TBD - created by archiving change preserve-exact-place-links-and-search-filters. Update Purpose after archive.
## Requirements
### Requirement: Point links preserve exact identity

A place link that carries an exact point identity SHALL select that record and retain its associated material.

#### Scenario: Another record shares the same coordinate

- **WHEN** a visitor opens or reloads a map link naming a point with a colocated neighbor
- **THEN** the popup identifies the requested record and keeps its linked article

### Requirement: Catalog controls recover cleanly

The places catalog SHALL deduplicate pagination for one user intent and clear unresolved discussion links after the corresponding list settles. The map panel SHALL use the shared recovery behavior when its trigger is lost.

#### Scenario: Open a cold discussion whose point is outside the loaded list

- **WHEN** the successful list settles without the requested point
- **THEN** the stale discussion key clears and the remaining filters and search are retained

#### Scenario: Scroll and press to load the next page

- **WHEN** the scroll continuation and the button reach the same next-page request
- **THEN** the request for that page is made once

### Requirement: Search filter feedback agrees across controls

The filter panel and search toolbar SHALL report the same count of selected filters for the same default state. An empty result with a selected country SHALL name the country.

#### Scenario: Change a default selection and get no results

- **WHEN** the visitor changes the effective selection from a preset and the chosen country returns no routes
- **THEN** the panel and toolbar counts agree and the empty state shows the chosen country in the active locale
