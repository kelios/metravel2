## ADDED Requirements

### Requirement: Automatic point saves recover from stale categories
Automatic saves from the map popup and article point list SHALL send the supplied category IDs on the first attempt. One retry omitting that field SHALL follow only an HTTP 400 response with a sole `categoryIds` field error carrying a nonempty array of validation messages, after sending a nonempty ID list. Manual saves SHALL surface validation errors without an automatic retry.

#### Scenario: The map sends category IDs from the radius or cluster endpoint
- **WHEN** a map marker with a camel-case `categoryIds` array is saved
- **THEN** the first create request carries those category IDs
- **AND** legacy numeric category fields remain supported without serializing category names as IDs

#### Scenario: An automatic save encounters a deleted category
- **WHEN** an automatic save is rejected with HTTP 400 and a sole `categoryIds` field error carrying validation messages
- **THEN** the app repeats the create request once without `categoryIds`
- **AND** a successful retry produces the ordinary saved-point cache state and feedback

#### Scenario: A different or subsequent error occurs
- **WHEN** the server rejects another field, returns category input errors by list index, or the retry itself fails
- **THEN** the app follows the existing failure path and sends no further create request

#### Scenario: A user submits the manual point form
- **WHEN** the server rejects selected category IDs during a manual save
- **THEN** the form displays the error from its existing validation path

#### Scenario: The active account changes during autosave
- **WHEN** the active account or credential session changes before the retry is sent
- **THEN** the app follows the existing failure path without sending a retry under a different account
