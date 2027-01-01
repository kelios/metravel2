# Фича: auth (вход и регистрация)

**Последняя актуализация:** 2026-09-24

## TL;DR

Вход в MeTravel: email + пароль и три соц-провайдера. Провайдер, выпущенный
только на одной поверхности, создаёт аккаунты, которые на остальных поверхностях
войти не могут — именно это случилось с Apple (#1506) и потому эта матрица
здесь, а не в чьей-то голове.

## Точки входа

| Путь | Назначение |
|------|-----------|
| `/login` | вход (`components/auth/LoginForm.tsx`) |
| `/registration` | регистрация (`components/auth/RegistrationForm.tsx`) |
| `/set-password` | установка пароля по токену из письма (`SetPasswordForm.tsx`) |

## Регистрация из квеста (#4224)

После отправки формы по email гость остаётся на экране «Проверьте почту».
Новый и занятый адреса получают один ответ `201 registration_requested` (#4232).
Приложение очищает поля, сохраняет адрес в памяти экрана только для отправки
письма и оставляет переход «Войти» с исходным путём квеста. «Изменить адрес»
возвращает пустую форму. На узком экране действия идут друг под другом.

«Отправить письмо ещё раз» запрашивает ссылку для установки пароля через
`reset-password-link`. Установка пароля активирует неподтверждённый аккаунт.
Повторный POST регистрации может отменить исходную ссылку, поэтому автоматических
повторов нет. Отправка кнопкой и Enter используют общую блокировку на время
запроса и ещё две секунды. Повторный запрос письма доступен через 30 секунд.

Для email событие `registration_error` сохраняет `error_type` и добавляет
`reason` из списка `validation`, `throttled`, `network`, `server`, `email_exists`.
Последний код допустим только при явном машинном отказе. Неизвестный отказ
получает `server`. Событие не содержит полей формы и текста ответа.

## Экран входа по намерению гостя (#2898)

Норматив — `docs/features/ux-audit-2026-11-mocks.md` §1.

- **Куда ведёт гость.** `buildLoginHref` (`utils/authNavigation.ts`) для
  намерений-действий (`REGISTER_FIRST_INTENTS`: `calendar`, `favorite`,
  `offline`, `share-trip`, `create-travel`, `add-place`, `create-book`,
  `build-pdf`, `plan-trip`, `save-point`, `subscribe`, `author`) открывает
  регистрацию, если на устройстве ещё не входили (`hasSignedInBefore`, ключ
  `metravel:has-signed-in`, ставится в `stores/authStore.ts` при любой
  личности; только web — в приложении признака нет, и намерение-действие там
  всегда открывает регистрацию). Страничные намерения (`profile`, `favorites`,
  `menu`…) и вернувшиеся web-устройства ведут на вход. Ссылка «Уже есть аккаунт? Войти» —
  `buildExplicitLoginHref`, она обратно на регистрацию не перекидывает.
- **Заголовок.** `resolveAuthIntentCopy` (`utils/authIntentCopy.ts`): заголовок и
  выгода по группе намерения (на web — после гидратации: статический HTML собран
  без query, иначе h1 расходится с SSR); название элемента приходит query-параметром
  `subject` (только текст, `sanitizeAuthSubject`: без кавычек и переводов строк,
  ≤ 80 символов) и подставляется для плана, избранного и офлайна. Без намерения —
  прежние «С возвращением» / «Создайте аккаунт MeTravel».
- **Согласие.** Web: `useAuthTermsAcceptance({ consentByAction: true })` —
  галки нет, под кнопками строка «Входя или создавая аккаунт любым способом, вы
  принимаете …» со ссылками на Пользовательское соглашение и Правила сообщества;
  вход становится доступен после проверки сессии (`authReady`). Восстановление пароля
  доступно и во время проверки. Каждый способ входа передаёт `termsVersion`.
  Native (iOS/Android): явная галка #2132 без изменений — её требовал App Review
  (1.2 UGC), смена механизма в приложении — отдельное решение владельца.
- **Порядок кнопок.** `usePreferAppleSignIn`: Apple первой на iOS и в Safari
  (решается после гидратации), Google первой на Android и в остальных браузерах.
- **Намерение после входа.** Избранное — `utils/guestFavoriteIntent.ts`
  (как раньше). «Добавить в план» — `utils/guestPlanIntent.ts`: кнопка
  `TravelStatusButton` сохраняет маршрут, `useGuestPlanIntentCompletion` (из
  `FavoritesProvider`) после входа ставит статус «Хочу поехать» (`wishlist`; «Планирую» сервер без даты не принимает — 400) и показывает
  тост; уже имеющийся статус не трогается (перед проверкой догружаются серверные
  статусы — сразу после входа кэш пуст). Нажатие до восстановления сессии
  (`authReady=false`) намерение не сохраняет. Офлайн-сохранение гостю доступно без
  входа, отдельного намерения нет.
- **Гостевые `/profile` и `/favorites`.** `components/auth/GuestAccountPrompt.tsx`:
  заголовок, три выгоды (`AuthBenefits`), «Создать аккаунт» (первичная) и «Войти».
- **Белый кадр.** Замер 02.11.2026 (Slow 4G, Pixel 7): прямой заход на `/login`
  рисует форму из статического HTML к 700 мс; переход со статьи держит статью до
  загрузки чанка маршрута и через ~700 мс показывает форму — пустого экрана нет.
  «2 с белого экрана» из аудита — артефакт скрытой браузерной панели
  (PROBLEM_MEMORY `QA-HIDDEN-PANE-NO-PAINT-001`), skeleton не добавлялся.

## Матрица «провайдер × поверхность»

Единственный источник правды по паритету. `гейт` означает, что поверхность
готова, но провайдер выпускается только при заданной конфигурации; в скобках —
где эта конфигурация задана сейчас. Web читает `.env.prod`, Android-релиз —
тоже `.env.prod` (`scripts/android-gradle-build.js`), iPhone — переменные EAS.

| Провайдер | desktop web | mobile web | Android | iPhone (iOS) | Реализация |
|---|---|---|---|---|---|
| Email + пароль | да | да | да | да | `api/auth.ts` |
| Google | да | да | да | да | `GoogleSignInButton.web.tsx` (GSI) / `.native.tsx` |
| Facebook | да (гейт `EXPO_PUBLIC_FACEBOOK_LOGIN_ENABLED=true` в `.env.prod`) | да | да (тот же гейт, #981) | гейт `true` в EAS с 23.09.2026, но в выпущенных сборках ≤ 1.0.5 (9) кнопка скрыта — появится со следующей сборки; режим Limited Login (#1918) | `FacebookAuthFlow.shared.tsx` |
| Apple | да (гейт `EXPO_PUBLIC_APPLE_WEB_CLIENT_ID` + `..._REDIRECT_URI` задан в `.env.prod`) | да | **нет** | да | `AppleSignInButton.web.tsx` / `.native.tsx` |

Apple в Android-приложении отсутствует осознанно: `expo-apple-authentication`
на не-iOS отдаёт `isAvailableAsync() === false`. Аккаунт, созданный через Apple,
попадает в Android-приложение только через email + пароль — см. «Известные
ограничения».

### Facebook на iPhone: Limited Login без ATT (#1918)

На iOS Meta даёт классический Facebook Login (access token Graph API) только
после согласия App Tracking Transparency. ATT приложение не запрашивает и в
форме App Privacy остаётся `tracking=false`, поэтому iPhone ходит вторым
маршрутом — **Limited Login**: `LoginManager.logInWithPermissions(permissions,
'limited', nonce)` и `AuthenticationToken.getAuthenticationTokenIOS()`
(`components/auth/FacebookSignInButton.native.tsx`). Результат входа — OIDC-JWT
и nonce, а не access token.

Отсюда `FacebookCredential` — размеченное объединение (`api/auth.ts` →
`FacebookCredentialPayload`): `kind: 'access_token'` для web и Android,
`kind: 'authentication_token'` для iPhone. `facebookAuthApi` шлёт на
`POST /user/facebook-login/` либо `{access_token}`, либо
`{authentication_token, nonce}`; ответы, коды ошибок и сценарий дополнения
email общие для всех платформ (приём OIDC-токена на сервере — #1912).

Источник случайности nonce — нативный `expo-crypto` (`getRandomValues`), а не
`globalThis.crypto`: Hermes на устройстве Web Crypto не реализует, и опора
только на него давала пустой nonce и мёртвую кнопку при зелёных unit-тестах
(`NATIVE-WEB-CRYPTO-ABSENT-001`). Нулевой буфер считается отказом источника —
попытка входа не начинается.

Nonce генерируется криптографически на каждую попытку и проверяется дважды:
клиент отбрасывает токен, чей claim `nonce` не совпал с nonce этой попытки
(чужой или устаревший токен), сервер сверяет то же значение с claim JWT. Набор
разрешений в limited-режиме приходит не всегда: пустой набор — «неизвестно», и
решение о дополнении email принимает сервер (`facebook_email_completion_required`).

Meta SDK снова линкуется в iOS-сборку, но только в конфигурации без трекинга:
`FacebookAutoInitEnabled=false`, `FacebookAutoLogAppEventsEnabled=false`,
`FacebookAdvertiserIDCollectionEnabled=false`, `FacebookSKAdNetworkReportEnabled=false`
в `ios/metravel/Info.plist`; App Events, Advertiser ID, SKAdNetwork-отчёт и
ATT-запрос не используются.

SDK стартует только нажатием «Войти через Facebook» (#3543): ни холодный
запуск, ни открытие экрана входа Meta-код не исполняют и в Graph API не ходят.
FBSDK 18 ключ `FacebookAutoInitEnabled` уже не читает, а Expo-адаптер пакета
(`ExpoAdapterFBSDKNext/FacebookAppDelegate.swift`) форвардил `didFinishLaunching`
в `ApplicationDelegate` Meta на каждом запуске — QA 1.0.6 (15) видел в консоли
подготовку запроса `/<AppID>/ios_skadnetwork_conversion_config` у гостя до
согласия. Постоянный патч `patches/react-native-fbsdk-next+<версия>.patch`
убирает этот вызов и пропускает в SDK только URL схемы `fb<AppID>`; кнопка
загружает пакет и зовёт `Settings.initializeSDK()` в обработчике нажатия.
Android держит тот же контракт: `com.facebook.sdk.AutoInitEnabled=false`
(`app.config.js`), SDK поднимает `initializeSDK` (`FacebookSdk.fullyInitialize`)
из той же кнопки.

Состояние машинно проверяется: `ios:release:guard` (`IOS_META_SDK_CONFIG` — SDK
залинкован, ключи и схемы Meta на месте, четыре флага `false`, iOS-ветка
вызывает `'limited'` и не просит `'enabled'`, заглушки `.ios.tsx` нет;
`IOS_META_SDK_EARLY_INIT` — патч адаптера на месте, совпадает с версией пакета
и применён в `node_modules`, кнопка не импортирует SDK статически и не стартует
его из эффекта) и `ios:artifact:audit`
(`IOS_ARTIFACT_SDK_TRACKING` — tracking-манифест допустим только у бандлов
`FBSDK*`/`FBAEMKit*` и только при выключенных флагах; трекинг любого другого SDK
и app-owned манифеста — ошибка). До #1918 действовал обратный контракт: #1895
убирал SDK из сборки целиком.

Кнопка на iPhone остаётся за флагом сборки `EXPO_PUBLIC_FACEBOOK_LOGIN_ENABLED`
(плюс `EXPO_PUBLIC_META_APP_ID`); облачная сборка берёт их из EAS environment
variables, локальный `.env` туда не попадает. Флаг зашивается в JS-бандл при
сборке: смена переменной в EAS установленные сборки не меняет.

### Facebook: состояние выпуска (проверено 24.09.2026)

| Слой | Состояние | Как проверено |
|---|---|---|
| Meta-приложение `meTravel.by` (2443100196153960) | «Опубликовано» (Live) с 23.09.2026 (#1917): вход открыт любому аккаунту Facebook | кабинет Meta → «Настройки → Основное» |
| Платформы Meta | Web `https://metravel.by/` (домен `metravel.by`); iOS bundle `by.metravel.app`; Android `by.metravel.app` / `by.metravel.app.MainActivity` | тот же экран |
| Хэши ключей Android в Meta | три хэша = debug, upload и ключ Google Play App Signing | сверены с `android/app/debug.keystore`, `.secrets/metravel-android-upload-certificate.pem` и `METRAVEL_GOOGLE_ANDROID_PLAY_SHA1` (SHA-1 → base64) |
| Web (прод) | desktop 1440 и mobile 390, `/login` и `/registration`: кнопка активна, клик открывает окно входа facebook.com с `client_id` приложения и `scope=public_profile,email`, без ошибок Meta и ошибок консоли | Playwright против `https://metravel.by` |
| Backend (прод) | `POST /api/user/facebook-login/`: поддельный `access_token` и поддельный `authentication_token` + `nonce` → `401 facebook_token_invalid`, пустое тело → `400 access_token_required` | curl |
| Android-релиз | SDK попадает в AAB: `verifyFacebookAndroidResources` (`scripts/android-gradle-build.js:167`) роняет сборку при включённом флаге без app id или client token; полный вход проверен на Pixel релизной сборкой (#981) | исходник сборки, карточка #981 |
| iPhone | конфигурация Meta SDK в `ios/metravel/Info.plist` проходит `npm run ios:release:guard`; последняя EAS-сборка 1.0.5 (9) от 08.09.2026 собрана с флагом `false` — кнопки в ней нет | `eas build:list`, `eas env:get` |

Не доказано автоматически: последний шаг «аккаунт Facebook → сессия MeTravel»
на проде. Агент не вводит пароли, а залогиненный браузер или приложение
владельца для этого пришлось бы разлогинить — выход удаляет токен аккаунта на
всех устройствах. Проверка владельцем: окно инкогнито → `/login` → «Войти через
Facebook». В выпущенной 19.10.2026 iPhone-версии 1.0.5 (14) кнопка Facebook
есть (Limited Login); на TestFlight-сборке 14 проверено только, что она, как
Apple и Google, неактивна до согласия с условиями (#1940). Сам вход
Apple/Google/Facebook на устройстве не проверялся и остаётся в списке «не
проверено на железе». Описание карточки App Store во всех четырёх локалях
по-прежнему обещает «Apple или Google» — Facebook убран 12.09.2026, пока кнопка
была скрыта (`docs/IOS_STORE_LISTING.md`). Описание выпущенной версии в App
Store Connect не редактируется, поэтому «Apple, Google или Facebook»
возвращается в метаданных следующей версии и только после проверки входа
через Facebook на устройстве.

## Email: причина отказа входа и сброс пароля (#2042)

Бэкенд #1993 не раскрывает, есть ли аккаунт с почтой; клиент не восстанавливает
это различие сам:

- отказ входа выбирает `code` тела `401`: `account_not_activated` (бэкенд отдаёт
  его только после проверки пароля) — подсказка активации, `invalid_credentials`
  и любой другой код — общий «Неверный email или пароль». Текст ответа решает
  только при отсутствии `code` — fallback для старого бэкенда;
- «Забыли пароль?» на любой `2xx` показывает одну нейтральную строку «Если
  аккаунт с такой почтой существует, мы отправили…» — одинаковую для известного
  и неизвестного адреса; `400` — «Введите корректный email», `429` — «Слишком
  много попыток»;
- смена пароля по ссылке из письма (`/set-password`, #2177): `400` с одним
  строковым `detail` (токен не найден — неизвестен или уже использован) или с
  ошибкой поля `password_reset_token` — `code: 'link_invalid'`, текст «Ссылка
  недействительна или устарела. Запросите новую…» и кнопка «Перейти ко входу»
  (та же кнопка — у ссылки без токена); ошибка поля `password`, `401`/`403`/
  `404`, `429`, `5xx` — общий «Не удалось изменить пароль». Классифицирует
  `passwordResetRejectionCode` (`utils/authFailure.ts`) по статусу и форме тела;
- строка сервера не показывается нигде (#1946), успех или ошибку формы решает
  статус ответа, а не текст сообщения.

Требования — OpenSpec change `consume-auth-rejection-codes`, capability
`email-auth-feedback`; unit — `__tests__/api/travels.auth.test.ts`,
`__tests__/utils/authFailure.test.ts`, `__tests__/components/login.test.tsx`,
`__tests__/components/auth/SetPasswordForm.outcome.test.tsx`.

## Веб-вход через Apple (#1506)

Аккаунт, созданный в iPhone-приложении через Sign in with Apple, пароля не имеет.
До #1506 на вебе кнопки Apple не было, и такой пользователь не мог войти на
сайт вообще — а при «Скрыть мою почту» не работал и сброс пароля.

Оболочка кнопки общая с Facebook — `components/auth/SocialAuthButton.web.tsx`:
геометрия, состояния и accessibility живут одним экземпляром, снаружи приходят
только бренд-цвета и логотип. Google под неё не заводится: его кнопку рисует
сам GSI.

Механизм: `components/auth/AppleSignInButton.web.tsx` подключает Apple JS SDK
тегом `<script>` при монтировании формы и открывает popup
(`AppleID.auth.signIn()`). Popup отдаёт `id_token` прямо в JS, поэтому дальше
переиспользуется уже существующий контракт `POST /user/apple-login/` (#1412) и
общий разбор сессии `parseSocialSession`.

Почему popup, а не редирект `response_mode=form_post`: редирект отдаёт токен на
сервер, а не в браузер, и потребовал бы отдельного callback-эндпоинта, обмена
одноразовым кодом и своей ветки в auth — нового контракта там, где хватает
существующего.

Отличия от нативной поверхности, осознанные:

- кнопка своя (`Pressable` + инлайн-логотип), а не системная: HIG разрешает
  custom-кнопку на вебе, и только так надпись проходит через `@/i18n` и
  получает BE и UK, которых нет в списке локалей Apple JS SDK;
- локаль самого SDK зафиксирована как `en_US`: файл лежит по пути с локалью и на
  неподдерживаемой отдаёт 404, а его собственные строки видны только в его
  кнопке, которую мы не рисуем. Страницу входа Apple локализует сама;
- в запрос добавляется `client_id`: у веба свой audience (Services ID), у
  приложения — bundle ID, и ключ проверки на сервере у них разный.

### Конфигурация

| Переменная | Значение |
|---|---|
| `EXPO_PUBLIC_APPLE_WEB_CLIENT_ID` | Services ID из Apple Developer (не bundle ID приложения) |
| `EXPO_PUBLIC_APPLE_WEB_REDIRECT_URI` | Return URL, зарегистрированный у того же Services ID; обязателен и в popup-режиме |

Пока обе переменные не заданы, кнопка не рендерится и веб-формы остаются
прежними. Это конфигурационный гейт того же вида, что
`EXPO_PUBLIC_FACEBOOK_LOGIN_ENABLED`, а не заглушка.

CSP выполнена в `#1508`: production-политика разрешает
`https://appleid.cdn-apple.com` в `script-src` и `https://appleid.apple.com` в
`connect-src` и `frame-src`, поэтому этот слой больше не блокирует Apple JS SDK.
Конфигурация nginx backend-owned: правится только в
`deploy/prod/nginx/nginx.conf` backend-репозитория, задача `#1508`. Файл
`nginx/nginx.conf` в этом репозитории — read-only копия, его правка на прод не
влияет (`docs/RULES.md` → «Nginx config ownership»). Проверка факта:

```bash
curl -sI https://metravel.by/ | tr ';' '\n' | grep -iE 'script-src|connect-src|frame-src'
```

### Что должен сделать владелец в Apple Developer

Агент этих шагов не выполняет — они требуют доступа к аккаунту Apple.

1. `Certificates, Identifiers & Profiles` → `Identifiers` → создать
   **Services ID** (например `by.metravel.web`) и включить ему Sign in with Apple,
   привязав к тому же Primary App ID, что и приложение (`by.metravel.app`), —
   иначе Apple выдаст пользователю другой `sub`, и вход создаст второй аккаунт.
2. В настройках Services ID → `Domains and Subdomains`: `metravel.by`;
   `Return URLs`: точный `https`-URL из `EXPO_PUBLIC_APPLE_WEB_REDIRECT_URI`.
3. Скачать `apple-developer-domain-association.txt` и выложить его по
   `https://metravel.by/.well-known/apple-developer-domain-association.txt`,
   затем нажать `Verify`.
4. `Sign in with Apple for Email Communication` → `Email Sources`: зарегистрировать
   домен и адрес отправителя писем MeTravel с SPF/DKIM. Без этого Apple не
   пересылает письма на `@privaterelay.appleid.com`, и сброс пароля для
   пользователей со «Скрыть мою почту» не работает. Выполнено 11.10.2026 (#2397):
   зарегистрирован адрес отправителя `metraveldev@gmail.com`. При смене адреса
   или домена отправителя (#2398) новый источник регистрируется заново.

## Известные ограничения

- **Android + Apple.** В Android-приложении кнопки Apple нет и на веб-флоу оно не
  переключается. Пользователь с Apple-аккаунтом заходит туда только по email +
  паролю, то есть после установки пароля письмом. Тот же класс проблемы, что
  #1506, но другая поверхность.
- **«Скрыть мою почту».** Адрес вида `xxx@privaterelay.appleid.com` доставляем
  только от зарегистрированного Email Source (шаг 4 выше); с незарегистрированного
  адреса письма возвращаются с «Address not found». Отправка с личного gmail.com
  доходит, но Gmail кладёт пересланное письмо в «Спам» — перевод на домен
  metravel.by с SPF/DKIM/DMARC в #2398.
- **Имя от Apple.** `name` приходит только при ПЕРВОМ входе — и на вебе, и в
  приложении. Сервер сохраняет его один раз; повторные входы имя не присылают.

## Проверка

- unit: `__tests__/components/auth/AppleSignInButton.web.test.ts` (чистые
  функции), `__tests__/components/auth/AppleSignInButton.web.render.test.tsx`
  (поведение кнопки целиком), `__tests__/api/appleAuth.test.ts`;
- браузер: desktop 1280 и mobile 390 — кнопка в соц-блоке `/login` и
  `/registration`, порядок Apple → Google → Facebook, тёмная и светлая темы;
- end-to-end (требует шагов владельца выше и серверного audience): аккаунт,
  созданный через Apple на iPhone, входит на metravel.by и попадает в тот же
  аккаунт, а не в дубликат.
