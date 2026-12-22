## ADDED Requirements

### Requirement: Controlled cumulative release growth

The canonical web release SHALL enforce exact TOTAL raw/gzip and ALL raw/gzip/file-count envelopes from a clean, reviewed variant-specific epoch reference. General maintenance and reviewed feature grants MUST have explicitly bounded values; no normal release SHALL reset the reference or replenish exhausted reserve. Existing separate named, initial delivery, route/request, forbidden-payload and deployed storage safety checks SHALL remain unchanged.

#### Scenario: Small authorized maintenance growth
- **WHEN** a canonical release has matching provenance, valid reference, all hard protections pass and cumulative growth is inside every envelope
- **THEN** it passes, irrespective of the historical absolute aggregate limits
- **AND** reports exact deltas, remaining allowance and approaching depletion

#### Scenario: Large, unapproved or shifted growth
- **WHEN** any cumulative metric exceeds its approved envelope, including ALL gzip after moving bytes from TOTAL to deferred
- **THEN** the release fails

#### Scenario: Missing, expired or incomparable reference
- **WHEN** the current canonical build cannot verify variant, committed report, source/context or reference identity
- **THEN** it fails closed; ordinary builds cannot replace the epoch anchor or auto-increase allowances

#### Scenario: Feature grant
- **WHEN** a feature requires additional allowance
- **THEN** the reviewed record MUST identify its concrete owner, source/variant, measured before/after reports, affected route/runtime waterfall and exact incremental limits
- **AND** grant totals stay bounded within the current epoch

#### Scenario: Initial migration of assistant-on legacy aggregate-only failure
- **WHEN** a reviewed, exact historical canonical assistant-on report failed solely superseded aggregate rows, matched the enrolled off source/config/toolchain and passed all other hard rows
- **THEN** the one-time receipt MAY enroll its truthful historical measurements without reclassifying the old FAIL
- **AND** ordinary production and all new-policy release runs MUST still pass their respective verified current hard and growth checks.
