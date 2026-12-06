## ADDED Requirements

### Requirement: City lookup has explicit feedback and focus recovery

A successful city lookup without a matching settlement SHALL report an empty result. Starting a city lookup or selecting a settlement SHALL give lost web focus back to the search input.

#### Scenario: An empty geocoder response

- **WHEN** the visitor starts a city lookup and the provider returns no valid settlement
- **THEN** the panel announces the empty result and keeps the original query and area controls usable

#### Scenario: A keyboard user starts a lookup

- **WHEN** the focused lookup button disappears as the request starts
- **THEN** lost focus returns to the search field

#### Scenario: A keyboard user chooses a result

- **WHEN** the chosen city result disappears after selection
- **THEN** lost focus returns to the search field and the selected city becomes the radius anchor

### Requirement: Map heading reflects the current selected city

The map SHALL present one semantic heading and a consistent title for an explicitly selected city.

#### Scenario: The visitor selects Kraków

- **WHEN** Kraków becomes the explicit radius origin
- **THEN** the heading and title name Kraków while the base canonical route remains the same

### Requirement: Manual city choice remains available without geolocation

The web map SHALL reuse its city editor when geolocation is denied or unavailable, and SHALL keep retry available for a transient failure.

#### Scenario: Browser location is blocked

- **WHEN** the visitor chooses a city from the location banner
- **THEN** the panel opens with focus on the existing city input and cancel retains the previous search area

### Requirement: Invitations own a temporary map search context

While an invitation is open the map SHALL present the area around the invitation and SHALL restore the ordinary radius area when it closes.

#### Scenario: The saved city is far from the invitation

- **WHEN** a visitor with a Brest radius opens the Vetka invitation
- **THEN** the temporary scope identifies Vetka and closing restores the saved Brest radius results
