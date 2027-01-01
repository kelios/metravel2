## Purpose
Keep scheduled IndexNow snapshots complete when the sitemap is split into versioned files.

## ADDED Requirements

### Requirement: Scheduled snapshot transport
All scheduled modes SHALL fetch the root once and follow only contiguous numbered same-origin parts of the single version confirmed by the existing parser. The reader SHALL enforce the file, row, total and time budgets of #5528 across all requests, including parsing. The installed job SHALL be measured and reviewed before the backend switch.

#### Scenario: Flat sitemap
- **WHEN** the current server returns a urlset
- **THEN** the reader returns the same URL dates with one request

#### Scenario: Multipart snapshot
- **WHEN** the server returns a valid index
- **THEN** each listed part is read once with identity encoding, no redirects and the remaining budget
- **AND** only a complete version with the expected digest reaches synchronization

#### Scenario: Invalid response
- **WHEN** a part is stale, incomplete, redirected, oversized or late
- **THEN** init, check and run abort before synchronization, notifications or state updates
