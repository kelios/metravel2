## ADDED Requirements

### Requirement: The starting view exposes the full quest title
The web quest starting view SHALL show the full quest name as its sole level-one heading at supported widths. The start location and the existing start and print actions SHALL remain available.

#### Scenario: Reader opens a quest with a long title on mobile web
- **WHEN** a reader opens the start of a quest with a title wider than the screen header
- **THEN** the complete title wraps in the quest introduction and the start location remains separately identifiable

### Requirement: Quest covers communicate navigation and preserve title contrast
The web quest card SHALL present the cover action as navigation. Large desktop cover-title text SHALL reach at least 3:1 contrast against the cover treatment.

#### Scenario: Reader encounters a light desktop quest cover
- **WHEN** a cover has bright content behind its title
- **THEN** the title remains legible and the card takes the reader to the existing quest
