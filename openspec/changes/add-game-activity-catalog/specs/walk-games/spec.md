## MODIFIED Requirements

### Requirement: Thematic travel quizzes

The catalog SHALL offer quizzes about Belarus, Poland and the world, one question at a time, with feedback and a final result. Each quiz SHALL open at its own address `/games/<slug>` in the same tab, and the earlier address `/games?quiz=<topic>` SHALL keep leading to the same quiz.

#### Scenario: A visitor selects a quiz topic

- **WHEN** a visitor activates a topic card on `/games`
- **THEN** the chosen quiz opens in the same tab at its own address `/games/<slug>` and the browser's back action returns to the catalog
- **AND** opening that address directly starts the same quiz

#### Scenario: An old quiz link is opened

- **WHEN** a visitor opens a saved link `/games?quiz=<topic>` of a published quiz
- **THEN** the same quiz opens at its own address

#### Scenario: Players answer a road-trip question

- **WHEN** players choose an answer
- **THEN** the result is recorded once and the explanation is shown before the next question

### Requirement: Unfinished rounds stay on the device

An unfinished quiz or walk round SHALL survive a page refresh, closing the tab and a later visit on the same device, and SHALL be offered for continuation from the catalog; a round of an edition that has since been replaced SHALL NOT be restored. Route-task marks SHALL be kept on the device across visits. The state SHALL be kept separately for a guest and for each signed-in account on the device. Until progress synchronisation has its own contract, none of this state SHALL be sent to the server.

#### Scenario: A player refreshes the page in the middle of a quiz

- **WHEN** a guest answers a question, moves to the next one and reloads the page
- **THEN** the same question, the recorded answers and the score are restored without a login

#### Scenario: A player closes the tab in the middle of a quiz

- **WHEN** a guest closes the tab with an unfinished quiz and opens the quiz again later on the same device
- **THEN** the quiz offers to continue from the same question with the recorded answers and score

#### Scenario: Players leave a walk round for the deck description

- **WHEN** players leave an unfinished walk round or an accidentally opened finale and return to the deck
- **THEN** the catalog offers to continue that round and the completed count is unchanged

#### Scenario: A new edition is published

- **WHEN** the catalog activates a new edition of a deck or quiz with a stored unfinished round
- **THEN** the round starts fresh from the new edition
