# Testing Guide

Canonical policy reference: see [docs/RULES.md](./RULES.md) for mandatory project-wide development and governance rules.

## Risk-based validation and evidence reuse

### Validation selection gate

Apply this gate before dispatching a platform tester or opening its runbook,
checking devices/binaries/stamps, building/installing, or running runtime probes.
Product `Platform impact` and the list of supported surfaces are not a test plan.

1. Inspect the whole still-unaccepted task-owned change, including committed
   work and fixes since the last accepted evidence. Trace the actual changed
   implementation/branch and its consumers; separate web/native components do
   not imply that changing one changes the others.
2. Name the changed observable contract and assertion. Choose the nearest
   sufficient layer using the matrix below. Every additional target/locale must
   expose a distinct changed boundary or satisfy an explicit current QA gate.
   Shared imports, product parity and a platform name in an old card are not
   such a boundary.
3. Reuse compatible passing evidence and record its invalidation condition.
   Reconcile an inherited Task Contract/Done gate with this decision before
   execution: refine an unjustified old matrix with a reason and the remaining
   required checks. A request to finish a card does not turn its historical
   platform list into a current explicit full-QA/release instruction. Routine
   refinement needs no new owner approval; preserve actual user requirements.
4. Only then dispatch testers and prepare the selected target. A native tester
   receiving no justified native target returns the missing selection to the
   caller before device inventory, stamp or build. An absent/stale binary cannot
   add a target; native stamp/capability/store gates remain mandatory once that
   target is legitimately selected.

A short record is enough:

`Changed contract → assertion → required checks/targets → reused evidence →
omitted targets/reason → retest trigger`.

A current explicit request for full QA, a particular native surface, release
matrix or exact candidate remains in scope even without a source diff. Do not
use this gate to weaken that request or replace required native/capability
evidence with web evidence. Current means still applicable, including an explicit
human request from an earlier turn that has not been cancelled or superseded;
it does not mean only the latest message. An old agent-authored platform list or
inherited handoff alone is not such a human request.
If setup fails, keep the required result `NOT TESTED`, preserve the first state
and fix only the selected target's concrete prerequisite within the existing
retry/operation limits. A web environment failure does not authorize device QA,
another platform's rebuild or an unrelated full sweep.

| Changed contract | Required verification |
| --- | --- |
| New or changed shared business logic | A focused behavior/regression test at the nearest reliable layer; one representative runtime flow when integration needs proof |
| Responsive layout, geometry, visual states, touch or keyboard behavior that differs by viewport | Mobile web first, then desktop web, with assertions, screenshots and console/network evidence for the changed states |
| Shared behavior or copy/content with unchanged rendering and platform boundaries | One representative web flow when runtime evidence is needed; no duplicate mobile-web, Android or iOS run of the same contract |
| Separate Android/iOS implementation, native integration or platform-specific behavior | The affected platform's emulator/simulator; add the other OS only if its implementation or boundary also changed |
| Hardware, OS/provider integration or a failure that a simulator cannot establish | The relevant physical device and capability; do not expand to unrelated devices or flows |
| Explicit full QA, store/release candidate or exact TestFlight gate | The assigned release matrix and exact evidence layer; a narrow task does not silently acquire this matrix |

Preserve cross-platform product parity even when only one representative test
is needed; select evidence through the gate above.
For localization/content, validate all affected resources, structure and answer
contracts at the data/code layer. Add runtime locales for distinct risks such as
long text, plurals, formatting, fallback, RTL or platform-specific persistence;
do not replay the whole flow on five locales and every OS by default.

Reuse a passing result when its assertions still cover the requirement and the
relevant source/data, dependencies, backend contract, flags, environment and
evidence layer remain compatible. Record the original result and this comparison;
an unrelated commit or deploy alone does not invalidate it. A relevant change,
failed assertion, new risk or explicitly assigned release gate requires the
affected retest, not an automatic restart of every passing suite.

After a deploy, verify the actual source/release identity and a narrow smoke of
the changed published surface, assets and required API. Reuse compatible local
behavior evidence instead of replaying the full local suite on production.
Production-only SSR/SSG, cache, embedded configuration, media, performance and
production incidents still require their exact live-URL probes and before/after
measurements. Local evidence never proves those production-specific claims.

The handoff lists checks run, evidence reused, deliberate omissions with reasons,
and what change would invalidate the result. An omitted redundant check is not a
disabled test or an unproved required gate. `SKIPPED`, zero tests and unavailable
evidence remain neither `PASS` nor a reason to bypass operation locks.

## Default verification target and local-stack preflight

- Before review, source checks and development use this machine's **local
  stack**: Django on `http://localhost:8000` and Expo web. Board-task acceptance
  after review/push/deploy uses production as specified by
  `docs/WORKFLOW_OPERATIONS.md` → «3.3.1 Production-target validation and task
  closure». Native runs declare the API actually used by the installed app;
  editing `.env` does not retarget an installed release. The dev stand
  `192.168.50.36` still requires an explicit owner request.
- **Update the backend before the first local runtime probe of a testing session.**
  Production-only smoke does not require starting or refreshing a local stack. The
  local checkout drifts silently while the API keeps answering `200` (measured
  2026-08-29: 26 commits behind `origin/master`, six unapplied migrations), and
  a stale backend produces false frontend defects that end up on the board.

  Use the clean-checkout fast-forward procedure in `docs/WORKFLOW_OPERATIONS.md` §3.0. Coordinate an active backend checkout before starting a local probe.

  Then apply migrations if the range touched `migrations/`, run
  `uv sync --frozen --dev --no-install-package gdal` if it touched
  `pyproject.toml`/`uv.lock`, and restart
  `bash /Users/juliasavran/Sites/metravel/run-backend.sh` — the dev server
  reloads code, but not migrations or containers.
- Readiness is proven by probes, not by "the page opened": backend HEAD equals
  `origin/master`, `showmigrations --plan` reports zero unapplied migrations,
  `http://localhost:8000/api/travels/` returns `200`, and `.env` still holds
  `EXPO_PUBLIC_API_URL=http://localhost:8000` with `EXPO_PUBLIC_IS_LOCAL_API=false`
  — `build-prod.sh` copies `.env.prod` over `.env`, so a frontend that silently
  talks to production is the normal state after a prod deploy. `npm run
  local:preflight` (or `node scripts/local-stack-preflight.js --api <url>` for a
  backend on another port) runs these probes and also refuses a backend port
  published by a docker container instead of the host runserver (#3846). Exact commands:
  `docs/WORKFLOW_OPERATIONS.md` → «3.0 Локальный стек и обновление бэкенда перед
  тестированием».
- Known local-stack limits are not defects: S3 is the `metravellocal` bucket, so
  media of older production articles 404 (use your own test article), and there
  is no SSG shell, production cache or production nginx — performance, LCP/CLS
  and SEO claims about production still require production evidence per
  `docs/WORKFLOW_OPERATIONS.md` → «3.3.1».

## Platform-scoped validation and board status

- `review` is a code-only stage: diff/source inspection plus relevant static
  guards, lint, type checks, and focused unit tests. Browser/API runtime,
  simulator, physical-device, and TestFlight evidence is collected only after
  the reviewed commit enters `testing`.

- Select platforms, viewports, locales and reusable evidence through
  `Risk-based validation and evidence reuse` above. Responsive UI changes need
  mobile-web then desktop-web evidence; unchanged shared behavior does not.
  Android/iPhone/iPad parity remains a product/design invariant, not an automatic
  device gate. Native-specific cases use the affected emulator/simulator first;
  hardware and exact release requirements select physical/TestFlight evidence.
- Backend/API/server tasks are accepted through the strongest available
  backend evidence: source/config inspection, tests already supplied by the
  backend owner, HTTP/API probes, payload/mutation checks, logs and temporal
  observation. Client-device evidence is not a backend Done gate; any required
  platform-specific client integration is accepted in a linked `area=front`
  task.
- A failed in-scope check that requires implementation work returns the task to
  `todo` with the concrete defect in a comment. A validation-only gap does not.
  A still-running temporal gate, such as a 72-hour observation window, remains
  in `testing`. Irrelevant or out-of-scope device evidence does not block
  `done`; if every in-scope check passes and no work remains, close the task.

## Native scenario automation and recording readiness

The test author owns executable native regressions; the platform tester owns
runtime acceptance; the recorder captures an already passing scenario. Store
and exact TestFlight gates remain in WORKFLOW_OPERATIONS §3.2.1. Do not turn a
recording task into repeated exploratory taps, driver rewrites or app debugging.

1. **Before review:** map the requested behavior to a tracked scenario and
   postconditions. A newly found regression gets a test at the nearest reliable
   layer; native-only interaction needs native assertions, not only a web test.
   Include negative/error/retry and open → close → reopen states when relevant.
   Setup, fixture IDs, expected account role, locale and cleanup are explicit.
2. **In testing:** run the smallest affected suite. Maestro supports Android
   targets and iOS simulators here; physical iPhone/iPad uses the existing
   XCTest helper. Web, simulator and physical evidence are distinct. One owner
   leases a target; read the active-session/process/lock state before use.
   The runner lock does not retroactively protect an older handwritten helper.
3. **Rehearsal:** prepare the same scene actions and assertions on the required
   installed candidate. Bind version/build, source/provenance, backend, locale,
   account role, device model, scenario hash and helper identity. Reuse passing
   unchanged results within 24h; changed inputs invalidate only affected scenes.
   A regression from a pre-opened screen is partial coverage, not a full
   registration/moderation/deletion scene. Verify binary/TestFlight provenance
   separately; an environment variable does not attest the installed source.
   For asynchronous mutations, wait for the explicit final acknowledgement or
   other committed-state postcondition before capturing success. Optimistic
   counters, selected states and fixed sleeps do not prove completion. Correlate
   request/response and capture timestamps when diagnosing missing feedback;
   pending state must not show success, and rejection must exercise rollback or
   retry. A screenshot taken before the response cannot establish a missing
   success message. Keep this wait bounded and preserve the first failed state.
4. **Before physical Apple capture:** run `npm run recording:ready -- <plan.json>`.
   Every scene in this bounded batch needs a fresh matching physical rehearsal.
   For App Review the scenario must explicitly declare `completeReviewScenes`
   and the plan uses `purpose: "app-review"`, `candidate.origin: "testflight"`.
   No current partial regression declares complete App Review coverage. This
   gate therefore refuses to promote them into completed Apple scenes.
   Web/Android/simulator capture uses its own passing target-specific executable
   scenario report and identity checkpoint; do not send those reports to this
   physical-only gate or substitute them for physical evidence.
5. **Capture:** prepare commands, input/canary/account and output before asking
   for unlock. Readiness once per batch; capture one scene, first successful
   take is final, no repeated XCTest after capture. Aim for 30–90s footage and
   ≤3 min per prepared scene. A failed product assertion ends that attempt:
   preserve evidence → implementation → regression → review → narrow retest.
   Two identical operational failures without a changed precondition require
   the exact connect/unlock/trust/login/environment unblock. Changing driver or
   debugger does not reset this budget. Never change auto-lock/security settings.
   Screen recording: Xcode 27.2 writes it as a system attachment that the helper
   deletes after a passing run. For a capture run set `IOS_QA_KEEP_RECORDING=1`
   (or pass `--keep-recording`): the helper keeps the attachment, exports it with
   `xcresulttool export attachments` into `<evidence>/attachments/` and lists the
   video hashes in `report.json` → `recording` (the run fails if no video was
   kept). It is rejected together with `QA_PRIVATE_INPUT=1` or
   `IOS_QA_ATTACHMENTS=none`; those runs keep nothing. Tracked production
   scenarios for the 1.0.6 video live in
   `tools/ios-device-uitests/scenarios/app-review/prod/<scene-id>.json`; the plan
   file names the same path and a `report.json` of the matching `--rehearsal`.
6. **Resume/cleanup:** save completed scene IDs, exact inputs, first failed step,
   artifact paths and next command in the ignored batch checkpoint. Rerun only
   changed/failed scope; do not restart catalog/Home/account setup without a
   stated reason. Complaint/account/block cleanup follows WORKFLOW_OPERATIONS
   §3.1.1; it is part of the scenario even on failure. Final video/privacy and
   App Review manifest verification remain separate from rehearsal readiness.

### Apple video: E2E before capture

For new Apple recordings, use these stages in order. The director owns the
handoff; the test owner proves the scenario; the recorder executes it; the
editor and packager process the evidence. Owner-recorded fallback follows the
same prepared scenario and does not waive the pre-capture E2E requirement.

| Stage | Required result | Failure route |
| --- | --- | --- |
| Prepare and test | Each assigned scene has a complete tracked executable flow, replayable fixture recipe, business assertions and passing E2E report on the assigned evidence layer | Missing coverage or product failure goes to test/implementation owner before capture |
| Freeze | Matching exact-candidate readiness passes; save the frozen capture handoff below | Missing, stale or mismatched proof stays in preparation |
| Capture | Execute the frozen actions and assertions once, with continuous capture of every public action | First failed assertion or unexpected UI stops capture and preserves evidence |
| Edit and package | Source hashes, transparent cuts, video/privacy review and required-scene coverage | Repair only the failed export/segment/package item; never restart the whole route |

A full passing assertion-bearing E2E run can also be the rehearsal; do not run
the same scene again just to rename that result "rehearsal". The existing
physical gate consumes the matching XCTest `--rehearsal` report. A prose catalog,
static check, mocked API test, optimistic state, screenshot or `SKIPPED` is not
that pass. Keep lower-layer tests for business permutations; require actual
native E2E for the device interaction shown in the assigned scene. Private-input
canary and public assertions remain separate; a public segment alone cannot
claim the complete auth/register/delete flow.

Save one ignored `<out>/capture-handoff.json` before capture. It is an operational
handoff, not a new runner schema. It references the existing gate's `plan.json`
and contains:

- candidate/source/provenance, device model/OS, backend, locale, account role and
  driver identity; no credentials, emails or device identifiers;
- each scene id, tracked script path and SHA-256, passing E2E report and final
  business assertion, named screenshot checkpoints and expected end state;
- tested setup/reset/cleanup recipe, fixture baseline and fresh disposable-account
  recipe where E2E consumed the previous account; bind the role/recipe, not secrets;
- exact capture and runner commands, public start/stop boundaries, planned private
  cuts, output paths and a per-scene capture timeout (normally 90s; a longer
  boundary needs the measured E2E duration/reason recorded before capture);
- completed/failed scene ids and artifacts, readiness inputs, first failure,
  elapsed capture time, attempts per cause and exact next command.

Both the E2E proof and capture command reference the same frozen script hash.
The recorder still executes its bounded assertions: a last-frame success cannot
supersede a failed assertion. Prepare capture-source/driver/input readiness
before asking for unlock, then unlock only the next active device. Do not hold
an idle second device unlocked. Helper startup before the first user action is
preparation; trim an intact leading/trailing idle interval with source timecodes
rather than reshooting. Never cut away an in-flow failure, required wait or
missing action to imply success. Record a necessary private/setup interruption
as an explicit segment boundary.

The first product failure ends that capture attempt: checkpoint → test owner →
regression/fix/review → passing affected E2E → updated handoff. No selector
invention, coordinate guessing, debugger/CDP probes, helper rebuilds or app fixes
inside the capture role. A capture-only fault permits one retake of the affected
scene after its cause is corrected. Two identical operational failures without
a changed precondition stop that cause with the exact unblock; the checkpoint
budget carries across new agents, tools and resumed chats. Do not recheck a scene
merely because a new actor took over. Reuse matching successful E2E/readiness
within the existing 24h limit and recorded footage for the same exact candidate;
a changed input invalidates the affected proof, not unrelated completed work.

### Commands and budgets

Static validation does not access a target:

```bash
npm run e2e:native:check
IOS_QA_DEVICE=<selected-device-id> npm run e2e:ios:device -- --validate @tools/ios-device-uitests/scenarios/travel-sections-close-reopen.json
```

XCTest API types can also be checked before device access with the installed
simulator SDK (this does not launch a simulator, sign or install a helper):

```bash
METRAVEL_QA_XCODE=$(xcode-select -p)
mkdir -p .codex-temp/ios-typecheck-cache
swiftc -typecheck -swift-version 5 -sdk "$(xcrun --sdk iphonesimulator --show-sdk-path)" -target arm64-apple-ios15.1-simulator -F "$METRAVEL_QA_XCODE/Platforms/iPhoneSimulator.platform/Developer/Library/Frameworks" -I "$METRAVEL_QA_XCODE/Platforms/iPhoneSimulator.platform/Developer/usr/lib" -module-cache-path .codex-temp/ios-typecheck-cache tools/ios-device-uitests/MetravelDeviceUITests/RunScriptTests.swift
```

Runtime commands belong only to `testing` after the operation gate; substitute
actual installed identity and explicitly selected target (never commit its ID):

```bash
npm run e2e:native -- --suite guest-smoke --platform ios-simulator --device <simulator-id> --account guest --locale ru --api-url <actual-api-origin> --version <installed-version> --build <installed-build>
# Same entry point: --platform android; quest-regression/recommendations are Android-only.
IOS_QA_DEVICE=<selected-device-id> npm run e2e:ios:device -- @tools/ios-device-uitests/scenarios/travel-sections-close-reopen.json modal-reopen
```

Maestro suites live in `e2e/maestro/suites.json`; each flow is bounded to 150s,
whole suite to 600s, no automatic action retries. Missing/skipped/failed JUnit
cases fail. The report distinguishes declared API origin/workspace source from
verified installed version/build. Current text selectors support RU only.

Physical JSON supports `waitUntil`/`assert` with exactly one `id` or exact `text`
selector and `state: exists | absent | hittable | value | count`. Example:
`{"op":"waitUntil","id":"travel-sections-sheet","state":"hittable","timeout":5}`.
`tapId`/`tapText` reject ambiguous matches; scrolling is bounded to three swipes.
`run.sh` validates before `xcrun`, requires `IOS_QA_DEVICE`, writes unique ignored
run directories and never overwrites old evidence. Budget defaults to 300s,
`IOS_QA_BUDGET_SEC` allows 10–600s. The helper uses `build-for-testing` once and
`test-without-building` only when source/Xcode/target and product hashes match.
There is no implicit `-allowProvisioningUpdates`; setting
`IOS_QA_ALLOW_PROVISIONING_UPDATES=1` still requires existing exact authority.
Private input/canary remains a separate diagnostic stage with recording stopped.

For a physical rehearsal add `--rehearsal`, use a tracked object scenario
`{id, layer:"physical-ios", steps:[...]}`, and supply non-secret metadata:
`IOS_QA_CANDIDATE_VERSION`, `IOS_QA_CANDIDATE_BUILD`, `IOS_QA_CANDIDATE_SOURCE`
(full SHA), `IOS_QA_CANDIDATE_ORIGIN`, `IOS_QA_API_URL`, `IOS_QA_LOCALE`,
`IOS_QA_ACCOUNT_ROLE`, `IOS_QA_DEVICE_MODEL`. Arrays remain diagnostic-only.
Raw credentials, user emails and target identifiers never belong in a plan or
report. Store them only in the existing private-input channel when authorized.

A recording plan (ignored JSON, paths relative to it) contains:

```json
{
  "schemaVersion": 1, "purpose": "regression",
  "candidate": {"version":"<version>","build":"<build>","source":"<full-sha>","origin":"development"},
  "environment": {"apiUrl":"<actual-origin>","locale":"ru","accountRole":"guest","deviceModel":"<model>"},
  "runnerFingerprint": "<from-rehearsal-report>",
  "scenes": [{"id":"travel-sections-close-reopen","path":"<tracked-scenario.json>","report":"<rehearsal-report.json>"}]
}
```

The gate rejects failed/diagnostic/simulator/stale evidence, edited scenarios or
helper source, changed candidate/environment and incomplete scene coverage. It
validates evidence consistency; it does not verify video privacy, network
transport or a cryptographic installation attestation.

### Coverage and audit baseline (2026-10-15)

| Surface | Tracked automation | Remaining requirement |
| --- | --- | --- |
| Android / iOS simulator | Guest guard, login/registration consent toggle | Actual provider-disabled semantics, all providers, activation, session and deletion |
| Android | Quest reviews close/reopen, intro points, GPX share; seeded recommendation shelves | Run selected suite on actual candidate; current selectors RU only |
| Physical iOS | Travel sections close/reopen with presence/absence/hittability assertions | Starts on a prepared detail screen; does not prove a complete App Review scene |
| App Review required scenes | Descriptive catalog `.codex/skills/metravel-app-review-evidence/scenes.json` | Complete scripted login/register/delete, report all UGC types, block/feed restoration, native feedback and error/retry, IPv6 and candidate attestations |

No complete App Review scene is currently claimed by the native suite manifest.
The catalog is a requirements inventory, not an executable suite. The outstanding
physical/menu scenarios in session 2137 remain that session's scope. A static
`--check` or mocked runner test is never reported as an application e2e pass.

The web suite also has evidence boundaries: `e2e/auth-logout.spec.ts` exercises
live email login/profile/reload/logout and cookie handling, but belongs to the
separate `live-contract` suite, excluded from default by
`scripts/e2e-suite-classification.js`. `auth-smoke` covers browsing;
`google-signin.spec.ts` mocks the SDK and sign-in API, and `trust-safety.spec.ts`
mocks report APIs. These do not prove real OAuth, all UGC types or device sheets.
The 2026-10-15 inventory found no complete registration → delivered activation
mail → sign-in or account-deletion web e2e. Require the assigned real contract
and native interaction checks before recording, rather than inferring them from
a green default suite.
Reuse existing focused unit/Playwright assertions for consent, validation,
block/cache and retry permutations. Native gates add actual modal dismissal,
feedback visibility, reopen, keyboard/accessibility and system integration;
they do not repeat every already-covered business permutation on each device.

## Governance commands

Run canonical governance checks from repo root:

- `yarn governance:verify`
- `npm run governance:verify`
- `yarn guard:external-links`
- `npm run guard:external-links`
- `yarn guard:cli-contract`
- `npm run guard:cli-contract`
- `yarn guard:text-row-sizing`
- `npm run guard:text-row-sizing`
- `yarn guard:locale-number-format`
- `npm run guard:locale-number-format`
- `npm run guard:themed-colors`
- `npm run guard:type-debt`

## Local selective checks

Use the same changed-file selective rules locally before a full run:

Before/during `review`, use only type/static checks, guards, and Jest commands.
`check:e2e:changed` and the e2e portion of `check:preflight` run only in
`testing`. The `review → testing` push is the one exception for the wrapper:
`PREFLIGHT_SKIP_E2E=1 git push origin HEAD:main` (release session) keeps its static/unit/guard portion
and suppresses Playwright.

- `npm run typecheck`
- `npm run typecheck:e2e`
- `npm run check:fast`
- `npm run check:fast:dry`
- `npm run check:fast:json`
- `npm run check:preflight`
- `npm run check:preflight:dry`
- `npm run check:e2e:changed`
- `npm run check:e2e:changed:dry`
- `npm run check:e2e:changed:json`
- `npm run check:changed`
- `npm run check:changed:dry`
- `npm run check:changed:json`
- `node scripts/run-local-selective-checks.js --base-ref origin/main --dry-run --json`

Behavior:

- `typecheck` is the production TypeScript audit; `typecheck:e2e` is the non-emitting Playwright contract check for every `e2e/**/*.ts` file;
- `guard:type-debt` compares production `as any`, TypeScript suppression and ESLint-disable counts against `scripts/type-debt-baseline.json` per domain and per file. Any increase fails. `guard:type-debt:update` is reserved for an explicitly reviewed baseline change after the new debt is justified;
- `guard:themed-colors` enforces the theming rule from `docs/RULES.md` → «UI rules»: a themed surface reads its color through `useThemedColors()` (`hooks/useTheme.ts:199`), not directly from `DESIGN_TOKENS.colors.*`. `constants/designSystem.ts` builds a token as `Platform.OS === 'web' ? var(--color-…, fallback) : fallback`, so on web it stays a live CSS variable that `html[data-theme="dark"]` overrides, while on native the light literal is frozen into a module-level `StyleSheet.create` that a runtime theme switch never recomputes — the screen silently stays light on Android and iPhone. The scan is AST-based over `app/`, `components/`, `hooks/`, `screens/` and `utils/` — a `utils/` module can hand its color straight to an RN surface (`utils/registrationPasswordStrength.ts` used to color the password indicator of `RegistrationForm`), so the defect does not stop at `components/`. Comments and strings do not count, while dynamic access (`DESIGN_TOKENS.colors[key]`), an aliased import (`DESIGN_TOKENS as DT`), a namespace import, a local re-alias of the root (`const alias = DESIGN_TOKENS`) and destructuring the `colors` sub-object (`const { colors } = DESIGN_TOKENS`) all do. An alias is followed only while its name is declared once in the file: a file that both aliases the tokens and shadows the name with its own `const colors = useThemedColors()` is charged for the alias declaration alone, never for the read that already follows the rule. A read is a violation only when it is fixable: a themed counterpart exists in `getThemedColors()` and its light value differs from its dark one. The counterpart is matched by palette entry rather than by name — `error` and `card` are built from the same `MODERN_MATTE_PALETTE` entries as the themed `danger` and `surface`, so a name-only lookup would have excused them — and the failure output names the replacement (`-> useThemedColors().danger`). Tokens without a themed counterpart (`travelPoint`, `mapPin`, `bookPage*`) and theme-invariant ones (`textOnDark`) are exempt, and `*.web.*` files are excluded because the token there is always the live variable. A read that is the value of a `shadowColor` property is exempt as well: a shadow stays dark in both themes, while the dark-palette `text` is light and would turn it into a glow; the same token in any other property is still a violation. The token exemptions are derived from the design-system source rather than an allowlist, so the guard tightens itself: the moment a token gains a diverging themed counterpart, its existing direct reads become violations over the baseline. Legacy debt lives in `scripts/themed-colors-baseline.json` per file and only goes down: a record above the actual count or for a missing file fails the guard just like a read over the baseline, the baseline is never rewritten outside `guard:themed-colors:update`, and that command refuses to raise a count. A file whose reads never reach a themed RN surface is not debt — it is listed by exact path in `scripts/lib/themed-colors-exceptions.json` with a `kind` and a mandatory `reason`: `web-dom` (the reads run only in the web DOM; the guard fails if the file imports `react-native`) or `html-marker` (a map-marker palette baked into an HTML string). An exception with an unknown kind, without a reason or for a file without direct reads fails the guard;
- `guard:text-row-sizing` AST-scans Android-relevant shared/native TSX for the high-signal `NATIVE-TEXT-ROW-001` shape: wrapping rows with at least three direct children and at least two direct dynamic `Text` siblings that are concurrently present. Safe contracts are one positive-`flex` outlet, bounded widths/direct wrappers, or explicit product ellipsis. Standalone `flexShrink` and positive `flex` on multiple competing labels are rejected because both clipped real Pixel layouts. Translation calls remain dynamic even without interpolation because RU/BE/UK/PL/EN widths differ. Web/iOS-only files, mutually exclusive JSX branches, nested row groups and literal app-owned icon labels are excluded deliberately; the governance suite asserts that both fixture and clean-checkout scans are non-vacuous;
- `guard:locale-number-format` enforces `LOCALE-NUMBER-FORMAT-001`: a displayed number goes through `i18n/format.ts` (`formatNumber`, `formatInteger`, `formatCompactNumber`, `formatCurrency`) or a domain wrapper over it (`utils/distanceCalculator.ts` for distance, `utils/ratingHelpers.ts` for a rating, `utils/fileSize.ts` for a file size), and its unit comes from a translation key. Three shapes fail: (1) a `.toFixed(0..2)` result that reaches a display position — JSX text, a display prop, a translation argument, or through variables and formatter functions of the same file, followed to a fixpoint across plain expressions; (2) a computed number glued to a hardcoded unit or compact suffix (`K`, `M`, `тыс.`, `км`, `KB`), whether it came from `.toFixed()`, `Math.round()` or arithmetic — that suffix is user-visible text wherever it is written; (3) `numeric-translation-argument` (`#1468`) — a raw number handed to a translation placeholder whose RU string puts a unit right after it (`{{value1}} км`). Shape 3 reads the unit from the RU catalogue (`i18n/locales/ru`, the typed baseline), not from a template literal: it resolves the key, finds the placeholder, and fails when the value did not come from `i18n/format.ts` or a domain wrapper — the fix is to hand the argument an already-formatted string. Coordinates (`lat`/`lng`/`lon` receivers), precision above two digits, ISO-8601 durations (`PT45M`), machine props (`points`, `style`, `testID`, `href`, `data-*`, event handlers), placeholders with no trailing unit (counters, indexes, years, page numbers) and i18next's plural `count` are excluded structurally rather than by allowlist, because a locale decimal comma would itself be the defect there — or, for shape 3, because nothing marks the value as a measured quantity. Known limit: the alias fixpoint does not cross a function or `useMemo` body — following those would call half a file displayed. `services/` joined the scanned roots in `#1465` and `constants/` in `#1468`; both extensions surfaced real call sites, not a deliberate boundary. Four tickets in a row — `#1433`, `#1440`, `#1449`, `#1457` — fixed this same root in one more domain each, `#1465` extended the scan to PDF export, and `#1468` added the third shape; the guard exists so the next domain fails at development time. The governance suite keeps the allowlist empty and rejects a vacuous scan — for shape 3 through the `catalogueSize` and `unitPlaceholderCount` counters, so it cannot pass by scanning an empty catalogue;
- `guard:web-deferred-loading` enforces `RULES-WEB-LOADING-POLICY-DRIFT-001` (#2012): on web a page section may wait for scroll visibility, a timer or idle only in a file named by the registry in `docs/RULES.md` → «Web loading and hydration policy». It reads web app sources (not tests, not `*.native|ios|android.*`) through the shared `scripts/lib/maskSource.js` scanner, so comments and string contents do not count, and fails on: a file with an `IntersectionObserver` (construction, alias, type or `typeof` check), a `useProgressiveLoad` call or any other reference to the hook (an import under another name, an alias) or a `<DeferredSection>` that is missing from `APPROVED_DEFERRED_LOADING`; a changed number of deferral sites in an approved file; an approved file with no site left; any difference between that allowlist and the registry entries; an empty scan. It runs in `lint`, `lint:ci` and unconditionally in `check:fast`, because a new deferred section arrives in a new file (#1475, #818, #2010). It cannot see a deferral built only on `setTimeout`/`requestIdleCallback`, a new key inside an already approved shared observer, or a new wrapper component around the hook; review checks those against the registry;
- `guard:web-style-channels` enforces `RNW-RAW-DATA-ATTRIBUTE-DROPPED-001` (#2032): web styling reaches the page through two channels only. A DOM attribute on a react-native-web component goes through `dataSet` (`dataSet={{ fooBar: 'x' }}` → `data-foo-bar="x"`); RNW forwards an allowlist of props and drops a raw `data-*`, while a react-test-renderer test still sees it. Web CSS goes into `app/global.css`: the web export emits only the stylesheet imported by `app/_layout.tsx`, and a `.css` required next to a lazily loaded component never reaches `dist`. The guard parses web app sources (not tests, not `*.native|ios|android.*`) with the TypeScript AST and fails on: a literal `data-…` JSX attribute or object key that reaches anything but a DOM element (a lowercase tag, `createElement('div', …)` or a lowercase tag variable) — an object whose way to an element it cannot follow (a constant, a return value, `Platform.select`) counts as well; a `data-…` key inside `dataSet`; an `import`, `require` or `import()` of a `.css` anywhere but `app/_layout.tsx` → `./global.css`, or that import missing; an empty scan. It also fails on a pseudo-class style key (`':hover'`, `':focus'`, `'::before'`, `'&:hover'`) in any object literal or type field (rule `pseudo-class-style-key`, #2036): RNW compiles such a key into an invalid rule, so hover goes through `Pressable`'s `hovered` or a `dataSet`-marked rule in `app/global.css` under `@media (hover: hover) and (pointer: fine)`. Sites from before a rule live in `KNOWN_RAW_DATA_ATTRIBUTE_DEBT` / `KNOWN_PSEUDO_CLASS_STYLE_KEY_DEBT` with exact per-file counts — both are empty since #2035/#2036: a new site in a listed file fails like one in a new file, a fixed site must lower or drop the entry. It runs in `lint`, `lint:ci` and unconditionally in `check:fast`. It does not see a computed key (`` [`data-${x}`] ``) or a marker passed under another prop name to a wrapper that spreads it; for those the proof is a rendered-DOM test (`__tests__/components/travel/CompactSideBarTravel.dom.web.test.tsx`, `__tests__/components/ui/hoverResponse.dom.web.test.tsx`);
- `guard:cli-contract` enforces `SEO-OPS-001`: every `scripts/seo-*.js`, `scripts/indexnow-*.js`, `scripts/index-status.js`, `scripts/test-seo-prod.js`, `scripts/post-deploy-seo-check.js`, `scripts/scan-quest-*.js`, `scripts/sync-quest-*.js`, `scripts/apply-quest-patches.js`, `scripts/migrate-quest-from-file.js` and `scripts/quest-answer-insights.js` parses its arguments through `scripts/lib/cli-contract.js`, runs through `runCli`, holds no hand-rolled flag lookup (`argv.includes('--all')`, `args.indexOf('--limit')`, `arg === '--json'`, `case '--json'`, `argv.find(a => a.startsWith('--source='))`, a locally aliased `argv.slice(2)`) and never exits zero explicitly (`process.exit(0)`, `process.exit()`, `process.exit(failed ? 1 : 0)`, `process.exitCode = 0`). Those shapes answer a typo with the widest default — that is how `#1389` submitted 544 URLs, how `#1325` reported a green "0 checked", and how `test-seo-prod.js --ur https://dev.metravel.by` used to check production instead. The covered set is walked from the filesystem under `scripts/` at any depth except `scripts/lib/`, so a new script of either family — or one moved into a subfolder — is guarded without editing an allowlist. `#1934` added the quest half after the same invariant broke there, in scripts that write to production: `sync-quest-to-prod.js --dryrun` was a live edit of quest content, because the misspelt flag was dropped and `--dry-run` defaulted to off. The quest half is matched by the two prefixes `scan-quest-`/`sync-quest-` plus three named tools, deliberately not by `quest` anywhere in the name — `scripts/` also holds ~60 one-off `migrate-<city>-quest.js` scripts and ~175 `*-quest-data.js` data modules, which are not CLIs. Since `#1934` the three production writers (`sync-quest-to-prod.js`, `migrate-quest-from-file.js`, `apply-quest-patches.js`) declare `modes: ['dry-run', 'apply']`, so neither spelling has a default: a run without an explicit mode is refused rather than guessed in either direction. The parser reads both `--limit 5` and `--limit=5`, so the flag NAME is checked in either spelling; `--dry-run=false` is refused outright, and free operands exist only where a script declares `positionals` (only `apply-quest-patches.js` does, for its `patches-*.json` glob). There is deliberately no skip-when-unclear path: an empty or unreadable covered file fails, and a scan that matched zero files fails too, because a clean report over nothing is the very defect this guard exists for. Since `#1398` a covered script also declares in its CLI spec what it works on — `selection: 'articles'` for a run over a list, `selection: 'none'` for one that takes a single named target such as `seo-edit --id 641`. A missing or empty declaration fails; a declared selection must call `requireNonEmptySelection()`, because rule four only catches the loud spelling of the green report and a script that simply returns from `main()` over an empty list still exits zero; and a `'none'` declaration next to a flag that means many targets (`--all`, `--ids`, `--limit`, `--map-file`, `--urls-file`) fails as a stale declaration. Since `#1655`, every declaration other than `selection: 'none'` must also make a real `requireNoBatchFailures(failed, { total, ... })` call after its final report or artifact flush. A call with a hard-coded zero does not satisfy the guard because it proves nothing about the processed batch. The helper returns only for valid non-negative integer counts with `failed <= total` and `failed === 0`; positive failures become `ExpectedFailureError`, while malformed counts fail closed as programmer errors. This closes the other green-report path: a loop catches per-item errors, prints `failed: N`, but exits 0. Every rule reads the file through one scanner that blanks what is not executable code, character for character, so line numbers still point at the source. Comments are blanked for every rule — whole-line, trailing or inline block — so a comment neither satisfies a requirement nor triggers a ban. String, template and regex contents are blanked for the call-presence rules — `contract-module`, `strict-parse`, `exit-contract`, `empty-selection-guard` and `batch-failure-guard`: a helper named in USAGE prose is not a call, while the same call inside a `${…}` interpolation still counts. `#1442` moved the first three off literal needles; forbidden-pattern rules still read literals because a real `argv.includes('--all')` is itself a string in code. The declaration is read only from a top-level `CLI_SPEC`: a `selection` nested in a flag config, a local `CLI_SPEC` inside a function, or one quoted in a string does not answer for the script;
- `guard:prod-write-mode` (`#3304`, family of `#3211`) lists every script under `scripts/` (any depth, `.js`/`.cjs`/`.mjs`, except `scripts/lib/` and dot-directories) that writes to production — a mutating HTTP method or a multipart form in code, next to the site API address, session or an `--api-url=` flag — and requires each to pick its mode one of three ways: `shared-mode` (`scripts/lib/one-off-write-mode.js`: no flag is a rehearsal, a live write needs `--apply`, an unknown flag exits 2, and no hand-rolled `--dry-run`/`--apply` lookup may sit beside it), `cli-contract` (an operator CLI already owned by `guard:cli-contract`), or `registered` (the closed `REGISTERED` list in `scripts/guard-prod-write-mode.js`, each entry with a reason and an `evidence` pattern that must still match the code). A registration that claims «this POST only reads someone else's API» (`analytics-health-check.js`, `fetch-gsc-stats.js`) also carries `readOnlyHosts` (`#3314`): the guard takes the nearest absolute URL above every mutating method as its target and fails the entry as `stale_registration` when a target is off those hosts or when a site session, a site token or a multipart form appears in the file — the word `googleapis.com` somewhere in the script is no longer proof. `instagram-post.js` no longer writes to production (`#3483`): Instagram fetches slides and large Reels from a temporary tunnel to the operator's machine; without `--publish-approved` it is a rehearsal that only creates unpublished Instagram containers (deleted by Instagram after 24 hours), publishing itself needs `--publish-approved` after the owner's «да». Do not run it as a smoke test. A new writer outside the three classes is `unguarded_writer`; a stale list entry is `stale_registration`; an empty walk fails. The guard reads source through the shared `maskSource` scanner and never executes the scripts: most one-off scripts have no `require.main` gate, so loading one is running it — on 11.11.2026 a "smoke" run of such a script sent five live POSTs. It runs unconditionally in `check:fast`; verifying these scripts means `node --check`, reading and Jest with a stubbed transport, never a live run, not even with `--dry-run`.
- `__tests__/i18n/termGlossary.test.ts` is the UI term glossary (`I18N-CONTEXTLESS-SHORT-LABEL-SENSE-001`, #2180, #2188; `I18N-MAP-TRANSLATED-AS-CARD-001`, #2242): a machine-translated value of a short label without context drifts into the most frequent dictionary sense (`тема` → Temat, `Светлая` → Światło, `лёгкий` → light, `точка` → dot / kropka, `карта` → card / karta / картка, `Отдалить` → Remove, `Спутники` → Satellites, `черновики` → przeciągi). It reads every resource through `i18n/resources.ts` (`generated/`, `static/`, `common`, `offline`), not `generated/*` alone. Each `TERMS` row names the RU values that count as the term — by value, optionally narrowed by key — and what the translation of a locale must or must not contain; a row that no longer matches its RU keys fails as dead. The same RU word in another sense is cut off by `except`: by a neighbouring word (`карта` next to `карточка`) or by key (the bank card in `HomeFinalCTA`). A term that occurs inside phrases is matched by word in every case form; a one-word label (`системная`, `авто`, `лёгкий`, `средний`, `сложный`) is matched as the whole value. Word patterns are anchored to word boundaries of their own alphabet (PL `kartka` is a sheet, not `karta`). A new term is one more row, not a new test file. One key-scoped row pins the difficulty scale to the same words on every surface (EN easy / moderate / hard, PL łatwy / średni / trudny). It runs in `npm run test:i18n` and does not cover plural form sets or edge whitespace;
- `check:fast` is the default lightweight workflow for a finished logical block: it runs selective checks, the `fast` stage of the single pre-push guard list (`scripts/pre-push-guards.js`, #3371 — `guard:external-links`, `guard:type-debt` and the other unconditional cheap guards), and ESLint only for changed lintable files;
- the `check:fast` ESLint step uses a local cache and `--max-warnings=0`, so repeat runs stay fast while new warnings in touched files still fail the block;
- `check:fast` runs the iOS release guard on the source tree (`node scripts/ios-release-guard.js --skip-live-aasa`) when a changed file — a deleted one included — is one of its iOS configuration inputs: `ios/**`, `app.json`, `app.config.js`, `eas.json`, `scripts/ios-*` (#2221: dark splash assets landed under `ios/` and the guard stayed red until the next release candidate). `check:preflight` inherits the rule through its `fast-scope-checks` step. The flag drops only the live production AASA comparison, which needs the network and Xcode; `npm run ios:release:guard` and the build, prebuild and submit scripts run the full guard, and `IOS_RELEASE_GUARD_SCOPE` fails a build or submit wrapper that passes the flag. The splash catalog contract the guard enforces (`IOS_SPLASH_ASSETS`) is read from `app.json`: one catalog entry and file per scale of every image the `expo-splash-screen` plugin declares — light 1x/2x/3x always, dark 1x/2x/3x with `dark.image`, the iPad 1x/2x pairs with `tabletImage` / `dark.tabletImage`;
- local selective checks now include targeted app Jest suites for travel/map/account/messages changes in addition to schema/validator selective runners;
- `check:e2e:changed` selects Playwright specs by changed area (travel/search/map/account/messages/quests/places/articles/calendar/trips/roulette/export/i18n-security), always includes a directly changed regression spec, and fans shared E2E infrastructure changes out to the complete deterministic regression set;
- `check:preflight` extends `check:fast` with changed-file complexity validation, the `pre-push` stage of the same guard list (step `pre-push-guards`: the rest of `npm run lint`, including `guard:unimported-modules`, `guard:dead-exports` and ESLint over the whole repository, the rest of `governance:verify`, including `guard:env-secrets`, and `typecheck` (`tsc --noEmit`), which neither set runs; plus the Jest tests that read a changed `.md`/`.json`/`.sh`/`.py`/`.yml`/`.patch` file or a file without an extension (`githooks/pre-commit`, `ios/Podfile`, `.gitignore`; `package.json` is skipped — dozens of fixtures write it) by its quoted path or by a path assembled from segments with `path.join`/`path.resolve` (#3472: `path.join(ROOT, 'config', 'bundle-budget.json')` holds no whole-path literal and was not selected), so a document edit that breaks its contract test — `781314569` broke `metravel-llm-manifest.test.ts` — goes red before push) and selective Playwright smoke coverage in `testing`; `npm run guard:pre-push` runs the whole list without the rest of preflight, `__tests__/scripts/pre-push-guards.test.ts` fails when `npm run lint` or `governance:verify` gains a command the list does not have; the review-stage pre-push invocation sets `PREFLIGHT_SKIP_E2E=1`, so no browser-level gate runs before the ticket enters `testing`;
- `check:preflight` resolves changed files once and reuses the same scope for fast checks, complexity guard, and selective e2e;
- the `pre-push-guards` step also runs the Jest tests related to the diff (#3468, `RED-TEST-ON-MAIN-OUTSIDE-GATE-001`; selection in `scripts/related-jest-tests.js`, rule and measurements in `scripts/pre-push-guards.js` → `RELATED_TESTS_RULE`). One selection, one Jest run (`--maxWorkers=4`), the union of: tests that import a changed module directly or transitively — Jest's own dependency graph (`jest --listTests --findRelatedTests`), not a hand-written import parser; tests that replace a changed module through `jest.mock`/`jest.doMock` by path, which the graph does not guarantee (57 test→module pairs outside the graph on 2026-11-22: platform files such as `Map.web.tsx`, a module behind another mock); the doc-contract tests above; tree scanners — tests that walk a directory themselves instead of importing it (`RELATED_TESTS_RULE.treeScanners`: `e2e/` → `mobileProfileGuard`, `moreSheetController.governance`, `nativeSelectKeys.governance` and `consentBannerLocators.governance` (the latter also on `components/layout/ConsentBanner.tsx`, whose testIDs it reads), app source roots → `native-compat-governance`, `eslint.config.js` → `eslint-config`), because the violation arrives in a new file the graph cannot see (#3682 found four such tests red only in the full Jest: #3836, #3838, #3839, #2928); patch contracts — for a changed `patches/<package>+<version>.patch`, the tests that load that package (an import, `require`, `require.resolve` or `jest.requireActual` of the package or a path inside it; a specifier the test replaces wholesale through `jest.mock` does not count) or read its installed files under `node_modules/<package>/`, because a patch edits files Jest's graph does not contain (#3929: `2d27d0680` added a field to the `replace` event through the `expo-router` patch and `ExpoWebBrowserHistory.test.ts` reached `main` red; the package is read from the file name, so a removed patch counts too, and a test that reads the patch text by its path is a doc contract — `.patch` is in that list); consumers of the package through application modules are left to the nightly full Jest; executable contracts — for a changed executable file without an extension (exec bit or shebang; a deleted one when a live executable sits next to it), the tests that build a path to its directory (`path.join`/`path.resolve`, one segment counts; or a quoted `'<dir>/'` literal — a bare directory name in a skip list does not) and the Jest graph of its loaders, the `scripts/` modules that build a path to that directory or to the file itself, because a hook is executed through its directory: 2026-12-21 `6d8ed9c48` broke `install-git-hooks.test.ts`, which runs `githooks/pre-push` through `HOOKS_DIR` of `scripts/install-git-hooks.js`, and the step did not select it; a changed test file itself. Tests that `test:governance` or the `fast-scope-checks` selective suites already ran in the same run are not repeated. A red related test fails the step, and the failure line names the file: `pre-push-guards: FAILED related tests (exit 1) — …`. If the changed files cannot be determined the step is red, not empty. Evidence: commit `8791989d1` reached `main` with red `__tests__/app/tripCreateScreen.authGate.test.tsx` — the test replaced `@/utils/tripPlanLinks` entirely, the importer started to take new names from it, and the selection before push was the hand-written area list of `scripts/run-app-contract-tests-if-needed.js`, where `utils/tripPlan*` matched one category with one test. Those area suites stay in `check:fast` as fixed smoke of an area: measured against the graph they overlap by 0–3 tests out of 1–12;
- early release admission: `node scripts/early-release-admission.js --require-exact` runs only the named cheap source/parser guards already in the mandatory pre-push policy (secrets, tracked scratch/public files, CLI contract, token literals, import graph and type debt). The prod build runs the builtin-only source phase before dependencies and the parser phase before Metro; standalone full-related diagnostics run both before graph/test selection. It reports exact commit/tree only for a clean source before and after the checks. No Jest, ESLint, full typecheck or production calls are added to this early gate, and the final pre-push guards are unchanged. Dirty diagnostic success is not a release receipt.
- related tests and the mandatory full step: the ordinary diagnostic cap in `RELATED_TESTS_RULE.ceiling` (900 tests) is unchanged. Standalone `npm run test:related` reports PARTIAL when the graph/whole suite is omitted or locale data is not expanded; `npm run test:related -- --full` runs the full selection. Normal pre-push/preflight automatically expands once when the capped plan would leave tests unrun (including `wholeSuiteInputs` and `wholeSuitePatchedPackages`), or an existing locale line is changed/removed. Exact additions-only locale diffs can retain their targeted data suite; literal text diffs ignore external/textconv drivers and attributes, and mode-only, nontext or unverified locale transitions conservatively expand. The full invocation retains mandatory data suites even if a deleted file cannot be found by the Jest graph, and reruns related paths previously predicted by governance/fast-step selection: exit zero without exact suite evidence is not a receipt. A real push applies zero predicted exclusions before measuring the ceiling, even under cap; only optional diagnostic selection may retain deduplication. No capped selected suite is run before the expanded full invocation. For a real push, actual advertised remote SHA, pushed SHA and merge-base ranges must agree with the checked-out HEAD and exact changed-path union. An unknown nonzero advertised remote SHA or non-ancestor base blocks; only an all-zero new ref may use the origin/main fallback. Every actual push requires the same clean source before preflight, before related execution and after all checks, including under the cap. A full pass requires a complete successful Jest report matching the selected suite paths, actual executed assertions in every suite and consistent aggregate counts. The current reviewed full baseline contains no skipped/pending/todo assertions, so mandatory validation rejects any such result (a future intentional exception requires explicit reviewed baseline evidence). The mandatory-only Jest Circus focus guard rejects .only/fit/fdescribe registration including singleton suites; ordinary Jest behavior is unchanged. Every real push logs an exact related receipt (full or under-cap) with commit, tree, advertised bases, changed-scope hash, suite-set hashes and execution counts; partial/blocked/failed runs are not receipts. Unknown pushed scope or busy normal pre-push preflight blocks the push; optional diagnostic lock behavior is unchanged. Measured 2026-11-22 on the MacBook (15 cores, 24 GB), four workers: 93 tests — 18 s, 337 — 26 s, 820 — 50 s at a 5.3 GB peak (14 workers — 11.3 GB; one process is 3–4 times slower); `--full` on the 182-path locale diff `39cb12a1f` (1526 tests) — 123 s. Over the last 60 commits of `main` the graph without locales has a median of 0, p90 of 146 and a maximum of 820 tests. `npm run guard:pre-push` on the same tree: 63.0 s before, 70.1 s after with 18 related tests. `npm run test:related` runs the same selection alone (working tree by default, `-- --dry-run` for the plan);
- nightly full Jest on `main` (second layer of #3468): `npm run test:nightly` (`scripts/run-nightly-jest.js`) takes a detached worktree of `origin/main` next to the repository (`../worktrees/nightly-jest`, removed afterwards), copies `node_modules` with `cp -c -R`, carries over the already prepared book font bundle (it makes no network request besides `git fetch origin`; `--no-fetch` skips that too), runs the whole Jest suite (`--maxWorkers=50%`), reruns red files once in one process to separate flaky ones, and writes `.codex-temp/nightly-jest/<date>-<sha>.txt`, the raw `.jest.log` and `latest.json` (sha, date, red count, red files, new red / fixed against the previous run). Exit code 1 means NEW red files relative to the previous report (without a previous report every red file is new), 0 — no new red, 2 — the run did not happen and the previous report is untouched. Red that exists only because the stand is not prepared (`__tests__/services/pdf-export/bookRendererWorker*` without the pinned font bundle) is listed separately and not counted. The snapshot lives outside the checkout and its Jest arguments never name the checkout path, so the cross-session quality gate of the main checkout is not blocked for the 3–4 minutes of the run (measured 2026-11-22: 150 s of Jest on a warm cache, 215 s cold, 165–230 s end to end). The command does not schedule itself; the schedule is a machine setting. Filing cards for new red goes through `problem-memory`;
- nightly e2e on `main` (#3478, the e2e layer of `RED-TEST-ON-MAIN-OUTSIDE-GATE-001`): `npm run test:nightly:e2e` (`scripts/run-nightly-e2e.js`) takes the same kind of detached snapshot of `origin/main` (`../worktrees/nightly-e2e`; the snapshot, the `node_modules` copy, the run lock and the comparison with the previous report live in `scripts/lib/nightlySnapshot.js`, shared with the nightly Jest), carries the e2e env files over with `worktree:bootstrap` and runs Playwright there the way `npm run e2e` does: the e2e `dist` is built by the `webServer` of `playwright.config.ts`, there is no second export path. `--suite regression` (default) is the deterministic suite without `@perf`, `smoke` is `@smoke` only, `full` adds the `@perf` pass on one worker. It writes `.codex-temp/nightly-e2e/<date>-<sha>.txt`, the raw `.e2e.log` and `latest.json` (`smoke` and `full` keep their own reports and `latest.json` in `nightly-e2e/smoke/` and `nightly-e2e/full/`, so a manual run does not replace the comparison base of the regular `regression` run): whether the e2e `dist` was built, test counts, red specs (a test that still fails after its one retry), flaky specs, new red / fixed against the previous run, and a separate line with the chunk planner warnings (`[granular-chunks] …`) that the e2e export prints and nobody else reads. When the e2e `dist` was not built, the red list and the planner line of the previous report stay the base for the next run. Exit code 1 covers a missing e2e `dist`, a new red spec, a new planner warning or any current `[granular-chunks] eager byte ceilings still exceeded` warning, including repeats (#4258). The comparison still lists only new warnings. Code 0 means no such failure, 2 — the run did not happen and the previous report is untouched. Specs that read the real catalog through the e2e proxy (`web-scroll-delegation`, `quests-catalog-real-data-cls`) are listed as stand-only and not counted while the stand API (`E2E_API_URL`, default `http://127.0.0.1:8000`) does not answer or returns fewer than 20 travels. The same rule covers the specs that need other data of the production copy (`ENVIRONMENT_ONLY` in `scripts/run-nightly-e2e.js`, 2026-12-17): login of the `E2E_EMAIL` author (`auth-header-login-return` — only its sign-in test, `profile-next-page-retry-3441`), a quest with 10+ points (`mobile-screen-budget` — only its `quest-run-*` screens), the stand quest page (`quest-email-subscribe`), filter categories (`belarus-catalog-first-frame` — only its first-frame test), a second catalog row (`travelsby-intro-scroll-survives-results`) and more than one point in the default map radius (`cls-audit` — only `@map-mobile-cls390`: with a single point the map makes a second fit to it and the first `/api/map/clusters/` request is cancelled). A rule with `tests` forgives the file only when every failed test of the file matches, so a red neighbour test that needs no stand stays a signal. The signal is the difference from the previous report, and a flaky test that fails twice in a row shows up as a new red spec. The e2e export is not the production export: it reads `.env.e2e` → `.env.dev` → `.env` and runs without the production build environment, while the pins of `config/bundle-budget.json` are calibrated on the production inputs, so a planner warning in the e2e report is expected; the line exists to show the day its text changes. Measured 2026-12-12 on `c6d2c95cf` (one changed input per export): the same e2e inputs plus `NODE_ENV=production EXPO_ENV=prod EXPO_WEB_BUILD_MINIFY=true` give no warning; without the assistant and AI picks flags only `trips/plan/[id]` (25 > 24) stays; `EXPO_PUBLIC_RNW_SLIM` and `EXPO_PUBLIC_DEBUG_ROUTING` change nothing. Measured 2026-12-12 on the MacBook stand: export about 2 min, 795 tests on four workers, 17.6 min end to end. Do not start it while another Metro export runs on the same machine. The schedule and the board card are the next item (#4239); a manual run without `--board` files nothing, and a card for its red goes through `problem-memory`;
- nightly e2e schedule and board (#4239, owner decision 2026-12-15): the launchd agent `by.metravel.frontend-nightly-e2e` (`npm run test:nightly:e2e:install`, state — `npm run test:nightly:e2e:status`, code — `scripts/nightly-e2e-launchd.js`) runs `scripts/run-nightly-e2e.js --suite full --board --skip-tested` from the main checkout every night at 03:30, after the backend nightly (02:30); a slot missed while the Mac sleeps runs at wake. The run never blocks other work: the snapshot lives outside the checkout under its own lock, deploys and pushes do not wait for it. `--skip-tested` does not repeat a sha that already has a `full` report: such a night is skipped without a board line, and the open card gets its next line once `main` moves. The stand is the shared local backend `http://127.0.0.1:8000` (a copy of the production database): if it does not answer, the runner starts `~/Sites/metravel/run-backend.sh` (override — `NIGHTLY_E2E_BACKEND_START`) in its own process group for the run and stops it afterwards; a stand that is already up is left alone and is not updated. With `--board` a stand with fewer than 20 travels is a run that did not happen, not red specs. `--board` (`scripts/lib/nightlyE2eBoard.js`) writes the night to the board through REST (`.secrets/metravel-task-board.env`): a red night (red specs or an e2e `dist` that was not built) creates one `[FE-E2E-NIGHTLY] …` card — area=front, kind=bug, todo, assignee `test-author`, sprint 35 (`NIGHTLY_E2E_SPRINT`), description checked by `scripts/lib/boardTaskContract.mjs` before creation — with the red specs, the failed tests, the report path and the suspect range from the last green sha; while that card is open, every later night that runs or fails to run (still red, green, or not run) is a line in its «Что уже сделано» instead of a new card. A night that did not happen (stand down, fetch or snapshot failure) is written too; a run that found another run holding the lock is not. A new chunk-planner warning alone stays in the report and does not open a card. Journal of the agent — `.codex-temp/nightly-e2e/launchd.log`, reports — `.codex-temp/nightly-e2e/full/`.
- Cross-session quality gate: `check:fast`, `check:changed`, `check:e2e:changed`, `check:preflight`, `test:run`, `e2e`, `release:check`, `android:release:check` and `ios:release:check` acquire the same atomic `.codex-temp/ops/quality-gate.lock` within their checkout through `scripts/run-with-quality-gate-lock.js`. An optional conflicting test/check session exits immediately with code `0`, owner PID/name, and an explicit `SKIPPED` message instead of starting another Jest/Playwright/build pipeline. Mandatory `android:release:check`, `ios:release:check` and aggregate `release:check` instead print `BLOCKED` and exit `73` on contention without launching a child. A release requires actual child evidence: the exact native platform PASS marker or completed aggregate chain with every required result, not a zero exit alone; independent signed AAB/IPA and device checks still apply. That session must stop its own launch: do not wait, poll, monitor the owner, rerun after release, or start a narrower bypass check. `validation delegated/skipped: active gate pid/name` is coordination evidence only, never `passed` or a final Testing verdict. If the result is required for acceptance, request it from the active owner and resume the same acceptance pass; do not close from delegation alone and do not park the task in `testing`. Nested commands in `release:check` reuse the parent lock; dead-owner locks are recovered automatically. Jest `globalSetup` applies the same non-waiting contract to direct targeted `npx jest` runs. `npm run guard:pre-push` is the exception: its Jest steps are mandatory, so on a busy lock it prints `pre-push-guards: SKIPPED <step>` and exits with code `75` instead of `PASS`. Code `75` means a skip only for a Jest step (`JEST_GUARD_IDS` in `scripts/pre-push-guards.js` and the related tests): a guard that does not run Jest takes no lock, so the same code from it is `FAILED` and the run exits with `1` (#3472). Do not bypass the wrapper with direct Playwright commands.
- Production deploys additionally keep `.codex-temp/ops/web-build.lock` for the full `build-prod.sh` lifecycle (export, SEO post-processing, upload, graceful Nginx activation, and public readiness), not only for the Expo child process. The lock lives outside `dist` so Expo cannot delete it while recreating the export directory. This prevents an E2E web server or another export from reusing `dist` while a release is still being prepared.
- Shell scripts of the deploy path (`build-prod.sh`, `scripts/deploy-prod.sh`, `scripts/web-ssr-publication.sh` and what they source) are validated by `bash -n` and by the Jest contract tests that run their real text against stubs (`__tests__/scripts/build-prod-*.test.ts`, `deploy-prod.test.ts`, `verify-live-release.test.ts`, `emergency-recovery-contract.test.ts`). `shellcheck` is not a required check: it is installed neither locally nor in CI, so a Task Contract must not cite a "shellcheck level" (#3272). Decision recorded in #3305: the deploy shell scripts stay on `bash -n` plus these contract tests; wiring `shellcheck` into CI means editing `.github/workflows/`, which is done only on the owner's direct request;
- the repository `pre-push` hook invokes `check:preflight` against the commits being pushed: for each pushed ref it reads `<local ref> <local sha> <remote ref> <remote sha>` from the hook's stdin, takes `base...local` (base = the remote sha, or `<remote>/main`, then `origin/main`, for a new ref or a remote sha missing locally) and passes the union as `--changed-files-file`, so `git push origin HEAD:main` from a branch without upstream is checked too; a push that only deletes refs skips preflight; the upstream diff (`--base-ref`) is only the fallback when no range can be resolved; the mandatory review-stage command passes `PREFLIGHT_SKIP_E2E=1`, preserving code-level checks while deferring selective Playwright to `testing`;
- without args, the command scans staged, unstaged, and untracked files from the current git working tree;
- `--base-ref <ref>` compares `HEAD` against `git merge-base HEAD <ref>`;
- `--changed-files-file <path>` reuses an explicit newline-separated file list;
- dry-run JSON returns both selective decisions in one payload, which makes CI/local diagnostics easier to compare.

## Playwright suite safety

- `npm run e2e` runs the deterministic regression suite in `E2E_AUTH_MODE=guest`. It defaults API traffic to `http://127.0.0.1:8000`; an omitted E2E API target never falls through to production. Specs that need an authenticated UI must seed/mock that contract themselves.
- Specs that create, update, upload, reset, or delete real backend records are classified in `scripts/e2e-suite-classification.js` and excluded from the default suite. Run them only with an explicit non-production target and mutation opt-in: `E2E_API_URL=http://... E2E_ALLOW_LIVE_MUTATIONS=1 npm run e2e:live-contract`.
- Production browser/API targets are blocked unless both `E2E_SUITE=production-smoke` and `E2E_ALLOW_PRODUCTION_API=1` are set. `npm run e2e:production-smoke` selects only the read-only production specs.
- `travel-body-island-production-smoke.spec.ts` preserves the real SSR island → full-render image-request assertions; it is excluded from static local fixtures. After the reviewed deployment, run it in the production-smoke suite with `ARTICLE_BODY_EXPECTED_SOURCE_SHA=<published-full-sha>`. `verify:slider-perf` keeps the local controlled performance/swipe cases; its passing result is complemented by this live SSR acceptance when description media is affected.
- `e2e/google-signin.spec.ts` is production-smoke-only: it runs on `https://metravel.by`, mocks the Google provider callback and login response inside the browser, and never sends a real Google credential or mutates the backend.
- Missing/unreachable `baseURL` and a configured-but-invalid required account session fail global setup instead of creating an empty state and reporting authenticated scenarios as passed. `live-contract` forces `E2E_AUTH_MODE=required`.
- `test-quality-governance.test.ts` rejects focused/disabled tests, literal boolean assertions, and diagnostic/manual filenames in the automated spec tree.

## Run budget: a full local `npm run e2e` fits in ~10 minutes

Measured on 2026-09-08, 8-core Apple Silicon / 16 GB, warm `dist`: fast pass 5.0 min (396 tests) + perf pass 4.8 min (82 tests) = **9 min 46 s**, exit 0. A cold `dist` adds one Expo export (~3-4 min) on top; that is the only reason a run exceeds the budget.

- The fast pass runs as **one Playwright invocation on half the cores** (capped at 4). The previous default — 16 shards at one worker — executed the same 396 tests strictly serially and paid 16 cold Playwright starts: 16.5 min for an identical green result.
- The perf pass stays at `--workers=1` on purpose: budgets measure LCP/CLS/TBT and parallel load would corrupt them. Its ~4.8 min is the floor of the current budget suite, so it is the co-dominant cost — trimming the run further means fewer perf targets, not more workers.
- Flakes are retried **per test** (`--retries=1` locally), not by re-running the whole pass. With a single shard a pass-level retry would cost the entire suite again: the 2026-09-08 run lost 4.5 min re-running 82 perf tests because one CLS assertion flaked. Playwright still reports such tests as `flaky`, so the signal is not lost.
- Knobs, all env-overridable: `E2E_WORKERS`, `E2E_FAST_SHARDS` (set >1 only to bisect memory/artifact problems), `E2E_TEST_RETRIES`, `E2E_FAST_SHARD_RETRIES`, `E2E_PERF_RETRIES`. CI keeps its previous behaviour (2 workers, no per-test retry).
- Inner loop, not the full suite: `E2E_SUITE=smoke npm run e2e` for critical paths, `npm run check:e2e:changed` to run only the specs your diff touches.
- **The local backend must be alive for the whole run.** A dead `localhost:8000` does not fail loudly — most specs mock the API or read prerendered HTML, so 396 tests still pass while the few that need a live catalog fail as if the layout regressed (`web-scroll-delegation.spec.ts` reported dead scroll zones on 2026-09-08; the real cause was `/api/travels/` answering 502 through the e2e proxy). Start it as a long-lived process (`bash ~/Sites/metravel/run-backend.sh`, not a `nohup … &` launcher that the shell reaps) and keep a watchdog on `http://127.0.0.1:8000/api/travels/?perPage=1` for the duration.

## High-risk coverage slices

- `npm run test:coverage:export-settings` is the reproducible branch/function/line
  baseline for `BookSettingsModal` and its focused helpers. The modal is no longer
  hidden by `coveragePathIgnorePatterns`; its existing interaction, validation and
  premium-gate tests now contribute to ordinary Jest coverage.
- The old `components/ArticleEditor.web.tsx` exclusion was stale after the editor
  moved to `components/article/`; current editor modules are already measurable.
- Stale blanket exclusions for maps, upload, gallery, and export layout were removed.
  Their existing tests now contribute to ordinary Jest coverage; missing branches must
  remain visible in coverage reports instead of being hidden by configuration.

## Validator Contracts

- Local helper commands:
- `yarn validator:error-codes:docs:check`
- `yarn validator:error-codes:docs:update`
- `yarn validator:contracts:check`
- `yarn validator:contracts:summary`
- `yarn validator:contracts:summary:validate`
- `yarn ci:workflow:contract:validate`
- `yarn ci:workflow:contract:validate:json`
- `yarn ci:workflow:contract:summarize`
  - In PR runs, CI manages a marker-based PR comment lifecycle for validator guard:

## Smoke Suite Baselines

`npm run test:smoke:critical` is intentionally a compact 10-suite product matrix
(auth, travel, profile, subscriptions, export, map, quests, places, filters, theme).
Quality-pipeline and documentation-contract tests remain in governance/full Jest and
are not counted as critical user-flow smoke.

Smoke trend baseline (`SMOKE_DURATION_PREVIOUS_SECONDS`):

- yarn smoke:baseline:recommend
- yarn smoke:suite-baseline:recommend
- yarn smoke:suite-baseline:validate
- yarn smoke:suite-baseline:validate:json

Common `gh` errors:

- Missing auth token: run `gh auth login`.
- Missing repo scope for variables/artifacts: ensure token permissions include `repo`.

## CI Incident Template

Incident template (minimum):

- Failure Class: <infra_artifact|inconsistent_state|lint_only|smoke_only|mixed|performance_budget|selective_contract|validator_contract|config_contract>
- Recommendation ID: <QG-001..QG-009>
- Workflow run: <required URL>
- Branch / PR: <required identifier>
- Selective decisions artifact: <optional artifact URL; recommended for selective_contract>
- Validator contracts artifact: <optional artifact URL; recommended for validator_contract>
- Runtime config diagnostics artifact: <optional artifact URL; recommended for config_contract>

# - primaryArtifactKind: none | selective_decisions | validator_contracts | runtime_config_diagnostics

Generator helper:

- yarn ci:incident:template
- yarn ci:incident:publish
- yarn ci:incident:publish:json
- yarn ci:incident:validate
- yarn ci:incident:validate:json
- yarn ci:incident:payload:validate
- yarn ci:incident:payload:validate:json

Expected `Incident Payload Validation` summary snippets:

- `### Incident Payload Validation`
- `- OK: true|false`
- `- Error count: N`

## Workflow Contract

Workflow Hint Rules Contract (stable order):

Source of truth: `scripts/summarize-ci-smoke-workflow-contract-validation.js` (`ACTION_HINT_RULES`).

- `missingSummarySettings` -> `[P1]`
- `missingOutputRefs` -> `[P1]`
- `missingStepIds` -> `[P2]`
- `missingArtifactNames` -> `[P2]`
- `missingArtifactPaths` -> `[P3]`

## Quality Gate Recommendations

<a id="qg-001"></a>
- `infra_artifact` (`QG-001`)

<a id="qg-002"></a>
- `inconsistent_state` (`QG-002`)

<a id="qg-003"></a>
- `lint_only` (`QG-003`)

<a id="qg-004"></a>
- `smoke_only` (`QG-004`)

<a id="qg-005"></a>
- `mixed` (`QG-005`)

<a id="qg-006"></a>
- `performance_budget` (`QG-006`)

<a id="qg-007"></a>
- `selective_contract` (`QG-007`)

<a id="qg-008"></a>
- `validator_contract` (`QG-008`)

<a id="qg-009"></a>
- `config_contract` (`QG-009`)
Meaning: runtime config diagnostics report failed/missing while lint+smoke are otherwise green.
- `yarn config:diagnostics:json`
- `yarn config:diagnostics:strict`

## Known peer dependency warnings

- Keep this section for stable test anchors.

## Validator Error Codes Table

<!-- validator-error-codes-table:start -->
| Namespace | Key | Code |
| --- | --- | --- |
| prCiException | EXCEPTION_REQUIRED | PR_EXCEPTION_REQUIRED |
| prCiException | REQUIRED_FIELD_PLACEHOLDER | PR_REQUIRED_FIELD_PLACEHOLDER |
| incidentSnippet | MISSING_HEADER | INCIDENT_MISSING_HEADER |
| incidentSnippet | INVALID_WORKFLOW_RUN | INCIDENT_INVALID_WORKFLOW_RUN |
| incidentSnippet | INVALID_BRANCH_PR | INCIDENT_INVALID_BRANCH_PR |
| incidentSnippet | INVALID_FAILURE_CLASS | INCIDENT_INVALID_FAILURE_CLASS |
| incidentSnippet | INVALID_RECOMMENDATION_ID | INCIDENT_INVALID_RECOMMENDATION_ID |
| incidentSnippet | MISSING_SELECTIVE_REFERENCE | INCIDENT_MISSING_SELECTIVE_REFERENCE |
| incidentSnippet | MISSING_VALIDATOR_REFERENCE | INCIDENT_MISSING_VALIDATOR_REFERENCE |
| incidentPayload | INVALID_SCHEMA_VERSION | INCIDENT_PAYLOAD_INVALID_SCHEMA_VERSION |
| incidentPayload | INVALID_PAYLOAD_OBJECT | INCIDENT_PAYLOAD_INVALID_PAYLOAD_OBJECT |
| incidentPayload | INVALID_FAILURE_CLASS | INCIDENT_PAYLOAD_INVALID_FAILURE_CLASS |
| incidentPayload | INVALID_RECOMMENDATION_ID | INCIDENT_PAYLOAD_INVALID_RECOMMENDATION_ID |
| incidentPayload | INVALID_ARTIFACT_SOURCE | INCIDENT_PAYLOAD_INVALID_ARTIFACT_SOURCE |
| incidentPayload | INCONSISTENT_ARTIFACT_URL | INCIDENT_PAYLOAD_INCONSISTENT_ARTIFACT_URL |
| incidentPayload | INCONSISTENT_ARTIFACT_SOURCE | INCIDENT_PAYLOAD_INCONSISTENT_ARTIFACT_SOURCE |
| incidentPayload | INCONSISTENT_MARKDOWN_ARTIFACT | INCIDENT_PAYLOAD_INCONSISTENT_MARKDOWN_ARTIFACT |
| incidentPayload | INCONSISTENT_VALIDATOR_ARTIFACT_URL | INCIDENT_PAYLOAD_INCONSISTENT_VALIDATOR_ARTIFACT_URL |
| incidentPayload | INCONSISTENT_VALIDATOR_ARTIFACT_SOURCE | INCIDENT_PAYLOAD_INCONSISTENT_VALIDATOR_ARTIFACT_SOURCE |
| incidentPayload | INCONSISTENT_MARKDOWN_VALIDATOR_ARTIFACT | INCIDENT_PAYLOAD_INCONSISTENT_MARKDOWN_VALIDATOR_ARTIFACT |
| incidentPayload | INVALID_PRIMARY_ARTIFACT_KIND | INCIDENT_PAYLOAD_INVALID_PRIMARY_ARTIFACT_KIND |
| incidentPayload | INCONSISTENT_PRIMARY_ARTIFACT_KIND | INCIDENT_PAYLOAD_INCONSISTENT_PRIMARY_ARTIFACT_KIND |
| validatorGuardComment | MISSING_MARKER | VALIDATOR_GUARD_COMMENT_MISSING_MARKER |
| validatorGuardComment | MISSING_HEADER | VALIDATOR_GUARD_COMMENT_MISSING_HEADER |
| validatorGuardComment | INVALID_STATUS | VALIDATOR_GUARD_COMMENT_INVALID_STATUS |
| validatorGuardComment | INVALID_REASON | VALIDATOR_GUARD_COMMENT_INVALID_REASON |
| validatorGuardComment | INVALID_WORKFLOW_RUN | VALIDATOR_GUARD_COMMENT_INVALID_WORKFLOW_RUN |
| validatorGuardComment | INVALID_GUARD_ARTIFACT | VALIDATOR_GUARD_COMMENT_INVALID_GUARD_ARTIFACT |
| errorCodesDoc | MISSING_MARKERS | ERROR_CODES_DOC_MISSING_MARKERS |
| errorCodesDoc | OUTDATED_TABLE | ERROR_CODES_DOC_OUTDATED_TABLE |
| errorCodesPolicy | PREFIX_MISMATCH | ERROR_CODES_POLICY_PREFIX_MISMATCH |
| errorCodesPolicy | DUPLICATE_VALUE | ERROR_CODES_POLICY_DUPLICATE_VALUE |
| validatorContractsSummary | INVALID_JSON | VALIDATOR_CONTRACTS_SUMMARY_INVALID_JSON |
| validatorContractsSummary | INVALID_PAYLOAD_OBJECT | VALIDATOR_CONTRACTS_SUMMARY_INVALID_PAYLOAD_OBJECT |
| validatorContractsSummary | INVALID_SCHEMA_VERSION | VALIDATOR_CONTRACTS_SUMMARY_INVALID_SCHEMA_VERSION |
| validatorContractsSummary | INVALID_OVERALL_STATUS | VALIDATOR_CONTRACTS_SUMMARY_INVALID_OVERALL_STATUS |
| validatorContractsSummary | INVALID_COUNT_FIELD | VALIDATOR_CONTRACTS_SUMMARY_INVALID_COUNT_FIELD |
| validatorContractsSummary | INVALID_CHECKS_ARRAY | VALIDATOR_CONTRACTS_SUMMARY_INVALID_CHECKS_ARRAY |
| validatorContractsSummary | INVALID_ERROR_CODES_ARRAY | VALIDATOR_CONTRACTS_SUMMARY_INVALID_ERROR_CODES_ARRAY |
| validatorContractsSummary | INVALID_CHECK_ENTRY | VALIDATOR_CONTRACTS_SUMMARY_INVALID_CHECK_ENTRY |
| validatorContractsSummary | COUNT_MISMATCH | VALIDATOR_CONTRACTS_SUMMARY_COUNT_MISMATCH |
| validatorContractsSummary | STATUS_MISMATCH | VALIDATOR_CONTRACTS_SUMMARY_STATUS_MISMATCH |
| validatorContractsSummary | ERROR_CODES_MISMATCH | VALIDATOR_CONTRACTS_SUMMARY_ERROR_CODES_MISMATCH |
| suiteBaselineRecommendation | INVALID_PAYLOAD_OBJECT | SUITE_INVALID_PAYLOAD_OBJECT |
| suiteBaselineRecommendation | INVALID_SOURCE_SNAPSHOT | SUITE_INVALID_SOURCE_SNAPSHOT |
| suiteBaselineRecommendation | INVALID_SUITE_COUNT | SUITE_INVALID_SUITE_COUNT |
| suiteBaselineRecommendation | INVALID_FORMAT | SUITE_INVALID_FORMAT |
| suiteBaselineRecommendation | INVALID_BASELINE_VALUE_EMPTY | SUITE_INVALID_BASELINE_VALUE_EMPTY |
| suiteBaselineRecommendation | INVALID_BASELINE_VALUE_JSON_ARRAY | SUITE_INVALID_BASELINE_VALUE_JSON_ARRAY |
| suiteBaselineRecommendation | INVALID_BASELINE_VALUE_JSON_PARSE | SUITE_INVALID_BASELINE_VALUE_JSON_PARSE |
| suiteBaselineRecommendation | INVALID_BASELINE_VALUE_CSV | SUITE_INVALID_BASELINE_VALUE_CSV |
| suiteBaselineRecommendation | INVALID_GH_COMMAND_EMPTY | SUITE_INVALID_GH_COMMAND_EMPTY |
| suiteBaselineRecommendation | INVALID_GH_COMMAND_CONTENT | SUITE_INVALID_GH_COMMAND_CONTENT |
<!-- validator-error-codes-table:end -->

### Operator token governance (#2280)

`npm run guard:metravel-token` runs in lint/precommit; the JS/Python consumers and
active guidance may not read token caches directly or capture issuer stdout.
Focused checks: `metravelToken`, `guard-metravel-token`, `questTranslateCli`,
`update-quest-content-finale`, `report-travel-404` and token bridge tests. CLI
regressions use an explicit isolated test preload for ephemeral loopback servers;
this does not relax operational origin/TLS/redirect rules. Production acceptance
uses `apply-quest-patches --dry-run --auth-check` with an expired readonly fixture
and separate private OS temporary cache directory. Never invalidate, log out or
poison a working operator/browser/MCP cache; content writes must remain zero.
