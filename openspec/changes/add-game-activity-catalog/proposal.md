## Why

The `/games` section is a closed web-only catalog: activity identifiers and sizes are hard-coded in the client parser, every article makes two game requests even when it has no games, and nothing links games to the places, quests and trips where people already are. Over 16.09–14.12.2026 the section got 108 search impressions with 0 clicks and 3 GA4 page views against 1 226 for `/quests` (sprint 48 baseline, `.codex-temp/games-sprint/sprint-plan.md`). Sprint 48 "Игры в дорогу" needs one contract — entity, API, slot, platforms, progress, events — that the backend card #4277 and the frontend cards can implement independently.

## What Changes

- Introduce one entity, the **game activity**, used by the catalog and by every embed: kind, engine, audience, numeric age range, players, situations, duration, offline/aloud/quiet/language-neutral flags, cover with its origin, printable file, bindings to article, route point, place, quest, quest city and country.
- Define the read API the backend delivers in #4277: `GET /api/games/activities/`, `GET /api/games/activities/{slug}/`, `GET /api/games/activities/for/`, the anonymous counter `POST /api/games/activities/{slug}/events/`, and `activities_count` in the article detail response. Exact fields, enumerations, pagination, filters, locale selection, errors and cache headers are in `design.md`.
- Give every activity its own address `/games/<slug>`; six reserved words (`kids`, `couples`, `friends`, `car`, `walk`, `print`) are category addresses in the same space. These pages are rendered per request through the backend gateway, as quest pages are, so a published activity needs no frontend rebuild; the index `/games` stays static. No locale-prefixed addresses.
- Add one slot "activities for this context" for the article, place card, quest page, quest finale, quest city and trip planner, with the rule "no activities — no block and no request".
- Extend the section to Android and iOS, keep the published manifest v1 readable for as long as shipped builds read it, and skip unknown kinds instead of failing.
- Move progress from tab-bound storage to a device store that separates guest and account and survives closing the tab; no XP is awarded for games.
- Extend the funnel events with slot and filter events and add an anonymous server-side counter of opens and completions.
- Synchronise the first release: `add-walk-games` is archived as `2026-12-17-add-walk-games`, its requirements now live in `openspec/specs/walk-games/spec.md`, and two of them are modified here.

This change is the contract and the plan. Implementation belongs to the sprint-48 cards listed in `tasks.md`; the backend part is a read-only dependency routed to `area=back`.

## Capabilities

### New Capabilities

- `game-activity-catalog`: the game activity entity, the catalog and activity addresses, the read API contract the clients rely on, content language selection, guest access, platforms and compatibility with manifest v1.
- `game-activity-slot`: the single embed of activities in an article, place, quest and trip planner, its display rules and request budget.
- `game-activity-progress`: on-device progress per activity for guests and accounts, edition handling, and the limits on rewards and personal data.
- `game-activity-events`: the funnel event vocabulary of the section and the anonymous server counter.

### Modified Capabilities

- `walk-games`: quizzes open at their own address in the same tab instead of `/games?quiz=<topic>` in a new tab; unfinished rounds survive closing the tab and are separated between guest and account.

## Impact

- **Goal**: every later card of sprint 48 can cite one contract; #4277 can be implemented without further questions about field names, enumerations, pagination, locale or errors.
- **User-visible result**: none from this change itself. After the dependent cards: games appear in articles, places, quests and the planner, each game has a shareable address, and the section works in the apps.
- **Platform impact**: desktop web | mobile web | Android | iOS (shared contract). Web first; the apps follow in #4276 and #4290.
- **Localization impact**: all current locales (RU/BE/UK/PL/EN) for interface text; game content is Russian first, and each response states the content language and the published translations.
- **Data/API**: three new read endpoints, one anonymous write endpoint and one additive field in the article detail response. All additive; existing clients ignore the new field. Manifest v1 at `/travel-games-media/manifest.json` is unchanged.
- **SEO**: new indexable addresses `/games/<slug>` and category addresses, server-rendered with real 404 for unknown names; metadata, the not-found marker and sitemap entries are delivered by #4272, #4273 and the backend sitemap card #4299. No alternate-language addresses.
- **Accessibility**: no UI in this change; the slot and activity screens inherit the project rules (44 px targets, state by icon and word, content marked with its language) in their own cards.
- **Performance**: the slot and all game code stay outside the eager web chunk (128 KiB budget, `guard:eager-web:fail`); an article without activities makes no game request.
- **Security and privacy**: public read endpoints carry no personal data; the counter stores aggregates only; no data about children is collected, there are no child accounts, ratings or names.
- **Analytics**: additive events and parameters; existing `game_open`, `game_start`, `game_complete`, `game_pdf_download` keep their names and sources.
- **Dependencies**: backend #4269 (nginx loader for `/games/[slug]`; media types stay `json | pdf | webp`), #4277 (models, API, import, counter), #4301 (document gateway of `/games/<slug>`; depends on #4277, blocks #4272), #4299 (sitemap), later #4279 (progress sync) and #4280 (publication pipeline, translations). Release order: nginx loader → catalog and API → document gateway → frontend route; the client never uses an address before the server accepts it.
- **Fallback/mock policy**: until #4277 is on production the client reads manifest v1 through an adapter that yields the same entity; no mock API. A missing or failing API never hides the article, quest or planner it is embedded in.
- **Existing behaviour to preserve**: guest access without login, S3-backed media with no copies in the release or on the VPS, the published decks, quizzes, coloring sheets and the route-task pilot, the existing funnel events, 404 for `/en/games` and `/pl/games` (`docs/features/quest-locale-routing.md`).

## Non-goals

- Application code, API code, migrations, nginx configuration or content in this change.
- Monetisation, paid sets, child accounts, leaderboards, upload of children's drawings, hosted LLM APIs, RuStore, outbound e-mail.
- Touching the advent mechanics (`components/advent/tasks/*`) before 08.01.2027; their reuse as a game kit is planned in #4284 only.
- Server-side progress sync and guest handoff (#4279), the traveller passport and badge criteria (#4291, #4280), the offline package (#4290): they get their own contracts on top of this one.
- A driver mode: the leader of a car game is always a passenger.

## Open questions for the owner

These five decisions are not made. The data model is shaped so that none of them changes the schema or the API.

1. **Name of the menu item** ("Игры и викторины" today; "Игры в дорогу" proposed). Interface text only.
2. **Age scale**: shared with quests (5–7 / 8–10 / 11–14 plus "малыши 3–5") or its own. The model stores numeric `age_min` / `age_max`; scale labels and buckets live in the client.
3. **Covers**: own photographs only, or generated images with a label. The model stores `cover_origin`; until the decision, a generated cover is not publishable.
4. **A character for the section.** Voice and illustration only; no data impact.
5. **The "Раскрасили" stamp without verification.** Completion of a coloring sheet is self-reported; whether it counts as a passport stamp is decided in #4291 and does not change the progress record.

Also open for the owner, outside the five: whether the anonymous server counter may be sent without analytics consent. Until then the client sends it only with consent (`design.md` → D2); the server contract is the same either way.
