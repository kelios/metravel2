## Purpose

На карточке и в статье читатель может узнать, с кем путешествовал автор, без догадок по заголовку или фотографиям.

## ADDED Requirements

### Requirement: Independent companion indicators
The UI MUST derive at most one paw and one child icon from the public companion IDs on cards and article details.

#### Scenario: Both companions
- **WHEN** companions include 9 and at least one of 3, 4, 5, 8
- **THEN** both icons are shown once in that order, even for repeated IDs

#### Scenario: Single or unrelated companions
- **WHEN** only one set matches
- **THEN** only its icon appears

#### Scenario: Old data or cat
- **WHEN** companions are missing, empty, unrecognised or contain only 10
- **THEN** neither badge nor an empty slot is shown

### Requirement: Accessible labels
Each badge MUST identify the companion in the active locale and expose a web title without becoming a separate action.

#### Scenario: Changing locale
- **WHEN** the interface switches between RU, BE, UK, PL and EN
- **THEN** both tooltips and accessible names follow the active language, including the card link
