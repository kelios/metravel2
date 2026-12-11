## ADDED Requirements

### Requirement: The Belarus catalog fits the upper controls in short web viewports

The Belarus web catalog SHALL keep its navigation and catalog-control area within 20% of the viewport height at 1440×768 and 390×664 at normal scale.

#### Scenario: Opening a short desktop window

- **WHEN** a visitor opens the Belarus catalog in a 1440×768 web viewport
- **THEN** the top band ends at or before 153px
- **AND** search, results count, sorting and density remain available

#### Scenario: Opening a short mobile viewport

- **WHEN** a visitor opens the Belarus catalog in a 390×664 web viewport
- **THEN** the top band ends at or before 132px
- **AND** search, filters, density and the result count remain available, with sorting available from filters

#### Scenario: First and subsequent frames

- **WHEN** the compact catalog starts or the user resizes a web window
- **THEN** the catalog uses the matching top-band reservation and retains the editorial content and links
- **AND** controls stay readable and operable at increased scale
