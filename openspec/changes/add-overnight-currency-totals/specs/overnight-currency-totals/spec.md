## ADDED Requirements

### Requirement: Explicit costs by currency
The planner and printed trip MUST group known prices by explicit currency using integer hundredths and flag missing information without inference.

#### Scenario: Mixed costs
- **WHEN** overnight prices are 80 PLN, 120 PLN, 50 EUR, zero without a code, and one unknown
- **THEN** show 200 PLN and 50 EUR, mark the total incomplete and count one missing currency and one missing price

### Requirement: Owner bound route replacement
The client MUST use currency version 1 only when advertised, include explicit codes or null for all overnight points in that format and reject stale owner or incompatible acknowledgements.

#### Scenario: Legacy or disabled server
- **WHEN** the server advertises no codes
- **THEN** keep the original points payload for legacy routes and block replacement if a currency was saved even when that point was removed

#### Scenario: Refusal
- **WHEN** a scoped save receives an incompatible receipt or conflict
- **THEN** keep the draft and never downgrade or replay the request
