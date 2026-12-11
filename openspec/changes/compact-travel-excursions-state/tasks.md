## 1. Implementation

- [x] 1.1 Keep the bounded preview height stable across pending, unavailable and ready phases. Make the ready selection scrollable and keyboard accessible.
- [x] 1.2 Cover stable preview geometry, scroll affordance, readiness, timeout and request changes in focused tests. Run excursion and measured-flow Jest tests, lint, `npm run test:i18n` and `git diff --check`.
- [ ] 1.3 Review and fix the complete source diff before runtime validation.

## 2. Testing

- [ ] 2.1 Verify live offers, the 3.5-second delay, 503 and unsupported-country controls against both 390×844 and 1440×900. Record dimensions, scroll position, attributable CLS, console, screenshots and access to the final offer by touch and keyboard. Check the adjacent quest embed and run `yarn verify:slider` and `yarn verify:slider-perf`.
- [ ] 2.2 Verify the locale state and confirm the section anchor and adjacent Map/Points controls. Run `openspec validate --all` before archive.
