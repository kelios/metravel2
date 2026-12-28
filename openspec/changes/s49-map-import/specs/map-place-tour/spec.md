## Purpose

На первом мобильном визите действия открытого места доступны сразу.

## ADDED Requirements

### Requirement: Place card priority
The automatic map tour SHALL wait until the mobile place card closes.

#### Scenario: Deferred start
- **WHEN** a visitor opens a marker before the tour starts
- **THEN** the first tap on an article, navigation, status or close reaches the card and the tour remains incomplete

#### Scenario: Consent and replay
- **WHEN** the visitor accepts or declines cookies without selecting a place
- **THEN** the normal tour can start, be dismissed and be replayed manually
