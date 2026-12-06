## Context

The public translated-hub discovery response is drawn from live published translations and the active serving proof. The compact API serves shared queries and can be on a different revision. The production gateway keys SSR by publication and bundle revisions and forwards a canonical route to the renderer. The original filter query is available at document paint through the existing head bootstrap.

## Goals / Non-Goals

- Stabilize main catalogue and translated hub geography and membership per publication across SSR and hydration, including when a cached or offline list is incomplete.
- Keep the conditioned first frame stable and preserve the deferred condition labels. Keep current route and permanent SEO rules.
- Preserve existing account visibility and current sort logic. Backend publication policy and catalogue content are outside the frontend-owned change.

## Decisions

- Bind catalogue membership, geography, and localized names to its matching discovery data. Reconcile live counters and personal fields by stable quest ID. Update members when discovery returns the next publication. Without matching discovery, use the existing list with served-locale selection for translated hubs. This avoids treating transient list omissions as intentional withdrawals and avoids polluting the shared full-list query with a route snapshot.
- Use one slot below the title and search controls. The URL-condition bootstrap reserves it before paint. During hydration the same outer slot carries the reserve according to the resolved condition count while its deferred contents load. The row stays one line as localized labels expand, with horizontal scrolling. An unknown place may pass the URL syntax check but have no catalogue label. Once selection and data are ready, the slot uses only conditions with labels. Fetching personalized SSR for every filter query would expand the existing cache key space. Putting the labels and actions into the initial chunk would regress the bundle split.
- The desktop sidebar slot renders the country names and numeric counts from the same grouped catalogue used by the interactive sidebar. The lazy sidebar replaces the preview once ready. The narrow viewport hides the desktop slot and the drawer mounts interactive navigation.
- The title builder receives the settled search count and the selected place. The complete result title is localized. The first server document remains canonical and its unfiltered metadata remains intact.
- The existing sort buttons use the same Feather slot for an active check mark and report a stable accessible name and `aria-pressed`. Native selected state, normal focus handling, and touch height are preserved.
- Scope: catalogue screens, the locale-hub list adapter, URL bootstrap, translated resources and adjacent tests/docs. No migrations, new requests, secrets, analytics events, or auth conditions. Revert the scoped commit to roll back.

## Risks / Trade-offs

- Verify initial-to-settled list position at 390 and 1440 px, including a delayed condition chunk. Measure `__shared:quests-catalog` against the 13489 B Brotli baseline at `e241b9a6e` using the same build profile and preserve all committed budgets.
- Reconcile snapshots with incomplete, reordered, and stale lists and confirm current user fields survive. Verify raw HTML and hydrated country counts for RU, PL, and a second translated route. First frame, keyboard, touch, screenshots and console checks use the deployed revision after review.
