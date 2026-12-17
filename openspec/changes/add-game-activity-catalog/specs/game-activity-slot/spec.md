## Purpose

Defines the single embed that offers game activities where the traveller already is — in an article, a place card, a quest page, a quest city and the trip planner — and the rules that keep it relevant, quiet when it has nothing to show, and cheap for pages without activities.

## ADDED Requirements

### Requirement: Activities for a context

Activities for a context SHALL be readable at `GET /api/games/activities/for/` with exactly one of `travel`, `point`, `place`, `quest`, `city` or `trip`, and SHALL be returned as `{ count, quiet, results }` with at most `limit` results (default 6, maximum 6), each carrying the card fields plus `match_level` and `match_target_id`. Results SHALL be ordered from the most precise match to the least for the given context — for an article or a route point `point`, `travel`, `place`, `country`; for a place `place`, then `point`; for a quest `quest`, `city`, `country`; for a quest city `city`, `country`; for a trip the article levels in route order, then `country` — with `universal` last; an activity SHALL appear once, at its most precise level. Activities without any binding SHALL be returned only when the request sets `universal=1`. A request with no context parameter, with more than one, or with a malformed identifier SHALL be rejected with 400. A well-formed identifier of an unknown or non-public target SHALL return 200 with an empty list.

#### Scenario: Activities of an article

- **WHEN** a client requests `?travel=201` for an article with a route-task set bound to the article, a coloring sheet bound to the article and a country quiz
- **THEN** the route-task set and the coloring sheet come first with `match_level` `travel` and the quiz follows with `match_level` `country`

#### Scenario: Two context parameters

- **WHEN** a client requests `?travel=201&quest=minsk-cmok`
- **THEN** the response is 400 with a message under `context`

#### Scenario: Unknown article

- **WHEN** a client requests `?travel=999999999`
- **THEN** the response is 200 with `count` 0 and an empty `results`

#### Scenario: A private trip

- **WHEN** a client without access to a planned trip requests `?trip=<id>` of that trip
- **THEN** the response is 200 with an empty list and discloses nothing about the trip

### Requirement: No activities, no block, no request

A slot SHALL render nothing and reserve no space when there is no activity to show or when loading fails, and the page it is embedded in SHALL remain fully usable. An article SHALL NOT make any game request unless its own data says it has activities: the article detail response SHALL carry `activities_count`, the number of published activities matched to the article, its route points or their places, and the slot SHALL request activities only when that number is greater than zero.

#### Scenario: An article without activities

- **WHEN** a reader opens an article whose `activities_count` is 0
- **THEN** no request to the games catalog or the games media is made and no games block or placeholder is rendered

#### Scenario: The catalog is unavailable

- **WHEN** the request for activities fails or times out
- **THEN** the slot renders nothing, the article text, map and gallery are unaffected, and no layout shift occurs above the first screen

#### Scenario: A place card is closed

- **WHEN** a visitor browses a list of places without opening a place card
- **THEN** no activity request is made for those places

### Requirement: Relevance rules of the slot

Outside the trip planner, a slot SHALL show at most three activities and a link to the whole catalog, SHALL be rendered only when at least one activity matches the context at the `point`, `travel`, `place`, `quest` or `city` level, and SHALL show a `country`-level activity only as an addition to such a match. Activities without bindings SHALL NOT appear in the article, place card, quest page or quest city placements. The trip planner section MAY list more activities within the read limit and, when no activity matches its route, SHALL show only activities without bindings with a note that the route has none of its own. In an interface language for which a text activity has no published translation, the slot SHALL show only language-neutral activities, while the catalog still lists the activity with its content language.

#### Scenario: Only a country quiz matches

- **WHEN** an article has no activity bound to it, its points or their places, and a country quiz exists
- **THEN** no slot is rendered in the article

#### Scenario: Five activities match

- **WHEN** five activities match an article
- **THEN** the slot shows the three most precise ones and a link to all games

#### Scenario: A trip without bound activities

- **WHEN** an owner opens the plan of a trip whose route has no activity bound to its articles, points or places
- **THEN** the planner section shows only activities without bindings and says that the route has none of its own

#### Scenario: Polish interface, Russian quiz

- **WHEN** a visitor with the Polish interface opens an article with a coloring sheet and a Russian-only quiz
- **THEN** the slot shows the coloring sheet and not the quiz

### Requirement: Placements

The slot SHALL be offered in these placements: a one-line entry at the start of an article and a section below the article text; a line in a place card, requested when the card is opened; the quest page before the start, the quest finale and the quest city page; and a section in the trip planner next to the packing checklist. The slot SHALL NOT be shown while a quest is being played. Every item SHALL lead to the activity's own address.

#### Scenario: An article with a coloring sheet

- **WHEN** a reader opens an article with a coloring sheet
- **THEN** a one-line entry appears near the start of the article and the full block appears below the text, before the link to the next article

#### Scenario: A quest in progress

- **WHEN** a player is on a quest step
- **THEN** no games slot is shown until the finale

#### Scenario: A trip with two articles on the route

- **WHEN** an owner opens the plan of a trip whose route contains two articles with activities
- **THEN** the planner section lists activities of those articles and may add general sets for the road
