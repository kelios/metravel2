## Purpose

Два действия фильтров помещаются рядом с полными подписями на телефоне.

## ADDED Requirements

### Requirement: Filter action widths
The two labelled actions SHALL share a row at ordinary font scale in RU, BE, UK, PL and EN.

#### Scenario: Three or more points
- **WHEN** the filters have 246, 286 or 316 pixels for the actions
- **THEN** both captions fit in at most two lines with at least 44 pixels of touch height, 48 on Android

#### Scenario: Fewer than three points
- **WHEN** only two points are saved
- **THEN** random selection remains disabled and point management remains accessible
