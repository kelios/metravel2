# regional-catalog-result-feedback Specification

## Purpose
TBD - created by archiving change clarify-regional-catalog-results. Update Purpose after archive.
## Requirements
### Requirement: Seasonal alternatives report their own totals

When a requested month is relaxed, the catalog SHALL present the number of strict matches and alternatives separately. An explicit month removal SHALL leave other requested filters and search intact.

#### Scenario: The month excludes all strict matches

- **WHEN** a query and a selected month yield zero strict matches and the API returns options without that month
- **THEN** the catalog identifies zero exact matches, shows the alternatives count and keeps the selected month until its removal action is used

#### Scenario: The query remains constrained by other choices

- **WHEN** the visitor activates the month removal action
- **THEN** the catalog clears just the month and requests results for the remaining settings

### Requirement: Empty search advice is readable as text

An empty result SHALL present informational suggestions without adding keyboard stops and offer a working reset control.

#### Scenario: No exact or alternative routes are found

- **WHEN** a visitor reaches an empty search result with advice
- **THEN** the advice appears as text and the separately focusable reset restores the default catalog

### Requirement: Belarus monthly recommendations use a regional scope

The Belarus hub SHALL request its monthly collection using the Belarus country before the showcase selects rows. The global catalog SHALL continue to offer its own list to guests.

#### Scenario: The scoped query returns no Belarus recommendations

- **WHEN** a visitor opens the monthly collection in the Belarus hub and its scoped response is empty
- **THEN** the panel shows its empty state, and a guest can still open the independently scoped global collection in the general catalog
