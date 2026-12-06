## Why

The entry Brotli ceiling is an exact pin of a retained canonical measurement (#3374). It has no spare bytes by contract, so any honest change of shared modules that adds a few hundred compressed bytes stops production publication until a re-pin (29.11.2026, `12d91ead9`, #3532). On 05.12.2026 the spare was 163 B without the assistant flag and 18 B with it, and that spare is only the difference between the reference build and lighter current code. The owner decided on 06.12.2026 to introduce an explicit allowance (#3680, item 4). This reverses the "no headroom" wording of #3374 and #3451 for the entry chunk only.

## What Changes

- Add an opt-in `brotliHeadroomBytes` field for a named chunk row in exact mode. The guard compares delivered bytes with the pin plus the headroom.
- Keep the pin equal to the calibration reference. The allowance is a separate reviewed field, bounded by 1024 bytes in the guard and fixed at 512 bytes for `entry` by the release contract test.
- Keep the entry pin plus headroom below the recorded 233211 B baseline of #3374.
- Print the pin and the headroom separately in the guard output and preserve the headroom on budget regeneration.

## Capabilities

### Modified Capabilities

- `web-startup-payload-budget`: exact chunk pins may carry an explicit owner-approved headroom; the home route pin and all other budgets keep their existing comparison.

## Impact

Scope covers `config/bundle-budget.json`, `scripts/guard-bundle-budget.js`, guard and release contract tests, `docs/WORKFLOW_OPERATIONS.md` and Problem Memory. Product behavior and localization have no impact. Reverting the change restores the zero-spare entry check.
