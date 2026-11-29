## Why

On the November 29 production graph, the shared chunk planner delivers 125,619 raw bytes of unrelated factories to the home route. Its baseline is 481,247 Brotli bytes against the 478,020-byte cap, leaving publication dependent on a later split.

## What Changes

- Plan shared chunks so routes with eager Brotli ceilings receive only factories they need while all eager request pins remain satisfied.
- Confirm the unrefined home budget in a canonical build-only run and verify the deployed revision and scripts on production.
- Keep route and feature behavior, dependency closure, existing ceilings and the later refinement safeguard. Product code, native releases, and cap increases are out of scope.

## Capabilities

### Modified Capabilities

- `web-startup-payload-budget` gains a delivery requirement for routes with eager byte ceilings.

## Impact

- Platform impact is desktop web and mobile web through the shared production exporter. Localization impact is none.
- Visitors download less unrelated JavaScript on home and benefit from fewer release failures when other routes change.
- The affected code is the granular merge planner and its regression tests. Existing budget configuration and SSR export are dependencies. Acceptance uses the recorded real graph and the canonical production pipeline with no mock substitute.
- API and data, SEO metadata, accessibility, security and analytics have no direct impact because the change is limited to script grouping and delivery. Performance is verified by factory ownership and exact request and byte counts.
- The investigation must establish a feasible plan under existing limits. Any cap increase needs the owner's separate decision.
