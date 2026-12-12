## ADDED Requirements

### Requirement: Both assistant configurations fit the release budget

The web release check SHALL build the same revision with the assistant disabled and enabled using the canonical production SSR build-only command. Each build MUST finish successfully and provide a complete passing budget report for that revision. The enabled route MUST render the assistant and deliver its screen chunk in the initial HTML script set. The disabled build MUST omit the screen chunk and assistant markup.

#### Scenario: Either configuration exceeds a budget
- **WHEN** either build exceeds a committed file, request, or byte budget
- **THEN** the paired release check fails

#### Scenario: A flag is ignored or hydration delivery is lost
- **WHEN** the two artifacts have the same assistant configuration or the rendered assistant lacks its initial screen script
- **THEN** the paired release check fails even when both individual budget measurements pass

#### Scenario: File count of the build with the screen
- **WHEN** the build renders the assistant screen and emits its screen chunk
- **THEN** its file count is checked against the release file ceiling plus the allowance declared by the route variant
- **AND** the build without the screen is checked against the release file ceiling alone

#### Scenario: Complete comparable measurements
- **WHEN** both configurations fit the budget and their exported routes match the requested configurations
- **THEN** the paired release check passes for that source revision

## MODIFIED Requirements

### Requirement: Byte-pinned eager routes receive only needed factories

The production web chunk plan SHALL preserve the synchronous factory ownership of the route and its eager entry chain for each route with a Brotli ceiling. Shared chunk placement SHALL satisfy existing eager request pins. The home route's baseline scripts SHALL fit its existing Brotli ceiling before refinement. A route held by an active route variant SHALL be planned as an ordinary route: it receives the shared-byte allowance of other routes and is priced against the request pin of its variant, while the guard keeps checking its variant byte ceiling.

#### Scenario: Production graph with competing eager routes
- **WHEN** shared chunks are planned for the production graph with eager byte and request ceilings
- **THEN** merging adds zero raw bytes of foreign factories to the byte-pinned routes that no active route variant holds
- **AND** each route's eager script count stays within its request limit

#### Scenario: Canonical byte measurement
- **WHEN** the production candidate is built with the same inputs and pipeline as publication
- **THEN** the home route's initial script set fits its existing exact Brotli ceiling before refinement
- **AND** the ordinary bundle guard passes with all existing limits

#### Scenario: Route-local factory edit
- **WHEN** only the body of a factory outside a byte-pinned route's eager closure changes
- **THEN** merging does not deliver that factory to the protected route

#### Scenario: Route that delivers its lazy screen
- **WHEN** the build contains the screen of a route variant and the route delivers that screen in its own script set
- **THEN** code the screen shares with other routes may merge with code that route does not reach, within the shared-byte allowance
- **AND** the other byte-pinned routes still receive zero raw bytes of foreign factories

#### Scenario: Build without the screen
- **WHEN** the build does not contain the screen of a declared route variant
- **THEN** the route stays byte-pinned by its base rows and the planned chunks equal the plan made without the variant rule
