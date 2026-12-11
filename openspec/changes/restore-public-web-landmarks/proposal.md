## Why

#3908 confirms that Home, Search and the Belarus catalogue expose no main landmark in the accessibility tree. The article already has its own main landmark. The primary navigation on Home exposes controls without a named navigation region.

## What Changes

- Expose a shared main landmark for the three affected public routes.
- Give the existing desktop navigation and mobile dock a localized navigation landmark.
- Preserve skip targets, keyboard focus and the main landmarks owned by other routes.

## Capabilities

### New Capabilities

- `public-web-landmarks` — navigation and main-content landmarks across public browsing pages.

### Modified Capabilities

## Impact

- Desktop web and mobile web.
- Reuses the existing localized navigation label.
- No URL, API, data or native changes.
