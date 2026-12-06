## Why

Several travel article actions lose their meaning when readers switch languages or use a keyboard. A missing article can also be presented as a failed network request.

## What Changes

- Localize the two web gallery controls while retaining their appearance and behavior.
- Open the place category catalogue using the same stable category ID in every locale.
- Present an article-specific missing state with a search link after an HTTP 404.
- Move focus and announce the number of points when the last expansion button disappears.
- Give the desktop navigation menu keyboard entry, arrow navigation and predictable dismissal.

## Capabilities

### New Capabilities

- `travel-reader-controls` describes the public article controls and missing state.

### Modified Capabilities

None.

## Impact

The shared article presentation, web gallery and navigation change. Existing public detail and catalogue endpoints continue to provide their current payloads. The web missing state uses the status from the existing public loader or the client query.
