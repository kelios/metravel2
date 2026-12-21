## Why

#4373: the mobile public route feed repeatedly moves its contribution banner and footer when a new page is appended. Direct first-page search currently has no continuation because its numbered SSR window is fixed at 12 routes.

## What Changes

- Limit automatic mobile public catalog continuation to two additional pages, then require a user action for each subsequent page.
- Reserve a fixed pagination slot while automatic continuation remains possible, and defer the contribution banner and numbered links until the automatic budget ends.
- Keep the 12-item first search window and enable subsequent 12-item windows on mobile; preserve explicit numbered pages greater than one, desktop and native behavior.
- Keep already-loaded cards on an unsuccessful next-page request and offer same-page retry.

## Capabilities

### New Capabilities

- `mobile-travel-catalog-pagination`: bounded public route catalogue pagination on mobile web.

### Modified Capabilities

## Impact

Mobile web `/travelsby` and `/search`; five production locales. No API, permission, SSR URL, desktop or native contract change.
