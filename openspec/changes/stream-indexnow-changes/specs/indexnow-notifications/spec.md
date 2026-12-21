## Purpose

Notify search engines of changes on metravel.by without repeatedly submitting the entire site.

## ADDED Requirements

### Requirement: Incremental notifications
The scheduler SHALL compare a valid sitemap to its saved snapshot every ten minutes and send one URL per request to the shared IndexNow service.

#### Scenario: Initialize and repeat
- **WHEN** a baseline is created or the snapshot is unchanged
- **THEN** no URL is sent

#### Scenario: Changes
- **WHEN** a URL appears, disappears or changes its last modification value
- **THEN** only changed URLs are eligible for paced delivery

#### Scenario: Interruption
- **WHEN** a request fails or the run reaches its limit
- **THEN** pending changes remain eligible and accepted changes are skipped on the next run

#### Scenario: Bad input
- **WHEN** the sitemap is empty, broken or contains a foreign host
- **THEN** the scheduler fails without sending or advancing state

### Requirement: Manual backup
The operator SHALL be able to preview recent URLs without sending and explicitly submit selected URLs individually.

#### Scenario: Daily preview
- **WHEN** the daily npm shortcut runs
- **THEN** no notification is made

#### Scenario: Explicit list
- **WHEN** the operator supplies a file containing two different changed URLs and a duplicate
- **THEN** the service receives two separate requests, one per distinct URL
