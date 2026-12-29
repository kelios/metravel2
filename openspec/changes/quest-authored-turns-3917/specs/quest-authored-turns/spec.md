## Purpose
Keep the public pedestrian route aligned with confirmed directions without changing the playable sequence.

## ADDED Requirements

### Requirement: Author directions between adjacent stops
The client SHALL apply an ordered via_to_next only to its matching pair of adjacent game steps in the public bundle.

#### Scenario: An authored crossing
- **WHEN** the sorted pedestrian route contains an ordered list of turns between two matching game steps
- **THEN** the route request includes the turns in order and both maps share the resulting route distance without adding a marker, answer, progress entry or export waypoint

#### Scenario: Stale or invalid instructions
- **WHEN** either identifier or order differs, a coordinate is malformed, the destination is missing or the bundle has no turns
- **THEN** the affected transition retains the ordinary route between stops

#### Scenario: Failed route verification
- **WHEN** the route service omits a turn or returns a direct fallback
- **THEN** the result is not classified as routed and fallback geometry uses only game stops

#### Scenario: Route refresh
- **WHEN** only the coordinates of a turn change
- **THEN** the prior result is invalidated and the new route requested

#### Scenario: Unaffected profiles and limits
- **WHEN** the route is a bicycle route or expanding the request would exceed 50 points including a loop closure
- **THEN** no turns are inserted into the ordinary request
