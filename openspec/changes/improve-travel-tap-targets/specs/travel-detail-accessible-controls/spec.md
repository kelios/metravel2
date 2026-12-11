## Purpose

Make article controls usable on narrow screens while preserving the original actions and the visual reading order.

## ADDED Requirements

### Requirement: Web article author, categories and gallery counter
The mobile article author link and actionable web category chips SHALL each expose a target at least 44 CSS pixels wide and tall. Targets SHALL retain their accessible names, keyboard activation and original destinations. The web photo counter SHALL keep contrast of at least 4.5:1 on bright and dark photos.

#### Scenario: Reader opens the author's profile
- **WHEN** a reader taps the byline at 390 px or activates an author link with the keyboard
- **THEN** the named author profile opens, and nearby actions retain separate targets

#### Scenario: Reader uses a category
- **WHEN** an article category is actionable and the reader taps it or activates it with the keyboard
- **THEN** its category still opens the corresponding catalog filter, with its label available if the row wraps

#### Scenario: Reader changes photos
- **WHEN** the current photo changes from light to dark or from dark to light
- **THEN** the visible counter continues to meet the contrast limit and the gallery navigation responds as before
