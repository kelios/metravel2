## Why

A reader deciding whether to go needs dated answers about dogs, season, tickets and access. The article text mixes them with a personal story and shows neither a check date nor what is unconfirmed. The backend now stores reviewed records for eight own routes (#4414); nothing shows them.

## What Changes

- Show one compact "Access and rules" block in the article's map section when the detail API returns a valid `access_decision_v1`.
- Label an official check (date and source), our own visit and an unconfirmed fact separately.
- Open the record's public start point on the article map.
- Leave the field out of the last-known-good detail copy, because only the server knows when a claim expires.

## Capabilities

### New Capabilities

- `travel-access-decision-card` defines when the block appears, what it states and its actions.

### Modified Capabilities

## Impact

- Platform impact: shared (desktop web, mobile web, Android, iOS). No platform-specific branch except the web link element.
- Localization impact: all current locales for labels and dates. Record text stays in the article's language.
- Dependencies and fallback policy: backend #4414 behind `TRAVEL_ACCESS_DECISION_V1_ENABLED`. No field, an unknown version or any contract violation renders nothing.
- Impact summary: no new request, URL, SEO metadata or analytics event. The server render never carries the field.
- Out of scope: article text, FAQ, other routes, record translation.
- Open questions: none.
