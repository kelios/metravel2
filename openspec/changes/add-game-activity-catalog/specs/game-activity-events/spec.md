## Purpose

Defines the measurement of the games section: the funnel events from seeing a slot to finishing a round, and an anonymous server-side counter of opens and completions that is not limited by the web analytics loader or ad blockers.

## ADDED Requirements

### Requirement: Funnel event vocabulary

The section SHALL report the funnel `game_slot_impression` → `game_slot_click` → `game_open` → `game_start` → `game_complete`, plus `game_pdf_download` and `game_catalog_filter`. Every event SHALL carry `source`, and every event about one activity (`game_slot_click`, `game_open`, `game_start`, `game_complete`, `game_pdf_download`) SHALL also carry `activity_id` (the activity slug, or the manifest identifier for activities read from the manifest) and `kind`; `game_slot_impression` and `game_catalog_filter` describe a slot or a filter rather than one activity and SHALL NOT carry `activity_id`. Here `source` is one of `catalog`, `article`, `direct`, `slot`, `offline`, `qr`. Slot events SHALL also carry `placement`, `context_type`, `context_id` and, for the impression, `activities_count` and `kinds`; a click SHALL carry `position`. The events already sent by the first release SHALL keep their names, parameters and meaning. An impression SHALL be sent once per slot and context when the slot is actually shown. Events SHALL obey the visitor's analytics consent, and SHALL NOT carry a name, an age, or any parameter about a child; a catalog filter event for the age filter SHALL carry no value.

#### Scenario: A reader plays a game from an article

- **WHEN** a consenting reader sees the slot in an article, selects a quiz, answers the first question and finishes the round
- **THEN** one `game_slot_impression` for the slot is sent first, without `activity_id`, and then `game_slot_click`, `game_open`, `game_start` and `game_complete` are sent in this order with the same `activity_id`

#### Scenario: A slot with nothing to show

- **WHEN** a slot renders nothing because no activity matches
- **THEN** no `game_slot_impression` is sent

#### Scenario: Consent is declined

- **WHEN** a visitor who declined analytics plays a round
- **THEN** no funnel event is sent to web analytics

#### Scenario: A catalog filter is used

- **WHEN** a visitor selects a category or filter in the catalog
- **THEN** `game_catalog_filter` is sent with `filter`, `value` and `results_count`

### Requirement: Anonymous counter of opens and completions

The catalog source SHALL accept `POST /api/games/activities/{slug}/events/` with `event` (`open` or `complete`), `platform` (`web`, `android`, `ios`) and `source`, answer 204 without a body, and keep only a daily total per activity, event, platform and source. It SHALL NOT read or store cookies, account identifiers, session or device identifiers or addresses with a counted event, SHALL NOT expose the totals in a public response, and SHALL limit the request rate per network. An unknown or unpublished activity SHALL return 404, an invalid body 400, and an exceeded rate 429. A failed counter request SHALL NOT affect the game. Until the owner decides otherwise, a client SHALL send counter reports only when the visitor has given analytics consent.

#### Scenario: A guest opens an activity

- **WHEN** a client reports `{"event": "open", "platform": "web", "source": "catalog"}` for a published activity
- **THEN** the response is 204 and that day's total for the activity, event, platform and source grows by one

#### Scenario: An unknown event name

- **WHEN** a client reports `{"event": "share", "platform": "web", "source": "catalog"}`
- **THEN** the response is 400 and nothing is counted

#### Scenario: The counter is down

- **WHEN** the counter request fails or is rate-limited
- **THEN** the round continues and no error is shown to the player

#### Scenario: Consent is declined for the counter

- **WHEN** a visitor who declined analytics opens and finishes an activity
- **THEN** no counter request is sent

#### Scenario: Totals are not public

- **WHEN** a guest reads the catalog list or an activity detail
- **THEN** the response contains no open or completion totals
