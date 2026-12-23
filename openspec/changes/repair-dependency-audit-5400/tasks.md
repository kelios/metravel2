## 1. Diagnose and implement

- [x] 1.1 Reproduce exact CI failure and compare deployed manifest/lock; identify unique advisories and effective paths.
- [x] 1.2 Verify patched versions and actual upstream APIs; isolate candidate-specific compatibility probes.
- [x] 1.3 Integrate task-owned manifest, generated lock, scoped config and regression tests without audit-policy changes.
- [x] 1.4 Canonical install and strict audit pass (0 high/critical; existing accepted moderate/low only).

## 2. Acceptance

- [ ] 2.1 Re-run focused + full Jest on narrow jsdom26/parse5 8 candidate; historical jsdom29 evidence, superseded by full Jest CSSOM failure: focused merged regression tests (SSR, sanitizer, native HTML/SVG, PDF, Jest): 214 assertions across suites, including actual native adapters and print malformed UTF-16. Prior Android timeout passed isolated; baseline jsdom26 article fixture emits 8 same teardown logs vs jsdom29 4, no assertion failures or console suppression.
- [ ] 2.2 Revalidate on narrow candidate; prior jsdom29 candidate had frozen-lockfile normal postinstall, staged check:fast, TypeScript and Expo config validation; rebase to 20d25ffb64 non-overlapping, exact TypeScript/check:fast/audit all PASS.
- [ ] 2.3 Native Android/iOS Metro/Hermes and canonical web export/bundle budget on exact combined candidate.
- [ ] 2.4 Independent code review and scoped commit, then authorized release gates and post-deploy verification.
- [ ] 2.5 Archive this change only after accepted board gate.
