## Purpose

Define what authors see and when the first server draft may be created in the travel wizard.

## ADDED Requirements

### Requirement: Author entry points
Both creation addresses SHALL return a successful HTTP document and open the same wizard.

#### Scenario: Direct visit
- **WHEN** an authenticated author requests /travel/create or /travel/new
- **THEN** the document returns HTTP 200 and opens the first step for a fresh session

### Requirement: Initial validation visibility
A fresh first step SHALL expose only errors for fields the author changed until a save or submission attempt.

#### Scenario: Untouched fields
- **WHEN** the author opens the blank form
- **THEN** no error badge, summary, field error or accessibility error announcement appears

#### Scenario: Author edits one field
- **WHEN** the author makes an invalid change to one field and then corrects it
- **THEN** only that field contributes errors to the count and summary, and they disappear after correction

#### Scenario: Explicit validation
- **WHEN** the author attempts to save the blank form
- **THEN** required field errors appear and navigation between steps remains available

### Requirement: First server draft
A new server draft MUST require author content or a selected media file.

#### Scenario: Repeated empty visits
- **WHEN** an author opens the editor, waits for autosave, attempts an empty save or leaves without content
- **THEN** no server draft is created, no success is reported and previous drafts remain intact

#### Scenario: Partial input
- **WHEN** the author edits just the description, chooses a location or attaches the first photo
- **THEN** the first save can obtain a server identifier before moderation is possible
- **AND** subsequent saves use that identifier
