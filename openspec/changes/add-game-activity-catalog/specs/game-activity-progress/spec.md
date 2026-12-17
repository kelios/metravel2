## Purpose

Defines how progress in game activities is kept on the device for guests and for accounts, how it reacts to new editions, and the limits on rewards and personal data that keep the section a free family activity rather than a scoreboard.

## ADDED Requirements

### Requirement: Progress survives closing the tab

Progress SHALL be kept on the device per activity, keyed by the activity `slug`, and SHALL record the edition, the status (`started` or `completed`), the best score where the activity has one, the time of the first completion and the state of an unfinished round. It SHALL survive a page refresh, closing the tab and restarting the app, on web, Android and iOS. Marks and rounds stored by the first release SHALL be carried over where the browser still holds them.

#### Scenario: A player closes the tab in the middle of a quiz

- **WHEN** a guest answers four questions, closes the browser tab and opens the quiz again later
- **THEN** the quiz offers to continue from the fifth question with the earlier answers and score

#### Scenario: Route-task marks from the first release

- **WHEN** a reader who marked route tasks before the update opens the article after the update
- **THEN** the earlier marks are shown

#### Scenario: Storage is unavailable

- **WHEN** the device refuses storage
- **THEN** the round remains playable until the screen is left and no error blocks the game

### Requirement: Guest and account progress are separate

Progress SHALL be stored per owner: a guest record and one record per signed-in account on the device. After a guest signs in, the guest progress SHALL be merged into the account progress as a union in which the earliest first completion and the best score win, and repeating the merge SHALL NOT change the result. A second account on the same device SHALL NOT see the first account's progress.

#### Scenario: A guest signs in

- **WHEN** a guest who completed a quiz with 8 of 10 signs in to an account that completed it with 6 of 10 a day earlier
- **THEN** the account shows the quiz as completed with best score 8 and the earlier completion date

#### Scenario: Another account on the same device

- **WHEN** a second person signs in on the same device
- **THEN** activities completed by the first account are not shown as completed

### Requirement: A new edition restarts an unfinished round

When the edition of an activity changes, an unfinished round of the previous edition SHALL be discarded and the fact and date of an earlier completion SHALL be kept.

#### Scenario: A deck is revised during a round

- **WHEN** a new edition of a deck is published while a player has an unfinished round
- **THEN** the next visit starts a fresh round and a completion recorded earlier still counts as completed

### Requirement: No experience points and no data about children

Completing an activity SHALL NOT award experience points. Rewards for games SHALL be limited to collectible badges and stamps defined by their own contract, counted for the first completion only. Progress SHALL NOT contain a child's name, age, photo or drawing, and a player label, if one is ever offered, SHALL be stored on the device only and SHALL NOT be sent to the server. The section SHALL NOT show ratings or comparisons between players.

#### Scenario: A quiz is replayed

- **WHEN** a signed-in user completes the same quiz a second time
- **THEN** no experience points are added and the completion date does not change

#### Scenario: A family uses one phone

- **WHEN** several family members play on one phone
- **THEN** no name or age of a participant is requested or transmitted
