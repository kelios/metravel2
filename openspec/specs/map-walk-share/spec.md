# map-walk-share Specification

## Purpose

Let a guest share a confirmed walk and open its route sketch without overwriting a personal draft or sending the link contents to a server.

## Requirements

### Requirement: Sharing a confirmed walk
The web map SHALL offer a copy action only for a current, successful, two-point walk and an available isolated receiver. It SHALL use only the URL fragment for the snapshot.

#### Scenario: Missing receiver or stale route
- **WHEN** the server returns the reserved 410 or the route has pending edits or a degraded result
- **THEN** no copy action is available

#### Scenario: Ready walk
- **WHEN** the user chooses to copy after seeing the coordinate disclosure
- **THEN** the clipboard receives a bounded link without addresses, identity or query parameters

### Requirement: Isolated guest preview
The receiver SHALL remove the fragment, validate it as untrusted data and keep the preview local.

#### Scenario: Confirmation
- **WHEN** a guest confirms the preview
- **THEN** the page shows the original walking mode, ordered endpoints and the supplied route shape without network, analytics or persistent writes

#### Scenario: Broken link
- **WHEN** the guest opens an invalid or truncated snapshot
- **THEN** no route is rendered and no routing request is made
