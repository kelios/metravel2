## ADDED Requirements

### Requirement: Compact article excursion states
On mobile and desktop web, eligible public articles SHALL show an accessible, localized pending state for excursion offers. The offer body SHALL occupy the same compact height across module loading, a delayed partner response, success and failure. It SHALL be at most 208 px at 390 px and at most 324 px at 1440 px, keeping the section anchor usable. On success the preview SHALL show real offers and provide keyboard and touch access to the full selection without moving following content.

#### Scenario: Delayed response followed by offers
- **WHEN** a reader reaches an eligible article's excursions and the partner response takes 3.5 seconds
- **THEN** the section displays its compact loading state and then shows real offers at the same section height, with no scroll change caused by the response

#### Scenario: Reader browses the complete offer selection
- **WHEN** a reader reaches a ready preview, scrolls the offer selection by touch or keyboard, and then navigates out
- **THEN** the last offer is reachable and the reader can return to the surrounding article

#### Scenario: Unavailable offers
- **WHEN** the partner frame returns a failure page or stalls without usable offers
- **THEN** the status settles to a compact unavailable message with the same section anchor and no full-height blank reserved frame

#### Scenario: Ineligible article
- **WHEN** an article's location is outside the partner's supported catalog
- **THEN** there is no excursion section, menu entry or partner request
