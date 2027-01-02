# Rules

## Project scope

- Current project is `metravel2`.
- The app codebase root is `metravel2/` (the folder that contains `package.json`).
- Treat `docs/` (this folder) as the source of truth for development rules.
- Route tasks to their owned checkout using «Frontend and backend task lifecycle».
  A task scoped to one repository does not include unrelated work in the other.
- Local backend sync runs before the first runtime probe of the testing session.
  Use `docs/WORKFLOW_OPERATIONS.md` → «3.0 Локальный стек и обновление бэкенда
  перед тестированием» for commands, migrations and restart. This sync applies
  to the local checkout only.
- If a frontend task depends on missing or broken backend behavior, leave a concrete blocker and link/create the `area=back` task instead of shipping a mock-only or silently failing frontend path.

### Owned repositories only (mandatory)

- Work only in our MeTravel project repositories: this frontend/app/docs
  repository and the backend within its existing authorization boundaries.
  Another repository belongs to this scope only when the owner directly and
  unambiguously identifies it as one of our project repositories.
- Upstream and third-party repositories are read-only. Do not create external
  repositories or reproduction repositories, forks, branches, commits, pushes,
  issues, pull requests, comments, or other mutations there. A fork in our own
  GitHub account is still a third-party contribution target, not a MeTravel
  project repository. Authentication and repository ownership in an account do
  not establish project ownership.
- A task-board link, its title, scope or acceptance criteria, «делай», and a
  choice of GitHub account do not expand this repository boundary. If a card
  proposes an upstream issue or PR, refine that plan into work in our repository
  rather than executing the external publication.
- Before any Git or GitHub mutation, identify the target repository, compare
  its canonical origin and project ownership with the allowed scope, and stop
  if that ownership is not established. Never substitute an upstream fork for
  the project's origin. Pass the same boundary to every delegated agent and
  reject plans or diffs that cross it during review.
- For dependency defects, read upstream source, releases and existing public
  issues; keep patches, tests, documentation and board evidence in our project.
  Local reproductions may use ignored fixture folders without initializing
  another Git repository, committing, or publishing them. Track the exact
  upstream release that would allow a local patch to be removed.
- This rule grants no additional backend, server, store or release authority.
  Their existing gates continue to apply inside our repositories.

### Frontend and backend task lifecycle

- Owner rule (2026-11-06): a request to implement a board slice or sprint includes
  eligible `area=front` and `area=back` cards in that scope. Sprint acceptance
  likewise includes both areas in `testing`. An explicitly scoped area,
  read-only diagnosis or human-only task keeps its own boundaries. Keep one
  writer per card and separate cards, repos and evidence for linked work.
- Shared sequence: claim `in_progress`, plan (OpenSpec by repo rules), implement,
  run targeted checks, independent `review`, explicit-path commit and push,
  `testing`, deploy when applicable, verify the live Done gate, then `done`.
  An implementation request authorizes these ordinary stages without a separate
  card number or deploy confirmation. The release session pushes,
  sets `testing` and drives the rollout; the acceptance session closes the card. Maintenance windows, destructive data operations, missing access and
  store stages keep their own gates.
- Frontend: `kelios/metravel2`, `main`, frontend review gate and
  `scripts/deploy-prod.sh`; verify `.build-source.json` and required behavior.
  Backend: `sergey-savran/metravel`, `master`, `../metravel-backend/AGENTS.md`,
  `CLAUDE.md` and its `backend-change-workflow`. Run review and Git steps there.
  The authorized operator follows `deploy/prod/README.md` with
  `METRAVEL_ROLLOUT_COMPOSE_BIN="docker compose"` and verifies the deployed
  revision and API/data/health as required. Nginx has a separate rollout.
  Client UI and devices belong to the linked frontend contract. Keep tracked
  production paths immutable; honor rollout locks and cleanliness gates below.

## Application architecture and localization

- Metravel's active product surfaces are desktop web, mobile web, Android,
  iPhone, and iPad. The first App Store release uses one universal iPhone/iPad
  target. iPadOS-specific full-screen, resizable-window, portrait/landscape,
  screenshot, and acceptance evidence are required for release/config changes
  that affect tablet support.
- Before every task, record
  `Platform impact: desktop web | mobile web | Android | iOS | shared | none` and
  `Localization impact: all current locales | selected locales | none`.
  `none` must be a considered conclusion, not an omitted check. `shared` means
  common code or multiple affected surfaces; it does not by itself require
  Android or Apple mobile device validation.
- Shared components, hooks, services, API adapters, and state must preserve all
  affected active platforms. Platform files may adapt engines, permissions,
  safe areas, storage, or native APIs, but must not silently fork product behavior.
- Mobile web, Android, iPhone, and iPad implement one responsive mobile UX. The same hierarchy,
  action order, key geometry, states, and touch semantics are an architectural
  invariant. Choose runtime targets by `docs/TESTING.md` → «Risk-based validation
  and evidence reuse»: responsive changes use mobile web first and desktop web;
  identical shared behavior is checked once, and native-specific behavior uses
  its relevant simulator/device layer. OS APIs, permissions, safe
  areas/insets, and rendering engines may differ without changing product meaning.
- The production locale registry is defined by `i18n/config.ts`; it currently
  contains RU/BE/UK/PL/EN with RU as default/fallback. `i18n/resources.ts` and the
  Russian resources define the typed namespace/key contract.
- Localize app-owned UI copy, accessibility text, validation, errors, toasts,
  empty states, legal/SEO/PDF UI, and display dictionaries. Do not client-translate
  user/editorial/API content, place names, comments, messages, or stable backend
  codes without a separate content-locale/API contract.
- Quests are the first consumer of such a content-locale contract (#2197): reads
  carry `lang`, quest content query keys end with the locale, the response's
  `content_locale` (absent = `ru`) is what the player actually reads. Contract —
  `docs/features/quests.md` → «Язык контента».
- Use `useTranslation()` from `@/i18n` in React code and the shared translation
  helpers outside React. Use `i18n/format.ts` for locale-sensitive formatting,
  plural selection, and collation; do not hardcode `ru-RU` or manual plural rules.
- A set of plural forms is one key family `<key>_one/_few/_many/_other` in every
  locale, read through `translatePlural`; separate keys per form
  (`selectPlural(n, { one: t(k1), … })`) fail `__tests__/i18n/pluralFormSets.test.ts`,
  and `|` lists are legacy kept to the same form checks (#2238). A phrase
  around a number, date or link is one value with `{{value1}}`, not fragments
  glued by edge spaces; `__tests__/i18n/fragmentParity.test.ts` keeps edge
  whitespace and first-letter case equal to RU and the fragment count from
  growing (#2237).
- Never build a displayed number on the call site: `toFixed` plus a hardcoded
  unit (`4.6`, `1.2K`, `1.5 KB`) is `LOCALE-NUMBER-FORMAT-001` and fails
  `npm run guard:locale-number-format`. Units come from a translation key, and
  domain wrappers (`utils/distanceCalculator.ts`, `utils/ratingHelpers.ts`,
  `utils/fileSize.ts`) stay the single entry point for distance, rating, and
  file size.
- Add every new translation key to all production locales in the same change.
- Strings printed only by build-time projections (the SSR quest projection
  `scripts/lib/questWebProjection.js`, `scripts/lib/questLocalePackage.js`)
  are SSG-only resources (#2399): `i18n/locales/<locale>/ssg/*_ssg.ts`, namespace
  `…Ssg`, typed by `i18n/ssgResources.ts`, read through `loadSsgCatalogs`.
  `i18n/resources.ts` never imports them, so they stay out of client locale
  chunks; application code must not reference `…Ssg:` keys or these modules
  (`__tests__/i18n/ssgOnlyResources.test.ts`). A key the client also reads stays
  in runtime resources.
  Preserve deterministic web SSR/hydration and the existing native locale/storage
  lifecycle; do not add locale URL prefixes or `hreflang` without a separate SEO
  routing contract.
- The owner accepted the quest-detail routing contract #2208 on 2026-10-09:
  BE/UK/PL/EN use `/{locale}/quests/{numericCityId}/{slug}`, while RU numeric
  canonicals and aliases keep their existing addresses. Membership and
  reciprocal alternates come from the SSR quest projection
  (`scripts/lib/questWebProjection.js`) and the live backend serving projection;
  the static v1 package was retired in #2766. See
  `docs/features/quest-locale-routing.md` and `docs/ops/quest-locale-release.md`. Other route families remain under their
  separate SEO contracts; site-wide/article localization stays in #1332.
- Any localization-impacting change must pass `npm run test:i18n` plus the normal
  feature checks. Common/shared copy is checked on the affected web surface;
  Android or iPhone locale lifecycle evidence is required only when the change
  affects that platform's storage, provider, configuration, or runtime behavior.

## Development workflow

- Before starting any change, review relevant files in `docs/`.
- New features, contract changes, complex/recurring bugs, SEO-sensitive changes,
  media-pipeline work, and cross-platform or frontend/backend changes use the
  OpenSpec workflow from `docs/spec-driven-development.md`: create, review, and
  validate planning artifacts before apply. A direct request to implement, build,
  or fix authorizes the necessary proposal → apply sequence in the same flow;
  do not ask for a second confirmation of work already authorized. Explicit
  implementation authority wins even when the request mentions or invokes
  `openspec-propose` (for example, “propose and implement”). A planning-only
  request or an `openspec-propose` invocation without an implementation instruction
  stays planning-only until the user requests implementation. This routing rule
  also applies when generated vendor skills say every initial request authorizes
  planning only. Material
  unresolved scope questions still require clarification. Exact authorization
  gates for store build/upload/submit/release and other external operations remain
  unchanged. OpenSpec does not replace the MCP task board, Task Contract, project
  skills, or validation/Done gates.
- For frontend work, use the `main` branch:
  - check the current branch before editing;
  - do not create or switch to another branch unless the user gives a new explicit instruction;
  - if the current branch is not `main`, stop before making changes and ask how to proceed;
  - exception — a task's own worktree (harness `.claude/worktrees/*` on `claude/*`,
    or a detached `git worktree add --detach`): this is the normal place for a task, but the work must
    not stay there. When the task is done, submit it to the release queue
    («Delivery-owner handoff across sessions»); do not port it to the primary
    checkout and never push the worktree branch. A review verdict recorded in such a
    worktree stays valid there: the `review → testing` hook looks for the task
    verdict in every worktree of the repository and fingerprints the tree it
    was recorded in; a `pass` from another worktree counts only once the
    reviewed content matches `origin/main` (#3472, `docs/TASK_BOARD_MCP.md`).
- Commit and push the task diff before a board task moves to `testing`. Backend
  uses its own commit gate and the `release_queue.py` handoff to `master`; the release
  session then moves the card with `area=back` and a line `Backend master: <sha>` per
  pushed commit (`take` gives a handed-over commit a new sha) in the description, which the hook checks against backend `origin/master`. The frontend
  `review → testing` gate is a `pass` verdict **plus** the reviewed diff in `main`. The
  task session records the verdict and runs `release-queue.js submit`; the release session
  commits, pushes and sets `status=testing` («Delivery-owner handoff across sessions»). Full
  protocol, escape hatches and exceptions: `docs/TASK_BOARD_MCP.md` → «Коммит и пуш —
  часть перехода `review → testing`». Binding invariants:
  - task sessions do not commit on `main`. `git add -A` and a pathless `git commit` are forbidden
    in the shared checkout: they sweep other sessions' unfinished files and ship them past
    their own review gate;
  - `pre-commit` passes only staged paths to `check:fast` through an ignored temporary
    manifest. The runner keeps its global guards; another session's unstaged/untracked
    paths are not selective lint/test inputs. A manual `npm run check:fast` retains
    its working-tree scope;
  - push `main` only; never push a `claude/*` auto-worktree branch;
  - record the commit sha in the ticket `description`: acceptance, production deploy and any
    later analysis read the pushed code, not somebody's working tree. Having nothing of
    your own to commit is a valid outcome — write it in the ticket and move the status on.
- Since 2026-09-20 the chain continues past `testing` without a separate owner command
  (owner rule: a task is driven end to end — deploy, then test on production, then `done`):
  `status=testing` → production deploy (`frontend-deployer`, one command
  `DEPLOY_QUIET=1 scripts/deploy-prod.sh <task sha>` — isolated worktree, shared build lock
  and the parallel-deploy check live in the script, budget ≤5 minutes —
  `docs/WORKFLOW_OPERATIONS.md` §3.4–3.5) → acceptance on production (`board-reviewer`:
  `.build-source.json` sha contains the task commit, Done gate probed against
  `https://metravel.by`) → `done`; a confirmed defect returns the task to `todo` with a
  comment and the cycle repeats. Backend follows the same stages with its own operator and
  API/data acceptance. Store releases, the dev host and `needs_human` stay outside
  this chain. Protocol: `docs/TASK_BOARD_MCP.md` → «Выкат и приёмка на проде — часть перехода
  `testing → done`». The release session deploys and the acceptance session
  tests: «Delivery-owner handoff across sessions» below.
- Protected project/release files (`eas.json`, `app.json`, `.github/workflows/`, `nginx/`, `plugins/`, `public/robots.txt`, `public/sitemap.xml`, `entry.js`) require an explicit user request that puts the file or its behavior in scope. Do not change them as incidental cleanup.
- Changes to `scripts/` within an assigned task do not require separate owner approval (owner instruction, 07.10.2026). Apply the same mandatory review, validation and operation gates as for other task-owned source files; authorization to edit a script does not authorize an otherwise gated external operation.
- Before deploying to production, validate the local code in production-like conditions:
  - build a production web export (`dist/prod`)
  - run checks against that build (not against a dev server)
- After each logical change, run checks that match the scope of the change:
  - точечные, локальные изменения: запускай только релевантные проверки для затронутой области;
  - средние изменения: запускай релевантные тесты и линт для затронутых файлов/модулей;
  - крупные или сквозные изменения: обязательно запускай полный прогон:

```bash
npm run lint
npm run test:run
```

  During `review`, these checks are limited to source-level validation such as
  static guards, lint, type checks, and focused unit tests. Browser/API runtime,
  simulator, physical-device, and TestFlight QA belong only to `testing`, after
  the reviewed diff is committed and pushed to `main`.

- Skipped tests are not allowed in the repository:
  - do not leave `it.skip`, `test.skip`, `describe.skip`, `xit`, or `xtest`;
  - if a test is broken, fix it, replace it with stable coverage at the correct level, or remove the obsolete test in the same task;
  - the green baseline is `0` skipped tests unless a documented project-level exception is explicitly added to `docs/`.

- Select the smallest meaningful verification and reuse compatible passing
  evidence according to `docs/TESTING.md` → «Risk-based validation and evidence
  reuse». Responsive/visual changes require mobile web first and desktop web,
  screenshots and console evidence; identical shared logic or content does not
  require the same flow on every viewport/OS. A deploy adds a narrow production
  smoke, not an automatic repeat of the full locally passed suite.
- A shared file, component, hook, or service does not by itself create a device
  gate. Android/iOS-specific observable behavior uses the relevant emulator or
  simulator; physical devices are required for capabilities they alone can prove
  or an assigned release gate. Preserve
  mobile parity in implementation even when no native device gate is applicable.
- Always self-verify at the assigned stage (mandatory):
  - QA that creates complaints or moderation requests must complete the cleanup
    and notification checks in [«Уборка тестовых жалоб и модерационных заявок»](./WORKFLOW_OPERATIONS.md#уборка-тестовых-жалоб-и-модерационных-заявок)
    before reporting completion;
  - implementation and code-review agents verify source and automated code-level checks, then submit the reviewed diff to the release queue; the card stays in `review` until the release session pushes it and sets `testing`; the testing/acceptance agent verifies observable behavior end-to-end and never reports the task `done` while required QA is pending;
  - code review never opens a browser, simulator, or physical device and never uses runtime evidence as its verdict; it records the exact testing scenario in the handoff instead;
  - **never offload browser verification to the user.** Asking the user to scroll, hard-refresh, open devtools, run a console snippet, take a screenshot, or "tell me what you see" is NOT verification — it is offloading, and it is forbidden as a substitute for doing it yourself. The user reporting a bug is the input; confirming the fix in a browser is your job, not theirs;
  - if the preview/dev server is flaky (crashes, slow bundling, route redirects, transient API timeouts), restart it, wait, re-navigate, or retry until verification actually completes — instability is not an acceptable reason to skip verification;
  - during `testing`, if the default preview cannot reach or lay out the target (headless viewport reports `0`, RN-Web scrolls an inner container so `window.scrollTo`/IntersectionObserver never fire, the route is production-only, dev-SSR crashes on the page), exhaust an alternate self-verification path BEFORE declaring a blocker — e.g. build a local prod web export and serve it statically with a prod-API proxy (`Prod Static` / `Dist Prod` launch), drive it with Playwright/e2e, or device-verify on the real Android build. "The preview couldn't show it" is only a real blocker once every available path has actually been tried and reported;
  - when a physical Android capability or explicit USB/release gate is relevant in `testing`, run `adb devices -l` before marking the phone unavailable, install the local build and execute only the relevant `AND-USB-*` cases; ordinary Android-specific UI uses the selected emulator and does not add a phone pass;
  - inability to start a required check is not a completed QA verdict. If an
    exact access, login, unlock/connect action, Android phone or iPhone is
    required, stop the acceptance turn and ask the owner for that concrete
    unblock action; after the response, continue the same check. Do not hand off
    the task as a pending verdict, do not park it in `testing` for missing access,
    and do not claim it is done before the check completes;
- Authenticated QA (allowed):
  - for QA/testing that requires a signed-in user, you may sign in using the dedicated end-to-end test account from `.env.e2e` (`E2E_EMAIL` / `E2E_PASSWORD`);
  - prefer the e2e auth mechanism — the Playwright auth setup or a programmatic login (login API → `Authorization: Token <token>` injected into the store/headers) — over hand-typing credentials into UI fields, and reuse the e2e session where possible;
  - the default scope is local/preview QA. Creating, checking and deleting the e2e account's own test entities on production is separately and permanently permitted by the owner (`docs/WORKFLOW_OPERATIONS.md` → «3.1.1 Тестовые данные на production»); that permission never extends to other users' articles, quests, travels or settings. Never use these credentials for destructive or irreversible actions;
  - never print, echo, log, screenshot, or commit the credential values — keep them only in `.env.e2e`.
- Android build/testing policy (mandatory). Full procedure — `docs/WORKFLOW_OPERATIONS.md`
  → «3.2 Android device testing and builds». Binding invariants:
  - Android EAS/cloud builds and submits are disabled: never run
    `eas build --platform android`, `eas submit --platform android` or an EAS
    `--platform all` command. Android is built locally with the project Gradle wrapper and
    published only through the production-only Google Play API script; the active
    closed-testing surfaces (`alpha`, `internal`, `beta`, testers, countries and their
    releases) must not be touched by the production release automation;
  - Android-specific QA uses a locally built app on the assigned emulator or physical
    device. USB phone evidence is required for physical capabilities or an explicit
    device/release gate; identical shared behavior does not add it automatically.
    Mobile web viewport evidence and Expo web export do not prove native behavior;
    a blocked build/install is reported with the exact command, result and next safe step,
    never as a passed verification.
- iOS validation policy (mandatory). Full procedure — `docs/WORKFLOW_OPERATIONS.md` →
  «3.2.1 iOS testing and release operations». Binding invariants:
  - local Xcode/simulator/device QA is a normal path for assigned iOS-specific observable
    behavior, configuration or runtime; common/shared code alone does not create an
    iPhone/iPad gate;
  - simulator evidence never covers hardware, signing, TestFlight, APNs delivery, Universal
    Links, HEIC, biometrics or production embedded configuration; physical iPhone evidence
    is required for device capabilities and lifecycle; physical iPad/TestFlight evidence is
    required when assigned by the tablet release matrix. The exact processed TestFlight build is the
    App Store acceptance boundary;
  - signed distribution build, App Store Connect/TestFlight upload, App Review submission
    and storefront release are four separate operations, each requiring an explicit current
    user command. Never infer or automate the next gate.
- Task-board token recovery (mandatory): on `HTTP 401` from `/api/tasks/`,
  `/api/tasks/board/`, `/api/sprints/` or the MCP `ticket-board` tools, refresh the staff
  DRF token by the procedure in `docs/TASK_BOARD_MCP.md` → «Troubleshooting» before
  anything else. The refreshed token is written only to `.secrets/metravel-task-board.env`
  and never to chat, screenshots, committed files or shell logs. A local fallback draft is
  allowed only after the refresh itself fails or the refreshed token is not authorized, and
  must still be synced to the board before handoff when access is restored.
- Dev media caveat:
  - in local dev, article/travel images may fail to load because content can come from production data while media files remain tied to production storage/CDN access;
  - do not treat this alone as a frontend bug and do not change app code only to “fix” dev-only missing production media;
  - fix real frontend regressions instead, such as broken navigation, scrollspy/highlight logic, rendering bugs, or invalid URL normalization introduced by frontend code.
 
- Always verify the changed scope before finishing the task.
  - For small, isolated changes, this can be a targeted lint/test check instead of the full suite.
  - For larger changes, use the full `npm run lint` and `npm run test:run` pass.
- Long-running operation coordination is mandatory. The full protocol (process/lock
  checklist, `validation delegated` vs `validation skipped`, wrapper contract) lives in
  `docs/WORKFLOW_OPERATIONS.md` → «3.4 Координация долгих операций». Binding invariants:
  - deploys, release/build commands, production web builds, Android/iOS local or EAS builds and installs, server rebuilds/restarts, full/preflight checks, Playwright/e2e, Lighthouse, and any command that writes shared build/test artifacts are exclusive by operation type and target. Check running processes (`ps`/`pgrep -af`) and locks (`dist/.prod-build.lock`, `.codex-temp/ops/*.lock`) first and never start a duplicate of an active one;
  - Stop a test or quality gate launch immediately if the checkout already has a live `.codex-temp/ops/quality-gate.lock` or active quality process. Do not wait, poll, monitor, retry after release, or start a narrower bypass test. Keep shared servers, builds and outputs exclusive. For a dedicated full quality repair cycle, follow `docs/WORKFLOW_OPERATIONS.md` → «Полный цикл качества в отдельном клоне».
  - a project-owned wrapper's exit code `0` with `SKIPPED` is coordination evidence, never green validation and never a final board verdict. Request the active owner's result and resume the same acceptance pass; do not close or park the task on delegation alone;
  - do not kill, restart, or replace another agent's process unless the user explicitly asked for it or a documented safe wrapper owns that cleanup; remove a lock only after confirming the process is gone or the documented stale window has passed.
- Store temporary debugging artifacts only in ignored local folders such as `.codex-temp/` or `.codex-debug/`.
  - Do not put ad-hoc screenshots, traces, logs, JSON reports, or throwaway QA output in tracked project folders.
  - Keep only artifacts that are still useful for the current task, and delete stale or unnecessary debug output before handoff.
- Always fix known real problems before handoff.
  - Treat failures, runtime errors, broken UI states, invalid external-link usage, dead imports, and regressions discovered in the touched area as part of the current task.
  - Do not leave known failing checks or broken behavior in the changed scope.
  - If a discovered issue is outside the task boundary, requires unavailable server/secret access, or would need a risky migration, document it as a blocker with the concrete risk and required next verification instead of silently ignoring it.
- Debug/output hygiene (mandatory):
  - do not place debug information, temporary screenshots, console dumps, ad-hoc JSON reports, QA captures, or other local investigation artifacts in the repository root;
  - such files must not be committed to git;
  - use ignored locations like `tmp/`, `artifacts/`, `test-results/`, `playwright-report/` or keep them outside the repository;
  - if a temporary debug file already appeared in the root or in git, remove it in the same task instead of leaving it behind.
- Task board tracking (mandatory). The shared MCP task board is the only permanent
  backlog. Each of these is defined once in `docs/TASK_BOARD_MCP.md` — load the relevant
  section before a board mutation or acceptance instead of working from memory: column
  semantics («Семантика колонок и владельцы переходов»), area routing and acceptance
  («Единый цикл для `area=front` и `area=back`»), the seven description
  sections («Правило: описание задачи — по-русски и человеческим языком»), the contract
  template («Правило: у каждой FE/BE задачи есть контракт») and the enforced card gate
  («Гейт качества карточки»). Binding invariants:
  - before creating, reopening, or splitting a task, run the problem-history preflight
    (`docs/PROBLEM_MEMORY.md` through `$metravel-problem-memory`) across all board
    statuses including `done` and `wont_do`, and record
    `reuse | reopen | create-linked | create-new`; a recurrence appends a dated
    `Recurrence Log` to the canonical task;
  - frontend, backend, and cross-functional work items are created on the board through
    `ticket-board`. Task `area` is only `front` or `back`: Android app bugs are
    `area=front` with `[AND-...]` context, iOS app bugs are `area=front` with `[IOS-...]`
    context, `area=back` is backend/API/server only. Device evidence is added only for
    platform-specific scope;
  - every `area=front`/`area=back` task carries the Task Contract, an active sprint,
    dependencies, blockers, validation and a Done gate, and its description is written in
    Russian in the seven mandatory sections; contract headings and field names stay
    untranslated as identifiers. Enforced by `.claude/hooks/task-quality-gate.mjs` and
    `npm run board:audit`;
  - status follows the actual work: `todo`/`in_progress` for remaining or ongoing work,
    `review` while a completed implementation waits for code review, `testing` only while
    an in-scope QA pass is active or an exact retest/temporal record is pending, `done`
    when all available mandatory in-scope checks are green. Irrelevant or out-of-scope
    evidence neither blocks `done` nor holds a ticket in `testing`;
  - `blocked_by` is only a concrete unresolved hard dependency that prevents the work
    itself — never an incomplete Done gate, a pending reviewer, or missing access;
  - `testing` is never a parking outcome after an attempted acceptance: pass → `done`;
    the ticket's own unfinished work → `todo` with a comment; a separate confirmed defect →
    a linked ticket after the Problem Memory preflight. Missing access, device or gate
    result stops the turn with a concrete unblock request and the same pass resumes;
  - do not create new local `tasks/*.md` files as the normal workflow; they are only a
    temporary fallback when the board is unavailable and must be synced before handoff.
    Do not create ad-hoc backend task notes outside the board workflow.
- Validation evidence quality (mandatory) — each rule below is the headline of a case
  where a green check let a recurrence through; the incident behind it and the full
  wording are in `docs/TASK_BOARD_MCP.md` → `#### Качество evidence`:
  - measure a quantity, not the absence of an error — a transform/size/count/order task
    records the before/after number, never `200 OK` or "page opened";
  - fail-open is forbidden as behaviour and as validation; `Validation` must contain the
    negative probe that distinguishes an unsupported input from a valid one;
  - a build- or deploy-time check does not satisfy the Done gate for a user/crawler-visible
    production surface: a recurring production probe that fails on regression is required;
  - a test that mocks the primitive under investigation is not contract evidence — at least
    one test must exercise the real construction path (URL, payload, cache key);
  - a consolidation task does not close without naming the CI guard that fails when the new
    single contract is bypassed;
  - from the third recurrence in one problem family, a further point fix is acceptable only
    as a temporary mitigation with an owner and a removal condition, and the linked
    structural task must exist.
- For performance checks (Lighthouse), run against a production web export:

```bash
npm run build:web:prod
npm run lighthouse:travel:mobile
npm run lighthouse:travel:desktop
```

- After deploying to production, validate performance against the real production URL (PageSpeed Insights or Lighthouse).
- Web caching policy (mandatory):
  - Do not re-introduce Service Worker runtime/static caching for web pages/assets.
  - Do not add user-facing flows that ask to "clear cache" after deploy.
  - Update rollout must be automatic (server headers + fresh build artifacts only).
  - Do not use client-side cache-bust/reload workarounds in runtime:
    - no forced `window.location.reload(...)` to recover from deploy mismatch,
    - no query-param cache busting like `?__r=` / `?__cb=` appended to JS/CSS URLs at runtime.
  - Do not add pre-hydration "self-heal" scripts that reload the page on version mismatch/chunk error.
  - Keep release consistency at the HTTP layer (Nginx/CDN headers + atomic static deploy), not via browser-side reload hacks.
  - That layer has two bounds, and one exception follows from them (owner decision 2026-10-05, #2186). The deploy keeps the chunks of earlier releases for open tabs within 14 days and within a byte budget (`EXPO_OVERLAY_MAX_MB`, 256 MB): on the 15 GB prod host the window cannot follow the number of deploys without a limit. A tab older than those bounds may ask for a chunk that is gone, and the only allowed recovery is the existing one-shot guard `utils/chunkReloadGuard.js`: one reload on a failed load of an `/_expo/static/js/web/*.js` chunk. It is a safety net behind the retention window, not a substitute for it — no other reload, version-polling or cache-bust recovery may be added, and the guard must not be widened to other failures. Budget, evidence and bounds: `docs/ops/prod-disk-growth.md`.
  - Do not set `Cache-Control: immutable` for `/_expo/static/*.js` by default.
  - For Expo JS bundles/chunks, keep revalidation (`max-age=0, must-revalidate`) unless content-addressed hash stability is explicitly verified across releases.

### Code quality and simplicity (mandatory)

- Do not overcomplicate solutions. Prefer the simplest clear implementation that solves the task.
- Every code-changing task must finish with `$metravel-code-reviewer` in
  review-and-fix mode over the complete task-owned diff. The reviewer fixes
  confirmed correctness, duplication, unnecessary-complexity, reuse,
  efficiency, and contract problems, then re-reviews the full resulting diff
  and reruns relevant code-level validation only. Browser/API runtime, e2e,
  simulator, and device QA remain in `testing`. A findings-only pass is
  insufficient unless the user explicitly requested a read-only review or the
  diff takes the small-diff route below, where `code-review-gate` returns its
  findings to the implementer. The shared criteria for every reviewer are
  `docs/AGENT_ROLE_CONTRACTS.md` → «Чек-лист ревью кода и архитектуры»; an
  `architecture` finding is returned to the implementer, never patched over by
  the reviewer, because a reviewer's patch leaves the mechanism in place.
- Prefer a dedicated `review-auditor` agent for independence; if agent
  delegation is unavailable, apply the same skill in the current agent. The
  reviewer re-reviews its own fixes and must not recursively launch another
  reviewer.
- Review depth follows risk (owner rule, 2026-10-05). A small diff — up to 80
  changed lines of code excluding tests and docs, one area, no change to
  API/data contracts, `scripts/`, guards, hooks, navigation or auth — gets one
  independent review: `code-review-gate`; the implementer fixes its findings and
  the gate runs again. Everything else, including a multi-card train and
  high/highest cards, goes through `review-auditor` and then `code-review-gate`.
- Reviewer fixes stay inside the authorized task scope and preserve unrelated
  dirty worktree changes. Do not use this gate for taste-driven rewrites or as
  authority for an unrelated redesign, backend mutation, or broad migration.
- Write code to be easy to read and maintain:
  - clear naming
  - small focused functions/components
  - predictable control flow
- Reuse existing components, hooks, helpers, and utilities before creating new ones.
- If you see clear duplication or overgrown logic, refactor to a simpler structure as part of the task.
- If you find unused code (dead imports, unused functions/components/files), remove it.
- If you find real errors or broken behavior during the task, fix them before handoff; only document a blocker when the fix is impossible in current scope or cannot be verified safely.
- Write and refactor code using current 2026 practices by default:
  - prefer up-to-date, actively supported framework and language patterns;
  - avoid legacy or deprecated approaches when a modern project-approved alternative exists;
  - if compatibility constraints force an older pattern, keep it local and document the reason in code or the relevant doc.

### Nginx config ownership (mandatory)

- Источник правды один: `deploy/prod/nginx/nginx.conf` в backend-репозитории
  (`../metravel-backend`, branch `master`). **Любое** изменение nginx — CSP,
  security-заголовки, кэш, редиректы, `location`, rate-limit, proxy, логи —
  делается только там профильным backend-исполнителем, через задачу
  `area=back` на борде.
- `nginx/nginx.conf` в этом репозитории — **read-only локальная копия**, а не
  конфигурация. Её никто не читает и никуда не деплоит: ни `build-prod.sh`, ни
  `build-dev.sh`, ни один скрипт или compose-файл репозитория. Правка этого
  файла не меняет прод ни на байт и не является выполнением задачи.
- Править локальную копию запрещено — в том числе «заодно с фичей» и в том
  числе когда фронтовая фича без правила nginx не работает. Копия обновляется
  только целиком, снимком из backend `origin/master`, с указанием источника и
  даты в шапке файла.
- Читай канонический конфиг из backend checkout. Изменение веди там как
  `area=back` по правилам backend и отдельному регламенту Nginx.
- Порядок, когда фронтовой фиче нужно правило nginx:
  1. снять фактическое состояние прода read-only пробой (заголовки ответа —
     команды ниже);
  2. сверить с источником правды:
     `git -C ../metravel-backend show origin/master:deploy/prod/nginx/nginx.conf`;
  3. завести задачу `area=back` с точным диффом директив — не «поправить CSP», а
     список: что добавить, в какую директиву, зачем, как проверить;
  4. фронтовую задачу держать в `review`/`testing` до деплоя бэком; `blocked_by`
     ставить только если без правила nginx нельзя дописать код (обычно можно).
- Инцидент 2026-08-19 (из-за него правило ужесточено): веб-кнопке Sign in with
  Apple (`#1506`) нужны `appleid.cdn-apple.com` в `script-src` и
  `appleid.apple.com` в `connect-src`/`frame-src`. Домены дописали в локальную
  копию (`d45b2429`) — прод их не получил, на проде кнопка упирается в CSP.
  Правильный путь — задача бэку `#1508`.
- Инцидент 2026-07-26 (`#1090`): `/travels/<slug>` обслуживает Django-вью
  `public_travel_slug_view`, которая отвечает заголовком
  `X-Accel-Redirect: /__internal/travel-shell`; внутренний URI резолвится
  правилами backend-конфига. Поэтому блок `location ~ ^/travels/.+` из
  `nginx/nginx.conf` на поведение прода по этому маршруту не влияет, и «починка»
  SEO-выдачи правкой фронтового конфига невозможна.
- Диагностический признак принадлежности маршрута: сравни заголовки ответа с
  `add_header`, объявленными во фронтовом `location`. Если прод не вернул их
  (`Cache-Control`, `Pragma`, `Expires`, `Access-Control-Allow-Origin`), запрос
  обслужен не этим блоком — маршрут backend-owned.

```bash
curl -sI -A Googlebot https://metravel.by/travels/<slug> | grep -iE 'cache-control|pragma|expires|access-control'
curl -sI https://metravel.by/ | tr ';' '\n' | grep -iE 'script-src|connect-src|frame-src'
```

- Вывод для работы: расхождение прод-поведения с `nginx/nginx.conf` — это не баг
  фронтового конфига и не повод его править. Диагноз оформляется задачей
  `area=back` (см. также protected paths в Project scope).

### Production Git-tracked file immutability (mandatory)

- AI agents working from this frontend workspace must never mutate a Git-tracked
  path in the production backend checkout. Explicit approval for a production
  deploy, recovery, Nginx change, or server investigation does not waive this
  rule.
- Before any explicitly authorized server write, inspect the checkout read-only:

```bash
git status --short
git ls-files --error-unmatch -- path/relative/to/checkout
```

  A successful `git ls-files` match means the path is tracked: stop before
  patching, overwriting, copying, moving, deleting, or changing its mode. Do not
  place backup copies inside the tracked checkout; use the documented external
  runtime/backup location when that write is explicitly authorized.
- If the production checkout has entries outside the deploy exceptions below,
  do not clean, stash, reset,
  restore, checkout, pull, or deploy over it. Capture the exact path and a
  secret-safe diff summary, create/update an `area=back` or ops board task, and
  route recovery and normal deployment to the authorized operator.
- The frontend deploy cleanliness gate has one exact, non-expanding exception
  for known production-owned runtime/ops artifacts: untracked
  `deploy/prod/nginx/ssl/` and untracked `dump.sql`. Their presence or
  unreadability alone does not block the project-owned frontend deploy. (The
  former third item, the permission warning for `deploy/prod/postgis_1/data/`,
  ended on 2026-10-05: the owner removed that stale database copy, #2186.) Agents must not inspect their
  contents or read, copy, patch, overwrite, move, delete, chmod, back up, or
  otherwise mutate them. Intended frontend deploy targets must still be
  classified independently with `git ls-files` before the write.
- For an authorized backend rollout, the owner permits exactly the untracked
  root entry `?? dump.sql` (2026-11-03). Apply the same file handling restrictions.
  The SSL directory exception applies only to frontend deploys. Any other
  status entry, tracked change, or warning stops the corresponding rollout.
- Tracked backend source/config changes originate in the canonical backend
  repository workflow and arrive through its normal reviewed deploy.
  See «Frontend and backend task lifecycle» for routing and authority.
- Project-owned frontend deploy scripts may mutate only their documented
  untracked runtime/static targets such as `static/dist`. Secret stores, runtime
  state, or external backup paths may be written only when explicitly authorized
  and must remain outside Git-tracked paths.

### Server path safety (mandatory)

- For explicitly authorized untracked runtime config only, never change a server
  file path unless existence is verified on the target host. Git-tracked server
  configs remain immutable under the rule above.
- This applies to all critical directives, including:
  - `ssl_certificate`, `ssl_certificate_key`, `ssl_trusted_certificate`
  - `root`, `alias`, `include`
  - `proxy_pass` targets and unix socket paths
- If path existence cannot be verified, do not modify the path; keep current value and mark as `needs server verification`.
- Before editing an allowed untracked Nginx/Apache runtime config, run checks on
  the server first:

```bash
# Example for SSL files:
sudo test -f /path/to/fullchain.pem && echo OK || echo MISSING
sudo test -f /path/to/privkey.pem && echo OK || echo MISSING
sudo test -f /path/to/chain.pem && echo OK || echo MISSING

# Example for web root:
sudo test -d /path/to/web/root && echo OK || echo MISSING
```

- Any allowed untracked runtime config change with path updates must be followed by:

```bash
sudo nginx -t
sudo systemctl reload nginx
```

### Performance testing with metravel.by

Run Lighthouse directly against `https://metravel.by` to test real production performance.

**Step-by-step:**

```bash
# Desktop:
npx lighthouse https://metravel.by/ --preset=desktop --only-categories=performance --chrome-flags="--headless --no-sandbox"
npx lighthouse https://metravel.by/search --preset=desktop --only-categories=performance --chrome-flags="--headless --no-sandbox"
npx lighthouse https://metravel.by/map --preset=desktop --only-categories=performance --chrome-flags="--headless --no-sandbox"

# Mobile:
npx lighthouse https://metravel.by/ --form-factor=mobile --screenEmulation.mobile --throttling.cpuSlowdownMultiplier=4 --only-categories=performance --chrome-flags="--headless --no-sandbox"
npx lighthouse https://metravel.by/search --form-factor=mobile --screenEmulation.mobile --throttling.cpuSlowdownMultiplier=4 --only-categories=performance --chrome-flags="--headless --no-sandbox"
npx lighthouse https://metravel.by/map --form-factor=mobile --screenEmulation.mobile --throttling.cpuSlowdownMultiplier=4 --only-categories=performance --chrome-flags="--headless --no-sandbox"
```

For **local builds** (before deploy), serve and test via Network IP (not `localhost` — CORS blocks it):

```bash
npm run build:web:prod
npx serve dist/prod -l 3000 -s
# Use the Network IP from the output, e.g. http://192.168.50.10:3000
```

**Budgets and evidence:**

- Не хранить здесь моментальные Lighthouse scores как «current»: baseline должен
  указывать абсолютную дату, URL/build и form factor.
- Числовые release budgets берутся из committed performance configs и guard
  defaults, а не из старого отчёта.
- Превышение ориентира размера JS, числа файлов или запросов при достоверном
  замере не останавливает сборку и выкат. Автоматическую задачу на оптимизацию
  и блокирующие ошибки описывает `docs/WORKFLOW_OPERATIONS.md` →
  «Управляемый накопительный бюджет web-релиза (#5279)».
- Если порт занят, не убивать чужой процесс. Выбрать свободный порт либо
  дождаться владельца операции по operation-gate rule выше.
- JSON reports сохранять только в ignored `.codex-temp/`/`.codex-debug/` или
  системный temp и удалять, когда evidence больше не нужен.

### Timeout policy

- Do not use forced runtime/UI timeouts longer than `1000ms` to reveal content, hide skeletons, upgrade widgets, or "wait out" hydration/loading issues.
- If rendering or loading is unstable, fix the root cause:
  - remove duplicate requests
  - stabilize layout geometry
  - gate work on real events (`load`, `onLoad`, `IntersectionObserver`, user interaction, `requestIdleCallback`)
  - reserve space instead of delaying UI with timers
- Existing fallbacks in loading/hydration/render paths must stay at `<= 1000ms`.
- Network/request timeouts and explicit debounce/retry logic may exceed `1000ms` only when they are not used to mask UI readiness or visual instability.

### Web loading and hydration policy

- URL parameters unknown to the static export must not initialize visible web
  state on the first client render. Render the same neutral state as static HTML,
  then commit the parameters after hydration (`useSecretLinkParam`, `/places`).
  Data requests wait for that committed state, including a debounced search: do
  not send an unfiltered request before the intended filtered request. Native
  navigation parameters remain available immediately. The parameterized routes
  in `e2e/hydration-routes.spec.ts` guard against React #418 (#2240).
- Read-query retry overrides use the imported bounded policy from
  `utils/queryRetryPolicy.ts`: `readRetryOnce`, `readRetryTwice`,
  `stravaReadRetryOnce`, `readRetryAtMost`, or `heavyReadRetry.retry`.
  `false`/`0` disable retries. Named timeout/abort and HTTP 504/4xx never retry;
  documented connection failures and structured 502/503 preserve the old
  maximum (Strava 503 remains excluded). Error message text does not supply an
  HTTP status. `guard:query-retry-policy`, in `lint` and `check:fast`, rejects
  numeric positive overrides and predicates/aliases outside the common owner,
  with an empty exception baseline. Mutation/progress-queue retry is separate.
- An early tap or scroll never hydrates the page inside its own event (#3467). React hydrates the
  root and every Suspense boundary on the path of a discrete event synchronously,
  inside the handler; the cost grows with the app, so trimming that path alone
  does not hold the 200 ms INP limit. `utils/hydrationTapShield.js`, inlined in
  `app/+html.tsx` right after the app markup, listens on `#root` ahead of React.
  While the target is still server markup it withholds the whole gesture and
  replays the tap once, in its own task after the next paint. Form fields,
  keyboard input, modified clicks and external links bypass or keep the native
  path; an unknown React structure means no shield. The predicate mirrors
  react-dom internals: after a React upgrade
  `__tests__/utils/hydrationTapShield.web.test.tsx` must stay green on the real
  react-dom. Keep `e2e/hydration-tap-shield.spec.ts` as the browser guard. A new
  control that acts on something other than touch, mouse or `click` events needs
  its own early-tap case there.
- Do not treat Expo/Metro dev-network counts as production truth.
  - `localhost:8081/8082` may show extra `*.bundle?platform=web&dev=true...` requests that do not exist in `dist/prod`.
  - Real request-count, chunk-count, and Lighthouse decisions must be made from `npm run build:web:prod` or from the real production URL.
- Do not “fix” visual instability by adding delayed auto-reveal timers for:
  - headers
  - root chrome
  - hero upgrades
  - below-the-fold sections
  - post-LCP runtime widgets
- Above-the-fold UI must render from the critical shell on first paint.
  - Do not lazy-load desktop header, hero shell, or other first-screen chrome if that creates a second visual frame after the skeleton.
- The static HTML is the frame a visitor looks at until the app scripts run — tens of seconds on a slow link (#2170, prod 2026-10-04 at 250 kbit/s: 23 s before any script ran). Whatever a screen draws without data must already be in that HTML.
  - Icons: the web `Feather` (`metro-stubs/FeatherHydrationSafe.web.tsx`, aliased in `metro.config.js`) is a pure function of its props, so the glyph is in the server markup and on the client alike. Do not gate an icon on `useHydrationReady`, on `Font.isLoaded` or on mount: that is how every icon of the site used to be an empty box before hydration.
  - The icon font belongs to the document shell (`utils/iconFontShell.ts`, wired in `app/+html.tsx`). It is neither declared in `<head>` nor preloaded: the browser ranks a font request above the LCP image (A/B on prod 2026-10-04, 1.6 Mbit/s: +190 ms LCP on `/` and on a travel page; `fetchpriority="low"` on the preload changed nothing). The shell script registers the font after the app markup — at once when the first screen has no LCP image (`img[data-ssg-lcp]`, `img[data-lcp]`, the map tile), otherwise on that image's `load`/`error` or on `app-hydrated`, whichever comes first. No timers. Until the font is ready, critical CSS hides the icon node (a Private Use Area code drawn by a fallback font is an empty square) and its `minWidth/minHeight` hold the cell. An icon font never gets `font-display: swap`.
  - Page-chrome images drawn by RN-Web `Image` (the header logo) need `defaultSource` on web: without it the URL reaches the markup only after `onLoad`, i.e. after hydration.
  - A skeleton occupies the geometry of the content that replaces it — the same grid, the same height, reserved rows for counters and chips — so the API response does not move the page.
  - Web animation keyframes live in `StyleSheet.create` only. RN-Web does not compile `animationKeyframes` from an inline style object: the key reaches the DOM as the non-existent property `animation-keyframes`, and the animation silently never runs (`SkeletonLoader` stood still on web until #2170). Type the style through `webViewStyle` (`utils/webProps.ts`).
  - Home quest links are server-rendered inside `#root` by the SSR loader (#2766); no crawler block may be injected outside `#root` (the former `[data-ssg-home-quests]` sibling, #2257, was removed with the static generator). The synchronous head script assigns `travel-route` for `/`, `/index` and `/travels/<slug>`; waiting only for the rAF-delayed `rnw-styles-ready` class is too late.
  - Named persisted-state bootstrap: only the `/quests` selection `localStorage.quests_selected_city_v2` uses `getQuestCatalogRestoredSelectionScript/Css` (`utils/questCatalogSelection.ts`, wired synchronously in `app/+html.tsx`, #2320). A saved selection other than `ALL_QUESTS_ID` (`__all__`)/`NEARBY_ID` (`__nearby__`) sets `quests-slice-restored` before first paint and hides `[data-quests-seo-slot]`; the screen releases the class after the restored selection is rendered. A crawler without storage keeps the SEO introduction. This is a concrete existing owner, not permission to add head-script bootstrap for arbitrary persisted state.
  - Guards: `__tests__/app/firstFrameStaticMarkup.dom.web.test.tsx` (a real RN-Web server render, not a props snapshot), `__tests__/utils/iconFontShell.test.ts`, `__tests__/app/html.icon-font.test.ts`, `e2e/first-frame-before-hydration.spec.ts`.
- Below the fold, a page section starts loading on page load by default: it shows a skeleton placeholder until its data lands, and the page is never blocked.
  - A section's mount or data request may instead wait for scroll visibility (`IntersectionObserver`), a fallback timer or an idle callback only in a place named by the registry below. Owner decision 2026-09-21 (#2012): the registry legalizes the deferrals that already shipped and work. It replaces the blanket ban of 2026-03-14 (`0d5a43c7d`), which the code never followed: travel-details gating predates it (`c8ef9c734`, 2026-03-10), and `useProgressiveLoad` got its observer and timer back on 2026-05-06 (`389041e85`).
  - A visibility gate never guards first-screen content: it resolves only after mount and the observer's first callback, so content behind it arrives in a second frame after the skeleton — the critical-shell bullet above forbids exactly that. First-screen work waits for a timer or idle only where the last registry entry names it.
  - Defer through `useProgressiveLoad` or the shared observer of `useTravelDeferredSectionsModel`, and reserve the section's height so nothing below it shifts. `disableFallbackOnWeb: true` means visibility only; otherwise the fallback timer (default 1000 ms) loads the section even if nobody scrolls to it. Without `IntersectionObserver`, `useProgressiveLoad` loads a visibility-only section at once and a timer-backed one on its timer, and the shared observer loads every section it observes at once (#2021), so nothing is stranded. Timers and idle deadlines follow «Timeout policy» (≤ 1000 ms). Native loads eagerly; the travel-details native scroll staging is native-only and outside this web policy.
  - `rootMargin` widens only the viewport root, not an inner scroller. Home renders inside an RNW `ScrollView`, so its `600px` margin is effectively `0`: a section mounts only once it physically scrolls in (#1475).
  - Adding a place, removing one or changing its trigger (visibility, timer, idle) is an owner decision recorded here first; an agent never writes itself an entry (precedent INV2-17 under «Images and placeholders»). `npm run guard:web-deferred-loading` (part of `lint` and `check:fast`) fails on an `IntersectionObserver`, a `useProgressiveLoad` call or a `<DeferredSection>` in a file outside the registry, on a changed site count in a listed file, and when the registry and the guard's allowlist disagree. It does not see a deferral built only on `setTimeout`/`requestIdleCallback`; review checks those against the last registry entry.
  - This bullet is about page sections and their data. Idle scheduling of work that renders no section — analytics, auth and favorites bootstrap, persistence, polling, library preloading — follows «Timeout policy».
- Deferred loading registry (web). One entry per file; the allowlist of `scripts/guard-web-deferred-loading.js` mirrors it file for file.
  - `components/quests/QuestFullMap.tsx` — only the named `QuestMapVisibilityGate`, loaded through the existing map async entry by the explicit mobile-web intro opt-in in `QuestFullMapLazy`, at `200px`, visibility only, with the exact map height reserved (#3440, owner-approved relocation of the same site). The gate observes the wrapper's container and activates it without mounting the map. Default, desktop first-screen, current-step and native maps retain their existing eager mount; no other map consumer is deferred.
  - `hooks/useProgressiveLoading.ts` — mechanism policy: caller visibility (`rootMargin`/ `threshold`) plus the fallback timer unless `disableFallbackOnWeb`; no local observer construction. Observer restored in `389041e85`.
  - `utils/progressiveObserverPool.ts` — relocated existing mechanism constructor: one viewport observer per constructor/options for distinct targets. Separate observer for a rebound target; same visibility threshold, root margin and fallback policy as before. No new deferral trigger or caller.
  - `components/home/Home.tsx` — sections below the hero, through `DeferredSection`. Quests promo (`high`): observer or the 1000 ms timer, because the dead margin above left it unmounted at 390 px (#1475). Popular routes (`normal`) and app promo, new routes, inspiration, FAQ, subscription and bottom CTA (`low`): visibility only. The hero and the first feed (weekend routes) load at once. `71dd6ef45`, #1475.
  - `components/travel/details/hooks/useTravelDeferredSectionsModel.ts` — travel-details sections. The heavy tree mounts only after the hero (`useTravelDetailsPerformance`, see the last entry) and one idle callback (≤ 250 ms). Then the map waits for `200px`, Near/Popular sidebar and comments for `200%` (their height reserve hides the ~900 ms fetch: CLS 0.123 → 0, #1642), author and rating for `200px` or a 500 / 600 ms timer. On web the footer mounts with the tree and is not observed (`2fe0bd5bc`, #2021). One observer per `rootMargin` (#562).
  - `components/travel/details/hooks/useTravelDetailsContentSectionModel.ts` — the video block: `220px` or 1000 ms. Insights render with the section (#2021 removed their observer, whose result nothing read).
  - `components/travel/details/hooks/useTravelDetailsSidebarSectionModel.ts` — the Near request: `200%` or 1000 ms (#1642). Popular waits only for the shared `sidebar` key (#2021 removed its observer, whose result nothing read).
  - `components/travel/details/hooks/useTravelDetailsMapSectionContentModel.ts` — the Leaflet map mount and its GPX/KML route file (~339 KB) at `400px`, off the LCP path. FE-1 (#31).
  - `components/travel/TravelDescription.tsx` — a heavy article body (more than 6000 characters, embeds, or more than 4 images) is prepared at `0px 0px 400px 0px` and then on idle (≤ 600 ms); a light body renders at once. The earlier unconditional reveal cost 179–215 ms of TBT (#1552).
  - `components/quests/QuestNextStepSection.tsx` — the compact quest catalog at the end of an already completed quest's finale (three requests, ~26 KB), visibility only (#2010). The case is narrow: the LAST section of a page, nothing below it can shift, it renders nothing while its data is missing, and the component itself stays mounted so its other effects run on page load. Mid-page sections of #2010's pages keep loading right away — e.g. the quest sections of the profile «Уровень» tab.
  - `components/quests/TravelsForQuestSection.tsx` — web quest detail only (`nearQuestStart`): `/api/travels/near-location/` plus its cover (~360 KB) waits for visibility, no timer. The cards sit below the first screen inside the quest scroller; a 1px anchor is the only node until then, and an empty answer renders nothing. The city hub stays eager. Native loads at once. This keeps the #3440 first-screen transfer cap (mobile ≤ 1600 KB): a fallback timer would fetch the body on every open.
  - `components/travel/details/sections/LazyYouTubeSection.web.tsx` — media: the YouTube thumbnail (~36 KiB) at `200px`, visibility only (#818).
  - `components/belkraj/BelkrajWidget.tsx` — media: the Belkraj iframe (~165 KB plus its script) at `300px`. FE-1 (#31).
  - `components/travel/stableContent/useWebEffects.ts` — media: Instagram embeds of the article body at `600px`.
  - `components/ui/CustomImageRenderer.tsx` — media: the size probe of article images at `150%`; the `<img>` stays native `loading="lazy"`. Page images 13 MB → 1.72 MB (#1114).
  - `components/ui/ImageCardMediaWebHelpers.tsx` — media: the request keeper and decode recovery of lazy images near the viewport.
  - `components/MapPage/Map/useMapWebLayoutEffects.ts` — not loading: re-measures the map when it becomes visible again.
  - `hooks/useTrackedImpression.ts` — not loading: impression analytics.
  - `hooks/useActiveSection.ts` — not loading: scroll-spy of the section navigation.
  - Timer or idle only, invisible to the guard: `hooks/useTravelDetailsPerformance.ts` (hero enhancers and the post-LCP runtime flip on one idle callback ≤ 250 ms after the hero image loads, #558; a lost hero `onLoad` releases the first-screen gate after 1000 ms), `hooks/useQuestCityWalk.ts` (city-walk quest bundles on idle ≤ 1000 ms, #1569), `components/screens/profile/ProfileScreen.tsx` (the travels request behind the header «Маршруты» counter on idle ≤ 400 ms; an open travels or stats tab requests at once) and `hooks/useLeafletLoader.ts` (the Leaflet runtime of the map page, `components/MapPage/Map.web.tsx`, and of the travel map loads on idle ≤ 1000 ms behind the map frame and its skeleton). The hero safety net, the city-walk and the Leaflet deadlines were 1200 ms until #2020 brought them under the 1000 ms «Timeout policy» cap.
- Width-dependent layout on a statically exported page (#2112, 2026-10-03). Before hydration `useResponsive` reports `width = 0`, so React renders the narrow layout into the static HTML for every viewport; a block that switches by `isWide` then jumps on wide screens after hydration (/about: CLS 0.40). Declare such blocks once in a `defineBreakpointLayout` registry (`utils/breakpointLayout.ts`): `narrow` and `wide` with identical CSS-safe keys. React reads `breakpointStyle(layout, key, isWide)` plus `breakpointLayoutProps`, and `utils/criticalCSSBuilder.ts` emits the `wide` side from the same object as `@media (min-width:N){[data-bp-layout]…!important}`, so the first frame already matches. Do not hand-copy RN values into CSS (the `/places` block in critical CSS is the legacy form). Reference: `components/about/aboutLayout.ts`. `Heading` follows this web first-frame contract through `components/ui/headingLayout.ts`: the `heading` registries are emitted in ascending `minWidth` order (tablet 768, largeTablet 1024, desktop 1280), so the later media rule wins; static markup starts at the narrow tier. `Typography.tsx` omits the breakpoint marker when the caller owns `fontSize`, `lineHeight` or `letterSpacing`, so the critical `!important` rule cannot override that explicit typography (#2258). This records the web registry; the native always-narrow question remains open in #2332 e.
- On travel pages, the web hero slider/background must appear immediately with the hero once runtime is ready.
  - Do not gate the slider/background on explicit click, pointer interaction, keyboard interaction, or scroll.
  - Keep the first rendered web hero visually complete from the start: photo, letterbox fill, and slider chrome must arrive together.
  - This is the canonical behavior, not a temporary optimization.
  - Owner decision 2026-08-02 (#1208, applied to catalog cards and gallery in the same wave): on web one photo means one raster. The letterbox fill is `dominant_color` from the manifest — not a blurred copy of the photo, not a `blob:` decoded from blurhash. Native keeps the Expo Image blur layer.
  - Do not re-introduce a web blur backdrop (second `<img>`, CSS `background-image`, or blurhash raster) to "improve" LCP or to restore the old look; that layer was the LCP candidate and hid the real photo cost.
  - Owner decision 2026-12-16 («цветное стекло»): on web the `dominant_color` fill is drawn as a radial `color-mix` gradient — the frame's tone at 60% in the centre fading to 8% at the edges — built only by `letterboxGlassFill` in `components/ui/ImageCardMedia.tsx`; rich-text frames take the same recipe via `--travel-rich-image-fill`. It is a CSS gradient over the color, not a raster, so it does not break the one-raster rule. Do not mute the fill with `filter: saturate()` or a fixed alpha: that turned every letterbox into a grey block (02.12–16.12.2026).
  - Owner decision 2026-12-16 («жидкое стекло», supersedes the look above for photo slots): `ImageCardMedia` with `liquidGlass` layers edge colours of the decoded frame (4×16 canvas read, `utils/letterboxLiquidGlass.ts`, loaded by dynamic `import()` so the home eager bundle does not grow), a diagonal sheen, an inline-SVG grain and a rim over the single-colour glass, which stays as the first paint and the fallback. The photo floats via `transform: scale(.9)` + `clip-path` set by `WebMainImage`; never resize the `<img>` box for it — that is a layout shift on every letterboxed slide and on the SSR hero. Opt in only photo slots; badges, logos, avatars and zoom keep `liquidGlass` off. Article body frames float the same way through the shared `syncLetterboxFloat` (shadow is a sibling `<span>`, since `clip-path` clips the image's own shadow); motion is skipped under `prefers-reduced-motion`.
  - If a test expects the web hero slider/background to appear only after user interaction, the test is wrong and must be updated to assert the immediate-mount contract instead.
  - Do not re-introduce interaction-gated hero slider activation on web.
- Travel hero swipe and travel-details performance are one bilateral release contract. Any change in `components/travel/sliderParts/**`, `components/travel/details/**`, `ImageCardMedia`, hero overlays/decode gates, travel-details lazy/content-visibility behavior, or responsive image layout must pass both `npm run verify:slider` and `npm run verify:slider-perf`, each started through `scripts/run-with-quality-gate-lock.js`. Both are Playwright runs, so the pair is `testing`-stage evidence collected after review (`AGENTS.md` §4.6; «Development workflow» → «Always self-verify at the assigned stage»), not a pre-review requirement; one green side is not enough for `done`. Step order — skill `metravel-slider-perf-guard`.
- When using preload scripts and React Query together, avoid duplicate first-load API requests.
  - Reuse the in-flight preload promise or preloaded payload instead of firing a second request for the same travel route.
- During `testing`, if a bug is visible only on web, verify it in a real browser flow.
  - Prefer Playwright or a headed browser capture over reasoning from code alone.
  - For visual loading bugs, inspect both DOM state and network state before changing timing logic.

### Delivery-owner handoff across sessions

Owner rule, 2026-12-23: **one release session owns every frontend commit on
`main`, push and production deploy, on both machines.** Task sessions implement,
check and pass review, then hand the result over. Queue and guard:
`scripts/release-queue.js`. The backend has the same roles and its own queue:
`../metravel-backend/scripts/release_queue.py`, `docs/TASK_BOARD_WORKFLOW.md` → «Release session».
The same release session serves both; the production mark below is shared.
Reach it through the agent channel, `node scripts/agent-channel.js send --to <name>`:
`SendMessage` does not see Codex sessions (`docs/WORKFLOW_OPERATIONS.md` → «3.4.2 Канал агентов»).

**Task session**

1. Work in your own worktree (harness worktree, or `git worktree add --detach
   <dir> origin/main`), never in the shared checkout: it holds other sessions'
   edits. Draft commits in that worktree are allowed; they never reach `main`.
2. Finish checks and independent review there and record the `pass` verdict with
   `--paths-file`. The submitted content is exactly the reviewed file set.
3. Hand over; the card stays in `review`:

   ```bash
   node scripts/release-queue.js submit <name> --tasks <id,id> --message "<type>(<scope>): <what> (#<id>)"
   # no board card: --no-task --paths-file <list>; anything outside docs/**/*.md
   # also needs an independent review and --reviewer <role>
   ```

   The repository is public and so is the handoff. Put acceptance scenarios and
   remaining risks in the card, never secrets or private data in the message.
4. Write the handoff name in the card, release the claim and close. Do not wait
   for push, deploy or acceptance. Need another edit first: repeat review and
   submit with `--replace`.

**Release session**

1. Start from `list` and the board: together they show everything handed over,
   running and in progress. Own a separate clean worktree and take the role:
   `claim --label <imac|macbook>`. It must run on the machine that holds the numeric-policy
   archives (`docs/GRANULAR_NUMERIC_RELEASE.md`). `--takeover` only when the
   previous release session is known to be closed; `release` before handing the
   role over. Before `claim` and after every pushed batch, both machines bring their
   shared checkout to `origin/main` (`git merge --ff-only origin/main`): Git hooks and
   the rules new sessions read come from there.
2. Batch: `list` → `take <name>` for each handoff, then `npm run check:fast` over
   the taken paths. A code conflict or red check returns the card to
   `todo` with the exact reason in a comment, because its session is already closed;
   remove its commit from the batch and the entry from the queue (`drop <name>`). The
   release session does not write feature code. A conflict only in `docs/*.md` is merged by hand: `take <name> --resolve`.
3. Rebind the numeric policy as the last commit of the batch, then
   `PREFLIGHT_SKIP_E2E=1 git push origin HEAD:main`.
4. `done <name>` for each handoff: it records the review verdict for the pushed
   content and removes the queue entry. If a later handoff of the same batch undid the
   change, `done` refuses: `drop <name>` and return the card to `todo`. Immediately move its cards to `testing`
   with the commit sha.
5. Deploy the batch once from this worktree (`frontend-deployer`). Changes with no
   web runtime effect (quest data, docs) wait for the next batch; their content is
   accepted through the API.
6. Tell the acceptance session which cards and sha are live; do not test or close
   them here. The queue lives on origin, so a new release session continues from
   `list` after a restart.

**Acceptance session**

One session tests and closes frontend and backend cards for both machines. Its queue is the
`testing` column of the shared board, so it also continues after a restart.

1. Take cards whose commit is contained in the live `.build-source.json` sha (backend: the rollout
   evidence; quest and article content: the API); the others wait for the release
   session. `board-reviewer` runs the Done gate; device and browser evidence comes
   from the tester roles this session starts.
2. All gates green → `done` with evidence.
3. Defect or unfinished scope → `todo`, never `in_progress`: nobody is working on it.
   Add to the card description a dated comment «Возврат с приёмки»: what was checked,
   expected and actual result, how to reproduce, live sha. Any task session may take
   the card, continues from `origin/main` and submits a new handoff.
4. The acceptance session does not edit code, commit, push or deploy.

**Enforcement.** `refs/release/owner` on origin names the owner. While it exists,
`pre-push` rejects a push to `main`, `pre-commit` rejects a commit on branch
`main`, and `deploy-prod.sh` rejects publication from any other worktree. An
unreachable origin rejects push and deploy. This is coordination, not a security
boundary: `--no-verify`, `SKIP_PREFLIGHT` or a direct `build-prod.sh` run to get
around it is forbidden. Without the ref the guard is off; a missing owner is a
reason to start the release session, not to push from a task session. Emergency
off switch, owner's command only: `git push origin :refs/release/owner`.

**One view of production for both machines.** `list` shows the release owner, what
currently occupies production and the queue; any agent (Claude, Codex, Grok) runs
it on either machine. `deploy-prod.sh` marks production busy for its whole run and
waits up to 15 minutes while another operation holds it. Before an operation that a
web deploy would disturb (backend rollout, server restart, long production job):

```bash
node scripts/release-queue.js busy --wait --message "<what is running>"   # public text
# … the operation …
node scripts/release-queue.js idle
```

`idle --takeover` is only for a mark left by an operation confirmed dead.

Store builds, backend rollout and server writes keep their own gates.

### Outcome-bound scope and effort

- Keep the user's observable outcome and its acceptance source fixed throughout
  the task. Record the initial metric/behavior, target, evidence layer and
  smallest next probe. A Task Contract or new ticket does not authorize replacing
  that outcome with an easier internal metric.
- Establish a causal path before a performance fix: affected user interaction or
  field attribution → responsible work → owning code. Passing unit tests, fewer
  style reads, a smaller bundle or successful deployment are supporting evidence;
  they do not prove a different user-facing metric has passed.
- After two disproved hypotheses, a failed optimization or about 15 minutes
  without new causal evidence, make a compact checkpoint: what was ruled out,
  whether the next probe can change the decision, and the cheapest useful next
  step. Continue relevant work; do not answer uncertainty by adding unrelated
  audits, agents, speculative changes or repeated builds.
- Keep a release blocker separate from the product defect. Respect mandatory
  gates; do not bypass them. Reuse an existing owner's evidence or hand off the
  exact failing artifact. Taking over a broad adjacent task needs a bounded plan
  tied to the original outcome; a red gate alone is not that causal link.
- Give an independent agent a compact brief and artifact paths. Full chat history
  needs a concrete reason. Add a role only for a distinct decision, independent
  review or executable artifact; do not create a standing role chain for routine
  discovery, board clerical work or repeated status acknowledgements.
- Retrieve large board/history/log data once, filter and summarize before model
  output, and reuse a saved artifact. Limit searches by text file type and scope;
  do not dump binary files, complete thread histories or unfiltered board lists.
  For coordination use compact snapshots and one exact handoff request.
- Before an expensive experiment, state the expected magnitude of benefit. Use a
  cheap upper bound when available. Judge an incremental fix against its stated
  causal contribution; a bounded combination may close the gap jointly. Reject
  experiments that cannot meaningfully advance that contribution. Preserve
  failed build artifacts so another attempt uses new evidence. For generated
  artifact diagnosis, choose a documented retention path before launch;
  cleanup-deleted output cannot be replaced with stale samples.
- Report progress against the original outcome, separately from code/guard
  status. If it is unproved or blocked, say so with the exact missing evidence,
  owner and next action. A field-data collection window is not a promise that
  the metric will turn green by itself.

### Architectural solutions over quick fixes

Owner rule (2026-10-03): the project does not take "cheap paths". Every bug,
defect report, review finding and external requirement (App Review, SEO,
performance) is resolved by searching for the optimal architectural solution,
not by the fastest patch that makes the symptom disappear.

- Before coding, compare the cost of viable options for the affected user
  action. Among options that preserve correctness and maintainability, choose
  the one that avoids unnecessary work. Check what runs on every visit versus
  only on demand. Reuse existing data and avoid duplicate requests, repeated
  renders, unbounded allocations and database queries inside loops.
- At review, trace the changed path and verify the relevant cost with the
  smallest reliable check. For example, count calls in a focused test or
  compare the modules loaded at startup. Record the observed difference.
  Label estimates as such and defer device or browser measurements to testing.
  Use the existing build triggers. This rule adds no full build per task.

- Fix the mechanism and its family, not the instance: a shared component,
  contract, provider or guard that closes the whole class (examples already in
  force: `useBottomChromeInset` instead of 38 local insets, `useScreenHeader`
  instead of per-screen headers, `useActionFeedback` instead of three heart
  implementations). A one-screen padding, a hidden menu item, a loosened
  threshold, a guard that passes on token adjacency, or "remove the prompt so the
  reviewer stops seeing it" are not solutions.
- Design non-trivial work before coding, proportionally to the decision.
  Start with the owning specialist; add analysis, design or architecture roles
  only for unresolved requirements, actual UX work or a distinct boundary/risk
  decision. Two cases are never left to the implementer alone: a level-L task,
  or any task that adds a shared component, hook, store, query-key family or
  dependency, goes to `web-architect` before code, and «actual UX work» — a new screen,
  sheet, dialog or any block with two or more actions — goes to
  `design-reviewer` before code. The form of the decision is
  `docs/AGENT_ROLE_CONTRACTS.md` → «Решение до кода». Independent review remains mandatory. Record the decision and
  evidence in the task card; a multi-role ceremony is not an architectural fix.
- "Minimal diff" in the workflow means no unrelated changes in the same commit;
  it never means choosing the cheaper of two designs. When the architectural
  option is larger than one card, split it into linked cards on the board and
  take them in priority order instead of shipping the patch.
- Backend-side parts of the solution are filed as `area=back` cards with the
  exact diff; the frontend does not work around a backend gap with client-side
  hacks.

## UI rules

### Component reuse

- Before creating new UI components or styles, check `components/ui` and existing feature components and reuse them.
- Add new components only when no existing component can be reasonably extended or composed.
- When adding buttons, icons, or small UI primitives, prefer existing `components/ui` primitives (`Button`, `IconButton`, `Chip`) over custom one-offs.
- **Messages and questions: one channel, no direct `Alert.alert`** (#2125, #2127). In react-native-web `Alert.alert` is an empty function — a message sent through it is silently lost on the site. A message (error, warning, «unavailable») goes through `showToast` from `@/utils/toast` on every platform; a question goes through `confirmAction` (`utils/confirmAction.ts`: web `ConfirmDialog`, native system Alert — the only allowed `Alert.alert`); an action menu goes through `ActionListSheet`. Browser dialogs `window.alert`/`window.confirm`/bare `alert(` are forbidden; `api/**` never shows UI and returns the failure reason to the screen. Guard: `__tests__/config/web-alert-governance.test.ts` (empty baseline).
- **Native modal feedback** (#2440): a retained React Native `Modal` that emits toast/action/report feedback mounts one `ModalToastHost` inside its presentation layer with matching visibility. Web keeps the root host. A temporary report-reason or export-menu modal that closes before acknowledgement delegates to the retained parent/root; putting a host on that disappearing sheet would lose the confirmation. The source/lifecycle registry is `scripts/guard-modal-feedback.js`, enforced through `guard:modal-safe-area` and covered by `__tests__/scripts/guard-modal-feedback.test.ts`. New direct native Modal feedback consumers require a verified registry policy; a comment, raw `ToastHost`, or host outside the Modal does not satisfy the gate. Native stacking and close/reopen geometry still require device QA in `testing`.
- **Keyboard and forms** (#5517, MOBILE-INSETS-001): the app window does not resize under the keyboard on iOS or Android, in a screen or in a `Modal`. A native form therefore uses one mechanism: `components/ui/KeyboardAvoidingContainer` reserves the overlap (it fills its parent, inside the safe area), `components/ui/KeyboardFormScrollView` scrolls to the focused field, and `KeyboardFieldGroup` marks a field together with its label, hint and error. A bare scrolling screen needs only `KeyboardFormScrollView`; a pinned footer hides itself through `useKeyboardCompact()` when little height is left. A `pageSheet`/`formSheet` window uses `components/ui/NativeModalFormShell`. On web all of them are plain `View`/`ScrollView`. Raw `KeyboardAvoidingView`, `automaticallyAdjustKeyboardInsets` and new `Keyboard` listeners are blocked by `guard:keyboard-avoidance`.
- **A group of two or more labelled action buttons** is laid out by `components/ui/ButtonGroup.tsx`: one row on mobile web, Android, iPhone and desktop, compact `sm` size, buttons share the row equally (96–240 px each, never narrower than the longest word of the label, which wraps by words; a button that does not fit wraps to the next line whole), secondary action left and primary right. A column of full-width buttons on a phone, `fullWidth` on every button of a group, and an `isMobile ? 'column' : 'row'` switch around buttons are forbidden; `size="lg"` is not used on phone widths or inside a group. A single primary form action stays one `md` button. Guard: `npm run guard:button-groups` (in `lint` and `check:fast`), debt pinned in `scripts/lib/button-groups-baseline.json`, exceptions with a reason in `scripts/lib/button-groups-exceptions.json`. Details: `docs/DESIGN_SYSTEM.md` → «Группа действий».
- Rows of **secondary tool actions** (dictate, import, paste, copy, download, export) must use `components/ui/ToolActionsRow.tsx`: icon + label on desktop web, icon-only 44/48dp in a single row on mobile web, Android, and iPhone. Do not ship two or three full-size labeled buttons that wrap into a stack on a phone. Primary step/screen actions (Save, Next, Publish) keep their labels on every width. Details and exceptions: `docs/DESIGN_SYSTEM.md`.
- **Screen actions of a details screen** (edit, delete, print, export, share — actions on the object the screen shows; #2101, family MOBILE-ACTION-LABELS-001) are declared once through `useScreenHeader` (#2099). On phone widths the owner's edit is an icon in the screen row (`primaryAction`, `accessibilityLabel` = the full verb); secondary (print, export, share) and destructive (delete) actions are labelled items of the `overflow` «⋯» (`ActionListSheet`), delete last, `destructive: true` (danger color, separator above), confirmed through the existing `ConfirmDialog`. Full-width `Edit`/`Delete` buttons and unlabelled trash icons in the body of a phone screen are forbidden; desktop keeps labelled buttons in a block marked `SCREEN_HEADER_DESKTOP_PROPS`, and the mark goes ONLY on a block that is really removed on phones (hydration: width 0 reads as desktop, so check CLS). An action unavailable on a platform is not rendered (never permanently `disabled`). Planner/workspace tabs show an icon AND a short label on every tab at every width; a tab is named by its content, not «More». Guard: `npm run guard:screen-actions` (in `lint` and `check:fast`); named exceptions only in `scripts/guard-screen-actions.js` `EXCEPTIONS`. Details: `docs/DESIGN_SYSTEM.md`.
- **A `link` role always carries a real `href`** (#3500). react-native-web renders `accessibilityRole="link"` without `href` as `<div role="link">`; crawlers that read `getAttribute('href')` from `[role=link]` request `<page>/null` (Meta: 148 × 404 a week). Use `LinkPressable` / `NavigationLink`, spread `webLinkPressProps(...)` from `components/ui/webLinkPressProps.ts` on a `Pressable` with a style function (web: `href` + SPA navigation for a plain click, modified click left to the browser; native: `onPress` only), and pass `webHref` to `UnifiedTravelCard` / `TabTravelCard` unless an outer `<a>` owns navigation (`webNavigationOwner="external"`); without `webHref` the card overlay is a `button`. An action that is not navigation gets the `button` role. Guard: `npm run guard:link-role-href` (in `lint` and pre-push), no baseline since #3511.
- Never ship a control that is permanently `disabled` because the platform lacks the API (example: Web Speech dictation on native). Render it only where it works and explain the alternative with a hint.
- Rich-text editor toolbars are docked **below** the editor on mobile web, Android, and iPhone: the OS text-selection menu ("Cut / Copy / …") draws over the selection and would cover a top toolbar exactly when the user needs the link/image buttons.
- Mobile layout parity is mandatory: mobile web, Android, and iPhone must use the same
  visual and interaction contract for the same user-facing flow. This is an
  implementation/architecture invariant, not an automatic all-device QA gate.
  Responsive changes use mobile web first and desktop web by `docs/TESTING.md` →
  «Risk-based validation and evidence reuse»; identical shared behavior is checked
  once. Native runtime evidence is required only for that platform's specific
  observable behavior, configuration or runtime; choose emulator/simulator first,
  physical evidence only for its capability/release gate. Platform files may adapt technical map engines,
  safe areas, or native APIs, but must not introduce different UX, block order,
  primary actions, hero proportions, or tap behavior.
- **No web-only visual branching inside the mobile viewport.** Serif faces and
  hover-only affordances are desktop-only (`!isMobile`). Content elements —
  chips, badges, buttons — must not be hidden behind `Platform.OS === 'web'`
  when the same element is visible on a device: that produces two different
  products under one flow and is the parity rule above, violated in code.
- **Theming goes through `useThemedColors()`** (`hooks/useTheme.ts:199`). On
  themed surfaces do not read `DESIGN_TOKENS.colors.*` directly: on web those
  are live CSS variables, on native they collapse to a static light fallback,
  so a themed screen silently stops following the theme on Android and iPhone.
  Values that must reach an API payload use `DESIGN_COLORS`, never a `var(--…)`
  token.
- Map/place/travel-point surfaces must reuse one point/place template whenever
  possible: the same content/action model serves every page and every platform,
  and a per-surface shell may only adapt insets, engine, or presentation and add
  functionality — never fork the layout or the action set (`MapPlaceBottomCard`
  as the mobile shell over the shared `PlacePopupCard` model is the sanctioned
  shape; details in `docs/features/map.md`). The mobile popup/card contract is
  fullscreen inside the app content area with app header/footer still visible;
  the hero image takes about 70% of the card; below it are title/meta,
  coordinates with copy, article/page action when available, expandable
  navigation system choices, and existing save/add/share/route actions. Nothing
  in the card may be clipped on either axis: every element stays readable without
  horizontal scrolling and without a cut-off bottom.
- The point/place navigation set must explicitly include Google Maps, Apple Maps, Organic Maps/offline, Waze, Яндекс Карты, Яндекс Навигатор, and OpenStreetMap where coordinates are available. Telegram/share is extra and must not replace map/navigation choices.
- Related travel state actions must be visible as text, not only as an unlabeled icon: "Был здесь", "Хочу поехать", "Планирую" or a compact "Был / Хочу / Планирую" affordance that opens those choices.
- On travel details, tapping a point card or its image focuses the map and highlights/raises the corresponding marker. It must not open the fullscreen popup automatically; the popup/card opens from an explicit marker tap/click on the map.

### External link policy

- Do not call `window.open(...)` directly in feature code.
- Do not call `Linking.openURL(...)` directly outside `utils/externalLinks.ts`.
- Use centralized helpers:
  - `openExternalUrl(...)` for standard external navigation.
  - `openExternalUrlInNewTab(...)` for web new-tab flows.
  - `openWebWindow(...)` only for low-level infrastructure cases (single chokepoint).
- On native (iOS/Android) both helpers open an own-site URL (relative or
  `metravel.by`) whose path has an app screen inside the app via expo-router,
  not in the system browser: the site there shows its cookie banner, which App
  Review treats as tracking without ATT (5.1.2(i), #2135). Screen roots live in
  `utils/siteLinks.ts` (`APP_ROUTE_ROOTS`, kept in sync with `app/` by
  `__tests__/utils/siteLinks.test.ts`); site paths without a screen (`/api/…`,
  `/media/…`, `/board`) and foreign hosts still open externally. Web is unchanged.
  No other module decides «internal link» itself: rich text, home and related
  travel links hand native navigation to `openExternalUrl`, and a module that
  calls `router.push` holds no site-host literal or `new URL(...)` — guard
  `__tests__/config/siteLinkResolver.guard.test.ts` (#2144).
- Native navigation surfaces never link to web-only routes (`/cookies`):
  every menu filters by `isNavRouteAvailable` from
  `constants/platformNavRoutes.ts` instead of its own `Platform.OS` check.
  Routes that need the system print dialog (`PRINT_NAV_ROUTES`: the PDF book
  catalog `/export`, #2119) are shown in the app only when the build carries
  the print module (`isPrintAvailable()`); whether a surface shows the book
  entry at all is one rule, `isBookExportEntryVisible` — desktop-only on the
  site, any surface in the app.
- WebViews with third-party content spread, as their last attributes,
  `THIRD_PARTY_WEBVIEW_PRIVACY_PROPS` (incognito, no shared or third-party
  cookies) and the props of `createThirdPartyNavigationGuard`
  (`utils/thirdPartyWebViewPrivacy.ts`): only the initial document, declared
  frames and `about:blank`/`data:` load inside; any other navigation — a click,
  another path or host, `target=_blank` — opens externally through
  `openExternalUrl`. A third-party document that itself loads a tag manager,
  ad pixels or a cookie prompt is not embedded on native at all: it becomes an
  `ExternalContentLinkCard` to the external browser (Instagram, iPhone Belkraj,
  #2135). Android Belkraj may extract inert excursion fields from a
  credential-free HTML response into native cards: no partner document,
  scripts, styles, tag manager or embeds execute inside the app. Only validated
  static excursion photos load; card/catalog navigation opens externally.
  Every `react-native-webview` consumer is classified in
  `__tests__/config/nativeWebViewPrivacy.guard.test.ts`.
- CI enforcement:
  - `yarn guard:external-links`
  - `yarn governance:verify`
  - Canonical commands reference: `docs/TESTING.md#governance-commands`
- Allowlist expansion policy:
  - expanding guard allowlists is exceptional and must be temporary;
  - every allowlist expansion PR must include:
    - concrete business/technical reason,
    - risk statement,
    - rollback/removal plan,
    - owner and target removal date.


### Internal travel links

- Every internal link to an article goes straight to its canonical address
  `/travels/<current slug>`: no 301 hop, no address missing from the sitemap
  (#3242, family `internal-links-canonical-url`: #1956, #2932).
- The page path of an article is built only by `buildTravelPath` /
  `buildTravelPathFromTravel` from `utils/routePaths.ts` (slug first, numeric id
  as the in-app fallback). No template string or concatenation of `/travels/…`
  in feature code; API endpoints (`/travels/<id>/`, `/api/travels/…`) are not
  page paths.
- A slug written into code by hand (hub pages, home hero cards) must be the
  current one. `scripts/seo-rename.js` records every rename in
  `scripts/seo-redirects.json`; a literal whose slug is a `from` there is an
  error with the replacement named.
- Guard: `npm run guard:travel-links` (in `lint`, `lint:ci` and `check:fast`).
  Its exception list `AD_HOC_BUILDER_BASELINE` is closed and only shrinks.
  Links inside article bodies are editorial data and are rewritten by
  `scripts/seo-fix-links.js`, not by the renderer. It walks every rich-text
  field that can hold a link (`description`, `recommendation`, `plus`, `minus`).
  The redirect manifest is a mirror of the backend's `TravelSlugRedirect` rows
  and is incomplete by construction, so a zero `--dry-run` is not proof:
  `--check` asks the live site for every internal address without following
  redirects and passes only when each answers 200; `--check --update-mirror`
  appends the pairs the site redirects but the mirror lacks (#3330).

### Images and placeholders

- Show a placeholder when `imageUrl` is missing or image load fails.
- Placeholder must be neutral:
  - no icons
  - no text like “нет изображения”
  - no emoji
- no bright accent colors
- Placeholder must preserve the same geometry (size/radii) as the real media to avoid layout jumps.
- Images must preserve original aspect ratio (use `contain`); the unused letterbox area is filled by `dominant_color` on web and by the Expo Image blur layer on native.
  - No per-surface exception. Route cards (`TravelListItem` → `UnifiedTravelCard`, catalog +
    home sections), hero/slider, rich-text description media, map previews, popups and quest
    covers all render with `contain`. A flat gutter under a portrait/square cover is a defect of the
    fill, not of `contain`: fix it in the single fill path below (`utils/mediaPlaceholderIndex.ts`),
    never by switching a surface to `cover`, and never by amending this rule to legalize the
    switch. Precedent: 29c30d95 (2026-08-18) moved route cards to `cover` and wrote itself an
    “Exception INV2-17” right here; both the code and the exception were reverted on 2026-08-19.
  - The route-card media slot is a UNIFORM square (`CARD_MEDIA_SLOT_RATIO`, #1487). Owner
    decision 2026-08-24: catalog cards must form an even grid (equal width and height), so the
    slot must NOT follow each cover’s own ratio — that was tried on 2026-08-23 and rejected the
    next day because it broke row alignment. Square is the content mode (288 of 360 published
    covers are 1:1, prod measurement 2026-08-23): the majority letterboxes at 0%. With `contain`
    mandatory and the slot uniform, the residual gutter on non-square covers (12.5% for 4:3/3:4,
    up to 21.9% for 16:9/9:16) is CONTENT debt — fix it by providing square cover variants
    (precedent #134/#152), never by `cover`, never by a per-card slot, never by editing this
    rule. Covered by `__tests__/components/listTravel/cardMediaLetterbox.test.ts`.
  - The quest cover MASTER is landscape 3:2 (`1536x1024`, `assets/quests/<dir>/cover.png`).
    The catalog card slot is 1.4615 (`screens/tabs/QuestCard.tsx`) and crops with `contain`
    only, so the flat gutter is 2.6% at 3:2, 8.8% at 4:3, 17.8% at 16:9 and 31.6% at 1:1.
    A square master is therefore forbidden: #1987 shipped 30 of them on 2026-09-19 and they
    had to be re-issued. The square frame the tile below needs is a manifest DERIVATIVE
    (`src_square`/`square_320`, #1558), never the master. Enforced by
    `scripts/lib/questCoverAspect.js` in every upload script that writes `cover_image`
    (rejects outside 1.30…1.80) and
    by `__tests__/scripts/quest-cover-aspect-gate.test.ts`.
  - The quest cover tile (`QuestForCityCard`, `QUEST_TILE_MEDIA_SIZE`/`QUEST_TILE_SLOT_RATIO`
    in `components/quests/questCoverTileGeometry.ts`, #1542) is the mirror case: the slot is a
    fixed square and the cover master is landscape. Prod measurement 2026-08-25 over 156 quests
    read 0 square, 52 × 16:9, 65 × 3:2, 37 × 4:3, 2 × 1.462; the 2026-09-19 recount over all
    207 reads 30 × 1:1, 55 × 4:3, 2 × 1.46, 64 × 3:2, 56 × 16:9 — the square ones are the
    #1987 batch being rolled back, not a new norm. The band runs 12.5–21.9%.
    The `quest-cover` durable family ignores every crop parameter (`?w=320`, `&fit=cover`,
    `&h=320`, `&fit=square`, `&ar=1:1` all return the same 1926 B landscape frame), so there is
    no client- or manifest-side fix: the square variant has to come from the backend (#1558),
    exactly as `/places` was fixed in #134/#152. Do not answer this with `cover`, with a
    per-tile slot, or by reshaping the tile. Covered by
    `__tests__/components/quests/questCoverTileLetterbox.test.ts`.
- The web letterbox fill has exactly one delivery path — `utils/mediaPlaceholderIndex.ts`
  (#1208/#1264, 2026-08-05). Change fill behaviour there and nowhere else. Two stages, both
  inside that module:
  1. `dominant_color` from the media manifest, indexed by the data layer;
  2. `sampleDominantColor` — a 1×1 canvas average of the already-decoded bitmap, for
     families the backend ships no manifest for (#1266, #1267). Its result lands in the
     same index, so the "manifest or sample" decision is made once.
  `ImageCardMedia` resolves the colour by image URL; an explicit `placeholderColor` prop
  still wins, but no screen has to pass one — a card left without the prop must not lose
  its fill.
  - Extract `dominant_color` only through `getMediaPlaceholderData`, and sample pixels only
    in the index module. A second local copy of either is what left `/map`, quest and popup
    cards with transparent gutters. Both enforced by `npm run check:image-architecture`.
  - A new payload family gets ONE `indexMediaImage`/`indexTravelMedia` call in its
    normalizer, not a new prop chain through the cards.
  - The rich-text frame (`components/travel/stableContent/useWebEffects.ts`) applies the
    same shared stages to `--travel-rich-image-fill`; it no longer owns a sampler.
- One visual image slot must use one effective network URI across sharp and blurred layers on web and native, and on web exactly one raster (#1208).
  - Derive any backdrop from the same loaded source/bitmap (or from backend-provided `blurhash`/`dominant_color` without another photo request).
  - Do not build or pass a second blur-only URL, `blurSrc`, `blurSource`, or source-level `width`/`height` override for the backdrop.
  - On native, both Expo Image layers must share `source`, `cachePolicy="memory-disk"`, and `recyclingKey`; on web there is no second layer at all — no blur `<img>`, no CSS `background-image`, no blurhash `blob:`.
  - Validate this invariant with URL-cardinality/network-byte evidence in addition to renderer tests and `npm run check:image-architecture`.
- Published travel/article media (covers, rich-text description images, gallery images, and map-point photos) must be real photos, user-approved licensed photos, or photorealistic generated images saved as local raster files before upload.
  - Do not use flat SVG, Playwright screenshot, vector, icon-like, schematic, cartoon, generic illustration, or "photo-like" placeholder generation for these surfaces.
  - If a suitable photorealistic image cannot be generated or sourced, leave the media unchanged and report the blocker instead of uploading a stylized substitute.
- Article and quest content authority:
  - Codex may independently add, generate, upload, and insert images/media for articles, route points, and quests when requested.
  - Codex must not independently write, expand, rewrite, or creatively improve article/quest prose, tasks, hints, titles, SEO text, or other authored text.
  - If a requested article/quest task appears to require new or changed authored text, ask the user for explicit confirmation before doing the text work, even when the original request sounds direct.
- Superseded 2026-08-02 (#1208): web surfaces no longer render a blur backdrop, so `allowCriticalWebBlur` no longer turns one on. `contain` slots in cards, popups, inline rich-text media, map previews, quest covers and hero fill their letterbox with `dominant_color`.
  - Sibling sections that use the same card/media pattern must still look identical to each other — same fill source, same timing.
- On web, travel hero/gallery media and description images must use the canonical `70vh` height contract.
  - The travel hero slider container on web must resolve to `70vh` and keep that height stable across the first paint and slider handoff.
  - Apply the limit at the authoritative container/layout level, not via ad-hoc per-page overrides.
  - Keep `contain` rendering and the letterbox fill inside that bounded area.
- For critical web hero/slider media there is no separate backdrop request at all (#1208): the photo is the only raster, the fill is `dominant_color`.
  - Never create a “blur-only” URL for first-paint hero/slider backdrops — neither a second variant nor a reuse of the main `src` as a CSS background.
  - The letterbox fill must be present in the DOM from the first relevant frame and must not disappear once the photo decodes; in `contain` it stays visible in the gutters.
  - Fix a missing fill by correcting the manifest field or component structure, not by delaying the photo or adding reveal timers.
- Keep image geometry stable across skeleton, static hero, and slider handoff.
  - Do not let the slider/background path introduce a different aspect-ratio box or a late background mount.

### Rich-text embeds

- On web travel/article rich text, Instagram post/reel/tv embeds must render as visible embedded posts when the content contains a valid Instagram iframe or standalone post/reel/tv URL.
  - Do not replace valid Instagram post/reel/tv embeds with generic fallback cards on web.
  - Fallback cards are allowed only for Instagram URLs that cannot be reliably embedded, such as stories/highlights/profile links, invalid URLs, or contexts where iframes are not supported.
  - Sanitize and normalize iframe URLs through the existing rich-text pipeline; do not bypass sanitization to keep an embed.
  - When changing Instagram rich-text handling, add or update targeted tests; verify the changed web scenario in a real browser with no new console errors only after code review in `testing`.
- Every web rich-text sink takes `inertMarkup(toInertHtml(...))` (`utils/inertHtml.ts`) as the LAST step, after all string transforms (#3202). Tag attributes in the body transforms are read and edited through `utils/htmlTokens.ts`, never by a regex over the tag string. Both are enforced by `npm run guard:rich-text-sinks`; regression net — `__tests__/security/richTextSink.xssInvariant.test.tsx`. The same guard (#3262, #3203) checks every `dangerouslySetInnerHTML` occurrence, allows `.innerHTML =` only for `''` or `toInertHtml(...)`, forbids `insertAdjacentHTML`/`document.write` outside its reasoned allowlist, and in WebView/HTML-document builders forbids TS-side `JSON.stringify` — data enters `<script>` text only via `serializeForInlineScript` (`utils/webViewBridge.ts`). Quill `getSemanticHTML()` is banned in the same guard (rule `quill-html-export`, #3407): Quill 2.0.3 exports unescaped HTML (GHSA-v3m3-f69x-jf25) and has no patched release, so the editor reads `quill.root.innerHTML`.

### Icons

- Avoid emoji in production UI.
  - This includes decorative glyphs used as icons/bullets: `●` (U+25CF), `▶`, `🗺️ 🧭 📖 ❤️`, etc. — not in badge text, not as `icon={<Body>▶</Body>}`, not in feature data arrays. Use a Feather icon instead (for a status dot: a small Feather icon in a `flexDirection: 'row'` container + text).
  - There is no automated guard for UI emoji — this is caught only by reading this section and by review.
- Use a single icon source across the UI (e.g. `@expo/vector-icons`).
  - Pick the brand-consistent icon for a concept, not a random Feather name: quests = flag (`flag` / nav `quest-map-person`), map = `map`/`map-fold` — so the set reads as a family and matches the tab bar / `components/layout/NavigationIcon.tsx`.
- Avoid SVG icon stacks (`react-native-svg`, `lucide-react-native`) in components rendered on web.

#### Allowed icon libraries

- **Preferred (safe on web + native)**
  - `@expo/vector-icons/Feather` (default choice)
- **Allowed with caution**
  - Before using another `@expo/vector-icons/*` family, check its active web resolver overrides in `metro.config.js`.
  - A resolver override that substitutes a different icon family can cause runtime errors when `name` does not exist in the rendered set; an unused file in `metro-stubs/` does not constitute an active override.

#### Rules to avoid runtime icon errors

- Only use icon names that exist in the chosen family.
- Do not copy icon names between families (e.g. `"google-maps"` is not a valid Feather icon name).
- If you need a new icon family:
  - verify it renders correctly on web (no Metro stub override)
  - or use an existing Feather alternative.

#### Web scroll ownership

- Оболочка на вебе занимает ровно вьюпорт (`html/body/#root { height: 100% }`
  плюс `overflow: hidden` у контейнера экрана react-navigation), поэтому документ
  не прокручивается: длинный контент экрана живёт в собственном
  `overflow-y: auto`. Это осознанный контракт — карта, `/messages` и двухколоночные
  каталоги на нём построены.
- Следствие контракта: у экрана должен быть ОДИН основной владелец прокрутки —
  самая крупная прокручиваемая область под вьюпортом. Сайдбар и другие вложенные
  панели прокручиваются отдельно только там, где это действительно нужно.
- Хром, лежащий вне колонки контента (глобальная шапка, шапка/счётчик экрана,
  нижний док, десктопный футер, фон), не должен быть мёртвой зоной. Переадресацию
  колеса и вертикального свайпа такому владельцу делает
  `hooks/useWebScrollDelegation.ts`; она включается только там, где жест заведомо
  ничего бы не сделал (нет вертикально прокручиваемого предка, документ не
  прокручивается, диалог не открыт, событие не забрал никто другой).
- Установленный контракт виден в DOM как `data-scroll-delegation="on"` на `<html>`
  — это гейт готовности для e2e и ручной проверки, а не декоративный атрибут.
- Регрессия: `e2e/web-scroll-delegation.spec.ts` (реальные wheel/touch на
  `/quests`, `/search`, `/travelsby`, desktop 1280×900 и mobile web 390×844).
  Программный `element.scrollTo` доказательством прокрутки не считается.

#### Web interaction rule (nested buttons)

- On web, avoid putting `Pressable`/`button` elements inside other clickable containers that render as `button`.
- For popup/card action icons inside a clickable card, prefer rendering actions as a `View`/`div` with:
  - `role="button"`, `tabIndex=0`, `onClick`/`onKeyDown`
  - `data-card-action="true"` to prevent card click handlers — on a `div` as an attribute, on a `View`/`Pressable` only as `dataSet={{ cardAction: 'true' }}` (a raw `data-*` prop never reaches the DOM, see «Design system»)
  - and `title` for hover tooltips.

### Colors

- Use design tokens (`DESIGN_TOKENS`) instead of hardcoded hex colors.
- Status colors (error/success/warning) must use tokens only.

## Design system

- Tokens live in `constants/designSystem.ts`.
- Web CSS variables live in `app/global.css`.
- A web stylesheet is imported in one place only — `app/_layout.tsx` → `app/global.css`, where new app CSS goes: the web export emits that stylesheet, and a `.css` required next to a component — a lazily loaded one above all — never reaches the page (#2032). Vendor stylesheets are static files under `public/` that their loaders link at runtime (`utils/ensureLeafletCss.ts`). React Native StyleSheet keys such as `':hover'` are not CSS either: react-native-web compiles them into an invalid rule; hover goes through `Pressable`'s `hovered` state or a `dataSet`-marked rule in `app/global.css` under `@media (hover: hover) and (pointer: fine)`, and `npm run guard:web-style-channels` fails on such a key (rule `pseudo-class-style-key`, #2036).
- A DOM attribute that CSS, `closest()` or an e2e locator reads goes onto a react-native-web component through `dataSet` (`dataSet={{ fooBar: 'x' }}` renders `data-foo-bar="x"`). A raw `data-*` prop is dropped before the DOM, and a react-test-renderer test still sees it, so the proof is the rendered DOM (#1642, #2024, #2032). `npm run guard:web-style-channels` (part of `lint` and `check:fast`) fails on a raw `data-*` outside a DOM element, on a pseudo-class style key and on a stylesheet import outside the root layout; its debt lists are empty since #2035/#2036, so any new site fails at once.
- A hover hint (`title`) on a react-native-web component is set on the DOM node through a ref: `ref={webTitleRef(text)}` from `utils/webProps.ts` (`applyWebTitle(node, text)` for a component that owns its ref). `title` is not in react-native-web's forwarded props and has no `dataSet`-like channel, so a spread such as `{...({ title } as any)}` or `{...Platform.select({ web: { title } })}` renders nothing while the cast keeps TypeScript quiet — 16 such sites were dead until #2261. The same guard fails on them (rule `title-spread`); the proof is `getAttribute('title')` in a real react-native-web DOM (`__tests__/utils/webTitleRef.dom.web.test.tsx`).

### Style key ownership (mandatory)

- Одно имя ключа стиля — одно определение на экран. Ключ, нужный нескольким
  наборам, живёт в общем фрагменте, который наборы раскладывают спредом;
  переобъявлять его поверх спреда нельзя.
- Прежде чем править стиль, найти владельца: каким хуком отрисован блок.
  Потребители, принимающие `styles: any`, о чужом наборе не сигналят, и правка
  в мёртвой копии не меняет экран — причину потом ищут не в том файле. Внутри
  спред-агрегата дубль ещё тише: побеждает последний спред, ранняя копия
  недостижима при любом значении.
- Снимая копию, сначала доказать, что её не читает никто: перебрать читателей
  каждого имени (`grep -rn "styles\.<ключ>" components/ hooks/ app/`) и для
  каждого проследить, из какого хука получен `styles`, включая передачу пропом
  вниз. Тест, сверяющий поведение с копией вместо владельца, переводится на
  владельца — он проходил лишь до первого расхождения значений.
- Инвариант «одно имя — одно определение» держится не только на ключах объекта
  стилей: экспортируемые константы модулей наборов (`HEADER_OFFSET_*`,
  `JOURNAL_FONT_FAMILY` и подобные) ломаются тем же способом и молчат так же.
  Константа живёт в модуле-владельце, остальные её реэкспортируют
  (`export { X } from …`); второе `const X =` в соседнем наборе — тот же дубль,
  даже пока значения совпадают.
- Ключ, которого не читает никто, — такой же долг, как дубль: он выглядит
  рабочим, и правка в нём не меняет экран. Потребители, принимающие
  `styles: any`, об этом не сигналят, поэтому мёртвый ключ снимается вместе с
  дублями, а не откладывается.
- У экрана с несколькими наборами стилей обязаны быть два гейта, и они разные по
  инварианту — держать их отдельными файлами:
  - владение — `__tests__/components/travel/travelDetailsStyleKeyOwnership.test.ts`
    (деталь путешествия, `#1708`/`#1711`/`#1712`): собирает все наборы, вычитает
    ключи общего фрагмента и падает на любом имени из двух наборов сразу; тем же
    разбором исходников сверяет и объявления констант, считая реэкспорт законным,
    а второе объявление — нет;
  - читаемость — `__tests__/components/travel/travelDetailsStyleKeyReadership.test.ts`
    (`#1713`): требует у объявленного ключа хотя бы одного читателя
    `.<ключ>`, не считая читателем упоминание в комментарии. Область поиска —
    ГРАФ ПОТРЕБИТЕЛЕЙ, а не всё дерево: каталог фичи плюс файлы, импортирующие
    модуль набора. Имя ключа совпадает между любыми двумя фичами, поэтому поиск
    «где угодно в `components/`/`hooks/`/`app/`» врёт в сторону молчания —
    первая редакция этого гейта так пропустила бы `heroTitle`, один из ключей,
    ради которых заводилась.
  Оба списка модулей собираются с диска глобом: пришпиленный перечень наборов
  отстаёт от кода молча.
- Долг, который не снять в текущем scope, пришпиливается в гейте поимённо и
  заводится связанной карточкой: пришпиленный список обязан ронять тест и на
  новом дубле, и на молча снятом. Глухой skip вместо этого запрещён, а после
  закрытия карточки список уезжает вместе с копиями.

## Travel card rules

### Stable layout

- Cards must have stable, uniform height within the same list/section.
- Image area uses a fixed height; content area must not cause “jumping”.

### Content rendering

- Author is shown only if `user.name` or `user.display_name` is non-empty.
- Views are shown only if `countUnicIpView > 0`.
- If a field is absent from backend payload, its UI block must not render.

## Content transparency and AI-assisted materials

- Каноническое публичное раскрытие использования искусственного интеллекта
  находится на `/disclaimer`; квест дополнительно показывает короткое уведомление
  на первом экране прохождения. Не размножай одинаковый дисклеймер по карточкам,
  статьям и другим страницам без отдельной продуктовой причины.
- Большинство квестов MeTravel создаётся с использованием инструментов
  искусственного интеллекта. Эти инструменты также могут помогать готовить,
  структурировать, редактировать и переформулировать статьи и другие материалы.
- Большинство статей основано на личном опыте авторов. AI-редактирование не
  отменяет авторский опыт, но и не является гарантией точности, полноты или
  актуальности сведений.
- AI-assisted факты, координаты, маршруты и задания необходимо проверять по
  доступным надёжным источникам и QA-сценариям. Пользовательский отзыв о неверной
  или неудобной точке считается сигналом для повторной проверки и исправления.
- Не заявляй, что материал полностью написан человеком, если при его подготовке
  существенно использовался искусственный интеллект. Не добавляй отдельную
  AI-метку каждой статье без record-level контракта о способе её подготовки.

## Documentation rules

- Project documentation lives in `docs/`.
- Keep docs minimal: prefer updating `docs/README.md` and `docs/RULES.md` instead of creating many one-off reports.
- Keep instructions compact and operational:
  - prefer scope-based rules over repeated global commands;
  - avoid duplicate guidance when a single authoritative rule already covers the same behavior.
