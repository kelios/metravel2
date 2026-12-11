## ADDED Requirements

### Requirement: Deferred web chrome respects current-screen focus recovery

The deferred web runtime SHALL preserve focus recovery after the user has interacted with the current path.

#### Scenario: An invitation link disappears before details arrive

- **WHEN** a keyboard user opens the details on the same path and the deferred runtime mounts after the link disappears
- **THEN** the detail heading receives focus as soon as the detail screen can restore it

#### Scenario: The user navigates to another path

- **WHEN** the current pathname changes
- **THEN** the existing route focus behavior remains active
