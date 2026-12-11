## Why

#3868 reports a temporary zero in the desktop travel search before the current result arrives. The sidebar, search row and empty state need a consistent source for whether a result is known.

## What Changes

- Give the web search counters the same pending or confirmed result state.
- Show a confirmed zero alongside the empty state and separate recommendations.

## Capabilities

### New Capabilities

- `travel-search-result-feedback` — shows whether the active travel search is still waiting or has produced a result count.

### Modified Capabilities

## Impact

- Platform impact — desktop web and mobile web.
- Localization impact — existing messages in RU, BE, UK, PL and EN.
- Accessibility — the sidebar uses its existing polite live region while waiting.
- API, URL, ranking, SEO, security and analytics retain their existing contracts.
- No upstream dependency. Tests control response timing and live acceptance covers the public search.
