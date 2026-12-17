Board cards carry status, dependencies and the Done gate; this list links each requirement to its card. Numbers are sprint-48 cards. Backend items are read-only dependencies of this repository (`area=back`).

## 1. Contract and synchronisation (#4266)

- [x] 1.1 Compare `add-walk-games` with the code and the board, mark the delivered tasks, fold the post-release behaviour into its delta spec and archive it (`openspec/changes/archive/2026-12-17-add-walk-games`, living spec `openspec/specs/walk-games/spec.md`).
- [x] 1.2 Write proposal, design, delta specs and tasks of `add-game-activity-catalog`; check field names, pagination and locale conventions against the backend `quests`, `travels` and `advent` sources.
- [x] 1.3 Create `docs/features/games.md` and list it in `docs/INDEX.md` and `docs/features/README.md`.
- [x] 1.4 Hand the paired backend proposal text to the executor of #4277 (`.codex-temp/s48-b1/backend-openspec-add-game-activity-catalog.md`).
- [x] 1.5 `openspec validate add-game-activity-catalog --strict` and `openspec validate walk-games --type spec --strict` pass.

## 2. Server side, in release order (`area=back`, read-only here)

- [ ] 2.1 #4269 — nginx: the loader address `/_expo/loaders/(tabs)/games/<slug>` reaches the web renderer on production (separate nginx Ops release); media file types stay `json | pdf | webp`.
- [ ] 2.2 #4277 — `games` application: models, admin, `GET /api/games/activities/`, `/{slug}/`, `/for/`, the counter `POST …/events/`, `activities_count` in the article detail, reserved-word validation, quiet-target list, import of manifest v1; production probe of every scenario of `game-activity-catalog` → "Catalog list read contract", "Activity detail read contract", "Content language selection" and `game-activity-slot` → "Activities for a context".
- [ ] 2.3 #4301 — document `/games/<slug>` through the SSR gateway (depends on #4277, blocks #4272) — gateway view in `games` with the publication check and the category words, internal renderer location in nginx; production probe: published slug and category word 200 with `x-metravel-ssr-source`, unknown name 404, withdrawn activity 404 with an old validator.
- [ ] 2.4 #4299 — `/games` and, once they exist, activity and category addresses in the production sitemap.
- [ ] 2.5 #4280 — publication pipeline and translations: a translation is published separately from the Russian source and appears in `available_locales`.

## 3. Entity and adapter (#4267)

- [ ] 3.1 Add the client `GameActivity` type and one data module that yields it from manifest v1; remove the closed identifier unions and the fixed counts from the parser; drop activities of an unknown kind, engine or payload schema version (`game-activity-catalog` → "One activity entity…", "Coexistence with the manifest…").
- [ ] 3.2 Move the game query keys out of `api/queryKeys.ts` into the game chunk; keep the eager web budget (`npm run guard:eager-web:fail`).
- [ ] 3.3 Move age, players and duration wording from fixed strings to formatted data in the five locales (`npm run test:i18n`).
- [ ] 3.4 Parser and adapter unit tests: a new quiz or deck in the manifest appears without a code change; a broken entry does not hide the others.
- [ ] 3.5 After 2.2 is confirmed on production: add the API source to the adapter with de-duplication by (`kind`, `legacy_id`); unit tests for both sources.

## 4. Addresses and catalog (#4272, #4271, #4273)

- [ ] 4.1 #4272 — route `app/(tabs)/games/[slug]` with the loader and an explicit `notFound` marker after the quest pattern (the renderer answers 200 `null` for a missing loader, so `null` is never read as not found); opens in the same tab; `/games?quiz=<topic>` leads to the quiz address (`walk-games` → "Thematic travel quizzes"). Starts only after 2.3 is confirmed on production.
- [ ] 4.2 #4272 — one reserved-word list (the thirteen words of design D3) shared by the route and the category resolution; unit test that every reserved word resolves to a category or to not found, never to an activity.
- [ ] 4.3 #4271 — catalog with situations and audience, filters shown only when they split the list, empty and offline states; `game_catalog_filter` event.
- [ ] 4.4 #4273 — category pages and coloring pages: metadata in HTML, `utils/seoRoutes/staticRoutes.js`, links from articles; decide the rendering of the index `/games` (design → Open Questions).
- [ ] 4.5 Car activities show the passenger notice before the round; content is marked with its language when it differs from the interface (`game-activity-catalog` → "The passenger leads a car game", "Content language selection").

## 5. Slot (#4275, #4278, #4281, #4282)

- [ ] 5.1 #4275 — `ActivitySlot` wrapper and content chunk; replaces `TravelColoringSlot` and `TravelRouteTasksSlot`; line near the quest teaser and section below the text.
- [ ] 5.2 #4275 — request gate: before 2.2 is on production — the single cached manifest read of the first release; after — `activities_count`, with no game request for an article without activities; unit test and a network assertion in the article e2e for the gate that ships.
- [ ] 5.3 #4275 — relevance rules from `match_level`, `language_neutral` and `content_locale`; unit tests for "only a country match", "five matches", "untranslated interface".
- [ ] 5.4 #4278 — quest page before the start, quest finale, quest city page; nothing during play.
- [ ] 5.5 #4281 — place card and map popup: request on open only.
- [ ] 5.6 #4282 — trip planner section next to the packing checklist, with `universal=1`.

## 6. Progress and platforms (#4274, #4276, #4290)

- [ ] 6.1 #4274 — progress store per owner with the pure merge function; adoption of first-release route-task marks; merge unit tests (`game-activity-progress`).
- [ ] 6.2 #4274 — game screens without DOM tags and `window.*`; check against `docs/NATIVE_COMPAT_RULES.md`.
- [ ] 6.3 #4276 — games screen in Android and iOS, PDF through the share sheet and print; remove `/games` from the web-only route lists.
- [ ] 6.4 #4290 — activities travel with a saved route offline (own contract on top of this one).

## 7. Events (#4265, #4275, #4272)

- [x] 7.1 #4265 — `game_open`, `game_start`, `game_complete`, `game_pdf_download` on production (dictionary in `docs/features/analytics-events.md`).
- [ ] 7.2 #4275 — `game_slot_impression` and `game_slot_click` with `placement`, `context_type`, `context_id`; sources `slot`, `offline`, `qr` added to the dictionary and to `__tests__/utils/gameAnalytics.test.ts`.
- [ ] 7.3 #4272 — client call of the anonymous counter (`open`, `complete`) from the activity screen, only with analytics consent until the owner decides otherwise (design D2); after 2.2 is confirmed on production.

## 8. Review, testing and closing

- [ ] 8.1 Every code card: code-only review-and-fix of the full task diff before testing.
- [ ] 8.2 Testing stage of each visible card: mobile web 390 px and desktop 1440 px on production, console clean; Android emulator and iOS simulator only for #4276 and #4290.
- [ ] 8.3 Keep `docs/features/games.md` and `docs/features/analytics-events.md` in step with each delivered card.
- [ ] 8.4 `openspec validate --all` before archiving this change; archive only after the cards of sections 2–7 are closed or explicitly moved to their own change.
