## ADDED Requirements

### Requirement: Exact incremental projection of verified page dependencies

The builder SHALL keep complete projection as the compatibility path. In negotiated incremental mode the builder SHALL derive exact current page dependencies using the same selectors that render the pages, reuse only verified matching model/features, and recompute every affected cohort score to match complete projection.

#### Scenario: Current dependencies or relative quality move

- **WHEN** an edit, publication state change, city or travel selection, or shared shingle frequency changes a page model or its quality
- **THEN** the incremental output SHALL be identical to full projection, with no old verdict or omitted page

#### Scenario: Reuse validation

- **WHEN** the current exact dependency and current score match a verified prior immutable page
- **THEN** the builder MAY reuse the unscored model and feature data but SHALL emit the full page record and count its full size under the existing limits

#### Scenario: Unsupported or unverified incremental input

- **WHEN** the prior cache or capability is absent, invalid, tampered or incompatible
- **THEN** the builder SHALL use the existing complete projection or reject the input; no partial or stale publication is allowed
