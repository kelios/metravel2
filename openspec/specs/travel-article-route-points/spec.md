# travel-article-route-points Specification

## Purpose
Помогает различать близкие точки внутри карты статьи и сопоставлять их со списком маршрута.
## Requirements
### Requirement: Article maps group nearby route points

The embedded article map SHALL group nearby markers at the current zoom and show the number of points in each group. Clicking a cluster or zooming in SHALL let the reader access the points in it.

#### Scenario: An article with nearby points
- **WHEN** a reader opens article 992 at its initial overview
- **THEN** some markers are represented by numbered clusters
- **AND** moving closer reveals individual points at an appropriate zoom

### Requirement: Article map shares its selected point with the list

The map and list SHALL select the same route point by ID. Selecting a point from the list SHALL bring its marker into view and highlight it. Selecting a marker SHALL highlight the corresponding point in the list and preserve the marker’s existing popup action.

#### Scenario: Selecting a point inside a cluster
- **WHEN** a reader selects a point from the list whose marker is clustered
- **THEN** the map reveals and highlights that exact marker
- **AND** the marker popup stays closed until a marker is selected

#### Scenario: Tapping a marker with a matching row
- **WHEN** a reader taps an individual route marker
- **THEN** the corresponding list item becomes selected
- **AND** the previous item is no longer selected

