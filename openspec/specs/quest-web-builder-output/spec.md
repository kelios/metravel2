# quest-web-builder-output Specification

## Purpose
Define the private transport of public quest pages between the pinned builder and the publication worker.
## Requirements
### Requirement: Compatible output negotiation

The builder SHALL keep the existing compact JSON bytes and 32 MiB budget by default and emit a bounded stream on request.

#### Scenario: An existing worker requests a build

- **WHEN** QUEST_WEB_OUTPUT is absent
- **THEN** the worker receives the schema 2 document with its trailing LF

#### Scenario: Streaming publication

- **WHEN** QUEST_WEB_OUTPUT is ndjson-v1
- **THEN** the first line is `{"schema_version":2,"format":"ndjson-v1"}`, followed by each original page in order and one final object with only the discovery field
- **AND** each line ends with LF and preserves the exact compact UTF-8 bytes of its public payload

#### Scenario: An unknown output is requested

- **WHEN** QUEST_WEB_OUTPUT is set to any other value, including an empty one
- **THEN** the builder fails without writing output

### Requirement: Independent output budgets

The stream SHALL charge the entire line including LF to its unit, with 16 MiB per locale, 8 MiB for discovery and at most 4096 pages.

#### Scenario: A large mixed corpus

- **WHEN** every unit fits but their sum exceeds the legacy cap
- **THEN** all pages and discovery are emitted

#### Scenario: One unit overflows

- **WHEN** any locale, discovery or the page count exceeds its bound
- **THEN** the builder fails before writing the offending record and names the failed unit without including private content

