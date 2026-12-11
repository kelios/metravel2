## Why

#3866 measured the space used by the Belarus catalog navigation and search controls at 23.2% on a 1440×768 window and 23.0% on a 390×664 window. The upper controls should leave more room for the catalog content.

## What Changes

- At short desktop sizes, reduce the unused space above and around the search row.
- At short phone sizes, place the grid-density buttons in the search row and give the result count a text row.
- Reserve the same layout space in the first catalog frame.

## Capabilities

### New Capabilities

- `belarus-catalog-viewport-chrome` — keeps the upper Belarus web catalog usable in short viewports.

### Modified Capabilities

## Impact

- Platform impact — desktop web and mobile web.
- Localization impact — existing strings for RU, BE, UK, PL and EN.
- Accessibility — preserve 44px controls and let layouts grow where content needs more room.
- Existing APIs, query parameters, SEO content, catalog destinations, analytics and permissions retain their contracts.
- Use controlled browser data for geometry regression and the public catalog for acceptance.
