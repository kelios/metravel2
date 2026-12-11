## ADDED Requirements

### Requirement: Web 404 recovery preserves document history

The three catalogue links on the generic web 404 SHALL open their destinations as browser documents so the 404 retains its separate history entry.

#### Scenario: Recover from an unknown URL with the keyboard

- **WHEN** a visitor opens an unknown URL and activates the Search link on the 404 with Enter
- **THEN** the browser receives the Search document
- **AND** after reloading Search, browser Back restores the 404 content without a hydration error

#### Scenario: The shared error document keeps its public contract

- **WHEN** a visitor directly requests a missing path
- **THEN** the server returns HTTP 404 with noindex
- **AND** the error document exposes one main heading and links to Search, Quests and Books
