## ADDED Requirements

### Requirement: Monthly CTR comparison
The monthly report SHALL select confirmed author 1 travel pages at positions 4 through 10 with at least 150 impressions and a click rate below the impression-weighted rate of other pages at the same rounded position. Open measurement windows SHALL be excluded. Offline results SHALL be labelled provisional.

#### Scenario: An answered page still warrants review
- **WHEN** an eligible page answers its main query and falls below its peers
- **THEN** the monthly report includes the page, its reference rate and the comparison volume

#### Scenario: No baseline
- **WHEN** no other page has impressions at this rounded position
- **THEN** there is no candidate at that position

#### Scenario: Incomplete period
- **WHEN** the live source lacks 28 consecutive final dates
- **THEN** the monthly report fails explicitly

#### Scenario: Existing invocation
- **WHEN** the monthly flag is absent
- **THEN** selection and output retain the previous defaults
