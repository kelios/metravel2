## ADDED Requirements

### Requirement: Verified physical route information and filters
The catalog SHALL expose current verified route facts as an explicit opt-in and use only independently confirmed values in physical filters, without equating unknown with accessible or using distance to the start as route length.

#### Scenario: Explicit request only
- **WHEN** a visitor opens the ordinary catalog without requesting verified route facts or physical filters
- **THEN** the ordinary catalog works without a verified route request or changes to its saved/URL/personal state

#### Scenario: Verified distance and obstacles
- **WHEN** a visitor requests factual route details and a current route proof matches the existing catalog quest identity
- **THEN** the card shows known verified distance and separate stairs, steep slope and step-free facts; unknown values are labeled unknown, and the check date is shown

#### Scenario: Strict intersection
- **WHEN** a maximum distance or an obstacle criterion is applied
- **THEN** only explicitly matching known facts satisfy each criterion, intersecting the ordinary city, slice and search rules, and the list and map contain the same eligible quests

#### Scenario: Unavailable current proof
- **WHEN** verification is pending, offline, fails, is incomplete or belongs to a previous selection
- **THEN** strict results and sidebar/drawer counters are unavailable rather than an authoritative zero, stale proofs are not shown, navigation remains usable, and reset restores the ordinary catalog

#### Scenario: Identity and scope
- **WHEN** the server omits the proof projection or returns malformed or noncanonical pagination, repeated identities or a different quest city/slug
- **THEN** the client fails closed and never invents or transfers a route fact to another quest
