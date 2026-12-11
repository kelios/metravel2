## ADDED Requirements

### Requirement: Public browsing routes expose main and primary navigation landmarks

Home, Search and the Belarus catalogue SHALL each expose one main landmark and a named navigation landmark at the currently visible breakpoint. Article and other routes owning main SHALL retain their landmark.

#### Scenario: A guest opens a public catalogue

- **WHEN** a guest opens Home, Search or the Belarus catalogue on desktop or mobile web
- **THEN** the current screen exposes one main landmark
- **AND** the visible primary navigation exposes its localized name
- **AND** keyboard activation of the skip link still focuses its current target

#### Scenario: The active route changes

- **WHEN** a guest opens a route that already owns a main landmark
- **THEN** retained screens remain outside the accessibility and focus trees
- **AND** only the active route exposes its main landmark
