## Purpose

Гость может собрать маршруты в браузере и перенести выбор в свой аккаунт после входа.

## ADDED Requirements

### Requirement: Guest route list
Web guests SHALL be able to add and remove routes without registration, with device-only feedback.

#### Scenario: Reload
- **WHEN** a guest saves two routes, removes one and reloads
- **THEN** only the remaining route is marked and searchable in the saved list

#### Scenario: Storage failure
- **WHEN** the browser rejects a save
- **THEN** the guest sees an error and no success confirmation

#### Scenario: Immediate navigation
- **WHEN** a guest leaves the page while an undo toast is visible or a save is pending
- **THEN** the undo toast cannot cover the destination or replace a new notification after the guest returns

### Requirement: Session-bound transfer
A successful sign-in SHALL transfer the guest routes to the verified account without duplicates and preserve the return path.

#### Scenario: Account transfer
- **WHEN** a guest signs in or registers with a route already saved in that account
- **THEN** the route remains listed exactly once and the user returns to the original page

#### Scenario: Cross-tab sign-in
- **WHEN** another tab signs in while this tab has just edited its guest list
- **THEN** background session verification in this tab cannot initiate a transfer or retire the selection

#### Scenario: Explicit entry after reload
- **WHEN** a guest reloads a saved list and signs in from the header or confirms registration
- **THEN** the browser offers to transfer that list once on confirmation, while background restoration alone cannot import it

#### Scenario: Replaced notification
- **WHEN** another notification replaces a confirmation or retry action
- **THEN** the same single-use action remains available on the favorites screen for the current session

#### Scenario: Partial transfer
- **WHEN** a user explicitly retries after a partial failure
- **THEN** only unconfirmed routes are retried and an obsolete action cannot start another transfer

#### Scenario: No Web Locks
- **WHEN** the browser does not support Web Locks
- **THEN** the list remains available to the guest without a transfer

#### Scenario: Owner changes during a transfer
- **WHEN** the account changes before confirmation
- **THEN** the old transfer cannot write the new account or reappear for another guest

#### Scenario: Unconfirmed write
- **WHEN** a transfer fails after a request
- **THEN** the current session can explicitly retry and no automatic replay is performed
