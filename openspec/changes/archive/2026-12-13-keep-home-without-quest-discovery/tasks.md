## 1. Contract and regression evidence

- [x] 1.1 Inventory server loaders that read quest data and separate secondary blocks from quest pages.
- [x] 1.2 Add RED tests on the real Expo response scope: home discovery failure, healthy answer, quest-page refusal and request isolation.

## 2. Producer implementation

- [x] 2.1 Return the empty home discovery with `Cache-Control: no-store` and the degraded marker from the home view only.
- [x] 2.2 Run focused Jest and scoped static checks; keep client bundle sources unchanged.

## 3. Delivery-owner acceptance

- [x] 3.1 Complete the independent code-review gate on the full task diff.
- [x] 3.2 Probe the local SSR renderer with a failing quest API: `/` and an article answer 200 without the quest block and with `no-store`.
- [x] 3.3 After publication verify the deployed SHA and the normal home page and article: quest block present, cache headers unchanged.
- [x] 3.4 Run final OpenSpec validation and archive after acceptance.

## Final outcome — 2026-12-13

- Implementation `5ddfe8f6a` passed the independent audit (one P3 repair: the empty home discovery takes the loader locale) and the code-review gate with zero findings. Focused Jest 82/82; pre-push guards and related suites 607/607; scoped ESLint, typecheck and strict OpenSpec validation passed.
- Local SSR probe of revision `7063314f9` with a switchable quest API (publication 503, bare gateway 503, 404, dropped connection): `/` answered 200 with `Cache-Control: no-store` and `X-Metravel-Quest-Discovery-State: degraded`, the same title, H1 and article links, and only the quest block missing from the text; `/travels/golubaya-krynica` answered 200 with `no-store` and `X-Metravel-Travel-Graph-State: error`; `/quests`, `/quests/scenario` and `/en/quests` stayed 503. A browser load of the degraded home showed no hydration errors and the block requesting the catalogue itself.
- Publication of `7063314f94807de605720f80b8053ed092d3696a` took 257 seconds. Production: `/` 200 with the quest block (6 quest links), `Cache-Control: public, max-age=0, must-revalidate`, validator present, no degraded marker; the article 200 with graph state `available`; `/quests`, `/quests/scenario`, `/en/quests` and `/search` 200. No live fault injection was performed.
- Client-facing `no-store` and hiding the marker on `/` belong to nginx: backend #4049.
