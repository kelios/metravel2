## ADDED Requirements

### Requirement: Web auth shares the active Google Identity client

Login and registration SHALL reuse the same initialized Google Identity client while the browser SDK and client ID are unchanged.

#### Scenario: Navigating between auth forms

- **WHEN** a visitor switches between login and registration in the same page
- **THEN** the browser does not initialize the unchanged SDK again
- **AND** only the active auth form can receive a credential callback

#### Scenario: The Google widget is unavailable

- **WHEN** the SDK fails to load, initialize or render
- **THEN** the page shows an email-and-password alternative
- **AND** the existing form and return address remain usable
