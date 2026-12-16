## ADDED Requirements

### Requirement: Replacement of a reserved route profile area

The web article SHALL keep independently parsed route profiles and preserve visible route points when the empty profile area at the reading line is replaced by a taller set of profiles. The file count SHALL retain its original meaning and the single-file reserve SHALL NOT increase.

#### Scenario: Mixed file with several tracks
- **WHEN** a single file containing independent waypoints and multiple tracks populates the reserved area above visible points
- **THEN** all independent profiles appear and the visible points keep their viewport position without an unfilled reserve

#### Scenario: Reader is still on the map
- **WHEN** the profile area begins below the reading line and the map is being read
- **THEN** the map remains in place and the profiles follow it in document order

#### Scenario: Ordinary track or failed download
- **WHEN** a single track loads or its download fails
- **THEN** the existing stable release removes any unused space without an extra early request
