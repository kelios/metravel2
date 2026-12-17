## 1. Storage and catalog

- [x] #3033 — Verify and deliver the S3-backed publication contract.
- [x] #3028 — Ship the localized catalog with road, walk and print entry points.

## 2. Play

- [x] #3030 — Complete both online walk decks against published S3 data.
- [x] #3029 — Publish and verify both printable decks from S3.
- [x] #3034 — Publish the Belarus, Poland and world quizzes.
- [x] #3035 — Pilot optional route tasks on one travel article.

## 3. Coloring

- [x] #3031 — Prepare an expandable pilot with architecture and nature, no people, individual sheets and a themed book.
- [x] #3032 — Show the main-place sheets on the source articles and themed books in the catalog.

## 4. Acceptance

- [x] Verify actual S3-backed bytes, file size and print fidelity, absence of release/VPS media copies, and behavior with a missing resource.
- [x] Verify guest access, article selection, quiz and deck flows, and downloads on mobile and desktop web after review.

## 5. Synchronization record (2026-12-17, #4266)

Sections 1–3 were left unchecked after the first release although every card was closed on the board. Status on
2026-12-17: #3028, #3029, #3030, #3031, #3032, #3033, #3034 and #3035 are `done` (sprint 42); the code is on `main`
(`142773c7b`, `42c73840d`, `772acb874`, `129109941`, follow-ups `e7d6496b0`, `fba530779`, `f7036cfd3`, `6bb9c903a`,
`07899b8a7`).

Acceptance evidence, section 4:

- Storage: card #3033 records the production check of 2026-11-04 (pointer and index 200, nine PDF/WebP pairs with
  matching SHA, missing object 404, no local copies in the checked release and shared paths). Card #3029 records the
  print check of both decks (three A4 pages, 12/12 cards equal to the online text) and their download by SHA. Re-probe
  on 2026-12-17: `GET https://metravel.by/travel-games-media/manifest.json` → 200 `application/json`,
  `Cache-Control: public, max-age=0, must-revalidate`, revision `route-tasks-01-ac2549851e0c`; a missing release file
  → 404 `text/plain`; the frontend repository tracks no file under `travel-games-media`.
- Flows: card #3029 records the production pass of 2026-11-04 at 390 and 1280 px (guest entry, pointer failure with
  retry, both decks to goal, skip, early and exhausted finale, restart, coloring book and sheet). Later behaviour is
  held by `e2e/guest-games-session.spec.ts` (repaired in #4300) and `__tests__/components/games/*`.

Behaviour added after the first release and folded into the delta spec before archiving: unfinished rounds survive a
refresh in the same tab (#3630), a round can be left for the deck description and resumed (#3796, #3735), route-task
marks are kept on the device (#3677), and the content language is disclosed when it differs from the interface
language (#4133, #4297).
