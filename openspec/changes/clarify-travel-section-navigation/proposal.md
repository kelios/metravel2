## Why

The December 10 Nesvizh check found that the mobile article's quick jumps put Map first and clipped Route points at 390 px. Previous changes already protect a single article H1 and a distinct contents heading.

## What Changes

- Order the compact web section navigation by the reader's common actions, with Description, Map and Route points first when available.
- Fit the primary controls at the audited mobile width and keep the overflow affordance for additional sections and narrower or zoomed viewports.
- Verify the existing single H1, article save action, header, season entry and desktop alternative navigation.

## Capabilities

### New Capabilities

- `travel-detail-section-navigation` defines article quick-jump order, clipping and keyboard behavior.

### Modified Capabilities

## Impact

- Platform impact — desktop and mobile web. Native navigation and shell behavior are unaffected.
- Localization impact — all current locales for label geometry. Existing labels and destinations are reused.
- Dependencies and fallback policy — no new service. Existing route data determines section links. Mocked cases cover deterministic presence or absence of route points. Confirm the reader behavior on the live site.
- Impact summary — no additional data, requests, SEO metadata, security changes or analytics events. Keyboard navigation follows source order.
- Out of scope — authored title/prose, more-menu and dock, seasonal campaign policy and map behavior.
- Open questions — none affecting implementation.
