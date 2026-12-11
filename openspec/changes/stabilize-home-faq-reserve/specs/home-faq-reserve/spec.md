## ADDED Requirements

### Requirement: The deferred FAQ keeps a stable place on the web home

The home FAQ SHALL reserve its initial layout before the deferred FAQ content loads.

#### Scenario: Approaching FAQ on a phone or desktop

- **WHEN** a visitor scrolls to the FAQ at 390 or 1280 px
- **THEN** the loading placeholder and the initial FAQ occupy matching outer space
- **AND** FAQ-related layout shift stays at or below 0.005

#### Scenario: Opening an answer after loading

- **WHEN** a visitor opens an FAQ question
- **THEN** the section can grow and leaves the answer accessible
