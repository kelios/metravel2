## 1. Source changes and validation

- [x] 1.1 Stabilize main catalogue and translated hub membership and country counts for cached, incomplete and refreshed responses. Preserve live personal fields and shared catalogue cache behavior.
- [x] 1.2 Reserve the conditioned first frame with the existing URL bootstrap and keep labels deferred. Localize the settled place-search tab title and test zero results.
- [x] 1.3 Document both sort states, implement their stable names, pressed state and check mark, and test them against existing catalogue order behaviour.
- [x] 1.4 Run targeted Jest, i18n/type/static checks, and independent code review and fix.
- [x] 1.5 Verify the corrective pass for the active row reserve and the visible country counts in raw HTML, including independent code review.

## 2. Testing

- [x] 2.1 Verify equal raw HTML and hydrated country counts on the published PL, RU and a second translated catalogue. Compare the discovery and compact membership locally or against the relevant live APIs during acceptance.
- [x] 2.2 Measure the initial/settled list position at 390 and 1440 px, test place plus search with zero results, and confirm the startup chunk remains at budget. Save screenshots and console evidence.
- [x] 2.3 Verify the visible mark, stable accessible name, touch and keyboard sort interaction on the published catalogue.
- [x] 2.4 Validate OpenSpec before archiving the accepted change. The change and its canonical specification both passed scoped strict validation.

## Validation evidence

- The formal check for the corrective revision passed 84 Jest suites and 870 tests. Log: `.codex-temp/s35-quests-catalog/review/corrective-final-formal-guard.log`.
- #3766, production `8c9544ded3ae970e39dbe68c7b0322611a8625bd`: across paintable frames on `/quests?city=1&slice=kids`, the list stayed at Y=266 px on 390×844 and Y=204 px on 1440×900. Both scenarios recorded zero list movement and zero list-body shifts. City search titles reflected 1 and 0 results on both widths. `__shared:quests-catalog` measured 13487 B Brotli against the 13489 B limit. Budget report: `.codex-temp/deploy/bundle-budget-v1-8c9544ded3ae970e39dbe68c7b0322611a8625bd-20261206T123418394Z-9cf01bba761be748.json`.
- #3767, same production revision: descriptive text in the raw HTML and the interactive Poland count before and after the compact request matched. PL was 75/75/75 at both widths, RU was 79/79/79, and EN, BE and UK each were 75/75/75 at 1440 px. Both corrective tickets passed all browser scenarios. Screenshots, console and request observations: `.codex-temp/s35-quests-catalog/acceptance/corrective-2026-12-06T12-36-01.321Z/summary.json`.
- #3737, production `170ec8bcb08baae2dcc740e551a3abc1def9dd20`: on `/pl/quests`, `Popularne` kept its accessible name as the visible check mark and `aria-pressed` switched false → true → false. Mobile touch and 44 px target passed. Desktop Enter, Space and focus retention passed. A second press restored the default result order. The Russian label also passed on `/quests`. Screenshots and browser report: `.codex-temp/s35-quests-catalog/acceptance/run-2026-12-06T12-00-29.489Z/summary.json`.
