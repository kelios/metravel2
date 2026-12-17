## Purpose

Defines the game activity — one free activity for a trip (quiz, deck, coloring sheet, route tasks and later formats) — and how the catalog serves it: public addresses, the read contract shared by web and the apps, content language, and compatibility with the first-release media manifest.

## ADDED Requirements

### Requirement: One activity entity for the catalog and every embed

The product SHALL describe every game, quiz, deck, coloring sheet and route-task set as one activity with a stable `slug`, a `kind`, an `edition`, a title and summary, audience, a numeric age range, a player range, situations, a duration range in minutes, flags for offline play, play aloud, quiet mode and language-neutral content, an optional cover with its origin, an optional printable file, and bindings to an article, a route point, a place, a quest, a quest city or a country. Age, players and duration SHALL be data, and their wording SHALL be produced by the interface in the visitor's language. A catalog card SHALL NOT carry the playable content; the content SHALL be loaded when the activity is opened.

`kind` SHALL be one of `quiz`, `deck`, `coloring`, `route-tasks`, `mini-game`, `bingo`, `hunt`. `audience` values SHALL be `kids`, `family`, `couple`, `friends`, `solo`. `situations` values SHALL be `car`, `walk`, `museum`, `home`, `waiting`, `print`. Binding target types SHALL be `travel`, `point`, `place`, `quest`, `city`, `country`.

#### Scenario: A new quiz is published

- **WHEN** an editor publishes a new quiz in the catalog source
- **THEN** it appears in the catalog and in matching embeds without a release of the website or the apps

#### Scenario: Age is shown from data

- **WHEN** an activity has `age_min` 6 and no `age_max`
- **THEN** the card states the minimum age in the interface language and no age bucket is stored with the activity

#### Scenario: A field is absent

- **WHEN** an activity has no duration or no player limit
- **THEN** the card omits that condition instead of showing an empty or invented value

### Requirement: Activity card fields

Every activity returned by the list, the detail and the context read SHALL carry these fields with these names and types: `slug` (string), `legacy_id` (string, empty when the activity did not come from the manifest), `kind` (string), `engine` (string, empty unless `kind` is `mini-game`), `edition` (integer from 1), `title` (string), `summary` (string), `content_locale` (string), `source_locale` (string), `available_locales` (list of strings), `language_neutral` (boolean), `audience` (list of strings), `age_min` and `age_max` (integer years or null), `players_min` (integer from 1), `players_max` (integer or null), `situations` (list of strings), `minutes_min` and `minutes_max` (integer minutes or null), `works_offline` (boolean), `plays_aloud` (boolean), `quiet_mode` (boolean), `cover_url` (absolute https URL or null), `cover_origin` (`photo`, `illustration`, `generated`, or empty when there is no cover), `print_url` (absolute https URL or null), `print_locale` (string or null), `country_codes` (list of upper-case ISO 3166-1 alpha-2 codes), `published_at` and `updated_at` (ISO 8601 UTC). The detail SHALL add `payload` (object or null) and `bindings` (list of `{ target_type, target_id, label, travel_slug, quest_city_id }`, where `travel_slug` is set for an article and `quest_city_id` for a quest so that a client can build the site path). A null value SHALL mean that the condition is unknown or unlimited, never zero. New fields MAY be added later, and a client SHALL ignore fields and enumeration values it does not know.

#### Scenario: A deck without an upper player limit

- **WHEN** a deck for two or more players is returned
- **THEN** `players_min` is 2 and `players_max` is null

#### Scenario: A translated activity with a Russian printable file

- **WHEN** an activity is returned with `content_locale` `pl` and only a Russian PDF exists
- **THEN** `print_url` points to the Russian PDF and `print_locale` is `ru`

#### Scenario: A newer server adds a field

- **WHEN** a response contains a field or an enumeration value unknown to an installed client
- **THEN** the client ignores it and renders the activity from the fields it knows, or skips the activity when the unknown value is its `kind` or `engine`

### Requirement: Catalog and activity addresses

The catalog SHALL live at `/games` and every published activity SHALL have its own address `/games/<slug>` that opens the activity in the same tab and can be shared. The words `kids`, `couples`, `friends`, `car`, `walk` and `print` SHALL be category addresses under `/games/`; they and the further reserved words `for`, `family`, `couple`, `solo`, `museum`, `home` and `waiting` SHALL NOT be usable as an activity slug. Activity and category pages SHALL be rendered on request after a server-side publication check, so that an activity published in the catalog source answers at its address without a rebuild or release of the website. An address of an unknown, unpublished or withdrawn activity, or of any other name under `/games/`, SHALL answer with a real 404 status that search engines are told not to index, rather than an empty game or a 200 shell. The catalog index `/games` SHALL remain available when the catalog source is down. The section SHALL NOT have locale-prefixed addresses: the interface language is chosen by the language switch and does not change the address.

#### Scenario: An activity is published from the admin

- **WHEN** an editor publishes a new activity and no website build happens
- **THEN** its address `/games/<slug>` answers 200 with the activity within five minutes

#### Scenario: A reader opens a shared game link

- **WHEN** a guest opens `/games/<slug>` of a published activity directly
- **THEN** the activity opens with its title in the page metadata and can be played without login

#### Scenario: A category word is requested

- **WHEN** a visitor opens `/games/car`
- **THEN** the catalog filtered to activities for the car is shown, not an activity

#### Scenario: A withdrawn activity is requested

- **WHEN** a visitor opens the address of an activity that is no longer published, also with a validator of the earlier page
- **THEN** the response status is 404, not 304 or 200, and search engines are told not to index it

#### Scenario: The catalog source is down

- **WHEN** a visitor opens `/games` while the catalog source does not answer
- **THEN** the index page loads and offers to retry instead of failing as a whole

#### Scenario: A locale-prefixed address is requested

- **WHEN** a visitor opens `/en/games` or `/pl/games/<slug>`
- **THEN** the response is not found, as for the other sections without language addresses

### Requirement: Catalog list read contract

The catalog list SHALL be readable at `GET /api/games/activities/` without authentication and SHALL return only published activities as `{ count, next, previous, results }` with `page` (from 1) and `perPage` (default 20, maximum 100; aliases `page_size`, `per_page`). It SHALL accept the filters `kind`, `audience`, `situation` and `country` as comma-separated lists where values of one parameter are alternatives and different parameters are combined, `age`, `minutes_from`, `minutes_to`, `works_offline`, `plays_aloud`, `available_in`, and `ordering` (`editorial` by default, or `new`). A filter value outside the documented enumeration or type SHALL be rejected with 400 and a message keyed by the parameter name, and SHALL NOT be silently ignored. Each result SHALL carry the activity card fields and SHALL NOT carry the playable content.

#### Scenario: Filter by situation and audience

- **WHEN** a client requests `?situation=car&audience=kids,family`
- **THEN** the results are published activities for the car that are for kids or for a family, in editorial order

#### Scenario: Filter by age

- **WHEN** a client requests `?age=6`
- **THEN** the results are activities whose age range contains 6, including activities without an age limit

#### Scenario: Unknown filter value

- **WHEN** a client requests `?kind=puzzle`
- **THEN** the response is 400 with `{"kind": [...]}` and no result list

#### Scenario: Page beyond the end

- **WHEN** a client requests a page after the last one
- **THEN** the response is 404 and the earlier pages are unaffected

### Requirement: Activity detail read contract

`GET /api/games/activities/{slug}/` SHALL return a published activity with the card fields, its playable `payload` and its `bindings`, without authentication. An unknown slug, a draft, a withdrawn activity or a reserved word SHALL return 404. The payload SHALL carry an integer `schemaVersion`, and a client SHALL treat an activity whose kind, engine or payload schema version it does not support as unavailable instead of failing.

#### Scenario: A guest opens a quiz

- **WHEN** a guest requests the detail of a published quiz
- **THEN** the response is 200 with the questions in `payload` and the same body a signed-in user would get

#### Scenario: A draft is requested

- **WHEN** a client requests the detail of a draft activity
- **THEN** the response is 404 and nothing about the draft is disclosed

#### Scenario: An older app meets a new format

- **WHEN** an installed app receives an activity of a kind or payload schema version it does not know
- **THEN** the activity is skipped in lists and embeds and the rest of the catalog remains usable

### Requirement: Content language selection

Game content SHALL be Russian first, and every activity response SHALL state `content_locale` (the language of the returned title, summary and payload), `source_locale` (`ru`) and `available_locales` (`ru` followed by the published translations in the order `be`, `uk`, `pl`, `en`). A client SHALL request a language with `lang`; when a published translation in that language exists the response SHALL use it, otherwise it SHALL fall back to Russian without an error. An unknown or missing `lang` SHALL mean Russian. When the content language differs from the interface language, the interface SHALL mark the content with its language. Interface text of the section SHALL be available in RU/BE/UK/PL/EN.

#### Scenario: A translation is published

- **WHEN** a client requests `?lang=pl` for an activity with a published Polish translation
- **THEN** the title, summary and payload are Polish and `content_locale` is `pl`

#### Scenario: No translation yet

- **WHEN** a client requests `?lang=en` for an activity that is published only in Russian
- **THEN** the response is 200 with Russian content, `content_locale` `ru` and `available_locales` `["ru"]`

#### Scenario: Unknown language code

- **WHEN** a client requests `?lang=de`
- **THEN** the response is the Russian representation, not an error

### Requirement: Free guest access and no data about children

Every activity SHALL be free and playable without an account, and no activity or printable file SHALL require login or payment. The catalog responses SHALL be identical for guests and signed-in users, except the activities for a planned trip, which depend on access to that trip, and SHALL contain no personal data. The product SHALL NOT create child accounts, child ratings or leaderboards, and SHALL NOT collect a child's name or age.

#### Scenario: A guest downloads a printable sheet

- **WHEN** a guest selects the printable file of an activity
- **THEN** the file downloads without a login or payment step

#### Scenario: The age filter is used

- **WHEN** a parent filters the catalog by a child's age
- **THEN** the chosen age is used only to filter the list and is not stored with an account or sent as a personal attribute

### Requirement: Own content and cover origin

Published activity text and media SHALL be MeTravel's own material and SHALL NOT be produced through a hosted LLM API. Every cover SHALL record its origin as `photo`, `illustration` or `generated`. A cover with origin `generated` SHALL be shown with a visible label, and SHALL NOT be published until the owner allows generated covers.

#### Scenario: A coloring sheet cover

- **WHEN** a coloring sheet drawn from an author photograph is published
- **THEN** its cover origin is `illustration` and no generated-image label is shown

#### Scenario: A generated cover before the owner's decision

- **WHEN** an editor tries to publish an activity whose cover origin is `generated`
- **THEN** publication is refused and the activity stays a draft

### Requirement: Quiet mode at memorial sites

An activity SHALL state whether it is a quiet-mode activity: without scores, competition or playful tasks. For an article, point, place, quest or city marked as a memorial context, the catalog source SHALL return only quiet-mode activities at every match level, and the count of activities reported for that article SHALL follow the same rule.

#### Scenario: An article about a memorial

- **WHEN** activities are requested for an article marked as a memorial context that has a country quiz and a quiet observation sheet available
- **THEN** only the quiet observation sheet is returned and the response states that the context is quiet

#### Scenario: An ordinary article

- **WHEN** activities are requested for an article that is not marked as a memorial context
- **THEN** quiet-mode and ordinary activities are both eligible

### Requirement: The passenger leads a car game

The product SHALL NOT offer a mode in which the driver plays. An activity for the `car` situation SHALL state before the round that a passenger leads it, and an activity that the driver can join by voice SHALL be marked as played aloud.

#### Scenario: A car quiz is opened

- **WHEN** a visitor opens an activity whose situations include `car`
- **THEN** a notice says that the passenger reads and operates the phone, before the first question

### Requirement: Web and app platforms with a two-release rollout

The catalog and activities SHALL be available on desktop web, mobile web, Android and iOS from the same contract. A new server address SHALL be accepted by the server in one release before any client uses it in a later release: the page-data address, the catalog reads and the activity documents SHALL each answer on production before the website or an app links to or requests them. On a platform where the section is not available yet, a link to `/games` SHALL open the website rather than a missing screen.

#### Scenario: The server release precedes the client release

- **WHEN** the client release that reads `/api/games/activities/` reaches production
- **THEN** the endpoint has already been answering on production since an earlier server release

#### Scenario: Links to activity pages

- **WHEN** the website starts linking to `/games/<slug>`
- **THEN** that address already answers 200 for published activities and 404 for unknown names on production

#### Scenario: A games link in an app without the section

- **WHEN** a user of an app build without the games screen follows a link to `/games`
- **THEN** the link opens in the browser instead of a not-found screen

### Requirement: Coexistence with the manifest of the first release

The media manifest at `/travel-games-media/manifest.json` and the files it references SHALL stay published and unchanged in shape for as long as shipped builds read them. Until the catalog API is on production, clients SHALL build the same activity entity from the manifest. Each activity imported from the manifest SHALL keep its manifest identifier as `legacy_id`. Files of activities SHALL stay in S3-backed storage with no copies in the frontend release or on the VPS.

#### Scenario: The API is not deployed yet

- **WHEN** the catalog API is not available on production
- **THEN** the catalog and the article embeds show the manifest activities through the same entity and the same cards

#### Scenario: An old build after the API launch

- **WHEN** a build that only knows the manifest opens the section after the API launch
- **THEN** it still loads the manifest and plays its decks, quizzes and coloring sheets

#### Scenario: The same activity in both sources

- **WHEN** a client has both the manifest and the API available during the transition
- **THEN** an activity whose `kind` and `legacy_id` equal the kind and identifier of a manifest entry is shown once
