## Why

#3898 reports that clipped quick filters resemble missing labels and that the empty result offers no obvious next step. A visitor should be able to explore the full filter row and recover from a genuine zero.

## What Changes

- Give the horizontally overflowing quick-filter row a directional cue.
- Bring the existing reset closer to the top of a confirmed empty search.
- Cover the localised collections control and canonical reset address.

## Capabilities

### New Capabilities

- `travel-search-recovery` — navigation and recovery affordances on the public web route search.

### Modified Capabilities

## Impact

- Platform impact — desktop web and mobile web.
- Localization impact — existing strings in RU, BE, UK, PL and EN.
- Accessibility — the decorative cue leaves pointer and keyboard actions with the chips.
- API, naming, permissions, analytics and SSR routing retain their current contracts.
- Browser tests may use controlled responses. Acceptance covers the live public search.
