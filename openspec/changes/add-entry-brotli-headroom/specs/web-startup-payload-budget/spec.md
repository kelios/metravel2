## ADDED Requirements

### Requirement: Explicit owner-approved headroom above an exact chunk pin

A named chunk row in exact mode MAY configure `brotliHeadroomBytes`, a positive integer of at most 1024. The guard SHALL compare the full delivered Brotli bytes of that chunk against the pin plus the headroom. The pin SHALL keep equalling the measured bytes of the calibration reference; the headroom SHALL NOT be folded into `maxBrotliBytes` and SHALL NOT apply to rows in rounded KiB mode or to exact route pins. The committed entry headroom SHALL be 512 bytes, fixed by the release contract test, no other committed chunk row SHALL carry a headroom, and the entry pin plus its headroom SHALL stay below the recorded 233211 B baseline. The guard output SHALL print the pin and the headroom separately.

#### Scenario: Growth within the headroom passes

- **WHEN** the entry measures more than its exact pin and no more than the pin plus the configured headroom
- **THEN** the exact byte check passes and the report keeps the measured bytes

#### Scenario: One byte beyond the headroom fails

- **WHEN** the entry measures one byte more than the pin plus the configured headroom
- **THEN** the budget check fails and reports the actual bytes and the effective limit

#### Scenario: Headroom cannot be granted silently

- **WHEN** the headroom is malformed, exceeds 1024 bytes, is configured on a row without an exact pin, the committed entry headroom differs from the contract value, or another committed chunk row carries a headroom
- **THEN** validation fails instead of applying the allowance

#### Scenario: Pin keeps its provenance

- **WHEN** the committed budget is validated or regenerated
- **THEN** the entry pin still equals the calibration reference bytes and the headroom survives regeneration unchanged

## MODIFIED Requirements

### Requirement: Exact Brotli ratchets have no spare bytes

An explicitly configured integer Brotli byte ceiling SHALL include generated loader metadata and SHALL be checked without percentage tolerance or KiB rounding. The entry and home ceilings MUST equal their final measured bytes. The only spare above an exact chunk pin SHALL be the explicit headroom of the requirement "Explicit owner-approved headroom above an exact chunk pin"; without that field a pin has no spare bytes. Each named chunk row SHALL select exactly one Brotli enforcement mode when a Brotli ceiling is configured: `maxBrotliBytes` selects full delivered exact bytes, while `maxBrotliKB` selects the existing normalized KiB/tolerance policy. Presence of both fields SHALL be invalid, including null values; there SHALL be no silent priority. Raw/gzip policy and eager route coarse/exact policies SHALL remain unchanged. Updating a named row SHALL preserve its chosen exact mode, its exact pin and its configured headroom without recreating the legacy field; legacy-only rows SHALL retain their existing updater behavior. Reports SHALL retain full and normalized measurements as separate diagnostics.

#### Scenario: Exact equality
- **WHEN** delivered Brotli bytes equal the configured exact ceiling
- **THEN** the exact byte check passes

#### Scenario: One byte growth
- **WHEN** delivered Brotli bytes exceed the configured exact ceiling by one byte, no headroom is configured for the row, and legacy size tolerance would permit the payload
- **THEN** the budget check fails and reports exact actual and ceiling bytes

#### Scenario: Invalid or unavailable exact measurement
- **WHEN** an exact byte ceiling is malformed or its configured chunk or HTML route is absent
- **THEN** budget validation fails instead of silently dropping the ceiling

#### Scenario: Legacy compatibility
- **WHEN** a chunk or route has no exact byte ceiling
- **THEN** its existing KiB and tolerance policy is preserved

#### Scenario: Mixed named modes fail closed
- **WHEN** a named chunk row contains both Brotli fields, even if either field is null
- **THEN** validation fails instead of silently discarding either configured policy

#### Scenario: Exact mode and normalized diagnostic disagree
- **WHEN** an exact-mode named chunk fits its full delivered ceiling while its normalized recompression is larger
- **THEN** its Brotli check passes using full delivered bytes
- **AND** the report keeps the normalized measurement visible without enforcing an unconfigured legacy ceiling

#### Scenario: Updater preserves mode
- **WHEN** the budget updater processes an exact-mode named chunk
- **THEN** it keeps the exact pin without adding `maxBrotliKB`
- **AND** raw/gzip updating and legacy-only named rows keep their existing behavior

#### Scenario: Eager route budgets retain their basis
- **WHEN** an eager HTML route has coarse and exact Brotli ceilings
- **THEN** both continue to check the full HTML script set under their existing policies
- **AND** named-chunk field exclusivity does not remove either route ceiling
