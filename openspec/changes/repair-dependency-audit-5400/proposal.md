## Why

#5400: CI `dependency-audit` 51303704480 failed with 19 high, 0 critical, 104 moderate and 2 low records. Production 9a1282d and initial origin/main e4c873dd have identical yarn.lock and dependency inputs; the newly reported advisories block subsequent releases independent of quest changes. No change to the security gate or exception list is permitted.

## What Changes

- Upgrade vulnerable dependencies with published fixes: direct parser/sanitizer/types, scoped native DOM and SVG selector families, plist/XM DOM and Jest/jsdom parse5 family, and compatible hono lock refresh.
- Preserve the exact web serializer escape-only alias (#4442) despite Yarn hoisting changes; add actual and synthetic scope regression tests.
- Adapt Jest ESM transforms and real Node MessagePort for updated test environment; remove only the tr46 patch already incorporated upstream. Existing product assertions remain.
- Scope: dependency manifests/lock, Jest and Metro compatibility config/helper, targeted tests and these artifacts. No quest content, application product behavior, audit policy, accepted exceptions, release workflows, budget thresholds or production settings.

## Capabilities

No new or modified product capability; preserve the existing user-facing contracts. `skip_specs: true` avoids artificial product specs for this dependency-security migration.

## Impact

Web SSR and rich text, PDF export, native HTML/SVG, Expo/iOS project tooling and Jest are affected. Production user flows, locale content, API and routing must be unchanged. The change remains unaccepted until relevant build, quality, and rollout gates pass.
