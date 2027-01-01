## ADDED Requirements

### Requirement: Catalog destinations are discoverable from neighboring surfaces
The public web route catalog, Belarus hub, places and map SHALL expose links to the other browse surfaces and to the existing Polish route results. Each destination SHALL retain its own filtering behavior.

#### Scenario: A guest finds Polish routes
- **WHEN** a guest activates Polish routes from a catalog navigation group
- **THEN** the existing route catalog opens with Poland selected
- **AND** browser back and refresh follow the existing catalog history contract

#### Scenario: Search country identity changes
- **WHEN** the search dictionary assigns a different numeric ID to PL
- **THEN** each entry uses the same country ID in the URL and travel query as the manual Poland filter
- **AND** no Poland destination is offered without an unambiguous PL identity

#### Scenario: A guest chooses a place
- **WHEN** a guest opens the places catalog or its country menu
- **THEN** the first results appear ahead of the contribution prompt
- **AND** Poland is available near the start of the country menu when present
