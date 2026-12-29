## ADDED Requirements

### Requirement: Compare an explicit whole-walk claim with the routed walk
The gate SHALL compare Russian whole-walk claims in intro text with confirmed server foot distance and report both values on drift.

#### Scenario: Drift and control
- **WHEN** a walk promises approximately three kilometres
- **THEN** 6287 m fails with a nonzero exit and 3012 m passes

#### Scenario: Missing evidence
- **WHEN** verification is offline, disabled, unavailable or lacks ordered evidence
- **THEN** it cannot count as a match and an attempted but inconclusive verification fails

### Requirement: Limit routing requests
The gate SHALL require explicit verification and a bounded request limit, with no route retries.

#### Scenario: Rate limiting
- **WHEN** the server returns 429 or the budget is refused
- **THEN** no further requests are dispatched and the report identifies incomplete coverage

### Requirement: Bound public reads and verify source identity
The audit SHALL require complete, counted catalog pages and Russian source and content locales. It SHALL limit one series to 8 pages of 200 rows, 800 detail reads, 64 MiB of decoded GET bodies with 4 MiB per GET and 15 minutes including admission, pacing and routing.

#### Scenario: Invalid continuation or identity
- **WHEN** a next link changes origin, path, page sequence or page size, the count is missing or inconsistent, or either Russian locale is unconfirmed
- **THEN** verification stops before following that link or routing that row

#### Scenario: Incomplete read
- **WHEN** the series exhausts its read budget or deadline while waiting for a detail
- **THEN** no late request goes out and the unread row remains pending for the next series
