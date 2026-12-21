## ADDED Requirements

### Requirement: Reusable game mechanics
Advent and the games catalog SHALL support truefalse, oddone, order, memory, estimate, reveal, thisorthat, bracket, story, match, pick and scratch with caller-specific theme, interface language and results.

#### Scenario: An available task is replayed
- **WHEN** a player requests an available mechanic in the games catalog
- **THEN** its existing task is playable without awarding campaign credit or changing saved Advent answers

#### Scenario: Unavailable input
- **WHEN** a mechanic is unknown, exclusive to Advent or still locked by date
- **THEN** the catalog skips it and remains usable

#### Scenario: Completing a door
- **WHEN** a player completes a game in Advent
- **THEN** guest messages, awards, sharing and saved endings retain their existing behavior
