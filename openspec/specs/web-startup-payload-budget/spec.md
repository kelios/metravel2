## Purpose

Keep initial web JavaScript delivery measurable and prevent any byte growth after startup payload reductions, while preserving page rendering and language behavior.
## Requirements
### Requirement: Reference measurement uses the production build context

Release byte ceilings MUST come from the same fixed isolated production checkout, shared dependencies, effective compiler inputs and build pipeline used for publication. Diagnostic exports in another checkout SHALL NOT establish release ceilings. Public client evidence and private provenance MUST survive cleanup after a failed build, and after a successful measurement when retention is explicitly requested. Incomplete or mismatched provenance SHALL be ineligible for pinning. A retained-canonical reference MUST truthfully identify its source, browser-input fingerprint, manifest/report SHA-256 hashes, retained raw artifacts and measured exact pins; historical references MUST retain their distinct historical identity. Calibration and independent review MUST verify the actual retained artifacts, complete matching report and eligible canonical context. Ordinary builds SHALL validate the committed reference descriptor and matching pins without requiring private baseline artifacts on every workstation; this structural validation SHALL NOT be represented as rehashing baseline artifacts on each build. Current-run evidence MUST still receive its normal archive validation.

#### Scenario: Build-only reference
- **WHEN** the existing build-only command is given the production SSR inputs for a reviewed revision
- **THEN** it uses the same fixed absolute checkout and shared dependency location as publication
- **AND** it applies the same compiler/default flags and never stages or publishes code

#### Scenario: Failed budget keeps evidence
- **WHEN** a build produces client files and a complete measurement but fails a byte ceiling
- **THEN** cleanup still runs and preserves the original failure code
- **AND** a bounded archive retains public client files, their full sizes/hashes, the matching report and private provenance
- **AND** environment files, secrets, server code and symlinks are absent from the archive

#### Scenario: Missing or invalid evidence
- **WHEN** the report, source identity, public files or canonical build context cannot be verified
- **THEN** the retained receipt reports incomplete evidence and cannot establish a byte ceiling

#### Scenario: Retained calibration and portable validation
- **WHEN** a complete eligible retained canonical failed measurement establishes tighter exact byte pins
- **THEN** calibration and independent review verify the actual manifest/report hashes, identity, context and measured pins
- **AND** ordinary builds validate the truthful retained descriptor and matching pins without depending on private baseline files
- **AND** the failed reference remains a measurement rather than a successful publication

#### Scenario: Historical reference compatibility
- **WHEN** a historical canonical reference has its original report and parity-proof descriptor
- **THEN** its existing historical validation remains valid without relabelling it as retained raw evidence

### Requirement: Initial payload is reduced from the recorded baseline

The normal production web build SHALL deliver an entry below 233211 B Brotli and a home document script set below 481252 B Brotli. The evidence MUST identify current startup dependencies and their home/article first-render ownership without treating diagnostic source-map annotations as normal production delivery.

#### Scenario: Normal production candidate
- **WHEN** the candidate is exported with production settings and no client source-map annotations
- **THEN** its full entry and home initial script set are each strictly smaller than their recorded baseline
- **AND** each retained or removed startup dependency has an evidence-backed ownership decision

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

### Requirement: Startup behavior remains compatible

Home and article SHALL retain their public rendering, navigation and locale behavior without console errors. Supported language payloads MUST NOT grow as a consequence of the startup split.

#### Scenario: Representative pages and language boot
- **WHEN** home and an article open on mobile web and desktop web, including a persisted non-Russian language
- **THEN** their first render and interactions remain usable without console errors
- **AND** their existing language and URL selection behavior is preserved

#### Scenario: Slow language payload
- **WHEN** the existing language payload load fails or is slow
- **THEN** the existing recovery behavior and URL validation remain unchanged

### Requirement: Deferred static leaves preserve protected web module IDs

The production numeric granular web serializer SHALL allocate its protected paths before remaining lazy-only static paths. The fixed priority order MUST be initial synchronous ownership and premodules, existing async/worker/weak boundary identities, then effective home/layout delivered modules including foreign shared factories and their synchronous closure. Each tier MUST use deterministic code-unit path ordering and first-wins deduplication. For unchanged protected path/edge/ownership/boundary sets and canonical layout, changes confined to remaining lazy static leaves MUST NOT renumber protected paths. This contract MUST NOT change chunk ownership, delivery requirements, the scoped allocator, metadata codec, filename hashing, factory ABI or exact FULL byte ceilings.

#### Scenario: Lazy-only static insertion
- **WHEN** two static leaves are inserted at different lexical positions in a deferred owner without changing protected sets
- **THEN** every protected numeric ID is identical between exports
- **AND** all module/dependency IDs remain unique, complete and idempotent

#### Scenario: Real initial and home ownership
- **WHEN** protected paths are selected
- **THEN** initial shared synchronous dependencies and premodules are included
- **AND** home uses effective `.web` route and ancestor layout delivery requirements including foreign shared factories
- **AND** deferred async target identities are allocated without making their factories eager

#### Scenario: Earlier allocation or invalid priorities
- **WHEN** selected priorities are malformed, outside the existing complete universe, required home/graph data is missing, or earlier numeric IDs conflict with the declared prefix
- **THEN** export fails before filename generation and publication
- **AND** an identical earlier prefix remains idempotently compatible without resetting any allocator

#### Scenario: Existing serializer defaults
- **WHEN** the hook is absent or context is native, dev, server, SSR, DOM, legacy, lazy or path-ID mode
- **THEN** existing allocation and serialization behavior remains unchanged
- **AND** server-loader identity, client-platform isolation and sealed worker runtime/delivery boundaries remain compatible

#### Scenario: Canonical full-byte acceptance
- **WHEN** the reviewed candidate is published through the canonical pipeline
- **THEN** FULL entry is at most 232602 B Brotli and FULL home is at most 480437 B Brotli with every other existing guard passing
- **AND** real root execution, lazy navigation and persisted non-RU language boot remain functional
- **AND** structural ID stability, normalized bytes or stale retained URLs after ID rewriting never substitute for canonical FULL measurement

### Requirement: Compact loader descriptors preserve caller-local compatibility
The production web encoder SHALL emit a singleton `[mapId]` descriptor referencing the validated mc1 registry. The runtime SHALL also accept legacy `['mc1', mapId]` descriptors without changing caller-local module maps, ordered closures, prefix ownership, hashing, worker inputs, retry, prefetch, concurrent loading or completion. Registry version, descriptor shape and safe in-range integer validation MUST fail closed. Full delivered byte ceilings SHALL continue to include every descriptor, registry and decoder byte.

#### Scenario: New and retained descriptors
- **WHEN** a singleton or valid legacy tagged pair references a registry map
- **THEN** both expand to the same ordered upstream paths and cached loader results

#### Scenario: Distinct caller-local closures
- **WHEN** two callers use the same module ID with different closures
- **THEN** each descriptor retains its own map and ordered files

#### Scenario: Invalid metadata
- **WHEN** an unsupported version, malformed descriptor, invalid index or mismatched prefix is supplied
- **THEN** loading fails rather than accepting or guessing another registry entry

#### Scenario: Worker and delivery compatibility
- **WHEN** original object or scalar worker paths are used, or a normal release is measured
- **THEN** worker values retain identity and actual full delivered bytes are checked against the unchanged ceilings

### Requirement: Byte-pinned eager routes receive only needed factories

The production web chunk plan SHALL preserve the synchronous factory ownership of the route and its eager entry chain for each route with a Brotli ceiling. Shared chunk placement SHALL satisfy existing eager request pins. The home route's baseline scripts SHALL fit its existing Brotli ceiling before refinement. A route held by an active route variant SHALL be planned as an ordinary route: it receives the shared-byte allowance of other routes and is priced against the request pin of its variant, while the guard keeps checking its variant byte ceiling.

#### Scenario: Production graph with competing eager routes
- **WHEN** shared chunks are planned for the production graph with eager byte and request ceilings
- **THEN** merging adds zero raw bytes of foreign factories to the byte-pinned routes that no active route variant holds
- **AND** each route's eager script count stays within its request limit

#### Scenario: Canonical byte measurement
- **WHEN** the production candidate is built with the same inputs and pipeline as publication
- **THEN** the home route's initial script set fits its existing exact Brotli ceiling before refinement
- **AND** the ordinary bundle guard passes with all existing limits

#### Scenario: Route-local factory edit
- **WHEN** only the body of a factory outside a byte-pinned route's eager closure changes
- **THEN** merging does not deliver that factory to the protected route

#### Scenario: Route that delivers its lazy screen
- **WHEN** the build contains the screen of a route variant and the route delivers that screen in its own script set
- **THEN** code the screen shares with other routes may merge with code that route does not reach, within the shared-byte allowance
- **AND** the other byte-pinned routes still receive zero raw bytes of foreign factories

#### Scenario: Build without the screen
- **WHEN** the build does not contain the screen of a declared route variant
- **THEN** the route stays byte-pinned by its base rows and the planned chunks equal the plan made without the variant rule

### Requirement: Native release metadata is independent of web startup

The delivered web entry SHALL exclude the mobile app manifest's version, native build identifiers and owner metadata. A release metadata change for a mobile app SHALL preserve the delivered web entry bytes and the home startup script sizes. Web About, Contact and Settings SHALL continue to show the independent web release version. Native version and push configuration reads SHALL keep using the native app manifest.

#### Scenario: Paired canonical web builds
- **WHEN** two canonical production SSR builds at the same physical dependency path differ only in the mobile app version
- **THEN** their delivered entry JavaScript is byte-identical
- **AND** the full Brotli entry and home startup scripts have equal sizes
- **AND** the exact caps match the measured smaller sizes

#### Scenario: Native manifest metadata reappears
- **WHEN** the emitted web JavaScript embeds native version, build or owner metadata in the app manifest
- **THEN** the release guard fails and identifies the offending file and fields

#### Scenario: Version rows keep their release label
- **WHEN** a visitor opens About or Contact, or a signed-in web user opens Settings
- **THEN** the existing version row shows the independent web release label without a hydration error

#### Scenario: Native metadata remains available
- **WHEN** a native app displays its version, records telemetry metadata or requests a push token
- **THEN** the native version, build number and push project ID resolve through their existing sources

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

### Requirement: Both assistant configurations fit the release budget

The web release check SHALL build the same revision with the assistant disabled and enabled using the canonical production SSR build-only command. Each build MUST finish successfully and provide a complete passing budget report for that revision. The enabled route MUST render the assistant and deliver its screen chunk in the initial HTML script set. The disabled build MUST omit the screen chunk and assistant markup.

#### Scenario: Either configuration exceeds a budget
- **WHEN** either build exceeds a committed file, request, or byte budget
- **THEN** the paired release check fails

#### Scenario: A flag is ignored or hydration delivery is lost
- **WHEN** the two artifacts have the same assistant configuration or the rendered assistant lacks its initial screen script
- **THEN** the paired release check fails even when both individual budget measurements pass

#### Scenario: File count of the build with the screen
- **WHEN** the build renders the assistant screen and emits its screen chunk
- **THEN** its file count is checked against the release file ceiling plus the allowance declared by the route variant
- **AND** the build without the screen is checked against the release file ceiling alone

#### Scenario: Complete comparable measurements
- **WHEN** both configurations fit the budget and their exported routes match the requested configurations
- **THEN** the paired release check passes for that source revision

