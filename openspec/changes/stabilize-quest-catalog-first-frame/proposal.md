## Why

On `/pl/quests`, Poland's count changes from 79 in the server document to 75 after hydration (#3767). A direct URL such as `/quests?city=1&slice=kids` inserts the active-condition row late. The same catalogue's tab title does not distinguish an empty city search (#3766). The sort button communicates its active mode visually by color (#3737).

## What Changes

- Use a single published member set and city data for the main catalogue and translated hubs through hydration and list refetches.
- Reserve one row before the first paint of a multiple-condition URL and add the settled result count to the tab title for searches within a city or country.
- Give sort buttons a check mark, stable localized accessible names, and a pressed state.

## Capabilities

### Modified Capabilities

- `quest-catalog-sidebar`: Stable country counts, conditioned entry geometry, and accessible sort state.

## Impact

- Platform impact: desktop web and mobile web for pre-paint and tab titles. The condition strip uses the same horizontal scroll on mobile web, Android and iPhone. The shared sort buttons retain native selected semantics and touch layout.
- Localization impact: all current locales. RU/BE/UK/PL/EN each have a result title; existing sort labels are reused.
- Dependencies: the existing locale discovery and compact catalog responses. No API additions or migrations.
- Fallback/mock policy: a view without a locale snapshot follows the existing list contract. Tests use fixtures and the acceptance gate uses the real deployment.
- SEO retains the canonical document, metadata for unfiltered entry, and robots behavior. The focused result tab title changes. Accessibility adds a visible mark and pressed state. The startup chunk must stay at the existing baseline and condition labels stay deferred. No security or analytics contract changes.
- Preserve catalog navigation, restoring and removing conditions, sorting, personalization, and offline behavior. Quest content, indexing policy, and server changes are outside this task.
- Open questions: none for source implementation. Exact live differing members and first-frame metrics will be captured in testing.
