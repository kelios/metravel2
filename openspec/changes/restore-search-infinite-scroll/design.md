## Context

The existing mobile budget and the desktop server window both stop scrolling on /search.

## Goals / Non-Goals

Restore continuous search across web widths. Include /travelsby. Keep personal lists, native apps, translations and API contracts intact.

## Decisions

In components/listTravel, ListTravelBase selects the search mode. RightColumn reuses the fixed 64 px footer slot and explicit retry. Both web catalogues use the same mode. Raising a shared limit would still stop long lists.

useListTravelData keeps the React Query key and server window size, counting skipped windows when calculating the next index and exhaustion. In-flight protection prevents overlapping requests without dropping rapid scroll events.

SearchCatalogLinksBoundary places server links inside a noscript fallback. Its page marker supplies both preload and hydration. This keeps links available without JavaScript and removes the duplicated directory from the interactive results, including loading and failure states.

## Risks / Trade-offs

The lower content appears on exhaustion or failure. Check page offsets, repeated events, retry and both route modes in Jest. In testing, capture screenshots and inspect cards, scroll position, console and network on 320/360/390 then desktop, including a direct numbered entry and a retry. Retain the mobile layout shift check. Revert this change to restore the previous policy.
