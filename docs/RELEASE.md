# Release / deployment guide

## Project root

- Current project: `metravel2`
- Run all commands from the `metravel2/` app root (this folder contains `package.json`).

## Production checkout immutability

- Frontend release automation may mutate only its documented untracked
  runtime/static targets, such as `static/dist`, `static/dist.new`, and
  `static/dist.bak`. The one shared fallback asset published outside that
  atomic web tree is `static/quests/quest-default-cover.svg`; the deploy writes
  it through a temporary sibling and refuses to touch it if Git tracks the
  target path or if the directory/target is a symlink.
- Before an authorized server write, inspect the backend checkout with
  `git status --short` and classify every intended path using
  `git ls-files --error-unmatch -- <repo-relative-path>`. Never patch, overwrite, copy, move,
  delete, chmod, or create an in-checkout backup for a tracked path.
- This frontend workspace never runs backend `commit`, `push`, `pull`, `merge`,
  `rebase`, `checkout`, `reset`, `restore`, `stash`, or `clean` locally or in
  production. Backend source/config changes belong to the backend owner's
  canonical commit/review/deploy flow. The release session pushes backend `master`
  only from its own backend worktree through `scripts/release_queue.py`
  (`docs/RULES.md` → «Delivery-owner handoff across sessions»). The only `rebase` is the
  clean-checkout update in `docs/WORKFLOW_OPERATIONS.md` §3.0.
- A dirty production checkout is a stop condition for a mutating deploy: collect
  a secret-safe path/diff summary, create or update an `area=back`/ops task, and
  leave the checkout untouched for its owner. The only frontend-deploy gate
  exceptions are the known untracked `deploy/prod/nginx/ssl/` and untracked
  `dump.sql`. Do not inspect or mutate those paths; any other status entry or warning still
  stops the deploy. See the canonical rule in `docs/RULES.md`.

## Native source release checks

- Android uses `npm run android:release:check` after `npm run android:prebuild`.
- iOS uses `npm run ios:release:check` for the source and App Store listing checks.
- Both use the shared quality lock, type and security checks, and native and target-specific Jest suites. Pass `-- --list` to inspect the Jest selection.
- Browser E2E, web export and the server PDF worker belong to the web/general gate below. Native app contracts such as print and export remain covered.
- A contended check reports `SKIPPED`. A successful run prints `[native-release-check] <platform>: PASS`.
- Device checks, signed artifact verification and authorized store operations are separate steps.

## Web and repository pre-release check

```bash
npm run release:check
```

It runs:

- `npm run lint`
- `npm run typecheck`
- `./verify-security-fixes.sh`
- `npm run audit:high` — падает на high/critical и на записи low/moderate, которой нет в `scripts/yarn-audit-accepted.json` (исключение с причиной и датой пересмотра `reviewBy`; просроченная дата тоже роняет проверку). Та же проверка идёт в CI отдельной job `dependency-audit` (`.github/workflows/ci-smoke.yml`) на каждый PR и push в `main`
- `npm run test:run`
- `npm run e2e`
- `npm run build:web:prod`
- `npm run guard:eager-web:fail`
- `npm run guard:bundle-budget:fail`

Notes:
- `npm run lint` includes `npm run guard:external-links`.
- For policy integrity checks, run `npm run governance:verify`.
- Canonical governance command reference: `docs/TESTING.md#governance-commands`.

## Web build

```bash
npm run build:web:prod
```

(Production web export + SEO page generation + travel SEO validation)

### Prod deploy script

```bash
./build-prod.sh prod
```

- Accepts env argument: `dev`, `preprod`, `prod` (default: `prod`).
- Pipeline: applies `.env.<env>` -> SSR export (`dist/<env>` plus the server runtime) -> SEO/public post-processing and guards -> publication of the SSR release pair.
- The script is the build-and-publish half of the production deploy; the operator entrypoint is `DEPLOY_QUIET=1 scripts/deploy-prod.sh <sha>`, which checks the revision against the live release, creates an isolated worktree and runs `build-prod.sh prod` there under the shared build lock. Publication goes through one publisher, `scripts/web-ssr-publication.sh`: `stage` uploads the candidate to `web-ssr/incoming/<sha>` and the backend helper seals `web-ssr/releases/<sha>`; `publish-code` switches the server runtime and the client assets together — right before it the script re-reads the live revision, repeats the #3207 comparison and passes that revision as `--expect-current`, so the host refuses the switch if the current pair has changed meanwhile (#3307, #3308); the live checks run against the switched release; `finalize-code` accepts it and applies the release retention. A failed switch or live check, or an interrupted run, returns the previous pair with `rollback-code`; the script never restarts or recreates containers — the backend release helper owns the switch. Afterwards `scripts/verify-live-release.sh <sha>` confirms that `/.build-source.json` serves the deployed sha and that `/health`, `/` and `/api/travels/` answer 200. Exit code 75 of `build-prod.sh` and `scripts/deploy-prod.sh` means "overtaken": production moved to another revision, or another session switched this very sha, while the rollout ran — the release was not published, nothing is rolled back or finalized, and the operator re-reads `/.build-source.json` to decide whether to repeat (`docs/WORKFLOW_OPERATIONS.md` → «Сверка в момент публикации»). The static pipeline (upload of `dist/`, swap of `static/dist`, `static/dist.old` restore) was retired with #2766 and its emergency twin with #3209.
- The publication (`scripts/web-ssr-publication.sh stage`) uses `metravel_deploy_defaults` from `scripts/deploy-target.sh` and the shared disk/overlay helpers. The fresh payload is staged first and always wins path collisions. Root-level dot paths left outside `dist/<env>` by the build lifecycle are excluded from upload; required public dot paths such as `.well-known/assetlinks.json` are already copied inside the environment artifact and remain deployed. Its `.js` and `.css` files are stamped with the deployment time so cached build artifacts start a new generation window instead of inheriting a stale source mtime. Missing assets from the live release are then backfilled without clobbering only while their deployment mtime is at most `EXPO_OVERLAY_RETENTION_DAYS` (default `14`); the byte budget below is the second bound and names the one generation exempt from both. Older overlay generations are therefore pruned from the next static tree, while every file shipped by the fresh payload remains available for the next supported overlap window. Nested asset paths and unusual filenames are preserved, empty historical directories are not copied, and the staged HTML/static tree is exposed together by the directory swap.
- The overlap window has a second bound, a byte budget: `EXPO_OVERLAY_MAX_MB` (default `256`, a whole number of megabytes; an empty value falls back to the default). The age bound limits the window in days, while its size follows the number of deploys inside it — every deploy leaves about 10 MB of superseded chunks, and 97 deploys in one window held 943 MB on the 15 GB prod disk (#2186). Generations are carried whole and newest first until the budget is spent; the walk stops at the first generation that does not fit, because a tab of an older release needs that generation too. The generation of the release being replaced is carried past both bounds — its tabs were opened seconds ago, however long that release stayed live. A tab older than the bounds reloads once when it asks for a missing chunk (`utils/chunkReloadGuard.js`); over 23 hours of the prod access log on 2026-10-04 every browser request for a superseded chunk was at most 22 deploys behind and fitted into 223 MB. The helper prints one `📊 Overlay старых чанков` line with what was carried and what was dropped.
- Ready-book files live in S3 (#2971; `docs/features/travel-memory-books.md` → «Хранилище файлов»): storage holds only the files of the current manifest, the build confirms each of them there, and the release carries only `client/travel-books/manifest.json`. After the backend seals the release, `scripts/web-ssr-release-audit.sh` runs on the host: `books` stops the deploy when anything else is under `client/travel-books` and drains the former shared store `web-ssr/shared/travel-books` (#2857) per inode as releases that still hold book files leave the retention, `chunks` prints `📊 Чанки релиза на проде …` and stops the deploy before the swap when `_expo/static/js` exceeds twice the fresh export plus `EXPO_OVERLAY_MAX_MB` (explicit one-off limit: `SSR_RELEASE_JS_MAX_MB`; the first deploy after #2857 needs it, see `docs/ops/prod-disk-growth.md`). The overlay helper stamps only the release's own files (`find -links 1`): the backend runs it twice over one fresh root, and a second blanket `touch` of the hard-linked carried chunks collapsed every generation into the replaced release's.
- The deploy checks prod disk space itself (`scripts/deploy-disk-guard.sh`). Before the upload it refuses when the host lacks `perl` or `cpio` (the overlay step needs them after the upload) or when free space is below the release size plus `DEPLOY_DISK_RESERVE_MB` (default `720`, 5 % of the disk) — `rsync --copy-dest` materialises the whole release in staging — and, while a backend image build is running (`docker compose … build`, recognised by its process — the backend builds outside any lock), also below the 1536 MiB that build needs. Nothing has been written to the server at that point. After the swap and cleanup it prints the disk line of the deploy report and warns when less than those 1536 MiB are free, that is when the backend can no longer be rolled out; a failing measurement never fails a published deploy. What the disk consists of, who owns each bound and what to do on the warning: `docs/ops/prod-disk-growth.md`.
- Its server writes are limited to the documented untracked static targets. It
  also removes the untracked upload staging tree through the app container's
  root cleanup chokepoint and verifies that it is gone. The deploy must stop
  rather than modify or clean a Git-tracked backend path or report success with
  a leftover staging tree.
- The remote program travels over `ssh ... bash -s` stdin, so every docker
  command inside it isolates stdin with `</dev/null`, and the deploy is
  accepted only when the remote program echoes back a per-run success marker
  (`MT_REMOTE_DEPLOY_OK:*`) from its final line. `ssh` exiting 0 alone is not
  success: a missing marker means the remote readiness/cleanup tail did not
  run (truncated program) and the script reports the deploy as failed.
- Build without deploy:

```bash
DEPLOY=0 ./build-prod.sh prod
```

### Deploy transport depends on the machine: check `rsync` first

The deploy step of `./build-prod.sh prod` uploads over `rsync`, and that transport is not reliable
everywhere. Before a production deploy, establish which machine you are on:

```bash
rsync --version | head -1   # need GNU rsync, protocol >= 30
```

**macOS (current workstation) — normal path.** Homebrew rsync (`/opt/homebrew/bin/rsync`, 3.4.4 /
protocol 32) is first in `PATH` and uploads the full artifact; deploys on 2026-07-04 and 2026-07-17
both transferred completely. Use `./build-prod.sh prod` as documented above.

Do **not** deploy with the macOS system `openrsync` (`/usr/bin/rsync`, protocol 29). Against the
server's GNU rsync it silently transfers an incomplete archive (~36MB instead of ~150MB, missing the
JS bundles and `index.html`) and breaks production. If it is first in `PATH`, install GNU rsync
(`brew install rsync`) or upload with `tar+ssh` — never continue silently.

**Windows/Codex machine (`D:\metravel\metravel2`) — historical, not this checkout.** There the
Git-for-Windows/MSYS2 `rsync` transport fails outright and e2e/preflight processes clobber `dist/`,
so deploys went through an ops wrapper:

```bash
bash /d/metravel/ops/deploy-frontend.sh
```

It verified branch `main`, SSH access and operation safety, ran `DEPLOY=0 bash ./build-prod.sh prod`,
checked `dist/prod`, uploaded with `tar+ssh`, atomically swapped `static/dist`, overlaid old Expo
chunks, restarted `app` and `nginx`, ran health checks, and rolled back automatically from
`static/dist.bak` on failure. This wrapper does not exist on the macOS checkout — do not look for it.

Do not launch a deploy while another build/deploy/e2e operation owns the corresponding lock or
target, and do not kill another session's process to make room.

The canonical deploy performs its own static rollback before returning failure.
If it reports that automatic rollback was incomplete, stop: preserve the server
state and logs for the owner instead of improvising another static swap or a
container restart. Recovery must keep `app` untouched and use Nginx config
validation plus graceful reload after the owner has confirmed which untracked
static tree is the last accepted release.

### SSH access to prod

The host and login are **not** stored in this repository — it is public, and a server address with a
username is free reconnaissance. They live in `.env.deploy` (git-ignored), which every deploy script
loads through `scripts/deploy-target.sh`. Create it once from the template and the scripts just work:

```bash
cp .env.deploy.example .env.deploy   # fill PROD_SSH_USER / PROD_SSH_HOST / PROD_REMOTE_DIR
```

Environment variables win over the file, so a one-off run against another host needs no edits:
`PROD_SSH_HOST=… ./build-prod.sh prod`. Ask the prod owner for the values; never paste them into
chat, into a script, or into a doc.

The `metravel-prod` host alias exists only on machines whose `~/.ssh/config` defines it; the macOS
checkout has an entry for `github.com` only. **A missing alias does not mean missing access** — the
key is served from ssh-agent (`~/.ssh/id_ed25519` on macOS, accepted by the server). Probe access by
direct host, not by alias:

```bash
source scripts/deploy-target.sh && require_deploy_target && ssh "$PROD_SSH_TARGET" "echo ok"
```

### Emergency frontend recovery

There is no separate emergency script. `scripts/fix-prod.sh` was removed in #3209: it was a second
implementation of the publication that drifted from the normal path five times, and after the move to
SSR releases (#2766) it failed on the host only after uploading `dist/`, `icons/` and `images/` into the
backend checkout, which then blocked the next normal deploy.

Recovery uses the same publication protocol as the deploy: `scripts/web-ssr-publication.sh rollback-code <sha>`
for an unfinished or failed rollout (`build-prod.sh` runs it itself, including on SIGTERM after the switch,
#3210), a forward fix through the normal deploy, the backend-owned `rollback-code --accepted` for an
accepted release, or an explicit rollback `ALLOW_DOWNGRADE=1 scripts/deploy-prod.sh <previous sha>` (#3207).
The runbook is `docs/WORKFLOW_OPERATIONS.md` → «Аварийный возврат прошлой версии». Do not replace it with
custom `rsync`, `scp`, or SSH commands.

## Post-deploy SEO check

Run after production deploy against the real URL:

```bash
npm run test:seo:postdeploy
```

Verbose mode:

```bash
npm run test:seo:postdeploy:verbose
```

What it checks:
- sitemap pages + key non-sitemap routes
- raw HTML `title`, `description`, `canonical`
- `og:*` and `twitter:*`
- `robots`
- travel page SSR `H1` and `Article` JSON-LD
- home mobile icons and `manifest.json`

Sitemap ownership:
- Production `sitemap.xml` is generated by the backend.
- Frontend release/build scripts must not generate or overwrite production sitemap files.
- If sitemap contents are wrong, fix the backend generator or backend deploy configuration, then verify with `npm run test:seo:postdeploy`.

## Web chunk plan and the route budget

Expo's granular planner emits one group per exact set of entries that reach a
module. `scripts/lib/granularChunkMerge.js` (wired in `metro.config.js`) merges
those groups into the `__shared-*` files a page loads. A merge saves a request
on every route that loads both groups and hands each group to the routes that
load only the other one: code those routes download and parse without running.

Rule since #3316 (it replaced the route-set similarity floor of #1721):

- groups on one route set always ship together: that costs no route anything;
- every other pair is priced in bytes: foreign factory bytes added over all
  routes per saved request. The cheapest pair is merged first;
- no HTML route receives more than `ROUTE_FOREIGN_BUDGET_BYTES` (128 KiB of
  factory code) of shared code it does not reach. A pair that would cross the
  budget on any route stays apart. Tiny-file packing may add up to 4 KiB per
  entry on top;
- a route is delivered through its `.web` entry; the fallback it shadows is a
  consumer of no route.

`config/bundle-budget.json` holds the result: `eager.maxBrotliKB` for the
heaviest HTML route, `eager.maxBrotliKBByRoute` for the home page and the
article, `eager.maxRequestsByRoute` for request counts. Byte ceilings only go
down. Request ceilings may be raised where that lowers first-screen script
bytes (owner decision 2026-11-12); the pins sit at the measurement plus 2,
because the plan is greedy and a count moves by one or two with unrelated
import changes.

A route that delivers a lazy screen in its own script set (#3370,
`ROUTE_EAGER_LAZY_SCREENS`) has two script sets: without the screen (its
feature is compiled out) and with it. The per-route rows above hold the build
without the screen; `eager.routeVariants` holds the build whose plan has the
screen's entry point (`whenEntry`). The chunk planner and the guard resolve the
rows with one function, `scripts/lib/eagerRouteVariants.js`, from the build
itself: the entry point in the plan, the chunk Expo names after it in the
export. The guard also requires the screen in the route's HTML (`whenHtml`):
a screen chunk next to a not-found route (broken compile gate, #2738) keeps
the rows of the build without the screen. Both pins are held by the contract test.
The guard prints the chosen ceiling for every declared variant in each report
(#3479): `eager route variant (<route>): WITH|WITHOUT the <chunk> screen (<reason>)
— ceiling N requests / X KB brotli`; the JSON report carries the same as
`eagerRouteVariantChoices`.

A variant also carries `maxExtraFiles` (#3680): the files the build with the
screen may emit above `all.maxFiles`, which holds the build without it. The
guard applies the allowance under the same rule as the variant's eager rows.
The planner prices a route held by an active variant as an ordinary route
(shared-byte allowance, request pressure against the variant pin), not as an
isolated byte-pinned one: the screen shares its code with the rest of the
site, and isolating its route forbade every merge of that code. Both builds of
one revision are checked by `npm run guard:bundle-budget:variants -- <sha>`,
the last step of `release:check`.

The verdict on request pins belongs to the guard on the release build. The
planner does not abort an export whose planned chunks stand above a request
pin: it leaves that plan unrefined and logs `[granular-chunks] eager request
pins exceeded …`. Local and e2e exports compile in what `.env` turns on and may
stand above the production pins.

To change the budget, measure before and after on a production export
(`node scripts/guard-bundle-budget.js --fail` with `BUNDLE_BUDGET_JS_DIR` and
`BUNDLE_BUDGET_HTML_DIR` pointing at it) and record the numbers in the
description of `config/bundle-budget.json`, as #3316 did.

## Mobile travel Lighthouse budget guard

Runtime-metric regression tripwire for the mobile travel-details page, complementing
the byte-level guards (`guard:bundle-budget`, `guard:eager-web`) that gate `release:check`.

- Guard: `scripts/guard-lighthouse-mobile-budget.js` (npm `guard:lighthouse:mobile` / `:fail`).
- Budget: `config/lighthouse-budget-mobile.json` (score ≥ 60, LCP ≤ 4000ms, CLS ≤ 0.1, TBT ≤ 600ms, FCP ≤ 3000ms).
- The guard is **report-consuming and deterministic**; its fixture self-test runs
  inside `test:run` and therefore inside `release:check`.

Required post-deploy gate (environment-dependent, not wired as a release blocker):

```bash
npm run lighthouse:produrl:travel:mobile -- --url https://metravel.by/travels/<slug>
npm run guard:lighthouse:mobile:fail   # reads ./lighthouse-report.produrl.mobile.json
```

- The report MUST come from a live `https://metravel.by/...` URL. A local production
  build, a preview pointed at the production API or an `e2e/web-vitals-*` run against
  a local server is **not** post-deploy evidence: #556 was closed on local numbers
  (`LCP ~880 ms`) while production served 10–11 s on the same scenario (#1147).
- `scripts/lighthouse-produrl.js` now defaults to `--throttling-method=devtools`,
  the mode the budget requires. `--throttlingMethod simulate` stays available as a
  tripwire for the late-LCP-candidate regression (a post-hydration element taking
  over LCP), but its numbers do not satisfy the budget check.

- Produce the report with the throttling method required by
  `config/lighthouse-budget-mobile.json`; the config, not historical measurements in
  documentation, owns metric thresholds and method.
- Fresh Lighthouse evidence is a post-deploy gate. Byte guards remain part of
  `release:check`; neither substitutes for the other.

## Web cache policy (do not revert)

- Service Worker caching for web is disabled by policy.
- Never require users to manually clear browser cache after deploy.
- Any change that re-enables SW runtime/static cache or adds "clear cache" UX is prohibited.

## Mobile builds

See scripts in `package.json`:

Перед ближайшей разрешённой store-сборкой с #2840 проверить сбор падений:

Решение владелицы от 28.10.2026: #2840 закрывается по проверкам кода и реального
API; native runtime QA перенесена на следующую свежую Android/iOS-сборку.
В текущем проходе отправка из установленного приложения не проверена.
На следующей сборке проверить все четыре типа: `js_exception`,
`unhandled_rejection`, `render_error`, `abnormal_exit`, затем пункты ниже.

- Тестовое JS-исключение и `abnormal_exit` после остановки приложения в активном
  состоянии видны в `GET /api/app-telemetry/stats/` за две минуты, ровно по одному
  отчёту; платформа, версия, build, модель устройства и locale соответствуют
  точному кандидату Android/iOS. Симулятор, эмулятор и dev-сборка шлют
  `test_source: true` (#2978): их отчёты видны только с `include_test=1`
  (на `/app-stats` — «Устройства → С тестовыми»), без него их в статистике нет.
- iPhone: закрыть приложение смахиванием из переключателя приложений и запустить
  снова — нового `abnormal_exit` нет.
- Офлайн-отчёт переживает перезапуск и доставляется после восстановления сети
  с тем же `id`; после штатного ухода в фон ложного `abnormal_exit` нет.
- Отчёты не содержат email, токенов, текстов пользователя или личных путей:
  передаются класс ошибки и координаты JS-кадров. Проверка требует развёрнутого
  приёмника #2842. Сборка, загрузка и публикация в стор остаются отдельными
  разрешёнными операциями.

Перед ближайшей разрешённой store-сборкой с #2841 проверить события удержания:

- Чистая установка шлёт один `app_first_open`, затем `app_open` и `session_start`.
  Открытие поездки, карты, квеста и `quest_start` видны в
  `GET /api/app-telemetry/stats/` за две минуты (с симулятора/эмулятора —
  с `include_test=1`). Платформа и версия совпадают
  с этой сборкой. Повторный запуск не создаёт второй `app_first_open`.
- Настройки → выключить «Помогать улучшать приложение»: новых событий и падений
  нет, локальная очередь пуста.
- Гость (с 1.0.6 (16), #3530, F-01 QA 1.0.6 (15)): «Ещё» → «Настройки» и
  `metravel://settings` открывают экран с этим выключателем без входа; аккаунтных
  секций там нет. Запрос и политика обещают изменить ответ «в настройках».
- С 1.0.6 сбор только по согласию (`utils/appTelemetry.ts`): чистая установка
  показывает запрос «Помогать улучшать приложение?» после снятия splash, до ответа
  `/app-telemetry/*` не вызывается; «Нет» стирает очередь, «Да» досылает
  накопленное. Обновление поверх 1.0.5 без явного выключения тоже спрашивает;
  явное выключение в 1.0.5 запрос не показывает. Все проверки выше — после «Да».
  Попытки ответов в квестах (`utils/questAnswerTelemetry.ts`) на native идут через тот
  же гейт (`utils/questAnswerTelemetryConsent.native.ts`); «Нет» стирает и `quest_attempts_*`.
  Web — без изменений.
- В `props` нет почты, токена, свободного текста и координат.
- Сайт `https://metravel.by` по-прежнему отправляет gtag и Метрику.

Android release contract:

- Android EAS/cloud build and submit are disabled. Do not use an EAS Android or
  `--platform all` command.
- Android QA uses a locally built app installed over USB. Production uses a
  locally signed Gradle AAB and the project-owned Google Play API client.
- `alpha`, `internal`, `beta`, tester/country settings and the active closed test
  are protected from this production release path.
- A separate owner-authorized testing path may update exactly `alpha` and
  `internal` together after its dry-run; it keeps `production`, `beta`, testers,
  and countries immutable. See `docs/ANDROID_OWNER_GUIDE.md`.

### iOS / App Store (active universal iPhone/iPad scope)

Первый релиз 1.0.5 (14) — universal iPhone/iPad, выпущен в App Store
19.10.2026 (#1940). Следующие версии идут тем же контуром. iPad full-screen/windowed
portrait/landscape, adaptive layout и обязательные tablet screenshots входят в
acceptance.
EAS CLI и build image закреплены release-конфигурацией. Build и upload остаются
разными явными операциями; upload принимает конкретный EAS build ID, работает
non-interactive и использует EAS-managed App Store Connect credentials, заранее
настроенные для `by.metravel.app` в owner task `#1410`.

```bash
npm run ios:prebuild
IOS_SIGNED_BUILD_AUTHORIZATION=1 npm run ios:build:prod
# The submit wrapper downloads and audits this exact signed IPA before upload.
(
  set -e
  set -a
  source .secrets/metravel-ios-upload.env
  set +a
  IOS_UPLOAD_AUTHORIZATION=1 npm run ios:submit -- EAS_BUILD_ID
)
```

`IOS_ASC_APP_ID` берётся из проверенной App Store Connect записи и передаётся
только как protected execution input. Wrapper подставляет его во временный
ignored-конфиг с правами текущего пользователя и удаляет конфиг после upload;
tracked `eas.json`, Git и board evidence идентификатор не содержат.

#### iOS credential map

| Что | Каноническое место | Правило использования |
| --- | --- | --- |
| `IOS_ASC_APP_ID` | `.secrets/metravel-ios-upload.env`, gitignored, mode `0600` | Файл содержит только protected submit input; загружать через `source` без печати значения. |
| App Store Connect API private key | EAS Credentials для проекта/bundle + Apple App Store Connect | Роль `APP_MANAGER`; key material остаётся на EAS/Apple, локальный `.p8` и `credentials.json` не создаются. Один ключ переиспользуется для следующих uploads, пока не отозван. |
| Apple interactive login session | `~/.app-store/auth/`, вне workspace | Нужна только для owner-authorized управления credentials; cookie/session нельзя копировать в проект или evidence. |
| Distribution certificate и provisioning profile | EAS-managed iOS build credentials + Apple Developer | Переиспользуются до expiry/revoke/rotation; новая сборка сама по себе не требует нового сертификата или profile. |

Первичная выдача, замена или удаление App Store Connect API key — отдельная
owner-authorized credential mutation. Выполняй закреплённым CLI: `npx --yes
eas-cli@21.8.0 credentials --platform ios`, затем `production` → `App Store
Connect: Manage your API Key`. Для существующего настроенного ключа upload не
должен просить путь к `.p8`; неожиданный запрос считается blocker, а не поводом
создавать локальную копию.

Разделяй четыре authorization gates: signed distribution build, App Store
Connect/TestFlight upload, App Review submission и storefront release. Для
каждого нужна отдельная текущая команда владельца. До build/upload fail closed
на placeholder IDs, version/build drift, signing/entitlements/privacy mismatch,
dev origins и неизвестный source revision. Exact processed TestFlight candidate
принимается `$metravel-ios-tester` на физическом iPhone до App Review submit.

Source guard и signed-artifact audit — разные обязательные проверки. После EAS
build `scripts/ios-submit.sh` по exact build ID сверяет metadata с текущим
production contract, скачивает IPA в ignored runtime и запускает
`npm run ios:artifact:audit -- PATH_TO_IPA` до transport в App Store Connect.
Проверяются compiled `Info.plist` (`MinimumOSVersion`, purpose strings, iPhone
family), локализации permission copy, privacy manifest, embedded production
bundle, provisioning, code signature и signed entitlements. Связанный native
SDK может требовать purpose string даже если JS-flow не запрашивает permission;
поэтому inventory учитывает native references (в частности CoreMotion в
`expo-location`/Reanimated), а не только app-level вызовы.

### Android

```bash
npm run android:prebuild
npm run android:release:doctor      # cross-platform tools + secret bundle check
npm run android:build:prod
npm run android:submit:latest       # validate temporary production edit, no commit
npm run android:submit:production   # commit production edit
npm run android:play:status         # temporary read-only edit, then delete
```

App Links (#3104). The verified `https://metravel.by` intent filter in `app.json`
lists the same path families as the production AASA components and the
`utils/incomingAppLinkPolicy.js` tables (`/map`, `/quests`, `/quests/*`,
`/trips`, `/trips/*`, `/travels/*`, `/article/*`, `/user/*`), never
`pathPrefix: "/"`: a site page without an app screen (`/places/help`,
`/become-author`) must stay in the browser. Inside a claimed family the policy
still decides the exact route, and a safe https link it rejects is opened in the
system browser by `utils/incomingAppLinkFallback.ts` instead of landing on the
home tab. `__tests__/utils/incomingAppLinkRouteParity.test.ts` keeps the three
lists equal; change them together, and remember that only a new store build
delivers a filter change to installed apps.

`android:prebuild` is not optional. The whole release optimisation contract — R8,
resource shrinking, `proguard-android-optimize.txt`, `material:material:1.14.0`,
Gradle metaspace — lives in `plugins/withAndroidReleaseSafety.js` and reaches
`android/` only through `expo prebuild`, which that script runs. Building on a
stale `android/` used to produce a release with R8 silently disabled while Gradle
still reported `BUILD SUCCESSFUL` (#1110). `android:build:prod` now refuses to
start in that state and fails afterwards if `mapping.txt` was not produced.
`android:prebuild` does not pass `--clean`, so an `android/` generated before
#2743 keeps the React Native source build in `settings.gradle`;
`android:build:*` refuses it until `npx expo prebuild -p android --clean --no-install`
regenerates the project.

SDK requirement: React Native and Hermes come as prebuilt Maven artifacts
(#2743), but Gradle still installs the NDK/CMake versions the native modules
request, so `$ANDROID_HOME` must contain `cmdline-tools` (`sdkmanager`). A plain
`~/Library/Android/sdk` without them fails with
`Could not find sdkmanager executable`. If the tools live in a separate SDK (for
example the Homebrew `android-commandlinetools` cask), point the build at it:

```bash
ANDROID_SDK_ROOT=/opt/homebrew/share/android-commandlinetools \
ANDROID_HOME=/opt/homebrew/share/android-commandlinetools \
npm run android:build:prod
```

## Secrets / credentials

See `PRODUCTION_CHECKLIST.md`.

- Do not commit production secrets into `.env.*`.
- iOS credentials and signing material belong only in approved local/EAS/Apple
  secret stores; see `iOS credential map` above. They are excluded from
  web/Android checks, Git, logs, and docs.
- Keep Android upload-keystore credentials in the local secret store as the four
  `METRAVEL_ANDROID_KEYSTORE_*` variables. Keep the Google Play service-account
  key gitignored; never print either credential set.
- Canonical portable secret bundle (copy the same paths to another workstation):
  `.secrets/metravel-android-release.json`,
  `.secrets/metravel-android-upload.jks`,
  `.secrets/metravel-android-prod.env`, and
  `.secrets/google-play-service-account.json`. Generate it on an already working
  authorized Mac with `npm run android:release:export-secrets`; values are never
  printed and every file remains ignored by Git.
- macOS Keychain is only a legacy source for creating the bundle. A new
  macOS/Windows/Linux workstation builds from copied `.secrets` without Keychain.

## Web entity publication (SSR)

Since 27.10.2026 travels, quests, city and country landings, `/`, `/quests`
and `/quests/scenario` are rendered per request by the Expo Router server
(SSR loaders). The ordinary deploy entrypoint (`scripts/deploy-prod.sh`)
publishes only the linked SSR release pair: `build-prod.sh prod` with the
backend SSR capability → `scripts/web-ssr-publication.sh
stage/publish-code/finalize-code`, with `rollback-code` on a failed live
check. `publish-code` carries `--expect-current <live sha>`: a rollout that was
overtaken between its start and its publication is refused and exits with 75
(#3307). All three code actions carry one `--publication-id` per rollout when the
backend capability advertises it (#3334, backend #3310): the helper refuses to
finalize or roll back another session's publication of the same revision
(`publication_mismatch`, publisher exit 77), and the rollout does not report
that refusal as a failed return. `build-prod.sh` refuses `DEPLOY=1` without the SSR release. The
static quest locale v1 package (`ru-only`/`translations` modes) was removed
in #2766; [the quest locale release runbook](ops/quest-locale-release.md) keeps
only the history and the still-live recovery helpers.
