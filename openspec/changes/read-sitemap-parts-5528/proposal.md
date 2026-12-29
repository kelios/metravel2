## Why

With the index planned in #5506, the current inspection tool counts an XML file as a page and both SEO checks and IndexNow lose real pages. Operators need the same complete page list during rollout and rollback.

## What Changes

- Read a flat sitemap or a single index of numbered parts before processing any pages.
- Stop on incomplete input. Use fixtures only in tests. No generation changes, live notifications or server edits.

## Capabilities

### New Capabilities
- `sitemap-readers` — full sitemap consumption in the six Node tools and a Python reader for supplied snapshots. The scheduled job retains its single root request until separate operational validation.

### Modified Capabilities

None.

## Impact

Platform impact is limited to command-line tools. No user interface, accessibility or analytics changes.
Localization impact is limited to retaining all five languages and their alternate links.
SEO checks and saved page dates depend on complete data. Read the additional files sequentially from the same origin. Ship #5528 and verify the installed Python copy before switching #5506.
