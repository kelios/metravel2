## 1. Implementation

- [x] 1.1 Remove automatic browser geolocation at document and map startup while retaining normal data and tile preload safety.
- [x] 1.2 Localize the starting area and use the existing city selector. Preserve named-area restoration.
- [x] 1.3 Add geolocation and preload regressions. Run targeted Jest and the localization suite.

## 2. Testing

- [ ] 2.1 Verify the live map at 390 and 1440 px: clean entry, no early GPS request, denied explicit request, city picker, Kraków followed by reload and return, and adjacent filters/route controls.
