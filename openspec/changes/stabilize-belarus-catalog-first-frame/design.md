## Context

The route opens its list from a mount effect. The lazy list initially receives width zero and paints a single column. At 1280 × 800, the runtime results column starts at x=0 and moves to x=344 when the viewport subscription resolves. The frame before JavaScript is full width as well.

## Goals / Non-Goals

**Goals**

- Preserve the live heading and guide links in the initial document.
- Eliminate the transient mobile geometry at desktop widths.

**Non-goals**

- Changes to catalog results, editorial content, analytics, or Google's field-data collection.

## Decisions

Use the same resolved parent viewport width that the search route passes to the list. Give the SSR and Suspense fallback a common content shell whose media queries come from the catalog geometry model. Keep the introduction at the existing position below the catalog controls.

A viewport gate alone leaves the full-width server frame in place. Rendering a second copy of the active catalog before hydration couples the first frame to client-only filters and data.

## Risks / Trade-offs

Verify links and their placement with delayed JavaScript and exercise the 1024 and 1280 filter breakpoints. Roll back by reverting the route shell and its viewport handoff together.
