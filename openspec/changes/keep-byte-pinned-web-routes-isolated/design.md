## Context

The heap in `scripts/lib/granularChunkMerge.js` ranks pairs by average extra factory bytes per saved request. Request ceilings currently constrain the later refiner. The previous replay with an isolated home route increased eager requests on the travel detail and trip planner routes above their pins.

## Goals / Non-Goals

Protect the eager closures with existing Brotli ceilings and respect every existing request and byte limit. Preserve Expo dependency closure, runtime metadata, route behavior and native exports. API/data, authentication, SEO, accessibility, security and analytics have no new behavior in this change.

## Decisions

Use actual eager entry coverage and existing policy definitions, including route variants and layout or web override coverage, to constrain merges. A named layout can absorb a shared group that serves the identical route set. Keep the layout's own emitted filename and restrict further merges to routes already served by that layout. The NotFound bootstrap selects the root and Tabs layout files from the editor export and registers their dependencies before startup. Keep shared groups claimed by the existing named budget markers at their original factory ownership. The release guard remains responsible for measured compressed byte limits.

Prefer merges that relieve request pins and price each saved request on an over-limit route by its reduction of the squared deficit. This gives preference to larger deficits and preserves the ordinary price when routes are within their pins. Check final delivery, including any subsequent packing, for foreign factories. Regression tests belong in `__tests__/scripts/granularChunkMerge.test.ts` and the recurring mechanism belongs in `docs/PROBLEM_MEMORY.md`.

The replay rejects a plain zero allowance with the existing merge order because it exceeds request pins. Raising ceilings would hide the regression and is outside the approved scope. Retain the existing refinement safeguard for future graphs and check the baseline independently.

## Risks / Trade-offs

Grouping changes can alter loader metadata and exact Brotli measurements on routes that share chunks. A raw factory replay establishes ownership and request counts. Only the canonical SSR build establishes the byte ceilings on actual output and guards total assets. After publication, verify the live revision and eager scripts for home using one representative web path because the serializer and script ownership are shared by mobile and desktop. Recheck when graph inputs, policy, placement or serialization change.

The first canonical candidate measured 448,004 B Brotli and nine home requests before refinement. It failed static shell processing because the editor export had lost its named layouts. The second candidate preserved the boot closure and measured 445,887 B Brotli and ten home requests. It crossed the named catalog chunk budget after absorbing a 14,400-byte FAQ factory. Both boundaries are part of the next candidate's release checks.

There is no data migration. If rejected before publication, discard the planner change. For a deployed regression, use the normal publication rollback to the previous live revision.
