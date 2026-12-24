## ADDED Requirements

### Requirement: Stable browser cover revision after edge isolation
The browser renderer SHALL emit one stable dedicated delivery revision for canonical first-party quest-cover request URLs after existing width/surface/format selection; it SHALL preserve every other query parameter and responsive descriptor and SHALL NOT modify native, OG, PDF, unrelated media or noncanonical signed/ambiguous URLs.

#### Scenario: Bare and square browser sources
- **WHEN** a canonical landscape cover or square manifest source is emitted in a browser
- **THEN** the browser address includes exactly one stable `qc_rev=4` with existing width and surface unchanged; the same source remains identical during SSR hydration

#### Scenario: Previously cached incorrect immutable cover
- **WHEN** an old browser cache entry contains incorrect cover geometry and the accepted edge serves the right surface
- **THEN** the revised browser address does not reuse the previous immutable URL and repeated revised requests can reuse its own cache entry

#### Scenario: Noncanonical or unrelated sources
- **WHEN** a non-quest, foreign, signed, malformed/ambiguous or opaque source is supplied or a native source is used
- **THEN** the revision helper does not alter it or request any new derivative
