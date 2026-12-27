## ADDED Requirements

### Requirement: Article entry and return to the catalog

The web article SHALL show one complete heading before the gallery and a compact localized breadcrumb path matching the structured data.

#### Scenario: An article with a known country
- **WHEN** a reader opens an article in a supported UI language
- **THEN** home, routes, country and the current article have the same order and names in the page and BreadcrumbList
- **AND** the country opens its catalog and the heading is visible without scrolling at 1440×900

#### Scenario: Missing geography
- **WHEN** the country cannot be resolved
- **THEN** the chain omits that level and preserves the home, catalog and article levels

### Requirement: Fullscreen article photography on desktop

The gallery SHALL open the chosen frame in the existing fullscreen viewer on desktop and preserve mobile gestures.

#### Scenario: Inspect a frame
- **WHEN** a reader clicks the large photo, uses Enter or Space on it, or chooses a thumbnail
- **THEN** the selected frame opens and Escape closes the viewer leaving the selected frame in the carousel
- **AND** dragging the carousel does not open the viewer

### Requirement: Keep the article readable on phones

The article SHALL preserve access to route controls and reveal the current navigation item without horizontal scrolling of the page.

#### Scenario: Read a long article
- **WHEN** an installation offer becomes eligible and the reader scrolls to the comments at 320, 360 or 390 pixels
- **THEN** the offer occupies no fixed space above the dock, dismissal persists and route controls remain reachable
- **AND** overflow has a visible cue and the comments item comes into view
