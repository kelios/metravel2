## Why

The quest builder refuses more than 700 quests and the catalog page more than 500; the site has 477 on 28.12.2026. The number came from a technical proposal of October 2026, not from a product decision. The owner decided on 27.12.2026 that there must be no such limit (#5430).

## What Changes

- Remove the count checks from the builder and from the catalog loader of `/quests`, `/quests/scenario` and the language hubs.
- Split landing lists longer than 200 entries into consecutive sections.
- Keep finished pages in a temporary file until their cohort is scored, so memory does not grow with texts.
- Raise the byte and page fuses together with the worker (#5294).
- Replace the bounded 700 variant: its change `raise-quest-publication-capacity-5294` is removed, because its requirement contradicts this one.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `quest-web-builder-output`: new budgets, catalog of any size.

## Impact

`scripts/lib/questWebProjection*.js`, `scripts/lib/questPageDepth.js`, `scripts/lib/questPageSpool.js`, `utils/questDiscovery.js`, `utils/questPublicPage.js`. Page bytes do not change while a landing list has at most 200 entries. Release before the backend change: the current worker accepts this builder.
