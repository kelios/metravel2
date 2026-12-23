# Архитектура и функциональность Metravel

Актуально на: 2026-09-06 — в этот день сверены таблицы стора и контекстов.
Остальные разделы правились позже заявленной даты; точная история правок —
`git log -- docs/ARCHITECTURE.md`, она не врёт, а эта строка может отстать.

Этот документ описывает архитектуру локального репозитория `metravel2`, основные
слои приложения, пользовательский функционал, frontend-модули и интеграцию с
backend API.

Важная граница: в этом репозитории находится Expo / React Native / React Native
Web приложение. Исходного кода backend-сервера здесь нет. Поэтому разделы про
backend описывают не внутреннюю серверную реализацию, а API-контракты, клиентские
модули, нормализацию DTO, mock/fallback-логику и ожидания фронта.

## Разделы

Документ большой: читайте нужный раздел, а не файл целиком —
`awk '/^## <название>/,/^## /' docs/ARCHITECTURE.md`.

- `Статус И Границы Документа`
- `Карта Проекта`
- `Технологический Стек`
- `Запуск Приложения`
- `Маршруты И Экраны`
- `Ответственность Слоев`
- `Потоки Данных`
- `Карта Контрактов Backend API`
- `Статус Функциональных Областей`
- `Карта Frontend Функциональности`
- `Платформенные Различия`
- `Сборка И Деплой`
- `Поверхность Проверок`
- `Validation boundaries`
- `Архитектурные правила`
- `Карта документации`

## Статус И Границы Документа

Документ описывает фактическую архитектуру frontend/app из текущего `main` и
карту реализованных пользовательских областей. Он не является отчётом о
конкретном тестовом прогоне и не дублирует backlog: validation evidence и статусы
работ хранятся в MCP task board.

Наличие route/component/hook/API/store/test реализации не означает автоматически,
что связанный backend endpoint задеплоен и проверен в production. Такие области
помечаются как `backend-dependent`, `partial` или `needs runtime verification`.
Production health, Lighthouse и platform-specific device readiness
подтверждаются отдельным свежим прогоном, а не историческими числами в этом
документе. Common/shared UI принимается по desktop/mobile web; Android/iPhone/iPad
device gate появляется только при затронутом platform-specific behavior.

## Карта Проекта

| Область | Что это | Основные файлы |
| --- | --- | --- |
| Runtime приложения | Expo Router для desktop/mobile web, Android и universal iPhone/iPad | `entry.js`, `app/_layout.tsx`, `app/(tabs)/_layout.tsx` |
| Frontend UI | React Native компоненты, web-варианты, фичевые блоки | `components/`, `screens/` |
| Доступ к данным | API-клиенты, query keys, нормализация ответов | `api/`, `utils/resolveApiBaseUrl.ts` |
| Server state | TanStack Query cache и мутации | `api/queryClient.ts`, `utils/reactQueryConfig.ts`, `hooks/*Api.ts` |
| Client state | Auth, избранное, история, карта, статусы поездок, маршруты | `stores/`, `context/` |
| Общая логика | Валидация, SEO, external links, медиа, карты, экспорт | `utils/`, `services/` |
| Дизайн-система | Токены, цвета, layout-константы, CSS-переменные | `constants/designSystem.ts`, `app/global.css` |
| Проверки | Jest, Playwright, governance guards, selective checks | `__tests__/`, `e2e/`, `scripts/` |
| Native shell | Активные Android и universal iPhone/iPad projects | `ios/`, `android/`, `app.json`, `eas.json` |
| Документация | Правила, workflow, feature maps, release/testing docs | `docs/` |

## Технологический Стек

| Слой | Технологии |
| --- | --- |
| Framework | Expo SDK 57, Expo Router 57, React 19.2, React Native 0.86 |
| Web | React Native Web, Metro web bundler, static export в `dist/prod` |
| Native | Expo/React Native; Android через local Gradle; universal iPhone/iPad через Xcode/EAS path после release hardening |
| Язык | TypeScript 6 strict mode, alias `@/*` на корень репозитория |
| Server state | `@tanstack/react-query` |
| Client state | Zustand stores + React contexts |
| Локализация | i18next, react-i18next, expo-localization, Intl |
| Карты | Leaflet/OpenStreetMap на web; Leaflet внутри `react-native-webview` для основной native-карты |
| Rich text | `react-native-render-html`, Quill editor на web |
| Медиа | `expo-image`, upload helpers, CDN/media URL normalization |
| Auth storage | Native: `expo-secure-store`; web source поддерживает backend-managed HttpOnly cookie без JS token; deployed behavior подтверждается отдельным auth runtime probe |
| Тесты | Jest/JSDOM, Jest Expo preset, Playwright Chromium |
| Build/deploy | `npm run build:web:prod`, `build-prod.sh`, local Android Gradle + Play API; iPhone Xcode/EAS + App Store operator gates |

## Запуск Приложения

```text
entry.js
  -> web/native polyfills и startup guards
  -> expo-router entry
  -> app/+html.tsx для web document shell
  -> app/_layout.tsx
  -> AppProviders
  -> app/(tabs)/_layout.tsx
  -> экран из app/(tabs)/*
```

### `entry.js`

`entry.js` выполняется до загрузки React-модулей. В нем находятся ранние runtime
патчи:

- защита web от повторной регистрации `Object.defineProperty(..., "default")`;
- polyfills для старых Safari: `structuredClone`, `Object.hasOwn`, `.at()`,
  `.findLast()`;
- native-only инициализация `react-native-gesture-handler`;
- worklet/timestamp shims;
- узкие console-фильтры для известных шумных startup-сообщений.

### `app/+html.tsx`

Web document shell отвечает за pre-hydration поведение:

- fallback title/description/OG для важных публичных маршрутов;
- inline analytics wiring для GA/Yandex при наличии env vars;
- critical CSS и root visibility gate;
- storage hardening для Safari private / blocked-storage режимов;
- legacy redirect для старых query-param маршрутов;
- production preload bootstrap для travel hero на страницах `/travels/*`.

### `app/_layout.tsx`

Корневой layout держит app-wide runtime:

- подключает `app/global.css` на web и применяет web style patches;
- ставит chunk-load recovery для устаревших route chunks после deploy;
- создает mounted React Query client через `createOptimizedQueryClient`;
- прокидывает QueryClient в non-hook код через `setActiveQueryClient`;
- оборачивает приложение в `ThemeProvider`, `ErrorBoundary`, `AppProviders`;
- управляет native splash/font readiness и native status bar;
- решает, когда показывать global footer/dock/header chrome;
- откладывает часть web chrome на performance-sensitive travel routes.

### `components/layout/AppProviders*`

Provider tree:

```text
LocaleProvider
  -> ThemedPaperProvider
    -> AuthProvider или fallback AuthContext
      -> FavoritesProvider или fallback FavoritesContext
        -> QueryClientProvider
          -> route subtree
```

На native провайдеры монтируются напрямую. На web есть механизм deferred runtime,
но travel details держит auth/favorites providers mounted, чтобы не перемонтировать
весь route subtree и не проигрывать skeleton повторно.

### Локализация

`i18next` и `react-i18next` управляют интерфейсными переводами, а
`expo-localization` даёт системную локаль на native с безопасным Intl fallback.
Первый web-render детерминирован: static SSR использует default locale, клиент
гидратирует локаль из уже отданного `<html lang>`, а сохранённое или системное
предпочтение применяется `LocaleProvider` только после hydration. Это не даёт
смене языка создать расхождение server/client markup. Если сохранённая локаль
не русская, её каталог грузится до гидратации (`entry.js` →
`prepareBootLocale`, `i18n/bootLocale.web.ts`), `LocaleProvider` держит
поддерево негидратированным (`Suspense` поверх статического HTML) и в layout
effect коммита гидратации монтирует его один раз уже на нужном языке — раньше,
чем провайдеры expo-router выше (кадр окна, навигация) сменят контексты и
заставят React отрисовать границу клиентом (#2239); на native дети монтируются
после чтения предпочтения.
Для сохранённой не-RU локали inline bootstrap в `<head>` скрывает RU-разметку
через `visibility` до финального locale commit (#2327), сохраняя её геометрию
и SEO HTML. Медленная/неудачная загрузка показывает локализованные recovery
controls; head bootstrap обеспечивает recovery даже без React entry chunk.
RU, отсутствие/невалидное предпочтение и no-JS сохраняют прежний SSR.
`i18n/format.ts` проверяет данные локали в движке и без них берёт свои данные
или формат RU, но не язык системы (#2283).
`i18n/config.ts` хранит registry языка (BCP 47 tag, HTML lang,
OpenGraph locale, direction и язык геокодера), `LocaleProvider` синхронизирует
активный язык и versioned AsyncStorage preference, а `i18n/format.ts` централизует
Intl-форматирование.

Русские ресурсы в `i18n/locales/ru/` — канонический key contract. Доменные
namespace разделяют travel, map, profile, achievements, quests, trips, legal, SEO
и shared UI. Ключи типизированы через `types/i18next.d.ts`; неизвестный ключ не
должен попадать пользователю и заменяется контролируемым fallback.

Текущий registry содержит RU/BE/UK/PL/EN. Web compile-time transform подставляет
компактные значения только для реально используемых ключей, а лёгкие
`i18n/*.web.ts(x)` сохраняют interpolation, plural rules и locale lifecycle без
доставки полных каталогов на каждую страницу. Native и Jest инициализируют полный
i18next resource contract. Canonical URL пока не имеет языкового префикса;
locale-specific URL/hreflang требует отдельного SEO-контракта.

Граница локализации проходит между app-owned UI copy и данными. Переводятся
подписи, accessibility text, validation, toast/error, empty states, legal/SEO/PDF
UI и отображаемые справочники. Не переводятся пользовательские/редакторские тексты
из API, quest/travel/article prose, комментарии, названия мест, search aliases и
стабильные backend codes. Такие значения показываются как пришли с сервера, а
будущая серверная локализация требует отдельного content-locale/API-контракта.

## Маршруты И Экраны

Expo Router строит маршруты по файлам в `app/`. `app/(tabs)/_layout.tsx`
отключает стандартный tab bar и рендерит кастомный header/dock. Большинство
экранов адресуемы, но скрыты из визуального tab bar.

| Route | Файл | Назначение |
| --- | --- | --- |
| `/` | `app/(tabs)/index.tsx` | Главная, SEO shell, discovery entry points |
| `/search` | `app/(tabs)/search.tsx` | Поиск и фильтрованный список путешествий |
| `/metravel` | `app/(tabs)/metravel.tsx` | Каталог/лента путешествий |
| `/travels/:param` | `app/(tabs)/travels/[param].tsx` | Детальная страница путешествия по slug/id |
| `/travelsby` | `app/(tabs)/travelsby.tsx` | Авторский/user-scoped список путешествий |
| `/travel/new` | `app/(tabs)/travel/new.tsx` | Wizard создания путешествия |
| `/travel/:id` | `app/(tabs)/travel/[id].tsx` | Wizard редактирования/upsert |
| `/map` | `app/(tabs)/map.tsx`, `map.web.tsx` | Интерактивная карта, фильтры, radius/route search |
| `/places` | `app/(tabs)/places.tsx` | Каталог отдельных точек из map travel points |
| `/articles` | `app/(tabs)/articles.tsx` | Список статей |
| `/article/:id` | `app/(tabs)/article/[id].*.tsx` | Статья/редактор с platform variants |
| `/quests` | `app/(tabs)/quests/index.tsx` | Каталог квестов |
| `/quests/map` | `app/(tabs)/quests/map.tsx` | Карта квестов |
| `/quests/:city/:questId` | `app/(tabs)/quests/[city]/[questId].tsx` | Детали квеста и wizard прохождения |
| `/trips` | `app/(tabs)/trips/index.tsx` | Каталог публичных совместных поездок |
| `/trips/my` | `app/(tabs)/trips/my.tsx` | Мои заявки/состояние social trips |
| `/trips/:id` | `app/(tabs)/trips/[id].tsx` | Детальная страница публичной поездки |
| `/trips/community` | `app/(tabs)/trips/community.tsx` | Каталог community routes |
| `/trips/plan` | `app/(tabs)/trips/plan/index.tsx` | Мои planned trips |
| `/trips/plan/create` | `app/(tabs)/trips/plan/create.tsx` | Создание planned trip |
| `/trips/plan/:id` | `app/(tabs)/trips/plan/[id].tsx` | Route builder, RSVP, chat, report |
| `/profile` | `app/(tabs)/profile.tsx` | Профиль текущего пользователя |
| `/user/:id` | `app/(tabs)/user/[id].tsx` | Публичный профиль пользователя |
| `/favorites` | `app/(tabs)/favorites.tsx` | Избранные путешествия |
| `/history` | `app/(tabs)/history.tsx` | История просмотров |
| `/calendar` | `app/(tabs)/calendar.tsx` | Персональный календарь статусов поездок |
| `/userpoints` | `app/(tabs)/userpoints.tsx` | Импортированные/saved points и KML workflows |
| `/messages` | `app/(tabs)/messages.tsx` | Личные сообщения |
| `/subscriptions` | `app/(tabs)/subscriptions.tsx` | Подписки и подписчики |
| `/settings` | `app/(tabs)/settings.tsx` | Настройки профиля, темы, Strava, данных |
| `/privacy-settings` | `app/privacy-settings.tsx` | Privacy matrix |
| `/security-journal` | `app/security-journal.tsx` | Журнал безопасности |
| `/login`, `/registration`, `/set-password` | `app/(tabs)/*` | Auth flows |
| `/about`, `/contact`, legal routes | `app/(tabs)/about.tsx`, `app/contact.tsx`, legal pages | Статические/product/legal страницы |
| `/roulette` | `app/(tabs)/roulette.tsx` | Случайная идея путешествия |
| fallback | `app/[...missing].tsx`, `app/error.tsx` | Missing/error screens |

## Ответственность Слоев

### `app/` - слой маршрутов

Route-файлы должны оставаться тонкими. Они выбирают SEO metadata, auth gates,
skeleton/error state и корневой feature component. Сложный UI должен жить в
`components/` или `screens/`; бизнес-логика и data-flow - в `hooks/`, `api/`,
`stores/`, `utils/`.

### `screens/` - слой композиции экранов

`screens/tabs/*` содержит крупные композиционные модули для карты, places,
quests и user points. Этот слой связывает несколько feature-компонентов, но не
должен превращаться в транспортный API-слой.

### `components/ui/` - переиспользуемые примитивы

Перед созданием нового UI сначала проверяй `components/ui`:

- `Button`, `IconButton`, `Chip`, inputs, toggles, selection controls;
- media primitives, включая `ImageCardMedia`;
- skeletons, empty/error states, pagination, rating, modals;
- web helpers для contained media и blur backdrops.

Правило проекта: сначала переиспользовать существующие примитивы, потом
добавлять новый компонент, если переиспользование не подходит.

### Фичевые папки компонентов

Крупные фичевые папки:

- `components/home/` - секции главной/discovery.
- `components/listTravel/` - список путешествий, фильтры, карточки,
  пагинация, search UX.
- `components/travel/` - детали путешествия, upsert wizard, галерея, route
  points, hero, slider, status/favorite actions.
- `components/MapPage/` - map shell, Leaflet web map, native WebView map,
  фильтры, route builder, markers, popups, mobile/desktop layouts.
- `components/places/` - UI каталога places.
- `components/article/` - список/деталь/редактор статей, web Quill surface,
  native editor fallback.
- `components/quests/` - quest detail, wizard, maps, printable/offline helpers,
  rating/review/finale UI.
- `components/trips/` - public trips catalog, заявки, planned trips, route
  builder, RSVP, participant communication.
- `components/profile/`, `components/settings/`, `components/subscriptions/`,
  `components/messages/` - account/social surfaces.
- `components/UserPoints/` - imported points, KML/KMZ import/export, map,
  bulk operations.
- `components/export/` - PDF/book settings и theme selectors.
- `components/seo/` - runtime SEO helpers.

### `hooks/` - слой focused behavior

Hooks изолируют поведение фич от route/components:

- API hooks: `useQuestsApi`, `usePlannedTripsApi`, `usePublicTripsApi`,
  `useMessages`, `useAchievementsApi`;
- travel hooks: `useTravelDetails`, `useTravelWizard`, `useTravelFormData`,
  `useTravelRouteFiles`, `useTravelRating`;
- map hooks в `hooks/map/`: `useMapDataController`, `useMapFilters`,
  `useMapTravels`, `useRouteController`;
- account hooks: `useUserProfile`, `useSubscriptionsData`,
  `usePrivacySettings`, `useSecurityJournal`;
- platform/runtime hooks: `useResponsive`, `useTheme`, `useAndroidBackHandler`,
  `usePushNotifications.*`, `useBiometricAuth`.

Hook должен иметь одну понятную ответственность и стабильный public contract.

### `api/` - слой интеграции с backend

`api/` - backend-facing слой frontend-приложения. Он не содержит серверный код.

Ключевые модули:

- `api/apiConfig.ts` и `utils/resolveApiBaseUrl.ts` резолвят base API URL.
  Значение из env нормализуется до suffix `/api`; local web/E2E может ходить
  через same-origin `/api`.
- `api/client.ts` - authenticated client. Он добавляет `Authorization: Token`,
  CSRF headers, timeouts, token refresh, локальный rate limiter, upload/download
  helpers и auth invalidation при невосстановимых token errors.
- `api/queryKeys.ts` - единый список React Query keys. Новые server-state
  запросы должны использовать существующие ключи или добавлять typed key сюда.
- `api/queryClient.ts` создает shared QueryClient.
- `api/parsers/*`, `api/travelsNormalize.ts` и feature-specific mappers
  нормализуют разные backend shapes.

Доменные API-модули:

| Module | Ответственность |
| --- | --- |
| `api/auth.ts` | login/logout/registration/password reset/Google auth/push token |
| `api/user.ts` | profile, avatar, favorites/history/recommendations, travel statuses, subscriptions |
| `api/travelListQueries.ts` | travel list, facets, random travels |
| `api/travelDetailsQueries.ts` | travel details by id/slug, direct API preload, slug fallback |
| `api/travelUserQueries.ts` | authored travels пользователя |
| `api/travelsFavorites.ts`, `api/travelsMutations.ts` | favorite и delete mutations |
| `api/travelRoutes.ts` | route-file list/upload/delete/download |
| `api/travelRating.ts`, `api/articleRating.ts` | рейтинги |
| `api/comments.ts` | travel comments and threads |
| `api/map.ts` | map travels, near-route search, popular/month travels, map filters |
| `api/places.ts` | places catalog из map travel points |
| `api/articles.ts` | article list/detail, id/slug fallback |
| `api/quests.ts`, `api/questRating.ts`, `api/questReview.ts` | quest catalog/bundle/progress/reviews/ratings |
| `api/plannedTrips.ts` | planned trips, route builder, RSVP, invitations, suggestions, reports |
| `api/publicTrips.ts` | public trip catalog, applications, notifications |
| `api/tripChat.ts`, `api/tripTelegramGroup.ts`, `api/telegramLink.ts` | trip communication и Telegram |
| `api/messages.ts` | direct messages с lightweight auth fetch helper |
| `api/userPoints.ts` | imported points, KML/KMZ import/export, route calculation, recommendations |
| `api/achievements.ts`, `api/gamification.ts` | badges, rare awards, progression, character path |
| `api/privacy.ts`, `api/userSafety.ts`, `api/contactRequests.ts` | privacy, data ownership, reports/blocks/contact access |
| `api/strava.ts` | Strava integration |
| `api/misc.ts`, `api/miscOptimized.ts` | uploads, filters, countries, feedback, AI chat |
| `api/external/*` | Nominatim, Overpass, ORS, OSRM, Valhalla, BigDataCloud external calls |

### `stores/` и `context/` - client state

React Query отвечает за server state. Zustand/context отвечают за локальное UI
состояние и persisted client state.

| Store/context | Ответственность |
| --- | --- |
| `stores/authStore.ts` + `context/AuthContext.tsx` | auth readiness, login/logout, profile bootstrap, auth invalidation |
| `hooks/useFavoritesData.ts` + `context/FavoritesContext.tsx` | favorites cache and sync |
| `hooks/useViewHistory.ts` | local/server view history |
| `hooks/useRecommendedTravels.ts` | recommendation cache |
| `stores/travelStatusStore.ts` | `visited/planned/wishlist` state и calendar dates |
| `stores/mapPanelStore.ts` | состояние map panel |
| `stores/routeStore.ts` | route builder state |
| `stores/listViewStore.ts` | density/view preferences списка |
| `stores/searchHistoryStore.ts` | search history |
| `stores/travelSectionsStore.ts` | commands для секций travel details |
| `stores/bottomSheetStore.ts` | bottom-sheet state |
| `context/FiltersProvider.tsx` | контекст travel filters |
| `context/MapFiltersContext.tsx` | контекст map filters |

### `utils/` - общие helpers

Важные зоны:

- `utils/externalLinks.ts` - обязательная точка внешней навигации. Direct
  `window.open(...)` в feature code и direct `Linking.openURL(...)` вне этой
  утилиты запрещены governance.
- `utils/seo.ts`, `utils/travelSeo.ts`, `utils/discoverySeo.ts`,
  `utils/jsonLd.ts` - canonical URLs, OG images, JSON-LD, page SEO.
- `utils/mediaUrl.ts`, `utils/imageOptimization.ts`, `utils/imageProxy.ts`,
  `utils/imageSrcSet.ts`, `utils/richTextImageLayout.ts` - media normalization.
  `ImageCardMedia` централизует renderer, но не разрешает feature callers
  самостоятельно изобретать proxy variants: backend `media.variants` имеет
  приоритет, а fallback URL строится только через shared proxy contract. См.
  `docs/adr/0002-images-via-image-card-media.md` и problem family `MEDIA-001`.
- `utils/routeFileParser.ts`, `utils/routeExport/*`, `utils/routingHelpers.ts`
  - GPX/KML/navigator export и route parsing. KML import понимает обычные
    `LineString` и расширение Google `gx:Track`/`gx:MultiTrack`: отдельные
    линии, записанная высота и совпадающие по индексу времена в preview;
    отсутствующий/невалидный sample разрывает линию. Исходный файл сохраняется
    без изменений; время не переносится в синтезированный маршрут поездки.
- `utils/mapWebLayers.ts`, `utils/mapWebOverlays/*`, `utils/overpass/*` -
  map overlays и external geodata.
- `utils/secureStorage.ts`, `utils/storage.ts`, `utils/storageBatch.ts` -
  persistence wrappers.
- `utils/reactQueryConfig.ts` - React Query defaults и static web prefetch.
- `utils/runtimeConfigDiagnostics.ts` - dev runtime env diagnostics.

## Потоки Данных

### Серверный state

```text
Screen/component
  -> feature hook или useQuery/useMutation
  -> queryKeys entry
  -> api/* module
  -> apiClient или fetchWithTimeout
  -> backend API at EXPO_PUBLIC_API_URL normalized to /api
  -> DTO normalization / parser
  -> React Query cache
  -> UI render
```

React Query defaults в `utils/reactQueryConfig.ts`:

- `networkMode: "offlineFirst"`;
- `staleTime` 5 минут и `gcTime` 10 минут по умолчанию;
- retry выключен для типичных timeout/network/fetch failures, чтобы не
  растягивать loading и не ухудшать LCP;
- retry выключен для 4xx;
- refetch on reconnect;
- optional idle static prefetch для filters/countries на web.

### Auth flow

```text
Login form
  -> authStore.login()
  -> api/auth.ts loginApi()
  -> web: HttpOnly cookie + credentials: include + CSRF, no JS auth token
  -> Android: SecureStore token + Authorization: Token <token>
  -> authStore state update / platform-appropriate bootstrap
```

Direct feature fetch wrappers must preserve the same platform split. A readable
web auth token or web `Authorization: Token` path is recurrence of problem family
`AUTH-001`, not an acceptable fallback.

Токены и секреты нельзя выводить. `.env.e2e` используется только для local/e2e
auth automation и не должен попадать в логи, screenshots или commits.

### Client state

```text
User action
  -> component handler
  -> Zustand store action или context action
  -> AsyncStorage / SecureStore if needed
  -> subscribed components rerender
```

Примеры:

- favorites/history/recommendations bootstrap: с сервера для signed-in users,
  из local storage для гостей;
- travel statuses питают календарь и controls на detail pages;
- map route/filter/panel stores выносят тяжелое map UI поведение из route files.

### Upload/download flow

`api/client.ts` поддерживает:

- JSON requests через `get/post/put/patch/delete`;
- downloads с parsing filename;
- multipart uploads с native XHR progress, где это доступно;
- upload retry для transient `502/503/504`;
- CSRF header injection для unsafe methods.

Travel wizard, avatar upload, user-points import, route-file upload, article
media и PDF/book flows зависят от этой инфраструктуры или feature-specific
wrappers вокруг нее.

## Карта Контрактов Backend API

Backend ожидается как DRF-like API под `/api`. Многие модули поддерживают
несколько response envelopes: bare arrays, `{ results, count }`, `{ data, total }`
или feature-specific DTO.

### Auth and account

- `POST /api/user/login/`
- `POST /api/user/logout/`
- `POST /api/user/registration/`
- `POST /api/user/confirm-registration/`
- `POST /api/user/reset-password-link/`
- `POST /api/user/set-password-after-reset/`
- `POST /api/user/google-login/`
- `POST /api/user/push-token/`
- `GET /api/user/{id}/profile/`
- `PUT /api/user/{id}/profile/update/`
- `PUT /api/user/{id}/profile/avatar-upload/`
- `DELETE /api/user/delete-account/`

### Travels and map

- `GET /api/travels/`
- `GET /api/travels/facets/`
- `GET /api/travels/random/`
- `GET /api/travels/of-month/`
- `GET /api/travels/popular/`
- `GET /api/travels/{id}/`
- `GET /api/travels/{id}/near/`
- `GET /api/travels/search_travels_for_map/`
- `POST /api/travels/near-route/`
- `PUT /api/travels/upsert/`
- `DELETE /api/travels/{id}/`
- `PATCH /api/travels/{id}/mark-as-favorite/`
- `PATCH /api/travels/{id}/unmark-as-favorite/`
- route-file endpoints через `api/travelRoutes.ts`;
- comments через `/api/travel-comments/`;
- travel rating через endpoints из `api/travelRating.ts`.

### Articles

- `GET /api/articles`
- `GET /api/articles/{id}`
- slug fallback использует list queries, когда direct ID lookup невозможен;
- article ratings идут через `api/articleRating.ts`;
- article editor media и Instagram publish используют article/editor helpers и
  `api/instagramPublish.ts`.

### Profile, social, privacy

- favorite/history/recommended travels пользователя;
- user travel statuses для `visited/planned/wishlist`;
- subscriptions и subscribers;
- privacy settings, data export, data deletion, consent revoke;
- security journal;
- contact access requests;
- report/block user flows.

### Quests

- quest list/cities/bundles;
- quest by city или `quest_id`;
- quest progress CRUD;
- quest rating и reviews;
- часть review поведения имеет deterministic mock fallback до готовности backend
  endpoint.

### Trips and community

Есть две связанные, но разные API-зоны:

- `api/plannedTrips.ts` - private/user-planned trips, route builder, route
  templates, RSVP, invitations, suggestions, reports. Может падать в mocks через
  `EXPO_PUBLIC_TRIPS_MOCK=true` или dev-only unavailable-backend handling.
- `api/publicTrips.ts` - public catalog "Поехали со мной", trip applications,
  decisions/cancelation, notifications. Также сохраняет mock fallback для dev
  или недоступных endpoints.

### Messaging and communication

- direct message threads/messages через `api/messages.ts`;
- trip chat через `api/tripChat.ts`;
- Telegram link/group creation/invite flows через `api/telegramLink.ts` и
  `api/tripTelegramGroup.ts`;
- messaging использует lightweight fetch helper, чтобы undeployed messaging
  endpoints не разлогинивали пользователя.

### User points and external geo

- `/api/user-points/*` для import/list/create/update/delete/purge/bulk
  operations, route calculation, routes, recommendations, stats, KML export;
- KML/KMZ import использует dynamic `jszip`;
- external services обернуты в `api/external/*` и `utils/overpass/*`.

## Статус Функциональных Областей

Легенда:

- `implemented` — frontend path существует и покрыт тестами;
- `backend-dependent` — frontend готов, но production-ready требует runtime
  evidence реального API;
- `partial` — часть пользовательского flow намеренно заглушена, отключена или
  работает только в dev/mock режиме;
- `needs runtime verification` — статический аудит не заменяет browser/device
  проверку.

| Область | Frontend | Runtime / product status | Что остаётся |
| --- | --- | --- | --- |
| Home, travel catalog, search | implemented | основной real-API flow | production browser smoke и актуальный performance baseline |
| Travel details | implemented | основной real-API flow | сохранить bilateral slider/perf gate; проверить свежую production build |
| Travel creation/editing | implemented | real API, upload и draft flows | desktop/mobile browser; Android/iPhone/iPad device evidence только для затронутых native upload/route сценариев |
| Map and places | implemented | web Leaflet; native Leaflet в WebView | уменьшить дублирование; device evidence требуется при изменении platform-specific map/offline/overlay behavior |
| Articles | implemented | list/detail/editor paths существуют | production API/media verification; feature maps требуют актуализации |
| Auth, profile, subscriptions, settings | implemented | runtime/backend-dependent | подтвердить login, reload identity, logout и protected profile flows |
| Favorites, history, calendar | implemented | local + server sync | сохранять identity isolation и regression coverage |
| User points | implemented | backend-dependent | проверить import/export/route endpoints на production payloads |
| Quests | implemented | backend-dependent | route/offline/media flows требуют browser или platform-specific device verification по фактическому scope |
| Achievements/gamification | implemented adapters/UI | backend-dependent; mock flags development-only | сохранять typed unavailable/auth states и runtime evidence по mutations |
| Planned/public/social trips | implemented adapters/UI | backend-dependent; dev fixtures отделены production guards | проверять create/apply/RSVP/chat/report без fake-success fallbacks |
| Telegram/contact/trust/safety | implemented UI/adapters | partial/backend-dependent | production endpoints, privacy/security evidence, disabled-state UX |
| Messages | implemented | backend-dependent | production thread/message/unread verification |
| PDF/book export | implemented | export работает; monetization partial | checkout отсутствует, premium gate намеренно выключен |
| SEO and analytics | implemented | web providers wired; native path должен сохранять consent/secret contract | production HTML/consent проверяются после deploy |
| Android shell | implemented | readiness требует свежей installed-build проверки | Android USB для Android shell/runtime scope; mobile-web browser остаётся общим UI control |
| iPhone/iPad shell | active universal release scope | Expo/Xcode identity, adaptive iPad windowing и simulator runtime требуют reconciliation | iPhone/iPad simulator + capability-appropriate physical device + exact TestFlight acceptance |

## Карта Frontend Функциональности

### Home and discovery

Главная (`components/home/`) дает входы в поиск путешествий, популярный/случайный
контент, категории, FAQ и продуктовые объяснения. SEO metadata делится между
fallback в `app/+html.tsx` для первого paint и runtime `LazyInstantSEO`.

### Travel catalog and search

Основные файлы: `components/listTravel/`, `api/travelListQueries.ts`,
`hooks/useTravelFilters.ts`, routes `/search`, `/metravel`, `/travelsby`.

Функциональность:

- paginated travel listing;
- search query и URL-filter support;
- фильтры: countries, categories, transport, companions, complexity, month,
  overnight stays, address category, year;
- facet counts из `/travels/facets/`;
- sort handling;
- user-scoped author lists с draft handling при auth;
- карточки со стабильной геометрией image, author/views rules,
  favorites/history hooks;
- responsive desktop/mobile layouts.

### Travel details

Основные файлы: `app/(tabs)/travels/[param].tsx`,
`components/travel/details/`, `hooks/useTravelDetails*`,
`api/travelDetailsQueries.ts`.

Функциональность:

- загрузка по ID или slug, direct API preload и slug fallback;
- hero/gallery media, web `70vh` media contract, blur backdrop rules;
- rich travel description и sanitized rich text;
- route map, route points, nearby travels, weather/excursions/YouTube sections;
- favorite, share, rating, comments, travel status calendar actions;
- SEO title/canonical/OG/JSON-LD;
- performance-specific lazy loading и tracing hooks.

### Travel creation and editing

Основные файлы: `app/(tabs)/travel/new.tsx`,
`app/(tabs)/travel/[id].tsx`, `components/travel/upsert/`,
`components/travel/TravelWizard*`, `hooks/useTravelWizard.ts`,
`hooks/useTravelFormData.ts`.

Функциональность:

- multi-step upsert wizard;
- media upload и main/gallery image handling;
- создание/редактирование route points;
- route-file upload и preview;
- EXIF GPS extraction для photo route points на web;
- validation через travel form/wizard utilities;
- draft recovery и autosave;
- publish step и moderation/publish fields;
- deferred point-photo upload после назначения backend point IDs.

### Map and places

Основные файлы: `screens/tabs/MapScreen.tsx`, `components/MapPage/`,
`hooks/map/*`, `api/map.ts`, `api/places.ts`, `utils/map*`,
`config/mapWebLayers.ts`.

Функциональность:

- Leaflet map на web;
- Leaflet map внутри `react-native-webview` для основной native map;
- travel markers и clustering;
- desktop side panel и mobile bottom-sheet/card behavior;
- radius mode, route mode, "search this area";
- route building с ORS/OSRM/Valhalla-style helpers и fallbacks;
- external geocoding/reverse geocoding;
- map overlay layers из OSM/Overpass/WFS/weather config;
- travel list panel и marker popups;
- `/places` catalog из normalized map travel points.

### Articles and editor

Основные файлы: `components/article/`, `api/articles.ts`,
`app/(tabs)/articles.tsx`, `app/(tabs)/article/[id].*.tsx`.

Функциональность:

- article list с pagination и publish/moderation filtering;
- article detail by id/slug fallback;
- safe HTML rendering и rich-text sanitization;
- web Quill editor;
- platform-specific editor variants;
- article rating;
- Instagram rich-text embed handling по правилам проекта;
- article media/editor helper modules.

### Auth, profile, settings

Основные файлы: `context/AuthContext.tsx`, `stores/authStore.ts`,
`api/auth.ts`, `api/user.ts`, `components/auth/`, `components/profile/`,
`components/settings/`.

Функциональность:

- login/logout/registration/account confirmation/password reset;
- Google auth;
- auth bootstrap из secure storage;
- просмотр и редактирование профиля;
- avatar upload;
- public user profile;
- subscriptions/subscribers;
- profile completeness и quick actions;
- data ownership controls;
- privacy settings;
- security journal;
- biometric auth на native-capable platforms;
- Strava settings.

### Favorites, history, calendar

Основные файлы: `FavoritesContext`, `useFavoritesData`, `useViewHistory`,
`travelStatusStore`, routes `/favorites`, `/history`, `/calendar`,
`components/calendar/MiniCalendar.tsx`, `components/travel/TravelStatusButton.tsx`.

Функциональность:

- authenticated server-backed favorites/history, где backend доступен;
- local fallback для guests/offline state;
- clear favorites/history actions;
- `visited/planned/wishlist` travel status model;
- planned-date calendar grid;
- profile quick links и personal status summary.

### User points

Основные файлы: `api/userPoints.ts`, `screens/tabs/UserPointsScreen.tsx`,
`components/UserPoints/`, `components/UserPoints/useUserPoints*`, route
`/userpoints`.

Функциональность:

- import points из KML/KMZ и document picker assets;
- dedupe/merge/skip policies;
- list/grid/map display;
- manual point creation;
- bulk actions;
- route calculation;
- route/recommendation endpoints;
- KML export download;
- stats endpoint integration.

### Quests

Основные файлы: `api/quests.ts`, `hooks/useQuestsApi.ts`,
`components/quests/`, `screens/tabs/QuestsScreen*`, routes `/quests/*`.

Функциональность:

- quest catalog и city map;
- quest detail с intro, steps, finale;
- progress sync для authenticated users;
- answer/hint/attempt state;
- ratings, reviews, completion badges, pioneer metadata;
- quest geofencing/reminders через platform-specific hooks;
- printable/offline map helpers;
- related travels for a quest.

### Social trips and planning

Основные файлы: `api/publicTrips.ts`, `api/plannedTrips.ts`,
`hooks/usePublicTripsApi.ts`, `hooks/usePlannedTripsApi.ts`,
`components/trips/`, routes `/trips/*`.

Функциональность:

- public trip catalog и detail;
- application submission, cancelation, organizer decisions, notifications;
- "my planned trips";
- planned trip creation;
- route builder с route summary;
- route export;
- RSVP и participant lists;
- participant suggestions и organizer decisions;
- post-trip report form;
- trip chat;
- Telegram group integration;
- trip analytics events.

### Messages and contact access

Основные файлы: `api/messages.ts`, `hooks/useMessages.ts`,
`components/messages/`, `api/contactRequests.ts`, profile contact UI.

Функциональность:

- direct message threads;
- paginated messages;
- unread counts and mark-read;
- available users / start thread by user;
- contact access requests and decisions.

### Achievements and gamification

Основные файлы: `api/achievements.ts`, `api/gamification.ts`,
`hooks/useAchievementsApi.ts`, `hooks/useGamification.ts`,
`components/achievements/`.

Функциональность:

- badge catalog;
- my/public achievements;
- peer badges for users/travels;
- rare awards and admin grant flows;
- place-first badges;
- progression lines and character path selection;
- share-card generation.

### Export and PDF/book

Основные файлы: `components/export/`, `hooks/usePdfExport*`,
`services/pdf-export/`, `services/book/BookHtmlExportService.ts`, route
`/export`.

Функциональность:

- выбор путешествий пользователя для export;
- book settings modal;
- templates/themes, включая free/premium theme gating;
- HTML book generation;
- print/PDF preview on web;
- route/map/gallery/checklist sections в generated output;
- image loading/retry и print-readiness handling.

### SEO, analytics, legal/static pages

SEO logic централизована в `utils/seo.ts`, `utils/travelSeo.ts`,
`components/seo/LazyInstantSEO`, `app/+html.tsx`.

Функциональность:

- canonical URLs;
- OG/Twitter image URLs;
- page-level runtime SEO;
- JSON-LD helpers;
- production static route export и SEO post-processing;
- analytics event queue и trip metrics;
- static legal pages, contact/about pages.

### Эволюция SEO rendering: переход с полного SSG

**Текущее решение (2026-07-14):** сохранять production web в режиме полного
static export и не включать экспериментальный SSR/RSC. Это остаётся каноническим
и rollback-safe способом отдавать поисковым роботам готовый HTML, пока Expo Router
не предоставляет проверенный production-grade hybrid rendering.

У Expo уже есть два направления развития:

- [Expo Router server rendering](https://docs.expo.dev/router/web/server-rendering/)
  умеет request-time HTML, data loaders и server-side metadata, но имеет статус
  alpha; обычный SSR пока не позволяет смешивать static и server routes в одном
  проекте, а caching/invalidation остаётся ответственностью server/CDN;
- [React Server Components](https://docs.expo.dev/guides/server-components/)
  в preview поддерживают выбор `static`/`dynamic` на уровне route и обещают более
  автоматический caching, но остаются beta/experimental; production deployment и
  полноценный HTML output пока не рекомендуются.

Архитектурный пересмотр запускается при каждом обновлении Expo SDK/Expo Router и
сразу после объявления Expo о production-ready server/hybrid rendering. Начинать
миграцию можно только когда одновременно выполнены все условия:

1. API и deployment path больше не помечены `alpha`, `beta`, `experimental` или
   `unstable`, либо Expo явно рекомендует их для production.
2. Решение поддерживает hybrid/per-route rendering или эквивалентный механизм,
   который не вынуждает переводить всё приложение на request-time SSR.
3. Для динамических страниц доступны готовый initial HTML, deterministic metadata,
   корректные HTTP status/redirects и поддержка canonical, OG/Twitter и JSON-LD.
4. Есть документированный production adapter для используемой инфраструктуры и
   проверяемая cache invalidation по URL/path/tag либо эквивалентный SWR-механизм;
   обновление одной сущности не требует полного rebuild сайта.
5. Stable-версии зависимостей проходят `CI=1 npx expo install --check` и
   `npx expo-doctor@latest`; canary/pre-release пакеты в production запрещены.
6. Preprod spike на representative routes (`travel`, `quest`, `article`) подтверждает
   raw HTML до hydration, metadata/schema/status contracts, отсутствие duplicate
   data fetch и hydration mismatch, browser flows, performance budget и rollback.

Если хотя бы одно условие не выполнено, полный SSG сохраняется. После прохождения
gate сначала создаётся Task Contract на ограниченный preprod migration slice,
затем выполняются архитектурный review и release checks. Текущий static pipeline
остаётся rollback-механизмом до успешной production-проверки нового пути.

## Платформенные Различия

| Возможность | Web | Android / iPhone |
| --- | --- | --- |
| Routing | Expo Router web static routes | Expo Router native navigation |
| Main map | Leaflet + React Leaflet | Leaflet inside `react-native-webview` |
| Header/dock | Custom web chrome + responsive dock/footer | Native footer/dock и native status bar |
| Storage | local/session storage hardening + AsyncStorage abstractions | SecureStore для секретов (iOS Keychain), AsyncStorage для несекретного |
| Uploads | `File`, `Blob`, drag/drop helpers | document/image picker assets, XHR upload progress |
| Push notifications | web hook/fallback | `expo-notifications` native setup |
| Biometrics | web placeholder | `expo-local-authentication` |
| PDF/book preview | web-only print/HTML flow | export controls могут существовать, preview web-gated |
| Route chunks | async web route chunks и chunk-load recovery | asyncRoutes disabled by default in native config |

Platform-specific файлы используют suffixes `.web.tsx`, `.native.tsx`,
`.ios.tsx`, `.android.tsx`. TypeScript `moduleSuffixes` и Metro resolver
поддерживают этот паттерн.

## Сборка И Деплой

### Development

```bash
npm install
npm run start
npm run web
npm run ios
npm run android
```

Минимальный Node baseline: `>=22.13.1`.

### Web production build

```bash
npm run build:web:prod
```

Production web output: `dist/prod`. Build pipeline также выполняет web
post-processing и SEO validation scripts.

### Production deploy

См. `docs/RELEASE.md`.

Обычный deploy с машины, где работает `rsync`:

```bash
./build-prod.sh prod
```

Build без deploy:

```bash
DEPLOY=0 ./build-prod.sh prod
```

Production deploy требует явной команды пользователя. Нельзя менять production
server paths или SSL paths без проверки существования на целевом host.

### Native builds

`app.json` задает bundle IDs, permissions, universal/app links, plugins и Expo
Router async-route behavior. iOS cloud/local release path выбирается и
fail-closed проверяется active App Store task; активный Android release собирается
локальным Gradle и публикуется через production-only Google Play API client.

Common scripts:

```bash
npm run ios:prebuild
IOS_SIGNED_BUILD_AUTHORIZATION=1 npm run ios:build:prod
# See docs/RELEASE.md#ios-credential-map before the protected upload command.
IOS_UPLOAD_AUTHORIZATION=1 IOS_ASC_APP_ID=<protected-input> npm run ios:submit -- EAS_BUILD_ID
npm run android:prebuild
npm run android:build:prod
npm run android:submit:latest
npm run android:submit:production
```

`ios:*` entrypoints закрепляют EAS CLI/image, проверяют release-конфигурацию и
разделяют signed build и upload. Upload принимает только явный EAS build ID,
protected `IOS_ASC_APP_ID` и использует заранее настроенные для bundle
EAS-managed credentials; store identifier существует только во временном
ignored submit-конфиге и удаляется после операции.
Каноническая карта iOS credentials и правила их ротации находятся в
`docs/RELEASE.md#ios-credential-map`; архитектурный документ значения и key
material не дублирует.
Local simulator/device QA применяется в iOS/iPadOS-specific задачах; common/shared
scope сам по себе iPhone/iPad gate не создаёт. Signed build, upload, App Review
submit и storefront release требуют отдельных authorization gates.

## Поверхность Проверок

Запускай самый узкий надежный check, который покрывает changed scope.

| Scope | Check |
| --- | --- |
| Docs-only | перечитать структуру измененного Markdown |
| Малый завершенный блок кода | `npm run check:fast` |
| Среднее изменение до/во время review | targeted static/unit/lint/guard checks; без e2e |
| Full code quality gate | `npm run lint` и `npm run test:run` |
| External links | `npm run guard:external-links` или `npm run governance:verify` |
| UI change в testing | browser preview + screenshot + console check |
| E2E affected area в testing | `npm run check:preflight`, `npm run check:e2e:changed` или selected Playwright spec |
| Production web readiness | `npm run build:web:prod` |
| Performance | только production build или real `https://metravel.by` Lighthouse |

Mobile parity остаётся design-инвариантом. Эта таблица не превращает shared
изменение в автоматический all-device gate: общий UI проверяется на
desktop/mobile web, Android device evidence нужно только для Android-specific
behavior, iPhone evidence — только для iOS-specific behavior или назначенного
release gate. Backend/API/server acceptance опирается на доступные
source/config/test/API/log/temporal probes; client-device integration всегда
принимается отдельной связанной `area=front` задачей.

Ключевые scripts:

- `npm run check:fast`
- `npm run check:preflight`
- `npm run check:changed:dry`
- `npm run check:e2e:changed:dry`
- `npm run governance:verify`
- `npm run typecheck`
- `npm run build:web:prod`
- `npm run guard:bundle-budget`
- `npm run guard:eager-web`

## Validation boundaries

Проверка выбирается по изменённой области:

| Scope | Минимальное evidence |
| --- | --- |
| Focused logic/API/hook | ближайшие unit/integration tests |
| Finished small block | `npm run check:fast` |
| Medium change before/during review | targeted static/unit/lint/guard checks |
| Full quality gate | `npm run lint` и `npm run test:run` |
| Common/shared visible UI in testing | desktop/mobile browser screenshot + console/network |
| Android-specific behavior in testing | локальная Android build/install и device evidence |
| iOS-specific behavior in testing | iPhone simulator/physical/TestFlight evidence по capability/release scope |
| Backend/API/server behavior | source/config/test/API/log/temporal evidence; client-device integration — отдельная связанная `area=front` задача |
| Production web | `npm run build:web:prod` + post-deploy smoke |
| Performance | production build или реальный URL, бюджеты из config/scripts |
| Docs-only update | structural Markdown review, links, commands и governance docs tests |

`npm run check:preflight` и другие runtime/e2e gates запускаются после
code-review pass в `testing`; review-stage push использует
`PREFLIGHT_SKIP_E2E=1` и сохраняет только code-level часть pre-push.

Backend-dependent область принимается только с реальным payload/mutation evidence.
Mock и наличие frontend adapter не являются production proof.

`testing` не является parking-статусом: там остаётся только активная QA или
exact retest/temporal gate с параметром, порогом, текущим значением и trigger.
Pass закрывает текущую задачу; незавершённая собственная работа возвращает её в
`todo` с комментарием; отдельный подтверждённый дефект получает новую/reused
связанную карточку после Problem Memory. Missing access/device требует живого
unblock-запроса и продолжения проверки, а irrelevant/out-of-scope device
evidence не блокирует `done`.

## Архитектурные правила

Канонические правила закреплены в `docs/RULES.md`, тестах и governance scripts:

- работать на `main`, если пользователь явно не указал иначе;
- сначала переиспользовать существующие components, hooks, services и utilities;
- держать route files тонкими, а feature logic — в feature folders/hooks;
- использовать `DESIGN_TOKENS` и `app/global.css`, без feature-level hex;
- использовать Feather icons и нейтральные media placeholders;
- открывать внешние URL только через `utils/externalLinks.ts`;
- не возвращать service-worker runtime/static caching и UX «clear cache»;
- не маскировать backend/runtime gaps mock-success fallback;
- не выводить секреты из env, EAS, SSH или server configs.

## Карта документации

- `docs/README.md` — quick start и API family map;
- `docs/INDEX.md` — полный актуальный каталог документов;
- `docs/RULES.md` — обязательные правила;
- `docs/CODEX.md` — workflow, skills, triage и validation;
- `docs/DEVELOPMENT.md` — local setup;
- `docs/TESTING.md` — tests, governance и quality locks;
- `docs/RELEASE.md` и `docs/PRODUCTION_CHECKLIST.md` — release flow;
- `docs/features/*.md` — feature ownership maps;
- `docs/adr/*.md` — архитектурные решения.

Открытые работы и Done evidence находятся только на MCP task board.
