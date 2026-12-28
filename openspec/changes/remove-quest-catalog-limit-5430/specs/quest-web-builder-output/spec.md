## MODIFIED Requirements

### Requirement: Independent output budgets

The stream SHALL charge the entire line including LF to its unit, with 128 MiB per locale, 32 MiB for discovery and at most 65536 pages. The budgets stop a broken projection and SHALL NOT act as a limit on the number of quests.

#### Scenario: A large mixed corpus

- **WHEN** every unit fits but their sum exceeds the legacy cap
- **THEN** all pages and discovery are emitted

#### Scenario: One unit overflows

- **WHEN** any locale, discovery or the page count exceeds its bound
- **THEN** the builder fails before writing the offending record and names the failed unit without including private content

## ADDED Requirements

### Requirement: Catalog of any size

The builder and the page loader SHALL NOT limit the number of quests, cities or countries. The builder's memory SHALL NOT grow with the texts of the catalog: a finished page waits for the verdict of its cohort on disk, or in memory only where no temporary directory is writable. The same input SHALL give the same output bytes in both cases.

#### Scenario: More than 500 quests are published

- **WHEN** the snapshot has more than 500 quests, cities or countries
- **THEN** every quest, city and country page is emitted and `/quests` renders the whole catalog

#### Scenario: A country has more quests than one section holds

- **WHEN** a landing list has more than 200 entries
- **THEN** it continues in the next section without a repeated heading, and the page has no more than 256 sections

#### Scenario: A broken row in a large catalog

- **WHEN** any row, city or country of the catalog is invalid
- **THEN** the build or the page fails closed as before, whatever the size of the catalog

#### Scenario: One page is larger than the bound

- **WHEN** a public page is larger than 2 MiB
- **THEN** the build fails and names the unit `page`, which the worker of #5294 records in its capacity file
