## ADDED Requirements
### Requirement: Short canonical place link
Map links to catalog markers SHALL support a short numeric reference.
#### Scenario: Shared link
- **WHEN** a shared link has a place ID but not legacy coordinate parameters
- **THEN** the map focuses the resolved public catalog marker
#### Scenario: Legacy or material-specific link
- **WHEN** the link includes a complete legacy anchor
- **THEN** the map uses that anchor without resolving the numeric ID via the new API

#### Scenario: Signed-in share eligibility and identity change
- **WHEN** a signed-in reader tries compact navigation and the marker is not confirmed guest-public for the current viewer
- **THEN** the catalog preserves ordinary navigation, never emitting a short reference to unverified content
- **AND** a compact-marker request/result and its selected popup cannot cross a logout or a session change
#### Scenario: An apparently signed-in device has no valid credentials
- **WHEN** the current app session expects authenticated marker verification
- **THEN** a guest result or any result for a different account SHALL NOT display a marker
- **AND** ordinary full navigation is possible only when the authenticated response confirms current viewer access
