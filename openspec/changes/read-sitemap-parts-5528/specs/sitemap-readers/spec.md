## Purpose

Keep operational checks and change notifications complete when a single public sitemap is split.

## ADDED Requirements

### Requirement: Complete page selection
Readers SHALL preserve page addresses, dates and alternate links across the complete sitemap before filtering, sampling, comparing or sending.

#### Scenario: Flat sitemap
- **WHEN** the server returns a urlset
- **THEN** the existing page selection works with one request

#### Scenario: Indexed sitemap
- **WHEN** the index lists numbered parts on the same origin
- **THEN** readers select pages from every part and resolve language links across parts
- **AND** part addresses do not appear in the page set

### Requirement: Incomplete inputs
Readers MUST fail on incomplete or invalid indexed input without committing partial results.

#### Scenario: Broken part
- **WHEN** any part is inaccessible, empty, nested or truncated
- **THEN** the check reports failure and saved state and notifications are unchanged

#### Scenario: Unexpected destination
- **WHEN** a part reference differs from the expected origin and numbered sitemap path or repeats a part
- **THEN** the reader rejects the index without requesting that destination

### Requirement: Snapshot identity and total cost
All readers SHALL verify the same lowercase SHA-256 version in each numbered part URL against the concatenated original UTF-8 bytes of the parts in index order. Readers SHALL request identity encoding and reject redirects.

#### Scenario: Mixed snapshots
- **WHEN** a listed part changes or the tail of the index disappears
- **THEN** no reader returns a partial selection or issues a notification

#### Scenario: The complete read exceeds a limit
- **WHEN** the traversal needs more than 30 seconds, 8 parts, 48 MiB including the index, or 100000 page entries before filtering
- **THEN** the reader fails without publishing results
- **AND** each file is limited to 12 MiB and each part to 40000 rows

#### Scenario: Legacy response
- **WHEN** the root is a single urlset
- **THEN** the flat reader accepts up to 16 MiB and 50000 rows

### Requirement: Validate canonical rows before filtering
Consumers SHALL validate the ordered producer fields and XML namespaces, reject unknown markup and duplicate locations across the complete traversal, and decode location entities once. A clean retry SHALL retain the transport budget and start with a fresh set of locations.

#### Scenario: An excluded duplicate page
- **WHEN** a later part repeats an earlier page using an equivalent unreserved percent escape, even if neither page is selected
- **THEN** the entire selection fails and no notification or snapshot update is permitted

### Requirement: Standalone deployment boundary
The Python reader SHALL accept an explicitly supplied set of documents without fetching missing parts. Until the separate operational change, scheduled modes SHALL only fetch the root.

#### Scenario: An index reaches the current scheduled job
- **WHEN** init, check or run receives a sitemap index
- **THEN** the job stops after the root request without notifications or state changes
- **AND** the backend switch remains blocked pending a measured and approved compatible installation
