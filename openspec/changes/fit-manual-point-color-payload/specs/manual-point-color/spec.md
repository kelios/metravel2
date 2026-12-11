## ADDED Requirements

### Requirement: Manual point colors fit the storage contract
A create or edit through the manual point form SHALL send the default and every provided palette color in at most 16 characters while preserving the original color. Previously accepted color strings SHALL remain usable in the form and during writes.

#### Scenario: An untouched default blue is saved
- **WHEN** a user submits a new manual point without changing the color
- **THEN** the request carries the compact RGB representation of the default blue
- **AND** the same blue is visible on the point after reload

#### Scenario: A legacy color remains compatible
- **WHEN** a point with an accepted named color, hex string or short RGB value is edited without changing its color
- **THEN** the original color string is preserved in the update
