## Context

The public feed is a FlashList with web scroll ownership in RightColumn. Its existing page query and owner/cache key remain authoritative; page count comes from returned query pages, not deduplicated card counts.

## Decisions

- A first loaded page plus two more automatic pages is the budget. For automatic mobile continuation, request one viewport plus the existing FlashList draw distance before the end, so the first recycled new row is placed outside the currently visible region. This is measured in the same live-bundle browser control, not a change to the page budget. A fixed 64px slot displays loading or the explicit continuation control, and keeps the lower contribution and numbered link content unmounted during the automatic budget. Failure before the budget reveals the footer and its links with an explicit retry in the same slot. A manual retry keeps that query in manual continuation mode, so its footer does not disappear again.
- A numbered first page uses the existing 12-route SSR query key and page size. Only a mobile public first page can continue from this window. Explicit pages greater than one remain fixed. Other desktop/native pagination keeps its old behavior.
- A next-page failure does not invalidate already-loaded cards in the bounded mobile catalog. Retry uses the existing React Query next-page action and does not skip the failed page.
- Validate a real guest mobile Chromium wheel trace for both routes. Do not mark the task accepted from a mocked response or a source-only test.
