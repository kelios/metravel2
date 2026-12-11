## ADDED Requirements

### Requirement: Compact article excursion states
On mobile and desktop web, eligible public articles SHALL show an accessible, localized pending state for excursion offers. A delayed or failed request SHALL occupy at most 240 px including the excursion heading and status, keeping the section anchor usable. The article SHALL show real offers on success and preserve the reader's viewport position across state changes.

#### Scenario: Delayed response followed by offers
- **WHEN** a reader reaches an eligible article's excursions and the partner response takes 3.5 seconds
- **THEN** the section displays its compact loading state and subsequently shows the real offers, with following content subject to the existing article viewport stability requirement

#### Scenario: Unavailable offers
- **WHEN** the partner frame returns a failure page or stalls without usable offers
- **THEN** the status settles to a compact unavailable message with the same section anchor and no blank reserved frame

#### Scenario: Ineligible article
- **WHEN** an article's location is outside the partner's supported catalog
- **THEN** there is no excursion section, menu entry or partner request
