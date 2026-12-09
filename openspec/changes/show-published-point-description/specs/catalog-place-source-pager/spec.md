## ADDED Requirements
### Requirement: Map popup displays optional exact point description
The web map popup SHALL show a prepared plain-text description before the action row only if the visible active article point has one.

#### Scenario: An approved translation exists
- **WHEN** a guest opens a point with editorial text in the active display locale
- **THEN** the popup shows that text before its existing actions

#### Scenario: A guest changes source or opens a linked point
- **WHEN** the visitor selects another point or another article source
- **THEN** only that exact source may supply the text and an empty source does not retain the previous description
