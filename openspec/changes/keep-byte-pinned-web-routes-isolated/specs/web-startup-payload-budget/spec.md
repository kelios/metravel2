## ADDED Requirements

### Requirement: Byte-pinned eager routes receive only needed factories

The production web chunk plan SHALL preserve the synchronous factory ownership of the route and its eager entry chain for each route with a Brotli ceiling. Shared chunk placement SHALL satisfy existing eager request pins. The home route's baseline scripts SHALL fit its existing Brotli ceiling before refinement.

#### Scenario: Production graph with competing eager routes
- **WHEN** shared chunks are planned for the production graph with eager byte and request ceilings
- **THEN** merging adds zero raw bytes of foreign factories to the byte-pinned routes
- **AND** each route's eager script count stays within its request limit

#### Scenario: Canonical byte measurement
- **WHEN** the production candidate is built with the same inputs and pipeline as publication
- **THEN** the home route's initial script set fits its existing exact Brotli ceiling before refinement
- **AND** the ordinary bundle guard passes with all existing limits

#### Scenario: Route-local factory edit
- **WHEN** only the body of a factory outside a byte-pinned route's eager closure changes
- **THEN** merging does not deliver that factory to the protected route
