## Why

The builder output measured 26,713,135 bytes out of 32 MiB (#4202). Growth in one language could stop publishing every quest edit.

## What Changes

Ship an opt-in line protocol for the pinned builder before the backend requests it. Bound each language and discovery independently. Keep the existing default protocol for older consumers. Preserve every projected page and reject invalid input without fallback or mock output.

### Non-goals

No input work (#4199), serving policy, route, public API, scoring or content changes.

## Capabilities

### New Capabilities

- `quest-web-builder-output` defines the private builder output protocol and limits.

### Modified Capabilities

None.

## Impact

Platform impact: desktop web and mobile web publication. Native apps do not consume this protocol.
Localization impact: RU, BE, UK, PL and EN with no new strings.
The CLI and bundled Node artifact reuse the public projection and its spoiler checks. The backend can bound resident memory during ingestion. Public SEO metadata and data stay identical. Accessibility and analytics are unaffected because there are no UI or event changes.
