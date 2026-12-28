## ADDED Requirements

### Requirement: Play state is isolated per player and run

The player SHALL retain unfinished input across step and language changes within a run. Replacing the player, quest or run SHALL invalidate pending answer and skip operations.

#### Scenario: An answer arrives after reset
- **WHEN** a player resets the game while verification is pending
- **THEN** the old result cannot credit the new run, restore its input or postpone a step

#### Scenario: A player revisits a point
- **WHEN** a player postpones a step, switches language and returns
- **THEN** the draft remains visible and the step still counts toward completion

#### Scenario: Parallel confirmations
- **WHEN** two confirmations arrive for the same step
- **THEN** the server answer is counted once for that run

### Requirement: Attempt limits stay with their player

The app SHALL retain short pauses between wrong guesses across step changes and reopening a quest in the same session, with bounded in-memory history.

#### Scenario: Multiple incorrect guesses
- **WHEN** a player repeatedly answers a restricted question incorrectly
- **THEN** the pauses are 3, 5, 8, 12 and finally 15 seconds, capped at 15

#### Scenario: Different quest or player
- **WHEN** a second player or a different quest has a step of the same name
- **THEN** the previous pause does not apply

### Requirement: Manual next-day return

The native home page SHALL offer a manual return to the last verified unfinished guest or account quest older than 12 hours and up to seven days old.

#### Scenario: Next day
- **WHEN** home opens 13 or 48 hours after play
- **THEN** a single localized button shows below the quest title and only a tap resumes progress

#### Scenario: Other arrival
- **WHEN** a player opens a valid notification or deep link, or resumes within 12 hours
- **THEN** the existing startup destination takes priority

#### Scenario: No valid offer
- **WHEN** the quest is complete, reset, migrated, changed, older than seven days or cannot be verified offline
- **THEN** the offer is absent and the saved progress is untouched

#### Scenario: Slow connection
- **WHEN** an account or destination changes during tap verification
- **THEN** the late result cannot navigate or reveal the previous player's quest
