## Why

The December 10 accessibility check measured the mobile article's short author link at 57×17 px. Clickable category chips use a 28 px web minimum. The gallery counter's half-transparent surface can fall below 4.5:1 on very light photos.

## What Changes

- Give the mobile web author link and clickable web category chips a 44 px minimum target on both axes.
- Give the photo counter contrast of at least 4.5:1 on light and dark photos. Preserve the article and gallery controls, links and focus order.

## Capabilities

### New Capabilities

- `travel-detail-accessible-controls` defines the article's author link, category chip and photo counter behavior on web.

### Modified Capabilities

## Impact

- Platform impact — mobile and desktop web. Category and caption labels retain their five locale resources and must fit at the affected widths. No new copy.
- Solver scope — travel first-screen styles and SSG reserve, Quick Facts and gallery counter styling. All link targets, URL and markup contracts, offer/data/API behavior, gallery activation, analytics and article metadata remain in effect.
- No new dependencies or fallback data. The ticket's adjacent quest and dock checks are controls.
- Open questions — none affecting implementation.
