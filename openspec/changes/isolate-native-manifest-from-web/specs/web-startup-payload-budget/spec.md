## ADDED Requirements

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
