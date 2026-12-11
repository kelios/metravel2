## Context

The hero currently shares a map-first priority list with native. Its wide icon-and-label buttons exceed the 390 px article column. The existing edge fade already communicates its scrollable overflow. The desktop sidebar owns section navigation from 1280 px.

## Decisions

- Select the compact web order in the existing hero model to keep DOM and tab order aligned. Preserve native order and use the same active-key calculation for both paths.
- Compact the row with the route's existing first-screen stylesheet. At the mobile breakpoint use text labels, keep the 44 px controls and retain the existing scroll and fade behavior. CSS-only ordering would make focus sequence differ from visual order. A second sticky header would compete with these controls.
- Keep the existing single H1 guard and article save action. The content section already uses a contents label. The seasonal teaser is the direct entry for readers arriving from organic search. Keep its placement unless live comparison reproduces a duplicate on the same screen.

## Risks / Trade-offs

- Longer localized labels and zoom may still need horizontal scrolling. Retain the fade cue and check full labels on keyboard focus. Check both route-point and no-point fixtures with browser Back and scrolling.
- The stylesheet change does not add a deferred chunk or alter API, auth, SEO, map semantics or analytics. Roll back via the overlapping #3907/#3896 commit.
