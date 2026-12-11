## Purpose

The shared mobile More sheet organizes routes that supplement the dock and gives phone users a consistent navigation entry from the header and dock.

## ADDED Requirements

### Requirement: Visible and accessible navigation groups

The shared mobile More sheet SHALL label personal actions, catalogs, and project information with localized headings. Account actions SHALL appear in the first group when available to the signed-in user. Published books SHALL be first in the catalog group on platforms that already support that route.

#### Scenario: Guest finds published books

- **WHEN** a guest opens More from the mobile header or dock on supported mobile web
- **THEN** the Catalogs group begins with the books link and the Project group includes contact and legal links

#### Scenario: Signed-in user finds personal actions

- **WHEN** a signed-in user opens More
- **THEN** their existing account actions appear in the Personal group before the catalogs, subject to the existing platform and role checks

#### Scenario: Close and reopen the same sheet

- **WHEN** a user dismisses More and opens it from the other mobile entry point
- **THEN** the same grouped navigation is available and the existing dismissal and focus behavior applies
