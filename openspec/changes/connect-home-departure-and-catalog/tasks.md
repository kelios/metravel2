## 1. Implementation and code checks

- [x] 1.1 Align the home collection label and render supplied match evidence on the shared card (#3589).
- [ ] 1.2 Reuse the departure picker on home and reserve the row in each first-frame path. Verify the shared state and the localized radius label (#3599). The combined candidate exceeded the pinned homepage JavaScript size. The current #3589/#3674 candidate uses the existing departure behavior.
- [x] 1.3 Localize the general catalog heading and title and align the static shell and metadata (#3674).
- [x] 1.4 Run focused Jest, localization, type and lint checks and hand off #3589 and #3674 for independent review.

## 2. Acceptance

- [ ] 2.1 Verify the deployed #3589 and #3674 at 390 and 1440 px. Check the original collection destination, results with and without matching points, all five locales for the general catalog, and the Belarus-specific catalog.
- [ ] 2.2 Verify the #3599 production build budget and cold homepage CLS.
- [ ] 2.3 Verify the #3599 home-to-catalog and home-to-map sequence at 390 and 1440 px.
- [ ] 2.4 Archive the accepted change after all three tasks pass acceptance.
