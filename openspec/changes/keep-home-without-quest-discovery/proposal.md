## Why

On 12.12.2026 the home page answered 503 to Googlebot, YandexBot, the uptime monitor and Facebook while the quest publication was unavailable (#3921). The home route loader `loadQuestDiscovery(request, 'home')` refuses the whole document with `publicRouteError(503)` when the discovery answer is missing or unusable, although quests are one block of many on that page (#3927, owner decision 13.12.2026).

## What Changes

- The home view of the quest discovery loader stops refusing the document: on any discovery failure it returns an empty home discovery, so the route keeps its server-rendered layout (`view: 'home'`), the quest block is not rendered and reads the catalogue itself after hydration.
- That response carries `Cache-Control: no-store` and `X-Metravel-Quest-Discovery-State: degraded`, so the incomplete document is not stored by the SSR proxy cache.
- The catalog, scenario and language-hub views keep their 503/404 refusal: there the quests are the page.
- Inventory of secondary quest blocks in server loaders: the home page (changed here) and the article link graph (`travelLinkGraphLoader`, already degrades with `no-store`; two transport regression tests added). `/search` and `/user/<id>` request no quest data. `/quests*` and quest pages are primary and out of scope.
- Non-goals: backend, nginx, the gateway's own eligibility answers (#3926), the quest catalogue and quest pages, client bundle code, copy and i18n.

## Capabilities

### New Capabilities

- `home-quest-discovery-render-state`: the home document survives an unavailable quest publication and marks itself as not storable.

### Modified Capabilities

None.

## Impact

- Affected source: server-only `components/quests/runtime/questDiscoveryLoader.ts`; a type-only field in `utils/questDiscoveryWire.ts`; focused tests.
- API/data: one renderer response header and `Cache-Control: no-store` on the degraded home document; the loader payload keeps the shape the route boundary already reads, with zero rows and `degraded: true`. Public API fields are unchanged.
- Platform impact: desktop web and mobile web server HTML; Android/iOS none.
- Localization impact: none.
- Performance: no client code changes, browser bundle pins untouched; no new fetch.
- Backend dependency: nginx replaces the renderer `Cache-Control` and adds its own validator for `/`; hiding the marker and answering the browser with `no-store` for a degraded home document is the linked backend task #4049. Storage in `metravel_ssr` is already prevented by the upstream `no-store`.
- Fallback/mock policy: no placeholder data; the block is simply absent. API failures are mocked only in unit tests; production acceptance checks the normal home page.
