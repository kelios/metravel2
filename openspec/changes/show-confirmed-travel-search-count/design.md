## Context

The list data hook supplies a numeric zero before its first page exists. Search previously forwarded this value while its pending indicator excluded the initial loading phase.

## Decisions

The web site-search model in `components/listTravel/ListTravelBase.tsx` projects list and debounce state into a count that may be absent. That same count drives the filter panel and the main results controls. Both reuse their localized pending messages. The desktop search label also accepts a confirmed zero for a submitted query.

## Risks and rollback

Check both desktop counters, the compact toolbar, search URL and genuine empty response. Code-level integration controls query state and Playwright controls network timing. Test live behavior on desktop and mobile web during acceptance. Reverting the scoped presentation change restores the prior count rendering. Requests, cache keys, analytics and recommendation ranking use their existing data contracts.
