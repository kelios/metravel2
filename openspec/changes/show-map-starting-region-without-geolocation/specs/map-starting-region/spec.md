## ADDED Requirements

### Requirement: The starting region is available without a location prompt
The main web map SHALL show the current search area independently of geolocation. A fresh fallback SHALL name the Minsk area. The area summary SHALL open the existing city selector, and a selected city SHALL remain the search area on return or reload. A browser geolocation request SHALL require an explicit location action.

#### Scenario: A visitor opens the map without a prior area
- **WHEN** a guest opens `/map` in a fresh browser session
- **THEN** the map starts from its default radius in the Minsk area without a geolocation request
- **AND** the area summary can open the city selector

#### Scenario: The visitor declines location and chooses a city
- **WHEN** an explicit location request is denied and the visitor chooses Kraków
- **THEN** the map uses that city and restores it on reload
- **AND** map filters and route controls are still available
