## ADDED Requirements

### Requirement: Owner-scoped subscription sorting and recent publications

The dedicated subscriptions screen SHALL use the server's global ordering and explicitly captured UTC publication cutoff for its compact subscription pages. It SHALL retain the existing loaded-page search and distinguish an empty filtered list from no subscriptions. Other social views SHALL retain their existing request and presentation contract.

#### Scenario: Sort or filter while searching

- **WHEN** the verified viewer changes the ordering or toggles recent publications
- **THEN** the first page is requested using the selected order and fixed cutoff
- **AND** subsequent pages use that same cutoff and the existing search text is retained

#### Scenario: No recent publications

- **WHEN** the scoped list successfully confirms zero authors with a publication within the last 30 days
- **THEN** the screen reports no recent publications and offers all authors rather than reporting no subscriptions

#### Scenario: Owner changes or is refused

- **WHEN** the session changes or the scoped list receives HTTP 401, 403 or 409
- **THEN** warm private rows and actions are retired
- **AND** a retry of the same view loads the first page under a newly committed owner activation
