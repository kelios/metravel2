---
name: ios-release
description: "Регламент релиза iPhone: bump → гейт → signed EAS-сборка → TestFlight → App Review → release; каждый мутирующий шаг — отдельное разрешение владельца. Триггеры: «релиз iPhone», «залей в TestFlight»."
---

# ios-release

Регламент выпуска версии iPhone-приложения MeTravel (`by.metravel.app`). Первый
релиз 1.0.5 (14) вышел в App Store 19.10.2026 (Apple ID 6801264369, #1940);
статус и ссылка — `docs/IOS_STORE_LISTING.md`, история подготовки —
`docs/IOS_OWNER_GUIDE.md` и архив OpenSpec
`openspec/changes/archive/2026-10-19-launch-ios-app-store/`; действующие требования —
`openspec/specs/ios-app-runtime/` и `openspec/specs/ios-app-store-release/`.

## База пайплайна

- **iOS собирается через EAS Build** (`eas.json`, профили `development` /
  `preview` / `production`), в отличие от Android, который уехал на локальный
  Gradle. Не переноси android-регламент сюда.
- Версия — `app.json` → `expo.version`; номер сборки — `expo.ios.buildNumber`.
  `autoIncrement: false`, поэтому bump ручной, а дубль номера App Store Connect
  отклонит.
- Universal iPhone/iPad v1: `supportsTablet: true`; iPad screenshots и
  full-screen/adaptive-window acceptance входят в release scope.
- Штатные команды: `npm run ios:environment:check`, `npm run ios:prebuild`,
  `npm run ios:release:guard`, `npm run ios:artifact:audit`,
  `npm run ios:build:dev|preview|prod`, `npm run ios:submit <BUILD_ID>`.

## Гейт №0 — что требует явной команды владельца

Четыре независимых разрешения, ни одно не выводится из предыдущего:

1. **Signed build** — `preview`/`production` профили fail-closed без
   `IOS_SIGNED_BUILD_AUTHORIZATION=1`.
2. **Upload в App Store Connect/TestFlight** — fail-closed без
   `IOS_UPLOAD_AUTHORIZATION=1` и конкретного build id.
3. **Submit в App Review** — отдельное финальное решение владельца по точному
   принятому билду.
4. **Storefront release** — отдельное решение после одобрения Apple.

Разрешение — явная команда владельца на конкретный этап (в чате или
переменной). Решение владельца 24.09.2026: получив такую команду в чате
(«собирай», «загружай», «отправляй на ревью»), агент сам выставляет переменную
этого этапа и цитирует команду дословно в отчёте и карточке. Без команды
переменную не выставлять: её отсутствие — это отсутствие разрешения, а не
техническая помеха. Команда на один этап не разрешает следующий.
`--auto-submit` запрещён гейтом (`IOS_AUTO_SUBMIT_FORBIDDEN`).
Read-only проверки (`ios:environment:check`, `ios:release:guard`, инспекция
исходников) разрешения не требуют — они ничего не мутируют.

## Роли (делегирование)

- **`android-native-audit`** (skill) — превентивный аудит native-совместимости
  общего кода: он покрывает оба native-бандла, не только Android.
- **`ios-analyst`** — метаданные стора, privacy-ответы, age rating, reviewer
  notes, демо-аккаунт, соответствие App Review Guidelines.
- **`ios-designer`** — иконка/splash под release guard и локализованные
  скриншоты App Store.
- **`ios-expert`** — фиксы кода и конфигурации, если гейт красный.
- **`ios-reviewer`** — независимое ревью диффа перед кандидатом.
- **`ios-tester`** — QA кандидата: simulator → физический iPhone → exact
  processed TestFlight build.
- **`ios-deployer`** — единственный исполнитель build/upload/submit/release.

## Шаги

1. **Готовность.** `main`, чистое дерево, известный source revision.
   `npm run ios:environment:check` — Xcode/SDK, пригодный симулятор, Pods.
   - **Чистое дерево — не формальность:** и `ios-build.sh`, и `ios-submit.sh`
     отказываются работать при любом незакоммиченном файле, включая чужие. Чужое
     не выбрасывать: закоммитить как есть отдельным коммитом или согласовать с
     владельцем.
   - **Сначала `eas build:list --platform ios`, потом сборка.** Проверить, нет
     ли уже готовой сборки на нужном коммите, и показать владельцу таблицу
     «что есть / чего в ней нет» ДО запуска: 03.09.2026 сборка 7 стартовала,
     когда сборка 6 уже лежала готовой, и владелец справедливо спросил, зачем
     тратится ещё одна. Ответ «в 6 нет сегодняшних краш-фиксов» был верным, но
     прозвучать он обязан был заранее, а не после.
   - **Квота плана — 15 iOS-сборок и 15 Android за расчётный период.** Дашборд
     показывает их одним агрегатом `Total builds N / 30`, и по нему легко решить,
     что у iOS есть все 30, — это неверно. Считать надо по iOS-половине.
     - **Упавшая сборка квоту НЕ тратит**: она уходит в отдельный счётчик
       `Waived builds` (лимит 10 за период).
     - **Android свои 15 не использует вообще** — он собирается локальным Gradle
       (`Android builds 0`). Перелить их в iOS нельзя: лимиты платформенные.
     - Числа отдаёт только дашборд: у `eas-cli` команды про план и остаток нет
       (`account:view` и `--help` не показывают ни квоты, ни подписки). Смотреть
       expo.dev → Billing → Current usage и спрашивать владельца, а не
       выдумывать остаток.
2. **Версия.** Решить marketing version и поднять `expo.ios.buildNumber` (строго
   больше последнего использованного в App Store Connect).
3. **Гейт.** `npm run ios:release:check` — до зелёного. Он включает `ios:release:guard`. Красное чинит
   `ios-expert`, а не ослабление гейта.
   Принимается только фактический `[native-release-check] ios: PASS` с
   результатами дочерних проверок. Занятый lock / `quality-gate-lock: SKIPPED`
   = BLOCKED/Not tested (exit 73), не PASS; по одному коду завершения
   не переходить к сборке или submit. Проверки финального IPA и устройства
   остаются отдельными обязательными гейтами.
4. **Контент релиза.** `ios-analyst` подтверждает метаданные и privacy-ответы,
   `ios-designer` — иконку, splash и скриншоты. Открытые блокеры комплаенса
   закрываются до сборки кандидата, а не после.
   - **Чек-лист App Review по подпунктам — до `ios:build:prod`.** Единственный
     список — `.codex/skills/metravel-app-review-evidence/scenes.json` →
     `guidelines`: 1.2(a) условия с нулевой терпимостью до регистрации и любого
     входа, (b) фильтр контента, (c) жалоба на каждый тип UGC, (d) блокировка с
     мгновенным скрытием и уведомлением разработчика, (e) реакция на жалобу
     ≤24 ч; 4.8 Sign in with Apple; 5.1.1(v) удаление аккаунта в приложении;
     5.1.2(i) нет cookie-UI и трекинга без ATT. По каждому подпункту `ios-analyst`
     называет реализацию в коде на source revision кандидата (`path:line`, бэк-SHA)
     и сцену или attestation, которой он будет доказан. Подпункт без реализации —
     блокер сборки. Отказ 25.09.2026 (`docs/IOS_APP_REVIEW_REJECTION_20260925.md`)
     случился ровно здесь: 1.2 закрыли «по кнопкам», не сверив пять подпунктов.
   - Guideline 4.8 (Sign in with Apple при живых Google/Facebook login) **по коду
     закрыт**: entitlement `com.apple.developer.applesignin` лежит в трекаемом
     `ios/metravel/metravel.entitlements`, есть
     `components/auth/AppleSignInButton.native.tsx`, `api/appleAuth.ts`,
     `expo-apple-authentication` и `usesAppleSignIn: true`; `ios:release:guard`
     это стережёт.
   - Статус комплаенса проверять **по коду и entitlements**, а не по чек-боксам
     в OpenSpec: у проекта bare-проект `ios/`, и config-плагины туда не доезжают,
     поэтому `app.json` тоже не источник истины.
5. **Сборка кандидата** — только по команде владельца: `ios-deployer`,
   `npm run ios:build:prod`. Зафиксировать source revision, version/build,
   signing, entitlements без секретов.
6. **QA кандидата** — `ios-tester`. Симулятор не заменяет физический iPhone;
   релиз принимается только на exact processed TestFlight build.
   - **Доказательство подпунктов App Review.** Сцены снимает
     `app-review-director`, пакет собирает `app-review-packager`;
     `node .codex/skills/metravel-app-review-evidence/scripts/scene-manifest-check.mjs <manifest>`
     обязан закончиться `PASS` — в том числе блок `guidelines` без `MISSING`.
   - **Первая отправка и повтор после отказа по 1.2/5.1.x** — полный пакет на
     exact build: видео и attestations другой сборки не переносятся.
   - **Обновление одобренной версии** (решение владельца 13.10.2026, подтверждено
     30.11.2026) — выборочная досъёмка: видео последней одобренной сборки остаётся
     доказательством неизменённых сценариев; на exact build переснимаются только
     новые и изменённые с тех пор сценарии (новые типы UGC/жалоб, новые экраны
     согласия/приватности, изменённые вход/регистрация/удаление/блокировка).
     Apple для обновления видео не требует (вложение в App Review Information
     необязательно); обязательны валидный демо-аккаунт и Notes с перечнем новых
     функций (2.3.1(a)). Список «что изменилось» — по `git log` между source
     одобренной и кандидатной сборки и `scenes.json`.
   - **Вход/регистрация на проде** — пароль вводит только владелец (агенту
     ввод пароля в прод-приложение запрещён); после одного входа владельца
     аккаунтные сцены снимает агент через XCUITest без пароля.
7. **Upload** — отдельная команда владельца: `npm run ios:submit <BUILD_ID>`.
   Один раз, дождаться processing, дубли не слать.
   - **`ios:artifact:audit` обязателен перед каждым upload** (`docs/WORKFLOW_OPERATIONS.md`
     → «Signed distribution»): compiled Info.plist, minimum OS, purpose strings, privacy
     resources, production bundle, provisioning, подпись и signed entitlements.
     `ios:release:guard` его не заменяет — тот проверяет источник, а не IPA. Upload wrapper
     поднимает гейт сам и останавливается до транспорта в App Store Connect.
   - **Пока артефакт не загружен — репозиторий не трогать.**
     `ios-eas-artifact-download.js:21` требует `metadata.gitCommitHash ===`
     текущий HEAD, поэтому ЛЮБОЙ коммит после старта сборки ломает загрузку:
     03.09.2026 правки документации, сделанные во время сборки, увели HEAD с
     коммита сборки, и upload отказал. Сторож прав — ослаблять его нельзя.
     Порядок: сборка → загрузка → и только потом коммиты. Если HEAD всё же уехал,
     чинить надо состоянием репозитория, а не гейтом: коммит сборки уже на
     origin, поэтому upload выполняется из изолированного worktree на этом коммите
     (`git worktree add --detach <scratch>/ios-upload <commit>`, затем
     `npm run worktree:bootstrap`; `node_modules` и `.secrets/` bootstrap не
     переносит — подключить их до запуска). `git reset --hard` в общем checkout
     не выполнять: он сносит правки соседних сессий. Пересборка ради этого —
     пустая трата квоты владельца.
8. **Submit в App Review** — отдельное решение владельца по принятому билду:
   метаданные, privacy, скриншоты, reviewer notes и демо-аккаунт проверены,
   манифест сцен — `PASS` по всем подпунктам гайдлайнов (полный или выборочный, шаг 6).
9. **Storefront release** — отдельное решение после одобрения Apple.

## Практика обновления (1.0.6, 29.11.2026, #3532)

- **После обновления Xcode** `ios:environment:check` падает до любых сборок:
  `xcodebuild -runFirstLaunch` (без sudo) и `xcodebuild -downloadPlatform iOS`
  (рантайм под новый SDK, ~8 ГБ). «Unable to connect to simulator» лечится
  `killall -9 com.apple.CoreSimulator.CoreSimulatorService` и повтором.
- **Чистое дерево при чужой грязи.** `ios-build.sh`/`ios-submit.sh` требуют ветку
  `main`, detached worktree не годится. Работающий путь — отдельный клон
  `git clone` рядом с основным, `yarn install --frozen-lockfile`, `.env` = копия
  `.env.prod` (ignored) для локальной Release-сборки. После новых патчей в main:
  удалить пропатченные пакеты из `node_modules` и `yarn install --check-files`.
- **`deploy-prod.sh` из клона не запускать** (#3539): worktree выката и кэш Metro
  берутся от родительской папки, а лок — от репозитория, проба из клона сносит
  чужую сборку. Пробу `DEPLOY=0` ставить из основного checkout:
  `git fetch <клон> main`, затем `DEPLOY=0 DEPLOY_QUIET=1 scripts/deploy-prod.sh <sha>`.
- **Bump версии** — `app.json` (`expo.version`, `expo.ios.buildNumber`),
  `MARKETING_VERSION`/`CURRENT_PROJECT_VERSION` в `project.pbxproj` (по 2) и
  `EXPECTED.version/buildNumber` в `scripts/ios-release-guard-lib.js`; Xcode-
  проверки выводятся из `EXPECTED`. Проверка — `ios:native:parity`.
- **Bump сдвигает точные brotli-пины сайта**, пока не закрыт #3541: expo-constants
  кладёт `app.json` в web-entry, один байт версии даёт ±сотни байт brotli entry и
  главной. Нужна DEPLOY=0 проба и решение владельца о перепине (прецеденты
  24.11 и 29.11 в `config/bundle-budget.json`); новые модули в web-графе тоже
  перестраивают слияние чанков — их держать вне web.
- **`ios/Podfile.lock`** после локального `pod install` может разойтись по одной
  контрольной сумме (`ExpoModulesCore`, prebuilt/source). Не коммитить: EAS ставит
  pods сам; вернуть файл до `ios:build:prod`.
- **Команды без интерактива**: `IOS_SIGNED_BUILD_AUTHORIZATION=1 CI=1 npm run
  ios:build:prod -- --non-interactive`; `IOS_UPLOAD_AUTHORIZATION=1
  IOS_ASC_APP_ID=6801264369 CI=1 npm run ios:submit <BUILD_ID>`.
- **ASC на 29.11.2026**: новые вопросы age rating (Shared Location, Dating)
  обязательны при отправке обновления; для континентального Китая с 31.01.2027
  нужны оценка безопасности и декларация AIGC; решение владельца 29.11.2026 —
  Китай снят из доступности (возврат — только с этими документами).

Дефект релиза = новый более высокий build number и повтор гейта целиком.
Секреты Apple/EAS, 2FA, Team ID, UDID, `.p8`/`.p12` и reviewer credentials не
печатать. Про состояние App Store Connect отчитываться только по тому, что оно
реально показывает.
