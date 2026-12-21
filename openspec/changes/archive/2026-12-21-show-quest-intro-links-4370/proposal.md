## Why

After hydration, visitors lose the published city and nearby quest links on detail pages (#4370).

## What Changes

- Tag existing detail sections in the public builder and preserve their ordered links on the intro.
- Record link category on activation. Leave the finale, travel suggestions and gameplay unchanged.

## Capabilities

### New Capabilities

- `quest-intro-links` — navigation from the web introduction to local quests and nearby city hubs.

### Modified Capabilities

None.

## Impact

Platform impact: mobile and desktop web. Native has no public loader.
Localization impact: existing RU/BE/UK/PL/EN projection, including language annotations.
The optional section kind depends on backend #4375. Older pages omit the block. The SEO document and app share validated internal links, with no second fetch, mock or late placeholder. Links use 44 px targets. Analytics records only the category.
