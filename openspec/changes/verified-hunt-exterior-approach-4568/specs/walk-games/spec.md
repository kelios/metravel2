## ADDED Requirements

### Requirement: Live verified exterior approach for a hunt detail
The hunt SHALL allow a visitor to explicitly request a current independently verified exterior approach to the active observation within a bounded live request, without exposing the answer or requesting the visitor's location.

#### Scenario: Open hunt without approaching
- **WHEN** a visitor opens and plays an existing hunt normally
- **THEN** no approach request is sent until the visitor chooses it, and answer/quiet-mode behavior is unchanged

#### Scenario: Current verified exterior point
- **WHEN** the live no-store proof matches the currently visible published detail and has a verified exterior coordinate
- **THEN** the visitor sees that point with a safety disclaimer and an explicit map action, and only the same rechecked point can be opened as a destination with no location origin

#### Scenario: Withdrawn or changed point
- **WHEN** a point is withdrawn or changed on map recheck, or current proof becomes unavailable
- **THEN** the old point cannot be opened automatically and any newly verified point requires a separate explicit choice

#### Scenario: Unknown approach
- **WHEN** verified approach is unknown but a related canonical public route/article is known
- **THEN** only that labeled unverified related link is available, not invented coordinates or an answer target

#### Scenario: Stale or invalid response
- **WHEN** the server projection has the wrong edition, locale, detail identity, malformed structure, stale cache policy or the current view goes offline
- **THEN** the destination is unavailable; the hunt answer path remains independent and playable

#### Scenario: Explicitly withdrawn related binding
- **WHEN** a current response withdraws its related route and the visitor retries, loses focus, goes offline or advances to another detail of the same activity/edition/locale
- **THEN** the old binding is not restored from the cached activity
