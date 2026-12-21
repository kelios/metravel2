## ADDED Requirements

### Requirement: Permanent mini-game rounds

The catalog SHALL expose supported published mini-games by slug and SHALL NOT invent missing editions.

#### Scenario: Complete and replay
- **WHEN** a guest plays a valid reveal, memory, truefalse or estimate edition through its final step
- **THEN** a result, replay and route back to games are available, and replay starts with fresh scores

#### Scenario: Invalid content
- **WHEN** the engine is unsupported or the published detail is invalid
- **THEN** no substitute round starts

### Requirement: Optional competition

A round SHALL default to playing together without a timer. Adults SHALL be able to play as two teams with confidence stakes.

#### Scenario: Stake settlement
- **WHEN** the teams answer correctly for two and incorrectly for three respectively
- **THEN** the table shows 2 and -3, and a repeated action cannot change the settled score

#### Scenario: Optional timer
- **WHEN** a player enables the five-minute timer
- **THEN** the round shows remaining time and expiry does not prevent completion

### Requirement: First published editions

The four editions SHALL use the owner's travel articles and photographs and retain the same answers, article identities and media in all five locales.

#### Scenario: Open a translated edition
- **WHEN** a reader requests the edition in RU, BE, UK, PL or EN
- **THEN** the detail includes localized copy, the same engine, travel bindings and playable data
