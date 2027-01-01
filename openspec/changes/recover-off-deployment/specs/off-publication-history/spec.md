## ADDED Requirements

### Requirement: Authenticate an interrupted OFF deployment
The verifier SHALL admit only the pinned unpublished parent with its complete independently reviewed physical evidence, two fresh negative registry observations and the reviewed release-only scope.

#### Scenario: Release verification after interruption
- **WHEN** the successor and its prior have the pinned Git parent and the site remains on the accepted anchor
- **THEN** native checks use the Git parent and asset comparisons use the accepted publication

#### Scenario: Unexpected state
- **WHEN** any receipt or directory appears for the interrupted attempt or its prior, another parent appears, or product files change
- **THEN** release admission fails

#### Scenario: Subsequent ordinary publication
- **WHEN** an independently accepted recovery is added to publication history
- **THEN** the interrupted attempt remains a verified Git ancestor only and is never counted as a publication
