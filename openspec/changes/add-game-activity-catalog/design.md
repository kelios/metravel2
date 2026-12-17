## Context

Motivation and scope: see `proposal.md`. Requirements: see `specs/`. This document fixes the technical contract so that the backend card #4277 and the frontend cards can work in parallel.

State on 2026-12-17 (frontend `main` at `637216b6a`, backend `master` at `520bc705`, read-only):

- The section is web-only: `app/(tabs)/games.tsx` → `components/games/WalkGamesScreen.web.tsx`; the native screen is a not-found stub, `/games` is in `WEB_ONLY_NAV_ROUTES` (`constants/platformNavRoutes.ts`) and in `APP_WEB_ONLY_ROUTE_ROOTS` (`utils/siteLinks.ts`, #4264).
- Data comes from `/travel-games-media/manifest.json` (schema version 1) parsed by `components/games/gamesMedia.ts`. Identifiers are closed unions (`kids | adults`, `belarus | poland | world`), a quiz must have exactly 10 questions and a deck exactly 12 cards. Published today: 3 quizzes, 2 decks, 1 coloring book of 9 sheets, 1 route-task pilot (article 201).
- Every article loads the manifest and the coloring index even when it has no games (`TravelColoringSlot`, `TravelRouteTasksSlot` in `components/travel/details/sections/`).
- Round state lives in `sessionStorage` (`components/games/gameSessionStorage.ts`), route-task marks in `localStorage` (`components/games/routeTaskProgress.ts`).
- Funnel events of the first release are on production (`utils/gameAnalytics.ts`, `docs/features/analytics-events.md` → "Игры и викторины"), sources `catalog | article | direct`.
- The backend has no games application. It serves the media through nginx from S3 (`openspec/specs/travel-games-media` in the backend repository): release directory plus a file with the extension `json`, `pdf` or `webp`.
- How production serves pages (read of the backend `deploy/prod/nginx/nginx.conf` and production probes by #4269, 2026-12-17): no SSR document goes from nginx to the web renderer directly. The documents `/travels/<slug>`, `/quests/…`, `/user/<id>` and `/search` are proxied to a Django gateway, which checks publication and answers `X-Accel-Redirect` to an internal cacheable renderer location (`/__internal/travel-ssr`, `/__internal/quest-ssr`, …); such a response carries `x-metravel-ssr-source` and a weak ETag `W/"/__internal/…"`. `/games` is the static `games.html` served by `location /` (`try_files $uri $uri.html $uri/index.html =404`). `/games/<anything>`, including the future category addresses, is nginx's own 404 shell today. Loaders (`/_expo/loaders/(tabs)/…`) go by a separate regular-expression location straight to the web renderer; #4269 adds `games/<slug>` there (slug `[a-z0-9][a-z0-9-]{0,99}`) as a separate nginx Ops release. The S3 media location keeps the file types `json | pdf | webp`: no new type is required by this contract.
- Backend conventions this contract follows: snake_case fields; `content_locale`, `source_locale`, `available_locales` and the `lang` parameter as in quests (`quests/services/content_localization.py`); the project paginator `{count, next, previous, results}` with `page` and `perPage` (`metravel/common/view_paginator.py`); DRF error bodies; public anonymous reads as `advent/views.py` (`AdventCurrentCampaignView`: no authentication classes, `Cache-Control: public, max-age=300` in code); additive count fields on the article detail as `route_track_files_count`.

Constraints: free product; no data about children; own content only; no hosted LLM API; no RuStore; no outbound e-mail; the driver does not play; quiet mode at memorials; no XP for games; advent mechanics untouched until 08.01.2027; nginx is owned by the backend; new addresses in two releases; manifest v1 stays while builds read it; no language addresses; interface in five locales, content Russian first.

## Goals / Non-Goals

**Goals:**

- One unambiguous API contract: field names and types, enumerations, pagination, ordering, filters, locale, errors, cache.
- One client entity built from either source (manifest v1 or API), so the switch needs no UI change.
- A slot contract with a bounded request budget.
- Activity and category pages that appear on publication, without a frontend rebuild.
- A data shape that does not change whichever way the five owner decisions go.

**Non-Goals:**

- Server-side progress (`PUT /api/games/progress/`, guest handoff) — #4279.
- Passport stamps and badge criteria — #4291, #4280.
- The offline package format — #4290.
- A facets endpoint: while the catalog fits one page of 100, the client derives which filters split the list.
- Themed bindings (`theme`): no vocabulary exists yet; the binding type list is extensible.
- UI layout: `docs/design/games-in-trip.md` (#4268) and `docs/design/games-round.md` (#4270).

## Decisions

### D1. Django catalog with S3 media, not a larger manifest

Catalog, bindings, translations, publication status and the playable JSON live in a backend application `games`; PDF and preview files stay in S3 under `/travel-games-media/`. Rejected: growing manifest v1 — the client would keep downloading the whole index, filtering by article would stay client-side, and translations and a per-article counter would be impossible. Rejected: files in the frontend release — breaks the S3 publication requirement of `walk-games`.

### D2. API contract

Base path `/api/games/`. All reads are anonymous: authentication is not evaluated, cookies are not read, the body is the same for a guest and a signed-in user. The single exception is the `trip` context of `for/` (below), which authenticates the request with the project default authentication only for that context. JSON only. Field names are snake_case.

#### Enumerations

| Name | Values |
| --- | --- |
| `kind` | `quiz`, `deck`, `coloring`, `route-tasks`, `mini-game`, `bingo`, `hunt` |
| `engine` (only for `kind = mini-game`, otherwise `""`) | `truefalse`, `oddone`, `order`, `memory`, `estimate`, `reveal`, `thisorthat`, `bracket`, `story`, `match`, `pick`, `scratch` |
| activity `status` (model only, never in a public response) | `draft`, `published`, `archived` |
| translation `status` (model only) | `draft`, `published` |
| `audience` | `kids`, `family`, `couple`, `friends`, `solo` |
| `situations` | `car`, `walk`, `museum`, `home`, `waiting`, `print` |
| binding `target_type` | `travel`, `point`, `place`, `quest`, `city`, `country` |
| `cover_origin` | `photo`, `illustration`, `generated`, `""` (no cover) |
| `match_level` | `point`, `travel`, `place`, `quest`, `city`, `country`, `universal` |
| locales | `ru`, `be`, `uk`, `pl`, `en` |
| counter `event` | `open`, `complete` |
| counter `platform` | `web`, `android`, `ios` |
| `source` (counter and analytics) | `catalog`, `article`, `direct`, `slot`, `offline`, `qr` |

Meaning of the situations: `car` — in a car or train, led by a passenger; `walk` — a walk in a town; `museum` — on site at a sight (castle, museum, park); `waiting` — a short wait (café, queue, rain); `home` — hotel, evening, after the trip; `print` — prepared in advance on paper. Invariant: `situations` contains `print` if and only if the activity has a printable file. Tile labels and their grouping are interface text (#4271).

Audience carries no age: `kids` means "for children" and the age is the numeric range. Category addresses map to filters: `/games/kids` → `audience=kids`, `/games/couples` → `audience=couple`, `/games/friends` → `audience=friends`, `/games/car` → `situation=car`, `/games/walk` → `situation=walk`, `/games/print` → `situation=print`.

Binding target identifiers (always a string in the API):

| `target_type` | `target_id` | Source |
| --- | --- | --- |
| `travel` | decimal article id, e.g. `"201"` | `travels.Travel.id` |
| `point` | decimal route point id, e.g. `"5246"` | `travels.TravelAddress.id` |
| `place` | UUID in lower case | `travels.Place.id` |
| `quest` | public quest identifier, e.g. `"minsk-cmok"` | `quests.Quest.quest_id` |
| `city` | decimal canonical quest city id | `quests.QuestCity.id`; a merged city id resolves to its canonical city |
| `country` | ISO 3166-1 alpha-2 in upper case, e.g. `"BY"` | `info.Country.country_code`, compared case-insensitively |

#### Activity card

Returned by the list, the detail and the context read.

| Field | Type | Rule |
| --- | --- | --- |
| `slug` | string | `^[a-z0-9]+(?:-[a-z0-9]+)*$`, up to 100 characters, unique, immutable after the first publication, never a reserved word |
| `legacy_id` | string | manifest v1 identifier, `""` for activities born in the catalog; unique per `kind` when not empty |
| `kind` | string | enumeration |
| `engine` | string | enumeration or `""` |
| `edition` | integer ≥ 1 | grows whenever the source payload or a published translation payload changes |
| `title` | string | in `content_locale`, not empty |
| `summary` | string | in `content_locale`, may be `""` |
| `content_locale` | string | language of `title`, `summary` and `payload` in this response |
| `source_locale` | string | always `"ru"` |
| `available_locales` | string[] | `"ru"` first, then published translations in the order `be`, `uk`, `pl`, `en` |
| `language_neutral` | boolean | playable without reading the content text (a coloring sheet, a picture game) |
| `audience` | string[] | may be empty |
| `age_min`, `age_max` | integer \| null | years, inclusive; `null` = no limit; `age_min ≤ age_max` when both are set |
| `players_min` | integer ≥ 1 | |
| `players_max` | integer \| null | `null` = no upper limit; `≥ players_min` |
| `situations` | string[] | may be empty |
| `minutes_min`, `minutes_max` | integer \| null | duration in minutes; `null` = unknown; `minutes_min ≤ minutes_max` when both are set |
| `works_offline` | boolean | after the first load the round needs no network |
| `plays_aloud` | boolean | can be led by voice without everyone looking at the screen |
| `quiet_mode` | boolean | no scores, competition or playful tasks; allowed at memorial contexts |
| `cover_url` | string \| null | absolute `https://metravel.by/travel-games-media/<release>/<file>.webp` |
| `cover_origin` | string | enumeration; `""` if and only if `cover_url` is `null` |
| `print_url` | string \| null | absolute URL of the PDF under `/travel-games-media/` |
| `print_locale` | string \| null | language of that PDF; `null` when there is no PDF |
| `country_codes` | string[] | from `country` bindings, sorted, upper case |
| `published_at`, `updated_at` | string | ISO 8601 UTC |

The detail adds:

| Field | Type | Rule |
| --- | --- | --- |
| `payload` | object \| null | playable content in `content_locale`; `null` when the activity is only a file (a coloring sheet may carry `null`); always has integer `schemaVersion` when present |
| `bindings` | object[] | `{ target_type, target_id, label, travel_slug, quest_city_id }`; only bindings whose target still exists and is public |

`label` is the target's display name (article title, point address, place name, quest title, city name, country name) in the requested language when available, otherwise in Russian, or `null`. `travel_slug` is the article slug for `travel` bindings and `null` otherwise; `quest_city_id` is the canonical city id for `quest` bindings and `null` otherwise. The client builds site paths from these with its own route helpers (`utils/routePaths.ts`); the API returns no page URLs.

Payload keys stay camelCase because the payload is the published pack served verbatim, exactly as the advent task JSON is (`advent/models.py`, "served verbatim"). Version 1 per kind:

| `kind` | `payload` version 1 |
| --- | --- |
| `quiz` | `{ schemaVersion: 1, id, title, locale, questions: [{ id, prompt, choices: [{ id, label }], correctChoiceId, explanation, sourceUrl }] }`; 3–4 choices per question |
| `deck` | `{ schemaVersion: 1, id, cards: [{ title, body }] }`; the last card is the finale |
| `route-tasks` | `{ schemaVersion: 1, id, travelId, tasks: [{ id, pointId, title, instruction }] }` |
| `coloring` (one sheet) | `null`, or `{ schemaVersion: 1, placeTitle }` |
| `coloring` (a book) | `{ schemaVersion: 1, sheets: ["<slug of a sheet>", …] }` |
| `mini-game`, `bingo`, `hunt` | defined by their own cards (#4284–#4288); the server only requires `schemaVersion` |

The fixed counts of the first release (10 questions, 12 cards, 3–5 tasks) are checks of the import data, not of the API: the client parser stops requiring them in #4267.

#### `GET /api/games/activities/`

Published activities only.

| Parameter | Type | Behaviour |
| --- | --- | --- |
| `lang` | locale | representation language; unknown or absent → `ru`; never an error |
| `kind`, `audience`, `situation` | comma-separated enumeration values | alternatives inside one parameter, different parameters combined; an unknown value → 400 |
| `country` | comma-separated alpha-2 codes | case-insensitive; a syntactically valid code without activities gives an empty list; anything but two letters → 400 |
| `age` | integer 0–120 | keeps activities with (`age_min` is null or ≤ `age`) and (`age_max` is null or ≥ `age`) |
| `minutes_from`, `minutes_to` | integer ≥ 1 | keeps activities whose duration range overlaps `[minutes_from, minutes_to]`; a missing bound is open; an activity without duration is excluded when either is given |
| `works_offline`, `plays_aloud` | `1`, `true`, `0`, `false` | exact match on the flag; other values → 400 |
| `available_in` | locale | keeps activities that have this locale in `available_locales` or are `language_neutral`; unknown locale → 400 |
| `ordering` | `editorial` (default), `new` | `editorial`: editorial position ascending, then `published_at` descending, then `slug`; `new`: `published_at` descending, then `slug`; other values → 400 |
| `page` | integer ≥ 1 | default 1; a page past the end → 404 |
| `perPage` | integer | default 20, maximum 100 (larger values are clamped); aliases `page_size`, `per_page` |

Response 200: `{ "count": <int>, "next": <url|null>, "previous": <url|null>, "results": [<card>] }`.

#### `GET /api/games/activities/{slug}/`

Response 200: the card plus `payload` and `bindings`. Parameter: `lang`. 404 for an unknown slug, a draft, an archived activity, a reserved word and a slug that does not match the pattern (upper case included).

#### `GET /api/games/activities/for/`

The route is matched before `{slug}`; `for` is reserved.

| Parameter | Type | Behaviour |
| --- | --- | --- |
| `travel` \| `point` \| `place` \| `quest` \| `city` \| `trip` | identifier as in the binding table; `trip` is a decimal planned-trip id | exactly one is required; none or several → 400 under `context`; a malformed identifier → 400 under its name |
| `lang` | locale | as in the list |
| `available_in` | locale | as in the list |
| `universal` | `1`, `true`, `0`, `false` | default `0`; `1` appends activities without bindings after all other levels |
| `limit` | integer 1–6 | default 6; out of range → 400 |

Response 200: `{ "count": <int>, "quiet": <bool>, "results": [<card> + { "match_level", "match_target_id" }] }`. `count` is the number of matching activities before `limit`. A well-formed identifier of an unknown or non-public target gives `{ "count": 0, "quiet": false, "results": [] }`.

Levels searched for each context, in result order. Inside a level: editorial position, then `published_at` descending, then `slug`. An activity matched at several levels appears once, at the first one.

| Context | Levels in order |
| --- | --- |
| `point=P` | `point` (P) → `travel` (article of P) → `place` (place of P) → `country` (country of P) |
| `travel=T` | `point` (points of T) → `travel` (T) → `place` (places of the points of T) → `country` (countries of T) |
| `place=L` | `place` (L) → `point` (points of public articles whose place is L) |
| `quest=Q` | `quest` (Q) → `city` (canonical city of Q) → `country` (country of that city) |
| `city=C` | `city` (canonical city) → `country` (its country) |
| `trip=R` | for every article referenced by the route points of R, in route order: `point` → `travel` → `place`; then `country` (countries of those articles) |

"Public" means readable by a guest: a published article, a published quest. The `trip` context is the only read that evaluates the session: the trip must be readable by the requester under the existing planned-trip read rule, otherwise the result is empty; its response is `Cache-Control: private, no-store`. Alternative considered for the planner: the client sends the article ids it already has (`travel=1,2,3`), which keeps the read anonymous and cacheable. It was not chosen because the agreed endpoint list names `trip=`; if #4277 finds the trip read rule too costly to reuse, the fallback is this alternative and it changes only the planner call, not the entity.

Quiet contexts: the catalog keeps an editorial list of memorial targets (`target_type` + `target_id`, same vocabulary as bindings). Decision: the list is a separate catalog model (`GameQuietTarget` in the backend proposal), because no memorial tag exists on articles, places or quests and adding one would change other apps; #4277 may store it differently as long as the behaviour below holds. When the context, or any target reached while expanding it at the `point`, `travel`, `place`, `quest` or `city` level, is on that list, only `quiet_mode = true` activities are returned at every level and `quiet` is `true`. No existing tag marks memorial places in the backend or the frontend, so the list starts empty and is filled by editors.

#### `activities_count` in the article detail

`GET /api/travels/<id>/`, `GET /api/travels/by-slug/<slug>/` and the slug resolver item with `detail=1` gain a read-only integer `activities_count ≥ 0`: the number of published activities that `for/?travel=<id>` matches at the `point`, `travel` and `place` levels, under the quiet rule. `country`-level and unbound activities are not counted, so that an article with only a country quiz stays without a block and without a request. List and card payloads omit the field. A change of an activity's status or bindings is visible in the count within five minutes.

#### `POST /api/games/activities/{slug}/events/`

Body `{ "event": "open" | "complete", "platform": "web" | "android" | "ios", "source": <source> }`. Response 204, empty, `Cache-Control: no-store`. No authentication, no cookies, no CSRF surface. The server increments one row keyed by activity, UTC date, event, platform and source; it stores no address, user, session or device identifier. Rate limit: 60 requests per minute per network (IPv4 address or IPv6 /64, as the project throttles do). Totals are visible in the admin only.

The client sends `open` once per opening of the activity screen and `complete` once per finished round, without retry, and ignores the result. The client call belongs to #4272 (the activity screen). Decision until the owner rules otherwise: the client sends the counter only when the visitor has given analytics consent (`readConsent().analytics`), because the project rule is that every client-sent event obeys consent with no "always send" exception (`docs/features/analytics-events.md` → "Согласие и автоматизация"); the article and quest view counters are not a precedent, they are side effects of a page read, not a separate beacon. Consequence: on native, where `readConsent` returns `null` today, the apps send no counter until native consent exists. The server contract does not change either way. Whether the counter may run without consent is an open question for the owner (Open Questions).

#### Errors

| Status | Body | When |
| --- | --- | --- |
| 400 | `{ "<parameter>": ["<message>"] }`; `{ "context": ["<message>"] }` for the context rule | invalid filter, identifier, `limit`, body field |
| 404 | `{ "detail": "<message>" }` | unknown, unpublished or reserved slug; page past the end |
| 405 | `{ "detail": "<message>" }` | a write method on a read endpoint, a read on `events/` |
| 429 | `{ "detail": "<message>" }` with `Retry-After` | counter rate limit |

Clients rely on the status code and the keys, never on message text.

#### Cache headers

Set by the application:

| Response | Header |
| --- | --- |
| 200 of the list, the detail and `for/` with any context except `trip` | `Cache-Control: public, max-age=300` |
| 200 of `for/?trip=` | `Cache-Control: private, no-store` |
| 4xx and 5xx, and the counter | `Cache-Control: no-store` |

What a client actually receives on production today is `Cache-Control: no-store, no-cache, must-revalidate, max-age=0` on every `/api/` response: nginx replaces the header (probe of `/api/advent/campaigns/current/` and `/api/quests/` on 2026-12-17; the advent view sets `public, max-age=300` in code). The contract therefore promises no HTTP caching to clients and needs no nginx change. Freshness is bounded on both sides instead: the server may cache the three reads for up to 300 seconds and invalidates on publication, and the client keeps them for five minutes in its query cache. The application headers stay as specified so that the reads become cacheable if nginx ever stops overriding them; they are safe because the bodies do not depend on the requester.

### D3. Reserved words

The six confirmed category addresses are `kids`, `couples`, `friends`, `car`, `walk`, `print`. Decision: the server refuses these as activity slugs and additionally refuses `for` (API route) and the remaining enumeration words `family`, `couple`, `solo`, `museum`, `home`, `waiting`, so that a later category address cannot collide with a published activity; these seven extra words are not category pages and answer 404 at `/games/<word>` until a category is added. The thirteen words form one list used by the server and the frontend route. Rejected: a separate path for categories (`/games/c/car`) — longer addresses and no gain, since one dynamic route with a reserved list is the pattern #4272 and #4273 plan.

### D4. One coloring sheet is one activity

Each sheet is an activity bound to its article (cover = preview, printable file = the A4 PDF); a book is another activity whose payload lists the sheets. This gives every sheet its own address (#4273) and lets the article slot match by binding. Rejected: a parent/child relation in the model — nothing else needs it, and the book's payload already names its sheets.

### D5. Client entity and adapter

The client type is the camelCase mirror of the card: `id` (= `slug`), `kind`, `engine`, `edition`, `title`, `summary`, `contentLocale`, `availableLocales`, `languageNeutral`, `audience`, `ageMin`, `ageMax`, `players { min, max }`, `situations`, `minutes { min, max }`, `worksOffline`, `playsAloud`, `quietMode`, `coverUrl`, `coverOrigin`, `printUrl`, `printLocale`, `countryCodes`, `legacyId`, plus `payloadUrl` (manifest source) or inline `payload` (API source), and `bindings`. One data module yields `GameActivity[]` from either source; screens and the slot never see which. Unknown `kind`, `engine` or `schemaVersion` → the activity is dropped (the rule the advent client already applies in `utils/advent/adventGames.ts`). `legacy_id` is unique only per `kind`, so the manifest and API sources are de-duplicated by the pair (`kind`, `legacy_id`). Game query keys move from `api/queryKeys.ts` into the game chunk. Rejected: switching straight to the API without an adapter — the client release would depend on the backend release date and old builds would break.

On native the media root is the absolute site origin; the manifest path stays the same.

### D6. Slot

One lazy wrapper (`lazy` + error boundary + suspense, as `TravelColoringSlot.web.tsx` today) with the context `travel | place | quest | city | trip`, a placement name and a density (`line`, `strip`, `section`). Its content, query key, progress store and analytics live in the game chunk, outside the eager bundle. It replaces `TravelColoringSlot` and `TravelRouteTasksSlot`. Until `activities_count` is on production the slot keeps the gate of the first release: one read of the manifest index (cached for 60 seconds) decides whether the article has activities. The spec scenario "an article without activities makes no game request" is therefore accepted only after the count is on production and the slot reads it; #4275 states which of the two gates it ships with. Placement files: `TravelDetailsContentSection.tsx` (line near the quest teaser `TravelQuestTeaserLine`, section below the text), `components/places/PlaceListCard.tsx`, `components/quests/QuestCityLandingSections.tsx` and the quest finale, `components/trips/planning/tripPlanDeferredSections(.web).tsx` next to `TripGearChecklist.tsx`.

The relevance rules (three items, country only as an addition, unbound sets never in the article, place, quest page or quest city placements, language-neutral only for untranslated interfaces) are applied by the client from `match_level`, `language_neutral` and `content_locale`; the API stays neutral so that the final wording of these rules in #4268 does not change it. The trip planner is a set, not an embed: it may list more than three items (within `limit`) and, when the route has no bound activity, shows only unbound sets with an honest note (`.codex-temp/games-sprint/design.md` §3.5). Unbound sets at the quest finale are not decided: `.codex-temp/games-sprint/architecture.md` §5.2 allows them, `.codex-temp/games-sprint/design.md` §3.1 limits them to the planner, the home page and the catalog; the decision belongs to #4268 (Open Questions) and needs only `universal=1` on the finale call.

### D7. Progress store

A persisted store per owner (`guest` or `u<id>`) after `stores/adventProgressStore.ts`, with a pure merge function after `utils/advent/adventProgressMerge.ts` (union, earliest first completion, best score). Record: `{ edition, status, bestScore, firstCompletedAt, round? }`, keyed by the activity slug; manifest-era activities use `<kind>:<legacyId>` until they have a slug (the identifier is unique only per kind, as in today's `metravel:games:v1:<kind>:<id>`), and the adapter maps one to the other. On native the store hydrates asynchronously and the round screen waits for it. Existing `metravel:route-tasks:v1:*` marks are adopted once; tab-bound `metravel:games:v1:*` rounds are read while the tab lives. The store is imported only from the game chunk. Server sync is #4279.

### D8. Platforms

Screens lose their web-only dependencies in #4274 (`sessionStorage`, `localStorage`, `<details>`, `<a target>`, `window.location.origin`), then #4276 removes `/games` from the web-only lists and replaces the stub. PDF on native: download to cache (`utils/fileTransfer.native.ts`), system share sheet, print through `expo-print` when available (`utils/printHtml.native.ts`). Checked against `docs/NATIVE_COMPAT_RULES.md` in those cards.

### D9. Events

Additive to `docs/features/analytics-events.md`: `game_slot_impression`, `game_slot_click`, the planned `game_catalog_filter`, sources `slot`, `offline`, `qr`, and the parameter `placement`. `article` stays the source of the two legacy article slots until the unified slot replaces them. Impressions go through `hooks/useTrackedImpression.ts` and `queueAnalyticsEvent`; clicks that leave the page use `sendAnalyticsEvent`. Native telemetry is a separate channel (`utils/appEventTelemetry.ts`) and is specified with #4276. New event parameters need registration in GA4 before they can be reported by API (rule in the same document). `game_catalog_filter` for the age filter sends `filter=age` without `value`: an age is a parameter about a child. When the adapter switches to the API source, `activity_id` becomes the slug and `edition` the integer edition; for the imported activities reports join the old manifest identifiers through the import table in the Migration Plan, and the dictionary is updated in the card that ships the switch (#4267).

### D10. Owner decisions kept out of the schema

| Decision | How the model stays neutral |
| --- | --- |
| Menu name | interface text in `i18n/locales/*/static/games_static.ts` |
| Age scale | numeric `age_min` / `age_max`; buckets and labels in the client; the `age` filter takes a number |
| Covers | `cover_origin` on every cover; publishing `generated` is a server switch, off until decided |
| Character | no field |
| "Раскрасили" stamp | progress stores `completed` for any kind; whether a self-reported coloring completion earns a stamp is a rule of #4291 |

### D11. Activity and category documents are rendered per request through the Django gateway

`/games/<slug>` and the category addresses `/games/<reserved word>` are server-rendered on every request, the way quest pages are: nginx proxies the document to a gateway view of the `games` application, the gateway decides and answers `X-Accel-Redirect` to an internal cacheable renderer location, and the page loader (`/_expo/loaders/(tabs)/games/<slug>`, #4269) supplies the data with a "not found" marker after the quest pattern (#2896, `docs/features/quests.md`). They are **not** produced by a static export with `generateStaticParams`.

Why: activities are published from the admin without a frontend build. A static export would repeat the known defect "the page appears only after a rebuild" — the reason the project moved travel and quest documents from static generation to gateway rendering.

Gateway decision for one path segment `<name>` after `/games/`:

| `<name>` | Document |
| --- | --- |
| one of the confirmed category words `kids`, `couples`, `friends`, `car`, `walk`, `print` | 200, category page (the catalog filtered as in D2) |
| slug of a published activity | 200, activity page |
| anything else: unknown slug, draft, archived activity, another reserved word, a name outside the slug pattern | real 404 with `noindex`, never an empty game and never the app shell with status 200 |

The gateway and the frontend route share one list of reserved words (D3); this is why an activity can never take such a slug. The gateway applies the same validators and cache rules as the quest gateway: the publication check runs before any conditional response, so a withdrawn activity is 404 and not 304. The exact header set is the backend's design and follows `quest-locale-serving`.

`/games` itself stays the static `games.html` with the list read on the client (from the manifest today, from `GET /api/games/activities/` after the switch). This is the choice `.codex-temp/games-sprint/architecture.md` makes ("a static page without a loader is fine as the catalog index") and it keeps the index available when the API is down. Its cost: activity links are not in the index HTML. Whether the index should also go through the gateway is an open question below.

Rejected: static export of `/games/[slug]` — see "Why". Rejected: proxying the document from nginx straight to the web renderer — no production document does that, and the publication check would move into the renderer.

Page data: the loader address `/_expo/loaders/(tabs)/games/<slug>` reaches the web renderer on production since 17.12.2026 (#4269). For a route whose loader does not exist yet the renderer answers 200 with the body `null`, so `null` never means "activity not found": the loader of #4272 returns an explicit `notFound` marker for an unknown name (the quest pattern, #2914), and the client treats `null` as "no server data" and reads the API itself.

Consequences: the backend card #4301 "document `/games/<slug>` through the SSR gateway" (gateway view in `games` plus the internal renderer location in nginx) depends on #4277 and blocks #4272; the release order is in the Migration Plan.

## Risks / Trade-offs

- [Eager web chunk has no headroom, 128 KiB] → wrappers only; store, analytics and query keys in the game chunk; `guard:eager-web:fail` on every card that touches an eager file.
- [`activities_count` read from prerendered article data may lag behind publication] → the gate is evaluated on the article detail the client fetches; the five-minute bound applies to the API; a lag only delays the block, it never shows an empty one.
- [The `trip` context makes one read session-dependent] → isolated to that context with `private, no-store`; documented fallback in D2.
- [Old app builds meet new kinds] → unknown kind, engine or schema version is skipped; manifest v1 keeps its shape.
- [The frontend route ships before the gateway] → the release order above; #4272 is blocked by the gateway card #4301, and its Done gate includes the production probe of step 3.
- [Category words and activity slugs share one address space] → one reserved list used by the import validation, the admin, the gateway and the frontend route (D3, D11).
- [Slugs are immutable after publication and visible in search] → the import slugs are agreed between #4277 and #4272 before the first publication.
- [Quiet rule depends on an editorial list] → the list is part of the catalog admin; an empty list means no restriction, so the first memorial activity must be published together with its list entry.
- [Counter without identifiers cannot deduplicate] → the client reports once per screen opening and per round; the rate limit bounds abuse; totals are read as an upper bound of consenting visitors, not blocked by the GA4 loader or ad blockers.
- [Content exists only in Russian] → `content_locale` and `available_locales` in every response; translations are published separately (#4280).
- [Advent refactoring during the campaign] → #4284 is blocked until 08.01.2027; `engine` values are reserved now, nothing in `components/advent/tasks/*` changes.

## Migration Plan

The client never uses an address before the server accepts it. Release order:

1. **nginx loader** (backend, #4269, separate nginx Ops release): `/_expo/loaders/(tabs)/games/<slug>` reaches the web renderer. The media file types stay `json | pdf | webp`.
2. **Catalog and API** (backend, #4277): the `games` application ships models, admin, the three reads, the counter, `activities_count` and the import of manifest v1. Production probe: the endpoints answer and the imported activities reproduce the manifest.
3. **Document gateway** (backend, #4301): the gateway view and the internal renderer location. Production probe: a published slug and a category word answer 200 through the gateway (`x-metravel-ssr-source` present), an unknown slug answers 404.
4. **Frontend route** (#4272): `app/(tabs)/games/[slug]` with the loader and the explicit `notFound` marker (a `null` loader body is not a not-found signal); links to `/games/<slug>` appear only after step 3 is confirmed on production.

Independent of steps 3–4: #4267 (entity and adapter on the manifest) can ship at any time; the adapter switches its source to the API only after step 2 is confirmed; the slot (#4275) follows the adapter. Apps: #4274, then #4276; store builds with the next store release. The manifest stays published; its retirement is a separate decision after the last build that reads it is out of use.

Rollback: the client falls back to the manifest source by a build-time switch in the adapter; the server endpoints are additive and can stay. Removing `activities_count` is not needed for rollback — clients that do not know it ignore it.

Proposed slugs for the import (values are data, not schema; to be fixed by #4277 together with #4272):

| Manifest v1 | `kind` | `legacy_id` | Proposed `slug` | Bindings |
| --- | --- | --- | --- | --- |
| quiz `belarus` | `quiz` | `belarus` | `quiz-belarus` | `country` BY |
| quiz `poland` | `quiz` | `poland` | `quiz-poland` | `country` PL |
| quiz `world` | `quiz` | `world` | `quiz-world` | none |
| deck `kids` | `deck` | `kids` | `gorodskie-sledopyty` | none |
| deck `adults` | `deck` | `adults` | `gorod-na-dvoih` | none |
| collection `belarus-poland-01` | `coloring` | `belarus-poland-01` | `raskraska-belarus-polsha` | `country` BY, PL |
| 9 sheets (`nesvizh`, `lida`, `three-crowns`, `chocholowska`, `modyn`, `glubokoe`, `lake`, `yelnya`, `isloch`) | `coloring` | the sheet id | `raskraska-<sheet id>` | `travel` = the sheet's `travelId` |
| route tasks `nesvizh-mir-observations` | `route-tasks` | `nesvizh-mir-observations` | `nesvizh-mir-observations` | `travel` 201 and its four `point` ids |

Decision on the slug scheme: quizzes `quiz-<manifest id>`, coloring sheets `raskraska-<sheet id>`, the book and the decks a transliteration of their Russian title, the route-task pack keeps its manifest id. The deck identifier `kids` cannot be a slug because it is a category address, hence the title slug for both decks. The values are data: #4277 fixes them in the import data file together with #4272 before the first publication, and they never change afterwards.

## Open Questions

Owner decisions are listed in `proposal.md` and neutralised in D10. Technical questions that do not change the specs:

- Stored letter case of `info.Country.country_code` — the API compares case-insensitively and emits upper case either way.
- Final rate of the counter throttle after the first week of production data.
- **Owner:** may the anonymous counter be sent without analytics consent? Until answered, it is sent only with consent (D2). The answer changes only the client call in #4272, not the server.
- **#4268:** may unbound sets appear at the quest finale (D6)? The API supports both answers.
- Rendering of the index `/games`: static shell with a client-side list (chosen, status quo) or the gateway with the list in HTML. The sources do not settle it; the decision belongs to #4273 together with the search-demand measurement, and it changes neither the API nor the entity.
- Whether the home section (#4283) reads the list with `ordering=new` or a curated set — decided in that card, the list contract covers both.
