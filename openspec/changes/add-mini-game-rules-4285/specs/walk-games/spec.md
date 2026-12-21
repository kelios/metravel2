## ADDED Requirements

### Requirement: Article-backed mini-game editions

A mini-game edition SHALL require version 1, a matching supported engine and an article binding for each photo or fact. Missing or invalid content SHALL yield no playable edition.

#### Scenario: Four supported games
- **WHEN** a complete reveal, memory, truefalse or estimate edition identifies its source articles and uses only published MeTravel game photo paths
- **THEN** its validated content retains the engine, answer data and article identifiers

#### Scenario: No usable edition
- **WHEN** content is missing, mismatched, unknown, empty, refers to an unbound article or contains a foreign photo
- **THEN** the entire edition is unavailable without substitute content

#### Scenario: Impossible answers
- **WHEN** a choice index is invalid, an estimate is unreachable on its scale, memory pairs are ambiguous or a truth value is missing
- **THEN** the edition is rejected

### Requirement: Confidence stakes for two teams

Each team SHALL start at zero and commit an integer stake of 1, 2 or 3 before a scored attempt. A correct answer SHALL add the stake and an incorrect one SHALL subtract it without a lower bound of zero.

#### Scenario: Independent signed scores
- **WHEN** the first team answers incorrectly for 3 and the second correctly for 2 on their first attempts
- **THEN** their totals are -3 and 2

#### Scenario: Leaders below zero
- **WHEN** the totals are -3 and -1
- **THEN** the second team leads, with ties sharing the lead and all-zero totals retaining no leaders

#### Scenario: Exactly one settlement
- **WHEN** a team tries to replace a committed stake, submit an invalid stake, score without a stake or repeat an earlier result
- **THEN** the committed stake and totals remain unchanged
