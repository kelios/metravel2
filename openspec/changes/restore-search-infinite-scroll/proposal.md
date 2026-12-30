## Why

Direct web search stops after the server window on desktop and after three pages on phones. Readers want to keep scrolling through matching routes.

## What Changes

- Continue both /search and /travelsby on the web from the requested page until the last result.
- Keep the current cards on failure and resume automatic loading after retry.
- Supersede the limits in `bound-mobile-catalog-pagination` for both catalogues.
- Offer the numbered article directory only as a fallback for browsers without JavaScript.

## Capabilities

### New Capabilities
- `travel-search-continuation` covers automatic continuation of web travel search and the Belarus catalogue.

### Modified Capabilities

## Impact

ListTravel data and scroll handlers, unit tests and the web scroll scenario. Existing API, SSR links, locales and native behavior remain unchanged.
