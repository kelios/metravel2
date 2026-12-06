## ADDED Requirements

### Requirement: Home collections use the shared departure city

The home trip collections SHALL offer the shared departure city picker. The selected city SHALL be the origin used by the catalog and radius map when opened from home. The radius-map chip SHALL identify the selected city while keeping its 60 km radius. The collapsed picker SHALL reserve its layout before its web interaction is ready.

#### Scenario: Choose Kraków before opening a collection

- **WHEN** a reader chooses Kraków on the home page and opens a distance-sorted collection
- **THEN** the catalog sorts by distance from Kraków and names that origin on the result cards.

#### Scenario: Open the radius map after choosing a city

- **WHEN** a reader chooses Kraków on the home page and activates the radius-map chip
- **THEN** the chip names Kraków and the map opens with a 60 km radius centered on Kraków.

### Requirement: Point-category matches explain inclusion in the catalog

The home chip that selects castles and palaces SHALL name both categories. When a travel result supplies matching points, its catalog card SHALL show the first point name and the number of additional supplied matches. Existing duration and distance information SHALL remain available. Cards SHALL omit this metadata when the field is absent or contains no matches.

#### Scenario: Open the castles and palaces collection

- **WHEN** a reader opens the castles and palaces collection and a route supplies two matching points
- **THEN** the route card displays the first point and an indication of one additional match.

#### Scenario: An alternate result does not supply a match

- **WHEN** a route is returned without matching points
- **THEN** the card renders without a match explanation.

### Requirement: The general catalog heading applies to all countries

The general catalog SHALL use a geographic-neutral H1 and tab title in every supported interface language, including on the web first frame. The Belarus-specific catalog SHALL retain its regional naming.

#### Scenario: Change the country on the general catalog

- **WHEN** a reader opens the general catalog without a country or chooses Poland
- **THEN** the same neutral heading and title identify the catalog, and the selection is communicated by the existing filters.
