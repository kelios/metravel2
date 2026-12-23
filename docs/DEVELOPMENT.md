# Development guide

## Project root

- Current project: `metravel2`
- Run all commands from the `metravel2/` app root (this folder contains `package.json`).

## Setup

```bash
nvm install
nvm use
corepack enable
corepack prepare yarn@1.22.22 --activate
yarn install --frozen-lockfile
cp .env.dev .env
```

Проектный runtime — Node `>=22.13.1 <23`, источник версии — `.node-version` и
`.nvmrc`. Если shell, тесты или скрипты подхватили Node 20, repository guard
остановит install/quality-gate/build/env entrypoint с подсказкой выполнить
`nvm use` в корне проекта.

На всех машинах стоит одна и та же **официальная** сборка из `.node-version`
(`nvm install`), не Homebrew. Бюджет бандла меряет gzip/Brotli рантаймом Node, а
Homebrew-Node линкует системный zlib 1.2.12 вместо встроенного: 20.12.2026 один
коммит дал 4 081 543 B gzip на одном Mac и 4 066 306 B на другом. Если рантайм
отличается от закреплённого, `ensure-node-version.js` и `guard:bundle-budget`
печатают предупреждение — такой вердикт бюджета не сравнивают с другой машиной.
Профили EAS также закрепляют точный Node из `.node-version`; iOS release guard
проверяет совпадение для development, preview и production.

## Start

The default verification target of this machine is the local stack: local Django
backend on `http://localhost:8000` plus Expo web. The dev stand `192.168.50.36`
and production `metravel.by` are opt-in per command and only on the owner's
explicit request.

Backend first: follow the clean-checkout fast-forward and readiness procedure in `docs/WORKFLOW_OPERATIONS.md` §3.0 before local runtime testing. Preserve active backend work.

Apply migrations and sync dependencies when the pulled range touched them; the
full preflight, readiness probes and the local-stack limitations live in
`docs/WORKFLOW_OPERATIONS.md` → «3.0 Локальный стек». Stack internals (data,
login, secrets, S3) are documented in
`/Users/juliasavran/Sites/metravel/README-local.md`.

Then the app:

```bash
npm run start
```

### Web

```bash
npm run web
```

Dev note:

- `.env` (`EXPO_PUBLIC_API_URL=http://localhost:8000`) and `DEFAULT_DEV_API_HOST`
  in `metro.config.js` already point at the local backend. Keep
  `EXPO_PUBLIC_IS_LOCAL_API=false` on web, and use `localhost`, not `127.0.0.1`,
  so the auth cookie stays same-site. `build-prod.sh` overwrites `.env` from
  `.env.prod` — restore the local URL after a production deploy.
- Locally S3 is the `metravellocal` bucket, so images of older production
  articles return 404. That is expected: create your own test article for media
  checks instead of pointing the app at the production bucket.
- Local web dev can show content loaded from production while related media files still depend on production storage/CDN access.
- Because of that, some article/travel images may fail in dev even when frontend code is correct.
- Do not patch app code only to silence this environment-specific limitation.
- Treat it as a bug only when frontend code generated an invalid URL or regressed existing media normalization.

### Android and iPhone (active)

```bash
npm run ios
npm run android
```

`npm run ios` запускает Expo iOS dev flow, но сам по себе не доказывает local
Xcode build, physical-device behavior или TestFlight readiness. Для active iOS
task сначала запусти `npm run ios:environment:check`: version-aware preflight
сверяет выбранный Xcode SDK с доступным simulator runtime и требует конкретные
eligible iPhone и iPad destinations, а также проверяет CocoaPods workspace/support files,
синхронность `Podfile.lock` и sandbox manifest и отсутствие старой
`react-native-google-maps` pod-записи. Затем используй iPhone/iPad simulator или physical-device
layer по `docs/WORKFLOW_OPERATIONS.md`; store operations выполняет только
`$metravel-ios-release-operator` после отдельной authorization. Если preflight
сообщает `IOS_ENV_RUNTIME_SDK_MISMATCH`, восстанови matching runtime через Xcode
Settings → Components или `xcodebuild -downloadPlatform iOS`, затем повтори
preflight.

Android QA rule:

- `npm run android` only starts the Expo/Metro Android dev flow; it is not
  sufficient evidence for Android-specific behavior by itself.
- Android device QA is required when the change affects Android-only/native
  behavior: platform files, native modules, permissions, intents, system Back,
  WebView/map engine, storage/lifecycle, build/runtime or release configuration.
  Then assume the phone is connected by USB, run `adb devices -l`, build
  locally, install to the device, and test that installed build. Default local
  commands are `cd android && ./gradlew :app:installDebug` or
  `:app:assembleDebug` followed by
  `adb install -r android/app/build/outputs/apk/debug/app-debug.apk`.
- Do not run Android EAS/cloud build, submit, or an EAS `--platform all`
  command. Android production uses the local Gradle/Play API release path; QA
  does not use Expo export/dev-client as a device substitute.
- Общий/shared UI проверяется на desktop web и mobile web. Mobile web не
  создаёт автоматический Android device gate. Parity с Android остаётся
  design-инвариантом; Android USB evidence добавляется только при затронутом
  Android-specific поведении.

Apple mobile QA rule:

- Simulator подтверждает compilation/basic UI. Camera/photos/HEIC,
  Keychain/biometrics, APNs, Universal Links, sharing, permissions и lifecycle
  проверяются на физическом iPhone; release acceptance — на exact TestFlight build.
- Simulator/physical/TestFlight evidence требуется только для iOS/iPadOS-specific
  behavior или явно назначенного Apple mobile release scope. Shared UI сохраняет
  тот же product contract для iPhone и iPad как design-инвариант, но принимается
  по desktop/mobile web без автоматического device gate. Universal release
  дополнительно проверяет iPad full-screen/windowed portrait и landscape.
- Signed build, TestFlight/App Store upload, App Review submit и storefront
  release — отдельные operations; ни одна не разрешает следующую автоматически.

## Useful scripts

- `npm run lint` — ESLint.
- `npm run typecheck` — полный TypeScript audit (`tsc --noEmit`). Сейчас это отдельная проверка долга, а не cheap-check после каждого логического блока.
- `npm run typecheck:e2e` — non-emitting TypeScript audit всех Playwright specs из `e2e/**/*.ts`.
- `npm run guard:type-debt` — запрещает рост `as any`, `@ts-ignore`, `@ts-expect-error` и `eslint-disable` по production-доменам и файлам относительно `scripts/type-debt-baseline.json`; `guard:type-debt:update` допустим только после явного review причины нового baseline.
- `npm run test:i18n` — unit- и governance-проверки locale registry, переводов, форматтеров и отсутствия новых hardcoded UI-строк.
- `npm run check:fast` — быстрый локальный прогон для законченного логического блока: selective checks + `guard:external-links` + `guard:type-debt` + ESLint только по изменённым js/ts файлам. ESLint запускается с локальным cache и `--max-warnings=0`, чтобы повторные прогоны были быстрее, а новые warning'и в touched-files не проходили незамеченными.
- `npm run check:fast:dry` — показывает, что именно проверит быстрый scope-прогон, без запуска команд.
- `npm run check:preflight` — единый selective preflight-runner перед PR/крупным завершённым куском: один раз определяет changed files и с тем же scope запускает `check:fast`, `guard:file-complexity:changed` и `check:e2e:changed`.
- `npm run check:e2e:changed` — selective Playwright smoke-прогон по changed files для travel/search/map/account/messages.
- `npm run check:e2e:changed:dry` — показывает, какие e2e spec'и будут запущены.
- `npm run check:changed` — локально прогоняет selective schema/validator checks по текущим изменённым файлам в git working tree.
- `npm run check:changed:dry` — показывает, какие selective checks сработают, без запуска самих тестов.
- `npm run hooks:install` — включает репозиторные git hooks (`pre-commit` -> `check:fast`, `pre-push` -> `check:preflight`) через `core.hooksPath=githooks`.
- `githooks/pre-push` берёт scope из строк, которые git передаёт хуку на stdin (`<local ref> <local sha> <remote ref> <remote sha>`): по каждому пушимому ref — файлы коммитов `base...local`, где base — remote sha этого ref, а для нового ref или remote sha, которого нет локально, — `<remote>/main`, затем `origin/main`. Push из одних удалений preflight не запускает. Объединение уходит в `check:preflight -- --changed-files-file`, поэтому `git push origin HEAD:main` из worktree-ветки без upstream проверяет отправляемые коммиты, а не пустой working tree (21.12.2026 такой push `43ecd1bc5` прошёл с `changed-files=0`). Upstream (`--base-ref`) и working tree — только запасной путь, когда диапазон не определить.
- `npm run governance:verify` — runs external-link guards and governance test suite.
- `npm run guard:external-links` — runs both external-link guards.
- Canonical governance command reference: `docs/TESTING.md#governance-commands`.
- `npm run format` — Prettier.
- `npm run clean` — Expo start with clear cache.
- `npm run reset` — Expo reset cache.
- `npm run check-deps` — dependency checks.
- `npm run check:image-architecture` — enforces image/card architecture rules (also runs in `npm run test:ci`).
- `./build-dev.sh` — full dev web build + deploy to the dev stand `192.168.50.36` (`DEPLOY=0` to skip deploy). Not part of the default loop: testing happens on the local stack, so run this only when the owner explicitly asks for the dev stand.
- `./build-prod.sh [dev|preprod|prod]` — production-mode web export into `dist/<env>`, SEO/public-files post-processing, and deploy to prod server by default (`DEPLOY=0` for build-only, `CLEAN=1` to reinstall deps).

Local selective workflow:

```bash
npm run check:fast
npm run check:fast:dry
npm run check:preflight
npm run check:changed
npm run check:changed:dry
node scripts/run-local-selective-checks.js --base-ref origin/main --dry-run --json
```

Recommended cadence:

- во время мелких правок в рамках одного незавершённого куска логики ничего не гонять после каждого сохранения;
- после завершённого логического блока запускать `npm run check:fast`;
- перед PR или после заметного рефакторинга запускать `npm run check:preflight`;
- если нужен только быстрый просмотр e2e scope без запуска браузера, использовать `npm run check:e2e:changed:dry`;
- один раз на машине после `install` запускать `npm run hooks:install`, чтобы fast/preflight проверки срабатывали автоматически на commit/push;
- перед завершением задачи запускать проверки по scope изменений, как требует `docs/RULES.md`.

## Localization

Production UI поддерживает русский, белорусский, украинский, польский и английский
через общий i18n-слой:

- `i18n/config.ts` — locale registry, системная локаль native и детерминированная
  стартовая локаль web SSR/hydration;
- `i18n/LocaleProvider.tsx` — активная локаль, сохранённое предпочтение и `lang`/`dir` документа;
- `i18n/locales/<locale>/` — языковые ресурсы по доменам;
- `i18n/format.ts` — даты, числа, валюты, списки, relative time и сортировка;
- `types/i18next.d.ts` — строгая типизация ключей.

Web-сборка подставляет компактный RU/BE/UK/PL/EN набор для каждого используемого
ключа во время Babel-трансформации (`i18n/babel-inline-plugin.js`) и использует лёгкие
`*.web.ts(x)` runtime-модули. Полные locale-каталоги не возвращаются в общий
web-chunk. Native и Jest работают через полный i18next resource contract.
Статический web HTML остаётся русским baseline для детерминированного SSR и
hydration; сохранённый явный выбор применяется после hydration и синхронизирует
`lang`/`dir`. Новый пользователь начинает с русского. Режим системного языка
включается только явным выбором в настройках. Для сохранённой не-RU локали
head bootstrap скрывает русский SSG до финального locale commit, без смены
геометрии; при сбое доступен небольшой независимый от каталога recovery UI
на выбранном языке (#2327).

Для нового UI используй `useTranslation()` из `@/i18n` внутри компонента. В
не-React helper допустимы `translate()`/`getFixedTranslator()`. Не вычисляй
перевод один раз при импорте модуля: статические справочники делай factory-функцией
или getter-свойствами, чтобы смена языка обновляла результат. Даты, числа и
`localeCompare` не должны содержать `ru-RU` напрямую — используй `i18n/format.ts`.

Чтобы добавить язык:

1. Добавь locale в `LOCALE_REGISTRY` и отдельный полный набор ресурсов в
   `i18n/locales/<locale>/` с теми же namespace/key, что у русского baseline;
   экспорт набора оберни в `defineLocaleResources()` для compile-time проверки.
2. Подключи ресурсы в `i18n/resources.ts`; TypeScript должен выявить пропущенные
   или неверные ключи до runtime.
3. Убедись, что общий `LanguageSwitcher` в header и `LanguageSection` в settings
   используют `useLocale()`; storage contract версионирован и поддерживает
   explicit/system режимы.
4. Проверь web `lang`/`dir`, SEO locale, plural forms, Intl formatting и native
   cold restart. Первый client render должен совпадать с locale статического HTML;
   сохранённый выбор применяется после hydration. Для locale-specific URL/hreflang
   сначала нужен отдельный SEO-контракт — текущие canonical URL остаются без
   языкового префикса.
5. Запусти `npm run test:i18n`, затем проверки по общему scope.

Не переводятся на клиенте: пользовательский и редакционный контент из API,
названия мест от backend/geocoder, сообщения/комментарии и стабильные API-коды.
Для локализуемых backend-справочников нужен стабильный code/id и отдельный display
label; сравнивать бизнес-логику с русской подписью запрещено.

## Route point from photo

Flow for adding a route point from a photo on web must stay exactly this way:

1. Read GPS coordinates from EXIF.
2. Reverse geocode coordinates into address and country.
3. Add a new local route point with:
   - `id: null`
   - resolved `address`
   - resolved `country`
   - local photo preview as `blob:...`
4. Save travel via `PUT /api/travels/upsert/`.
5. Backend may require `coordsMeTravel[].image` even for a new point.
   - In this case frontend may send a serializer-compatible fallback image in `upsert`.
   - But frontend must still preserve the local `blob:` preview in local state after save.
6. After backend assigns a real point `id`, frontend must upload the actual point photo via `POST /api/upload` with:
   - `collection=travelImageAddress`
   - `id=<point id>`
7. After upload succeeds, the point image in UI/state must be replaced with the uploaded server URL.

Regression expectations:
- `upsert` must never send `blob:` URLs to backend;
- successful `upsert` must not erase the pending local point photo;
- if backend echoes a fallback image for the point, UI must still keep the local preview until real point-photo upload finishes;
- after the deferred upload finishes, the point must show the uploaded server image and the UI marker card must still indicate that the point has a photo.

## Environment variables

Minimum required for unit tests and local dev:

- `EXPO_PUBLIC_API_URL` — backend base URL; default on this machine is
  `http://localhost:8000` (local stack).
- `EXPO_PUBLIC_IS_LOCAL_API` — keep `false` for local web; `true` only for a
  device pointed at the mac's LAN IP.

Optional:

- OpenRouteService key for routing (see `README.md`).

## Project structure (high level)

- `app/` — Expo Router routes/pages.
- `components/` — UI/components.
- `hooks/`, `utils/`, `api/`, `services/` — business logic and utilities.
- `__tests__/` — unit/integration tests.
- `e2e/` — Playwright end-to-end tests.
- `constants/` — design system tokens.

## UI implementation rules

See `RULES.md`.

## SEO/Meta implementation

**Для нових сторінок завжди використовуйте централізовані SEO утиліти:**

```tsx
import {
  buildCanonicalUrl,
  buildOgImageUrl,
  DEFAULT_OG_IMAGE_PATH,
} from '@/utils/seo';
import InstantSEO from '@/components/seo/LazyInstantSEO';
import { usePathname } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';

export default function MyPage() {
  const pathname = usePathname();
  const isFocused = useIsFocused();

  return (
    <>
      {isFocused && (
        <InstantSEO
          headKey="my-page"
          title="My Page | Metravel"
          description="Page description"
          canonical={buildCanonicalUrl(pathname || '/my-page')}
          image={buildOgImageUrl(DEFAULT_OG_IMAGE_PATH)}
          ogType="website"
        />
      )}
      {/* Your content */}
    </>
  );
}
```

**Важливо:**
- Завжди `buildCanonicalUrl()` замість ручної конкатенації
- Завжди `buildOgImageUrl()` для consistency
- Wrap у `isFocused` для уникнення конфліктів
- Унікальний `headKey` для кожної сторінки
- `robots="noindex,nofollow"` для auth/приватних сторінок
- Production `sitemap.xml` генерируется backend-ом. Не добавляй генерацию sitemap во frontend build/deploy pipeline; фронт отвечает за page-level meta, canonical, OG/Twitter и JSON-LD.
## Operator token sessions

Authenticated operator scripts import `createToolSession` from
`scripts/lib/metravel-tool-session.js`. Declare the exact identity: quest/staff
maintenance uses QA104, article creation uses owner1, editorial comments use
editor120 (or the existing explicitly selected user ID). Every authenticated
request verifies strict numeric `GET /api/user/me/` identity before a write.
Author/editor channels never substitute the QA account or log in automatically.

Each identity has its own dedicated home cache, so owner1 and QA104 never share
the legacy `~/.metravel_token` alias: owner1 reads `~/.metravel_token.owner`,
QA104 (and `staff-readonly`) reads `~/.metravel_token.qa104`. The dedicated cache
is read after the `METRAVEL_TOKEN` env override and before every alias file; one
identity never sees the other's dedicated cache, and `profile: 'owner'` with any
user other than 1 gets no dedicated cache. Put a working owner1 token into
`~/.metravel_token.owner` (mode 0600) instead of overwriting `~/.metravel_token`.

QA104 alone can renew an absent/401 credential from primary `.env.e2e` credentials.
`node scripts/get-quest-token.js` outputs status only; never capture its stdout as
a token. Existing home, editor, JSON, MCP and browser caches remain readonly
candidates. A renewed verified QA104 token is atomically published at mode0600
to its dedicated cache; conflicting identities fail before login or mutation.
No logout, token printing, Authorization argv, disabled TLS or auth redirects.
The single401 replay preserves the exact original method, URL and payload bytes.

Body maintenance defaults to owner1; an explicit `METRAVEL_ACTOR_ID=104` selects
QA104 without changing article author. Supply an already valid author/editor
credential through the corresponding existing env/home source. The legacy
`--token` flag is compatibility only (already visible in caller argv); do not
generate it. Python publishers obtain verified owner1 credentials via bounded
private pipes and upload with TLS validation and disabled redirects.

Ordinary `apply-quest-patches --dry-run` is offline. Readonly auth recovery uses
`--dry-run --auth-check --token-file <expired-fixture> --cache-dir <private-temp-dir>`
and a patch file. Both paths must be contained in the same isolated private OS
temporary directory. Never poison a working cache; the fixture's unknown expired
alias stays unchanged while the dedicated verified QA104 cache is repaired.

`npm run guard:metravel-token` is part of lint/precommit and covers JS readers,
Python publishers, issuer stdout capture and generated credential argv. Historical
logs remain evidence; active operational examples must use this shared boundary.
