## ADDED Requirements

### Requirement: Bounded locale-local sibling presentation reuse

The builder SHALL reuse only short standalone title copies for eligible sibling links, one per quest and at most 1024 UTF-16 code units each, within each locale. No private bundle SHALL be retained by this memo; title reuse SHALL NOT bypass complete eligible detail reads or mandatory JSON validation of unused members. City and receipt lookup reuse SHALL preserve the exact existing order, eligibility, fallback, spoiler checks, cohort quality, and output payload bytes. Existing input/output, memory and CPU gates SHALL remain unchanged.

#### Scenario: Dense city with complete localized siblings
- **WHEN** many localized details share a city
- **THEN** sibling titles can be reused within the locale without re-parsing the full private bundle, while complete detail reads and exact full-cohort output remain unchanged

#### Scenario: Missing, incomplete or unusual sibling data
- **WHEN** a sibling is not published/complete or its title is unusually long
- **THEN** the existing exact locale fallback/read behavior is preserved and no oversized title is retained

#### Scenario: Unread malformed input
- **WHEN** an unused bundle contains malformed JSON
- **THEN** the builder rejects it as before without revealing private input
