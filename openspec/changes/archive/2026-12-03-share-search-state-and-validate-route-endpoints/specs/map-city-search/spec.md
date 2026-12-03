## MODIFIED Requirements

### Requirement: City selection owns the search area and camera

An explicit city selection SHALL move the camera and make that city the departure location and nearby-search center. The text used to find the city from nearby-search recovery SHALL be cleared from the place search. The radius and category selections MUST remain unchanged, and the city MUST NOT become the visitor's trusted GPS position or route origin.

#### Scenario: Select a city

- **WHEN** the visitor selects the offered city «Несвиж»
- **THEN** the camera moves to that city, the place search is cleared, and subsequent nearby results use its coordinates with the existing radius and categories.

#### Scenario: Late response after editing

- **WHEN** the visitor edits or clears the search before an earlier city response arrives
- **THEN** the earlier city is not offered or applied to the new search.
