# Фича: trips (совместные поездки и планировщик маршрута)

**Последняя актуализация:** 2026-10-08 (холодный SSR каталога #864; правка точки с карты #1781;
точная история — `git log -- docs/features/trips.md`)

**Ответственный домен:** frontend trips/planning

**Планы и roadmap:** [social-trips-gamification-roadmap](./social-trips-gamification-roadmap.md) —
это документ о намерениях и статусе областей. Здесь описано только фактическое
поведение кода в репозитории.

## Разделы

Документ большой: читайте нужный раздел, а не файл целиком —
`awk '/^## <название>/,/^## /' docs/features/trips.md`.

- `TL;DR`
- `Границы`
- `Точки входа`
- `Ключевые компоненты`
- `Модель данных`
- `Что реально возвращает API публичных поездок и чего в нём НЕТ`
- `React Query ключи и клиентский стейт`
- `Поток: каталог → деталь → заявка → одобрение → чат и место встречи`
- `Поток: планирование`
- `Форматирование и локализация`
- `Экспорт маршрута`
- `Кросс-платформенность`
- `Тесты`
- `Известные ловушки`
- `Открытые вопросы и зависимости от бэкенда`
- `Связанные документы`

## TL;DR

`/trips` — четыре разные поверхности под одним префиксом: каталог публичных
поездок «Поехали со мной» (`api/publicTrips.ts`), личный кабинет «Мои поездки»,
каталог маршрутов сообщества и планировщик поездки (`api/plannedTrips*.ts`).
Публичная поездка и planned trip — разные сущности с разными DTO, разными
ключами React Query и разными эндпоинтами; общего у них только префикс URL и
папка компонентов. Каталог публичных поездок отдаёт заметно меньше полей, чем
описывает доменный тип `PublicTrip`: обложка, дата окончания, статус своей
заявки и владение в ответе отсутствуют и достраиваются на клиенте.

## Границы

| Поверхность | Что это | Источник данных |
| --- | --- | --- |
| Публичные поездки (`/trips`, `/trips/:id`) | каталог «Поехали со мной»: чужая поездка, набор попутчиков, заявки, одобрение, раскрытие места встречи | `api/publicTrips.ts`, `hooks/usePublicTripsApi.ts` |
| Мои поездки (`/trips/my`) | дашборд из трёх сегментов: организую / участвую / мои заявки | `usePlannedTripsApi` + `usePublicTripsApi` |
| Маршруты сообщества (`/trips/community`) | опубликованные после отчёта маршруты (`content_type=community_route`) | `fetchCommunityTrips` поверх того же `/public-trips/` |
| Планировщик (`/trips/plan/create`, `/trips/plan/:id`) | своя поездка: метаданные, конструктор маршрута, участники, RSVP, предложения точек, чат/Telegram, отчёт, рейтинг, экспорт | `api/plannedTrips*.ts`, `hooks/usePlannedTripsApi.ts` |

Смежные, но не принадлежащие фиче: `api/tripChat.ts`, `api/tripTelegramGroup.ts`,
`api/participantRating.ts`, `components/profile/ProtectedContacts.tsx`,
достижения. Они вызываются из планировщика и детали поездки, но имеют своих
владельцев.

## Точки входа

Все trips-роуты объявлены в `app/(tabs)/_layout.tsx` как **скрытые табы**
(`HIDDEN`, строки 240–246): в таб-баре их нет. В шапке (`constants/headerNavigation.ts`)
есть ровно один пункт — `/trips` («Попутчики», `priority: 'primary'`), причём
`CustomHeaderNavSection.tsx:30` его из своего горизонтального ряда
**отфильтровывает** (`item.path !== '/trips'`), так что в этой навигационной
секции подраздел не отображается совсем. `components/layout/bottomDockModel.ts:91` подсвечивает
весь подраздел одним пунктом: `startsWith('/trips') → '/trips'`.
`/trips` — раздел навигации (`TOP_LEVEL_SECTION_PATHS` в
`components/layout/topLevelSections.ts`), поэтому контекст-бара на нём нет, а
вложенные `/trips/*` получают крошки из `hooks/useBreadcrumbModel.ts`.

| Путь | Web-вариант | Native-вариант | Отличие |
| --- | --- | --- | --- |
| `/trips` | `app/(tabs)/trips/index.tsx` | `index.native.tsx` (6 LOC) | web: `TripsPageSeo` + прямой импорт `PublicTripsCatalog`; native: тот же прямой импорт |
| `/trips/my` | `my.tsx` | `my.native.tsx` (5 LOC) | web добавляет только SEO; lazy нет |
| `/trips/community` | `community.tsx` | `community.native.tsx` (6 LOC) | web: SEO + `useWebHydrationGate()` + `React.lazy`/`Suspense` |
| `/trips/:id` | `[id].tsx` (57 LOC) | `[id].native.tsx` (59 LOC) | разные резервы под нижний док, см. ниже |
| `/trips/plan` | `plan/index.tsx` (12 LOC) | — | `router.replace('/trips/my')` в `useEffect`, рендерит `null` |
| `/trips/plan/create` | `plan/create.tsx` (106 LOC) | — | один файл на обе платформы; auth-гейт по `authReady`/`isAuthenticated` |
| `/trips/plan/:id` | `plan/[id].tsx` (688 LOC) | — | один файл на обе платформы, без гидрационного гейта |

Холодный `/trips` рендерит настоящий `PublicTripsCatalog` синхронно:
`app/(tabs)/trips/index.tsx:4` импортирует каталог, чей query-loading branch
находится в `components/trips/PublicTripsCatalog.tsx:176`. Немедленный
`React.lazy` раньше оставлял pending boundary для синхронного Expo
`renderToString`; начальный HTML не содержал каталога, а клиент восстанавливал
прерванный серверный блок (#864). SEO и владельцы loading/content/error
остаются прежними. Постоянный `__tests__/app/tripsColdRender.test.tsx`
проверяет свежий настоящий route/RNW/query/theme/locale/Head до любого await
и гидратацию его серверного HTML; инфраструктурные web/font/navigation
адаптеры перечислены в `__tests__/app/tripsStaticRender/`. Это не заменяет
проверку полного ExpoRoot/Metro export и source-pinned приёмку: guest390
light/dark × RU/BE/UK/PL/EN, все состояния каталога и обязательный реальный
A-create/B-view/apply/cancel/my flow. Исторические #938/#864 gates сохранены;
перенос стоимости cold chunks измеряется после rollout.

Отдельный начальный state (#864, повторная production-проба): реальный
`components/layout/AppProviders.tsx:136` использует
`PersistQueryClientProvider` с `queryPersistenceOptions`, а клиент создаётся
`createOptimizedQueryClient`. Пока идёт restore (на SSR effects ещё не
выполнялись), запрос имеет `status=pending`, `fetchStatus=idle`,
`data=undefined`; `isLoading` тогда false. Каталог проверяет `isPending`
(`PublicTripsCatalog.tsx:61,79,176`), поэтому restore и новый paused-offline
ключ сохраняют loading без ложного empty/старых карточек/контролов.
Подтверждённые пустые данные, populated/error и cached offline данные
сохраняют прежние ветки. Fixture использует настоящий persisted provider,
production client factory/options и удерживает только empty-cache чтение
AsyncStorage: до его завершения нет API-запросов. RED исходного `isLoading`
и GREEN `isPending` сохраняются отдельно от предыдущего lazy-regression;
простой `QueryClientProvider` не доказывает production restore-контракт.

`e2e/trips-cold-hydration.spec.ts` входит только в production-smoke,
а холодный unit-fixture остаётся в обычном regression. На production
приёмка требует `TRIPS_EXPECTED_SOURCE_SHA` с полным SHA отревьюенного
коммита; значение сверяется с `.build-source.json` до и после сценария.
Удержанные JS/API GET завершаются до снятия interception; raw route errors
сохраняются и запрещают PASS вместе с console/page/request errors.

Два разных гидрационных хука, не взаимозаменяемые:

- `community.tsx` использует `useWebHydrationGate()` (`hooks/useWebHydrationGate.ts`) —
  отложенное раскрытие через `setTimeout(delayMs)` + `requestAnimationFrame`,
  с `startTransition`; таймер несущий, rAF только ускорение;
- `[id].tsx` использует `useHydrationReady()` (`hooks/useHydrationReady.ts`) —
  `false` на SSR и первом web-рендере, `true` сразу после коммита. Здесь он
  не «ждёт кадр ради CLS», а гасит парсинг `params.id`: `tripId` до гидрации
  равен `NaN`, и вместо `PublicTripDetail` рисуется спиннер.

Резерв под нижним доком сделан по-разному намеренно:

- web (`[id].tsx`, `plan/create.tsx`): CSS-переменные —
  `calc(max(var(--mt-dock-h, 0px), var(--mt-keyboard-inset, 0px)) + 24px)`
  в `contentContainerStyle.paddingBottom`;
- native (`[id].native.tsx`): отдельный пустой `View`
  (`testID="trip-detail-bottom-reserve"`, `pointerEvents="none"`), потому что
  `padding` у `contentContainer` на Android не давал докрутить до CTA. Высота
  переключается с `tabBarHeight + insets.bottom` на фактический
  `rootBottomOverlap` при открытой клавиатуре. Плюс `keyboardShouldPersistTaps="handled"`:
  без него первый тап по кнопке отправки заявки только прятал клавиатуру.

`TripsPageSeo` (`components/trips/TripsPageSeo.tsx`, 71 LOC) стоит на всех
web-роутах, рендерится только при `useIsFocused()`, строит `canonical` через
`buildCanonicalUrl` и заголовок `<label> | Metravel`.

## Ключевые компоненты

```
/trips            → PublicTripsCatalog
                     ├─ PublicTripFilters
                     ├─ PublicTripCard × N
                     └─ SafetyNotice
/trips/:id        → PublicTripDetail
                     ├─ TripStatusBadge
                     ├─ reveal-блок (место встречи + TripTelegramGroupCard)
                     ├─ OrganizerApplicationsPanel   (только isOwner)
                     └─ TripApplyForm                (только не-владелец, status=open)
/trips/my         → MyTripsDashboard
                     ├─ MyCreatedTripsList role=organized|participating
                     ├─ MyApplicationsList
                     └─ TripNotificationsList
/trips/community  → CommunityRoutesCatalog → TripPlanCard × N
/trips/plan/create→ TripCreateForm
/trips/plan/:id   → PlannedTripScreen (табы route|people|export|more)
                     ├─ route : RouteBuilder  (контейнер-владелец черновика точек;
                     │           │   хуки: useRoutePointDraft, useTripRouteFileBranch,
                     │           │   useTripRouteRebuild, useTripRouteSave,
                     │           │   useTripRouteElevationRefresh, useRouteSiteSearch)
                     │           ├─ RouteBuilderLayout  (stack | mapFirst → RouteBuilderMobile)
                     │           ├─ TripPlanRouteMap(.web)
                     │           ├─ RouteTransportSection → TripBikeTypeControl
                     │           ├─ RoutePointsSection
                     │           │    ├─ RouteOrderSuggestion (useRouteOrderSuggestion)
                     │           │    ├─ RoutePointRow × N (useRoutePointDrag)
                     │           │    └─ RoutePointAddForm
                     │           ├─ RoutePointEditForm
                     │           ├─ RouteSummaryBar
                     │           ├─ RouteSaveSection
                     │           ├─ RouteElevationProfile (safeLazy)
                     │           └─ TripRouteDownloadButtons
                     ├─ people: TripParticipantsList, TripRsvpControl,
                     │          TripInvitePanel, TripSuggestPointForm,
                     │          TripSuggestionsPanel, TripTelegramGroupCard,
                     │          TripChatPanel
                     ├─ export: TripRouteExportMenu → TripRouteDownloadButtons
                     └─ more  : TripReportForm, TripRatingPanel
```

| Файл | LOC | Зона ответственности |
| --- | --- | --- |
| `components/trips/planning/RouteBuilder.tsx` | 799 | контейнер конструктора после распила #1825: владеет черновиком точек, картой, превью и шаблонами; остальное — в модулях ниже. Ниже порога 800, поэтому `guard:file-complexity:changed` для него блокирующий |
| `app/(tabs)/trips/plan/[id].tsx` | 688 | экран поездки: шапка, owner-редактор метаданных, табы планировщика, удаление |
| `components/trips/planning/TripPlanRouteMap.web.tsx` | 661 | Leaflet/React-Leaflet карта конструктора на web, слои, fullscreen |
| `components/trips/planning/TripCreateForm.tsx` | 653 | форма создания поездки, yup-валидация, prefill из travel |
| `components/trips/MyCreatedTripsList.tsx`, `components/trips/myCreatedTripsLayout.ts` | 535 + 41 | список моих поездок (организую/участвую), фильтры, удаление и общий responsive-контракт первого кадра |
| `components/trips/planning/TripReportForm.tsx` | 422 | пост-отчёт и публикация маршрута в сообщество |
| `components/trips/chat/TripChatPanel.tsx` | 409 | чат поездки |
| `components/trips/PublicTripsCatalog.tsx` | 404 | каталог: поиск, фильтры, адаптивная сетка 1/2/3 колонки |
| `components/trips/PublicTripFilters.tsx` | 391 | панель фильтров каталога |
| `components/trips/planning/useRoutePointDraft.ts` | 329 | состояние обеих форм точки (добавление и правка), ref'ы автоподстановки адреса (#1782) и переходы между формами |
| `components/trips/planning/RoutePointRow.tsx` | 393 | строка точки маршрута: ручка в левом жёлобе, шапка «номер + тип + управление», под ней текст на всю ширину карточки; на mobile — вся строка кнопка «открыть точку» плюс инлайн-редактор, на desktop — правка и удаление; длинное описание свёрнуто до трёх строк |
| `components/trips/planning/useRoutePointDrag.ts` | 305 | drag&drop точек маршрута поверх `routePointReorder` |
| `components/trips/planning/TripPlanCard.tsx` | 304 | карточка planned/community trip |
| `components/trips/PublicTripDetail.tsx` | 303 | деталь публичной поездки, reveal, гейты заявки |
| `components/trips/planning/TripPlanRouteMap.tsx` | 275 | та же карта на native: `MapPage/Map` (Leaflet в WebView) |
| `components/trips/planning/TripRatingPanel.tsx` | 249 | оценки участников после завершения |
| `components/trips/OrganizerApplicationsPanel.tsx` | 238 | решения организатора по заявкам |
| `components/trips/planning/TripInvitePanel.tsx` | 232 | приглашение участников, share-ссылки |
| `components/trips/planning/RoutePointEditForm.tsx` | 259 | форма правки точки: тип, название, координаты, описание, адресный поиск; плюс перестановка (обе раскладки) и удаление (только mapFirst); на desktop web скроллит верх формы в кадр (#1974) |
| `components/trips/planning/TripSuggestPointForm.tsx` | 221 | предложение точки участником |
| `components/trips/planning/tripPlanFormatting.ts` | 214 | метки/иконки/цвета планировщика, сводка маршрута строкой, даты |
| `components/trips/planning/RoutePointsSection.tsx` | 217 | шаг 2 панели: предложение порядка, список точек и форма добавления |
| `components/trips/planning/routePointOrder.ts` | 189 | чистая часть предложения порядка точек (#1899): доступность, тело запроса, ключ черновика, разложение перестановки в `moveItem`, строки предпросмотра, коды ошибок |
| `components/trips/planning/RouteOrderSuggestion.tsx` | 150 | блок «Предложить оптимальный порядок»: кнопка, подсказки, предпросмотр, «Применить»/«Отклонить», ошибки |
| `components/trips/planning/useRouteOrderSuggestion.ts` | 138 | состояние предложения порядка, привязанное к ключу черновика; применение через `handleReorder` |
| `components/trips/TripApplyForm.tsx` | 189 | форма «Хочу поехать» |
| `components/trips/planning/TripSuggestionsPanel.tsx` | 189 | список предложенных точек и решения |
| `components/trips/communication/TripTelegramGroupCard.tsx` | 185 | группа Telegram поездки |
| `components/trips/planning/RouteBuilderMobile.tsx` | 183 | мобильная раскладка вкладки «Маршрут» (#1691): карта фиксированной высоты блоком в потоке страницы, строка «транспорт · итог», панель — контент под ней. Своего скролла не заводит |
| `components/trips/planning/plannedTripScreen.styles.ts` | 182 | стили экрана поездки |
| `components/trips/planning/CommunityRoutesCatalog.tsx` | 176 | каталог маршрутов сообщества |
| `components/trips/MyTripsDashboard.tsx` | 167 | дашборд «Мои поездки», сегменты и счётчики |
| `components/trips/planning/RouteNearSuggestionsSlot.tsx` | 56 | #2911: отложенный блок «Рядом с маршрутом» по литеральному флагу и добавление точки из карточки; без `EXPO_PUBLIC_AI_PICKS` — `null` |
| `components/trips/planning/RouteBuilder.styles.ts` | 165 | стили конструктора |
| `components/trips/planning/useTripRouteFileBranch.ts` | 167 | файлы маршрута (ноль или несколько, #2069): чтение списка, линии всех оригинальных треков, загрузка с проверкой лимита и удаление по `routeId` плюс синхронные локи (#1824) |
| `components/trips/planning/RouteBuilderLayout.tsx` | 153 | две раскладки панели: `stack` (две колонки) и `mapFirst` (через RouteBuilderMobile); блок «Файл маршрута» — одна рамка (#1902) и стопка с полными подписями (#2053): импорт во всю ширину, GPX/KML поровну, карточки оригиналов со «Скачать»/«Удалить» (по одной на файл, #2069) |
| `components/trips/planning/TripRouteExportMenu.tsx` | 150 | экспорт: скачивание + открытие в навигаторе |
| `components/trips/planning/RouteSummaryBar.tsx` | 147 | сводка маршрута под конструктором |
| `components/trips/planning/routeBuilderPoint.ts` | 115 | чистые хелперы точки: разбор координат, формат ввода, имя из адреса, сигнатура маршрута |
| `components/trips/planning/TripParticipantsList.tsx` | 124 | участники и их RSVP |
| `components/trips/PublicTripCard.tsx` | 114 | карточка публичной поездки |
| `components/trips/TripNotificationsList.tsx` | 113 | уведомления о заявках |
| `components/trips/planning/tripRouteExport.ts` | 110 | единая сборка GPX/KML + хук состояния экспорта |
| `components/trips/planning/useTripRouteSave.ts` | 109 | сохранение маршрута: синхронный лок PUT (#1824), ошибка с подписью маршрута, догрузка оригинала |
| `components/trips/planning/RouteTransportSection.tsx` | 107 | шаг 1 панели: транспорт и тип велосипеда |
| `components/trips/planning/useTripRouteRebuild.ts` | 106 | транспорт и велопрофиль: общий лок и общая ошибка — один PATCH на переключение |
| `components/trips/planning/useTripRouteElevationRefresh.ts` | 106 | источник профиля высот, один пересчёт ORS на маршрут, подписи точек для графика |
| `components/trips/planning/useRouteSiteSearch.ts` | 95 | поиск места или путешествия сайта для формы добавления точки |
| `components/trips/MyApplicationsList.tsx` | 99 | мои заявки и отмена |
| `components/trips/planning/tripFallbackCover.ts` | 97 | детерминированная обложка-заглушка |
| `components/trips/planning/TripRsvpControl.tsx` | 97 | going/maybe/declined |
| `components/trips/planning/TripRouteDownloadButtons.tsx` | 133 | пара кнопок GPX/KML, общая для двух мест; во вкладке «Экспорт» под ними карточки оригиналов на скачивание (`TripRouteStoredFiles`, #2069); в блоке «Файл маршрута» владельца — `fill` без оригиналов (#2053), у участника во вкладке «Маршрут» — прежний компактный ряд |
| `components/trips/planning/TripRouteStoredFiles.tsx` | 188 | сохранённые исходные GPX/KML списком (#2069): карточка на файл с именем, размером, «Скачать оригинал» и (во вкладке «Маршрут») «Удалить» через подтверждение #2054 |
| `components/trips/planning/useTripRouteOriginalDownload.ts` | 53 | скачивание одного исходного GPX/KML; у каждой карточки `TripRouteStoredFiles` свой экземпляр — на вкладках «Маршрут» и «Экспорт» (#2053, #2069) |
| `components/trips/planning/TripPlanLinkedText.tsx` | 246 | автолинк в описании: на web настоящий `<a href>`, на native `onPress` |
| `components/trips/planning/RouteSaveSection.tsx` | 81 | CTA сохранения маршрута и его ошибки |
| `components/trips/planning/TripPlanLinksBlock.tsx` | 85 | блок «Ссылки» — чипы с доменами из описания поездки |
| `components/trips/planning/TripPlanCollapsibleText.tsx` | 140 | кнопка «Показать полностью» под обрезанным описанием поездки |
| `components/trips/tripFormatting.ts` | 74 | метки/цвета статусов каталога, даты, места |
| `components/trips/TripsPageSeo.tsx` | 71 | SEO-обёртка всех trips-роутов |
| `components/trips/TripStatusBadge.tsx` | 66 | бейдж статуса поездки/заявки |
| `components/trips/planning/routePointReorder.ts` | 61 | чистая арифметика переупорядочивания |
| `components/trips/publicTripCatalogUtils.ts` | 39 | сортировка (featured вперёд), поиск, признак активных фильтров |
| `components/trips/planning/TripBikeTypeControl.tsx` | 48 | выбор типа велосипеда |

Всего `components/trips/**` — 77 файлов, ~16k LOC вместе с роутами.

## Модель данных

### Публичная поездка (`api/publicTrips.ts`)

`PublicTrip`: `id`, `slug`, `title`, `coverUrl`, `region`, `tripType`,
`startDate`, `endDate`, `organizer {id,name,avatarUrl}`, `seatsTotal`,
`seatsTaken`, `status: open|full|completed`, `description`, `featured`,
`myApplicationStatus`, `isOwner`, `meetingPoint`, `contactNote`.

DTO `PublicTripDto` (snake_case): `id`, `owner`, `owner_profile`, `title`,
`description`, `start_at`, `transport_mode`, `is_public`, `seats_count`,
`start_point_name`, `start_lat`, `start_lng`, `meeting_point_hidden`,
`status: planned|active|completed`, `catalog_status`,
`going_participants_count`, `available_seats`, `featured`, `created_at`,
`updated_at`.

`owner_profile` в openapi помечен как string, фактически приходит объектом —
`ProfileField = ProfileObject | string | null`, разбор через
`profileId/profileName/profileAvatar`.

### Заявка

`TripApplication`: `id`, `tripId`, `tripTitle`, `applicant {id,name,avatarUrl,activitySummary,badges}`,
`message`, `socialLinks: string[]`, `status`, `createdAt`.

Статусы бэка → домен: `new→new`, `reviewing→pending`, `approved→approved`,
`rejected→rejected`, `canceled→cancelled` (домен пишет `cancelled` с двумя `l`,
бэк — `canceled` с одной). На бэке соцсети — три отдельных поля
`instagram/facebook/telegram`; `splitSocialLinks` раскладывает произвольный
список ссылок по этим полям эвристикой по подстроке (`instagram`, `facebook`/`fb.`,
`t.me`/`telegram`), всё нераспознанное падает в `telegram`.

### Уведомление

`TripNotification`: `kind: new_application|status_change` (выводится из
`notification_type === 'application_created'`), `tripId`, `tripTitle`,
`applicationId`, `status`, `message`, `createdAt`, `read`. Текст
`message` собирается **на клиенте** через `i18nT('errorsStatic:api.publicTrips.*')`;
`dto.body`/`dto.title` используются только как последний fallback.

### Planned trip (`api/plannedTripsTypes.ts`)

`PlannedTrip`: `id`, `slug`, `title`, `description`, `startDate`, `startTime`,
`transport: car|bike|foot|public|mixed`, `bikeType: regular|road|mountain|electric|null`,
`visibility: public|followers|private`, `seatsTotal`, `startPoint`,
`status: planning|active|completed`, `organizer`, `route: RoutePoint[]`,
`routeGeometry`, `routeSummary`, `routingState`, `participants`, `coverUrl`,
`region`, `publishedToCommunity`, `report`, `isOwner`, `myRsvp`, `createdAt`.

- `RoutePoint`: `id: string`, `type: place|custom|rest|overnight`, `name`,
  `description`, `coordinates: [lng, lat] | null`, `placeId`,
  `booking?: OvernightBooking | null`.
  Порядок домена — **[lng, lat]**, в PUT уходит раздельными `lat`/`lng`.
  `type: 'place'` существует только вместе с непустым `placeId`: в PUT он уходит
  как `point_type: 'travel'`, а бэкенд (`validate_route_point_attrs`) отклоняет
  такую точку без привязки и валит весь запрос. Поэтому «Место» ставится только
  выбором места или путешествия в поиске по сайту, а не переключателем типа
  (#1532); из формы редактирования чип «Место» скрыт для точки без `placeId`.
- `arrivalMode` (#2067, контракт бэкенда #2055): как добираются до точки от
  предыдущей — `train|flight|bus|ferry|transfer`, `null` — «как вся поездка».
  Разбор и payload — `utils/routePointArrivalMode.ts`. Полный PUT отправляет
  `arrival_mode` у каждой точки, у первой всегда `''`: пропущенный ключ бэкенд
  пишет как `''`, и любое «Сохранить маршрут» стирало бы поезд и перелёты.
  Правится полем «Как добираюсь сюда» формы точки (#2056, раздел «Переезды
  внутри поездки»); `routeSignature` учитывает его PUT-значение.
  Таблица `ROUTE_POINT_PUT_KEYS` (`api/plannedTripsRequests.ts`) держит решение
  для каждого поля `RoutePoint`: новое поле без строки в ней не компилируется, а
  jest (`plannedTripsArrivalMode.test.ts`) сверяет, что ключи реально уходят в
  тело. Так же терялись бронь (#1843) и день похода (#1845).
- `OvernightBooking` (#1843): `address`, `url`, `price`, `checkinTime` — все
  `| null`. Бронь принадлежит ИСКЛЮЧИТЕЛЬНО точке `type: 'overnight'`: тип
  главнее содержимого, поэтому смена типа снимает бронь и на экране, и в PUT.
  Единственное место правил — `utils/overnightBooking.ts` (разбор, нормализация,
  оба направления обмена) и `components/trips/planning/routeOvernightBooking.ts`
  (черновик формы, тексты ошибок, формат вывода).
  - В PUT уходят плоские ключи `address`, `booking_url`, `price`, `checkin_time`
    и ТОЛЬКО у ночёвки: `overnightBookingPayload` отдаёт остальным типам пустой
    объект. PUT маршрута атомарный, и один лишний ключ уронил бы сохранение
    всего маршрута — та же цена ошибки, что у `point_type` в #1532. Пустое
    значение текстовых полей — пустая строка (как `description` в том же
    payload), потому что на бэкенде это `blank=True, default=''` без
    `null=True`; `price` и `checkin_time` обнуляются `null`.
  - Бронь входит в `routeSignature` (`routeBuilderPoint.ts`): правка одних
    только её полей — такая же несохранённая правка, как переименование точки.
    Без этого кнопка «Сохранить маршрут» не появлялась бы вовсе
    (`routeBuilderCta.visible`), а `handleSave` уходил бы в ранний возврат.
  - `url` проходит общий контракт внешних ссылок
    (`normalizeHttpOrInternalUrl`, #1494): голому `booking.com/…` дописывается
    `https://`, `javascript:`/`ftp:` не проходят ни из формы, ни из базы.
    В строке точки ссылка рисуется настоящим анкором через
    `buildTripPlanLinkProps`, а не текстом с `onPress`.
  - `price` принимает числа 0…99 999 999,99 с точностью до сотых и запятую
    или точку. `checkinTime` отображается как ЧЧ:ММ.
  - #4702 и #5369. Лишь при объявленном списке `overnight_currency_codes`
    владелец выбирает код при известной цене. В этом режиме PUT передаёт
    `overnight_currency_version: 1` и явную `currency` (код или null) для
    каждой ночёвки. Без списка остаётся старый PUT только для маршрутов
    без сохранённой валюты. Смена владельца, конфликт и неполное подтверждение
    не должны сбрасывать черновик. Повтора в старом формате нет.
    Перед отправкой v1 приложение сверяет текущие валюты и цены с исходным
    планом отдельным GET без кэша. При несовпадении PUT не отправляется.
    При отключении записи и наличии сохранённых кодов остаются просмотр
    и печать. Изменить валюту можно после восстановления поддержки сервера.
  - Экран и печать суммируют стоимость в сотых по каждому коду отдельно.
    Ночёвки без цены и с ценой без валюты учитываются отдельными счётчиками.
- `RouteSummary`: `distanceKm`, `durationMin`, `elevationGainM`, `stopsCount`,
  `provider?`, `updatedAt?`.
- `RoutingState`: `provider`, `isOptimal`, `fallbackReason`, `warnings[]`.
- `TripRouteElevation`: `status: ready|degraded|unavailable`, `provider`,
  `ascentM`, `descentM`, `preview: ParsedRoutePreview|null`, `geometry`, `calculatedAt`.
- `TripParticipant` = `TripPerson` + `rsvp: going|maybe|declined|invited` +
  `role: organizer|participant`.
- `TripReport`: `summary`, `photoUrls`, `gpxUrl`, `visitedPlaceIds`, `published`,
  `publishedAt`.
- `TripGearItem` (`api/plannedTripsGear.ts`, #1839): `id`, `title`,
  `category: documents|clothing|footwear|electronics|hygiene|food|first_aid|other`,
  `status: buy|owned|packed`, `sortOrder`. Живёт отдельным ресурсом, а не полем
  поездки: чеклист приватный, читается только владельцем и участником с ответом
  «еду», и в общий `PlannedTrip` не попадает. Незнакомые `status`/`category` с
  бэка деградируют в `buy`/`other` — потерянная из списка вещь опаснее вещи в
  «Другом».

## Что реально возвращает API публичных поездок и чего в нём НЕТ

Это главная ловушка фичи: доменный тип `PublicTrip` шире реального ответа, и
несколько его полей **всегда** захардкожены в `mapTrip` (`api/publicTrips.ts:250`).

| Поле `PublicTrip` | Что приходит из `/api/public-trips/` | Реальное значение |
| --- | --- | --- |
| `coverUrl` | ничего | **всегда `null`** — «BE-каталог не отдаёт обложку»; UI подставляет `getTripFallbackCover` |
| `endDate` | ничего | **всегда `null`** — каталожный сериализатор не отдаёт конец поездки, поэтому `formatTripDates` печатает одну дату |
| `myApplicationStatus` | ничего | **всегда `null`**, даже на детали; статус своей заявки экран достаёт из отдельного `useMyTripApplications()` и сопоставляет по `tripId` |
| `isOwner` | ничего | **всегда `false`** из API; владение вычисляет `usePublicTrip` в `select` — сравнение `trip.organizer.id` с `authStore.userId` |
| `contactNote` | ничего | **всегда `null`** — контактной заметки в ответе нет вообще |
| `slug` | ничего | `String(dto.id)` — это не slug, роутинг идёт по числовому id |
| `region` | `start_point_name` | это точка старта, отдельного поля региона нет |
| `tripType` | `transport_mode` | тип поездки = способ передвижения |
| `startDate` | `start_at` (ISO с офсетом) | приводится к локальному календарному дню через `parseTripDateTime` (#1313) |
| `seatsTaken` | `going_participants_count` или `seats_count − available_seats` | второй путь — вычисление, не факт бэка |
| `meetingPoint` | `start_point_name` + `start_lat`/`start_lng` | склейка `«имя · lat, lng»`; для анонима координаты `null` и `meeting_point_hidden=true` → поле `null` (post-approval reveal #410) |
| `featured` | `dto.featured ?? false` | комментарий в интерфейсе говорит «поля ещё нет в BE-сериализаторе», комментарий в `mapTrip` — что поле пришло с commit 3d7f4f2; расхождение внутри одного файла |

Следствия в UI:

- деталь публичной поездки ходит **без** `skipAuth` (`fetchPublicTrip`), иначе
  бэк не раскроет место встречи; каталог, наоборот, идёт с `skipAuth: true`;
- заявки на конкретную поездку запрашиваются как `/trip-applications/?trip=<id>&perPage=100`
  и **повторно** фильтруются на клиенте по `tripId`;
- `TripApplicant.activitySummary` всегда `null`, `badges` всегда `[]` —
  «сводка активности» и бейджи заявителя в панели организатора не наполняются.

Аналогичные дыры на стороне planned trips:

| Поле | Где | Значение |
| --- | --- | --- |
| `region` | `mapTrip` (planned) | **всегда `''`** — фильтр по региону в `MyCreatedTripsList` строит опции из `trip.region` и потому остаётся пустым |
| `publishedToCommunity` | `mapTrip` | **всегда `false`** |
| `report` | `mapTrip` | **всегда `null`**; отчёт виден только в ответе мутации `submitTripReport`, после рефетча теряется |
| `startPoint` | `mapTrip` | **всегда `null`**, хотя при создании отправляется |
| `visibility` | `mapTrip` | `dto.is_public ? 'public' : 'private'` — значение `followers` из БД получить невозможно |
| `route`, `routeGeometry`, `routeSummary`, `routingState`, `participants`, `coverUrl` | `mapCommunityTrip` | **пусты/`null` по построению** — в каталоге сообщества маршрута нет |
| `RouteTemplate.points` / `.transport` | `mapTemplate` | `points: []`, `transport: 'car'` захардкожены; «Применить шаблон» ставит пустой маршрут |
| `report.photoUrls` | `submitTripReport` | **всегда `[]`** — форма загружает фото, ответ их не возвращает |

До завершения личного запроса панель резервирует декоративный слот «Место» из
`MY_TRIP_LOCATION_FILTER_LAYOUT`. Непустые регионы занимают тот же слот:
заголовок и вертикальная область высотой одной кнопки 44 px, содержащая все
варианты с доступной прокруткой и фокусом. Подтверждённый ответ без регионов
убирает слот; он не изображает работающий фильтр во время загрузки.

Фильтры `CommunityTripsFilters.minDistanceKm`/`maxDistanceKm` объявлены в типе и
входят в ключ запроса, но `fetchCommunityTrips` кладёт в query только
`content_type`, `transport_mode` и `region`; данных о расстоянии в
`mapCommunityTrip` тоже нет. Работают эти фильтры только в mock-ветке
(`matchesCommunity`).

### Эндпоинты

Публичные поездки:

| Функция | Метод и путь | Примечание |
| --- | --- | --- |
| `fetchPublicTrips` | `GET /public-trips/?perPage=100[&region&type&status]` | `skipAuth`, фильтрация server-side (#407) + defensive `matchesFilters` на клиенте |
| `fetchPublicTrip` | `GET /public-trips/{id}/` | с токеном ради reveal |
| `fetchMyApplications` | `GET /trip-applications/?perPage=100` | queryset scoped по applicant |
| `fetchTripApplications` | `GET /trip-applications/?trip={id}&perPage=100` | + клиентский фильтр |
| `fetchTripNotifications` | `GET /trip-notifications/?perPage=100` | |
| `submitApplication` | `POST /trip-applications/` `{trip,message,instagram,facebook,telegram}` | 400 с текстом `application already exists for this trip` распознаёт `isDuplicateTripApplicationError` |
| `cancelApplication` | `PATCH /trip-applications/{id}/ {status:'canceled'}` | |
| `decideApplication` | `PATCH /trip-applications/{id}/ {status:'approved'\|'rejected'}` | |

Планировщик:

| Функция | Метод и путь | Примечание |
| --- | --- | --- |
| `fetchMyPlannedTrips` | `GET /trips/planned/me/` | голый массив, не пагинация |
| `fetchPlannedTrip` | `GET /trips/planned/{id}/` | |
| `fetchCommunityTrips` | `GET /public-trips/?content_type=community_route[&transport_mode&region]` | `skipAuth`; тот же URL, что каталог |
| `createTrip` | `POST /trips/planned/` | `is_public`, `max_participants`, `transport_mode`, `start_*`, `create_telegram_group` |
| `updatePlannedTrip` | `PATCH /trips/planned/{id}/` | метаданные + обложка |
| `updatePlannedTripTransport` | `PATCH /trips/planned/{id}/ {transport_mode}` | перестраивает маршрут на бэке |
| `updatePlannedTripBikeType` | `PATCH /trips/planned/{id}/ {bike_type}` | меняет профиль ORS, отдельный rebuild не нужен |
| `updateTripRoute` | `PUT /trips/planned/{id}/route/ {points[]}` | `order` 1-based, см. ловушки |
| `optimizeRouteOrder` (`api/routeOrderOptimization.ts`) | `POST /routing/optimize/ {points[{lat,lng}], transport_mode, bike_type?}` | #1899 поверх контракта v1 бэка #1951: `IsAuthenticated`, 3–50 точек, лимит 5/мин на пользователя; ответ `order` — перестановка индексов с закреплёнными первой и последней точкой, клиент принимает только её; ничего не пишет в поездку |
| `deletePlannedTrip` | `DELETE /trips/{id}/` | путь **без** `planned` |
| `setRsvp` | `POST /trips/planned/{id}/rsvp/ {status:'accepted'\|'declined'}` | затем повторный `fetchPlannedTrip` |
| `inviteParticipants` | `POST /trips/planned/{id}/invite/ {user_ids}` | |
| `fetchTripSuggestions` | `GET /trip-route-suggestions/?trip={id}` | |
| `suggestPoint` | `POST /trip-route-suggestions/` | `travel` = `placeId` |
| `decideSuggestion` | `PATCH /trip-route-suggestions/{id}/ {status,rejection_reason}` | |
| `submitTripReport` | `POST /trips/{id}/complete/` | затем `fetchPlannedTrip` и ручная сборка `report` |
| `fetchRouteTemplates` | `GET /trips/route-templates/` | |
| `fetchTripRouteElevation` | `GET /trips/{id}/route-summary/` | требует токен |
| `refreshTripRouteElevation` | `POST /trips/{id}/route-summary/ {provider:'ors',force_refresh:true}` | owner-only |
| `listPlannedTripRouteFiles` | `GET /trips/planned/{id}/routes/` | #1496, #2069; до 10 файлов по `sort_order, id`, owner-only |
| `uploadPlannedTripRouteFile` | `POST /trips/planned/{id}/routes/` (multipart `file`) | всегда создаёт новую запись (201); на 10 файлах — 400 |
| `downloadPlannedTripRouteFileBlob` | `GET /trips/planned/{id}/routes/{routeId}/download/` | отдаёт ровно загруженные байты |
| `deletePlannedTripRouteFile` | `DELETE /trips/planned/{id}/routes/{routeId}/` | 204 |
| `fetchTripGear` | `GET /trips/planned/{id}/gear/` | #1839; владелец или участник `going`, без пагинации |
| `addTripGearItem` | `POST /trips/planned/{id}/gear/ {title,category}` | owner-only, 201 одним объектом |
| `applyTripGearTemplate` | `POST /trips/planned/{id}/gear/ {template:'hiking'}` | тело ровно из одного поля; возвращает ТОЛЬКО созданные позиции, на повторе — `[]` |
| `updateTripGearItem` | `PATCH /trips/planned/{id}/gear/{itemId}/ {status}` | owner-only |
| `deleteTripGearItem` | `DELETE /trips/planned/{id}/gear/{itemId}/` | 204, owner-only |

### Исходные файлы маршрута (фаза 2 импорта, #1496; список — #2069)

У поездки хранится **ноль или несколько** исходных GPX/KML
(`api/plannedTripRoutes.ts`, backend-контракт #1493/#1840): до
`PLANNED_TRIP_ROUTE_FILES_MAX = 10` файлов (`TripRouteFile.MAX_FILES_PER_TRIP`
бэкенда), список `GET .../routes/` приходит в порядке `sort_order, id`. `POST`
всегда **создаёт** новую запись (201) в конец списка и на лимите отвечает 400 —
замены на бэкенде нет; `DELETE .../routes/{routeId}/` удаляет ровно один файл.
Хранилище доступно только владельцу поездки: участник получает 403, аноним — 401,
и `usePlannedTripRouteFiles` трактует 401/403/404/501 как «оригиналов нет»
(`[]`), а не как ошибку экрана. До #2069 фронт сводил список к `files[0]`: второй
загруженный файл не видели ни карта, ни «Файл маршрута», а «Скачать»/«Удалить»
работали с первым.

Что делает фронт:

1. `TripRouteImportPanel` вместе с текстом файла получает от пикера сам файл
   (`upload`: `File` на web, кэш-копия `{uri,name,type}` на native) и отдаёт его
   наверх при «Заменить»/«Добавить»/«Только трек на карту»;

   Режимов применения три (`TripRouteImportMode`). «Заменить» и «Добавить»
   сводят трек к точкам маршрута и тратят общий бюджет
   `TRIP_ROUTE_IMPORT_DRAFT_MAX_POINTS = 50`; «Только трек на карту»
   (`originalOnly`, #1842) отдаёт наверх **нетронутый** черновик и грузит один
   оригинал. Ветка стоит первой в `buildImportedRouteDraft`, до всей арифметики
   бюджета, поэтому отказ `capacity` в этом режиме недостижим при любом
   состоянии маршрута. Точки не изменились — значит `hasUnsavedRouteChanges`
   остаётся прежним (он сравнивает **сигнатуры** точек, не ссылки), и
   «Сохранить маршрут» уходит одной загрузкой файла без лишнего
   `PUT .../route/`; сама кнопка при этом появляется, `routeBuilderCta`
   показывает её и по одному `hasPendingOriginal`. Отказ `capacity` в двух
   других режимах предпросмотр не закрывает, поэтому подсказка
   `error.capacityHint` и кнопка режима видны рядом с сообщением;

   **Ни один режим прежние файлы не удаляет** (#2069): файл во всех трёх
   режимах **добавляется** к сохранённым. «Заменить» заменяет точки маршрута, а
   не исходники: удалить оригинал необратимо, поэтому это делает только его
   «Удалить» с подтверждением (#2054), а не побочный эффект «Сохранить
   маршрут»; и какой из нескольких файлов «заменять», однозначно не сказать —
   у trip 47 трёхпетлевой KML и GPX по дням законно живут вместе. Пока у поездки
   есть сохранённые файлы, предпросмотр говорит это прямо
   (`original.appendHint`, testID `trip-route-import-original-append-hint`), а
   список сохранённых остаётся видим и пока новый файл ждёт сохранения;

2. `RouteBuilder.handleSave` сначала сохраняет точки `PUT /route/`, затем грузит
   оригинал — так файл и точки не расходятся. Отказ загрузки не откатывает точки:
   показывается ошибка, файл остаётся выбранным, повтор — тем же «Сохранить
   маршрут». На лимите (`storedRouteFiles.length >= PLANNED_TRIP_ROUTE_FILES_MAX`)
   `useTripRouteFileBranch.uploadPendingOriginal` multipart не отправляет вовсе:
   бэкенд всё равно ответил бы 400, а общий `original.uploadError` обещал бы
   ретрай, который не пройдёт никогда. Вместо него — `original.limitError`
   «удалите лишний трек»; файл остаётся выбранным, и после удаления то же
   «Сохранить маршрут» его догрузит. Успешная загрузка дописывает файл в конец
   кэша списка (`useUploadPlannedTripRouteFile`), удаление убирает из него ровно
   свой `routeId` (`useDeletePlannedTripRouteFile`), затем список
   перечитывается;
3. `usePlannedTripOriginalTracks` (`useQueries`, по запросу на файл) скачивает
   каждый исходник и разбирает его тем же `parseRouteFilePreviews`, что и фаза
   1; `buildOriginalTrackGeometry` (`tripOriginalTrack.ts`) переносит **все**
   точки трека, обрезая только выше защитного потолка
   `ORIGINAL_TRACK_MAX_DISPLAY_POINTS = 12000` на файл. Файл с несколькими
   `<trk>`/`<LineString>` даёт **список сегментов**, по одному на непрерывную
   линию (#1847): склейка в одну ломаную рисовала между несмежными треками
   прямую, которой в файле нет. Разрыв ищется общим для проекта
   `splitRouteLineSegments` (им же режет линии карта статьи), поэтому пауза
   записи внутри одного `<trk>` рвёт линию так же, как граница треков. Потолок —
   общий бюджет файла, он делится между сегментами пропорционально их длине,
   каждому резервируются его концы; число самих линий ограничено
   `ORIGINAL_TRACK_MAX_SEGMENTS = 500` на файл (карта встаёт на слоях, а не на
   точках), сверх потолка рисуются самые длинные из них. Трек кэшируется на файл
   (`plannedTripRouteTrack(tripId, routeId, revision)`), поэтому добавление или
   удаление соседнего файла остальные не перекачивает. Хук отдаёт линии всех
   файлов **одним списком** в порядке файлов (`combine`); файл, который ещё
   качается или не скачался, линий не добавляет и соседей не прячет. Сумма
   линий всех файлов проходит тот же общий потолок карты
   (`limitOriginalTrackSegmentsForDisplay`: 12 000 точек и 500 линий на карту,
   а не на файл), иначе 10 файлов у своих потолков дали бы 120 000 точек;
4. `TripPlanRouteMap` рисует эти сегменты **отдельным слоем** поверх линии
   маршрута: на web — `Polyline` на каждый сегмент, на native — поле payload
   `originalTrackSegments` (`Map.ios.tsx` → `Map/nativeMapHtml.ts`). Сегменты
   разных файлов не склеиваются ни между собой, ни с сегментами своего файла.
   Легенда остаётся одна на весь слой оригиналов; точки маршрута и
   `routeGeometry` не подменяются;
5. Сохранённые файлы показывает `TripRouteStoredFiles` — **карточка на файл**:
   имя (до двух строк), размер, «Скачать оригинал» (native — «Поделиться
   оригиналом») и, во вкладке «Маршрут», «Удалить оригинал». Один компонент на
   два места: блок «Файл маршрута» вкладки «Маршрут» (`TripRouteImportPanel`,
   `testIDPrefix="trip-route-import"`, #2053) и вкладка «Экспорт»
   (`TripRouteDownloadButtons`, `trip-route-export`, только скачивание, под
   рядом GPX/KML — прежняя строка «Исходный файл маршрута: …» и кнопка
   «Оригинал» в ряду ушли вместе со сводкой к одному файлу). У каждой карточки
   свой `useTripRouteOriginalDownload`, поэтому «скачивается» и ошибка
   скачивания относятся к её файлу. Байты приходят те же, что были загружены, в
   отличие от кнопок GPX/KML, которые собирают файл заново из текущих точек;
6. «Удалить оригинал» в карточке (`danger-outline`, иконка `trash-2`) только
   открывает `ConfirmDialog` «Удалить оригинальный файл?»: `DELETE` файла по его
   `routeId` (`useDeletePlannedTripRouteFile`) уходит лишь из «Удалить» окна
   (#2054). Окно одно на список и привязано к id файла: пропал этот файл из
   списка, пока окно открыто, — окно закрывается, ничего не удалив, и соседний
   файл не удаляется. Удаление одно за раз: синхронный лок `useTripRouteFileBranch`
   (#1824) глушит повтор подтверждения в одном тике, а пока идёт `DELETE` одного
   файла, «Удалить» остальных выключены и занята только его
   (`removingRouteFileId` из `variables` мутации). Отказ показывает
   `original.removeError`, и повтор снова идёт через подтверждение.

Смежные: `GET/POST /trips/{id}/chat/`, `.../messages/` (`api/tripChat.ts`),
`GET/POST /trips/{id}/telegram-group/` и invite-link (`api/tripTelegramGroup.ts`).

### Чеклист снаряжения (#1839)

Блок живёт во вкладке «Ещё» экрана `/trips/plan/:id`, после отчёта и рейтинга
(`components/trips/planning/TripGearChecklist.tsx`, макет
`docs/features/trips-packing-checklist-mock.md`). Правила без рендера —
`tripGearRules.ts`: цикл статуса `купить → есть → взято`, группировка по
категориям фиксированным порядком макета, прогресс считает только `packed`.

Три вещи, которые тут легко сделать неправильно:

- **Мок-фолбэка нет намеренно.** 404/501 показывают «Чеклист снаряжения пока
  недоступен», а не выдуманные вещи: по фальшивому списку человек собрался бы в
  поход. Это прямое требование Task Contract #1839.
- **Кнопка «Повторить» появляется только там, где повтор что-то меняет** — на
  сорванном чтении. 401/403/404/501 и отказ записи её не получают: запись
  чинится тем же тапом по чипу.
- **Повтор шаблона — не ошибка.** Бэк сверяет названия без учёта регистра и
  пробелов и возвращает пустой массив, когда добавлять нечего; клиент в этом
  случае не трогает кэш и пишет «Все вещи из шаблона уже в списке».

Статус переключается оптимистично (`useUpdateTripGearItem`), с откатом на
ошибке: чип обязан отвечать на тап мгновенно, а полный рефетч после каждого
PATCH возвращал бы список на кадр в прежнее состояние.

### Mock-фолбэк

`api/publicTrips.ts` и `api/plannedTripsRequests.ts` используют один флаг
`EXPO_PUBLIC_TRIPS_MOCK` через `resolveDevMockFlag`. `shouldFallbackToMock`
возвращает `true` при явном флаге, иначе только в `__DEV__` и только для
`ApiError` со статусом `0|404|501`. В production-сборке фолбэка нет.
Высоты маршрута намеренно не мокаются (`unavailableRouteElevation`).

## React Query ключи и клиентский стейт

`api/queryKeys.ts:111–147`:

| Хук | Ключ | Файл |
| --- | --- | --- |
| `usePublicTrips(filters)` | `['public-trips', filters]` | `hooks/usePublicTripsApi.ts` |
| `usePublicTrip(id)` | `['public-trip', id]` | там же, `select` дописывает `isOwner` |
| `useMyTripApplications()` | `['trip-applications','me']` | `enabled: isAuthenticated` |
| `useTripApplications(id)` | `['trip-applications','trip', id]` | |
| `useTripNotifications()` | `['trip-notifications']` | `enabled: isAuthenticated` |
| `useMyPlannedTrips()` | `['planned-trips','me']` | `hooks/usePlannedTripsApi.ts` |
| `usePlannedTrip(id)` | `['planned-trip', id]` | `enabled: authReady && id`, `select` пересчитывает `isOwner` |
| `useCommunityTrips(filters)` | `['community-trips', filters]` | |
| `useTripRouteElevation(id)` | `['trip-route-elevation', id]` | `enabled: isAuthenticated && …` |
| `useRouteTemplates()` | `['route-templates']` | `staleTime` 1 час |
| `useTripSuggestions(id)` | `['trip-suggestions', id]` | |
| `useTripGear(id, enabled)` | `['planned-trip-gear', id]` | `hooks/useTripGearApi.ts`; `enabled` = владелец или участник `going`, `staleTime` 1 минута |
| чат / Telegram | `['trip-chat', id]`, `['trip-chat-messages', threadId]`, `['trip-telegram-group', id]` | |

`staleTime` trips-запросов — 5 минут (у шаблонов — 1 час). В
`usePlannedTripsApi.ts` повторяются только сетевые ошибки, HTTP 408 и 5xx:
максимум 2 повтора после первого запроса. Остальные 4xx, отмена запроса и
локальный таймаут не повторяются. На детали планируемой поездки HTTP 404
показывает «Поездка не найдена», HTTP 429 — локализованную просьбу подождать.
Политики других trips-хуков этой правкой не меняются.

Инвалидации:

- `useSubmitApplication` → `setQueryData(publicTrip(id))` со статусом заявки,
  инвалидирует `tripMyApplications` и `publicTripsAll`;
- `useCancelApplication` → оптимистично помечает заявку `cancelled` в
  `tripMyApplications`, откат по `onError`, затем сброс статуса в `publicTrip`;
- `useDecideApplication` → оптимистично меняет статус в `tripApplications(tripId)`,
  на `onSettled` инвалидирует `publicTrip`, `publicTripsAll`, `tripMyApplications`;
- `syncUpdatedPlannedTrip` (общая для update/transport/bikeType) →
  `setQueryData(plannedTrip)`, инвалидация `tripRouteElevation`, `plannedTripsAll`,
  `publicTripsAll`, `communityTripsAll`. Намеренно **не** инвалидирует
  `plannedTripsMine` отдельно: `plannedTripsAll` — его родительский ключ, двойная
  инвалидация отменяла и перезапускала тот же активный рефетч;
- `useUpdateTripRoute` → `setQueryData(plannedTrip)` + `tripRouteElevation` +
  `plannedTripsMine`;
- `useDeletePlannedTrip` → `cancelQueries` по `plannedTrip(id)`, затем
  инвалидация с `refetchType: 'inactive'`, чтобы удалённая поездка не рефетчилась;
- `useRefreshTripRouteElevation` → `setQueryData(tripRouteElevation)` +
  инвалидация `plannedTrip` (пересчёт переписывает сводку и обнуляет геометрию).

Клиентский стейт: **выделенного Zustand-store у trips нет**. Из глобального
используется только `stores/authStore` (`userId`, `isAuthenticated`, `authReady`).
Всё остальное — локальный `useState`:

- `PlannedTripScreen`: активная вкладка, режим редактирования, `editValues`,
  подтверждение удаления, `persistedTransportRef`, `editDeeplinkConsumedRef`;
- `RouteBuilder`: черновик `route`, формы добавления/редактирования точки,
  поиск по сайту, `transportMutationLockedRef`, `elevationRefreshKeyRef`;
- `PublicTripsCatalog`: `filters`, `searchQuery`, раскрытие интро;
- `PublicTripDetail`: `justSubmitted` + согласие через
  `useActionConsent(CONSENT_TYPES.CONTACT_EXCHANGE)`.

## Поток: каталог → деталь → заявка → одобрение → чат и место встречи

```mermaid
sequenceDiagram
    participant U as Участник
    participant C as PublicTripsCatalog
    participant D as PublicTripDetail
    participant API as /api
    participant O as Организатор

    U->>C: /trips
    C->>API: GET /public-trips/ (skipAuth)
    C-->>U: sortPublicTrips: featured вперёд, затем startDate
    U->>D: /trips/:id
    D->>API: GET /public-trips/{id}/ (с токеном)
    D->>API: GET /trip-applications/ (свои заявки)
    D-->>U: место встречи скрыто (lockedBox)
    U->>D: TripApplyForm
    D->>API: POST /trip-applications/
    D-->>U: trip-apply-confirmation
    O->>API: GET /trip-applications/?trip=id
    O->>API: PATCH /trip-applications/{id}/ {approved}
    U->>D: повторный вход
    D->>API: GET /public-trips/{id}/ уже с раскрытыми координатами
    D-->>U: ack «Понятно» → место встречи + TripTelegramGroupCard
```

Детали гейтов в `PublicTripDetail`:

- `effectiveApplicationStatus = trip.myApplicationStatus ?? myApplicationForTrip?.status ?? null`
  — первый операнд всегда `null` (см. выше), реально работает второй;
- `revealed = approved || isOwner`; при `revealed` и наличии `meetingPoint`/`contactNote`
  участник (не владелец) сначала один раз подтверждает ответственность
  (`trip-contact-ack`), и только потом видит блок `trip-reveal`;
- `canApply = !isOwner && status === 'open' && !alreadyApplied`;
  пока грузятся свои заявки, показывается `trip-apply-status-loading`, чтобы не
  предложить форму тому, кто уже подавал;
- неавторизованному показывается CTA на `/login`.

## Поток: планирование

Создание (`/trips/plan/create` → `TripCreateForm`):

1. экран сам гейтит доступ: `authReady` → спиннер, `!isAuthenticated` →
   `trip-create-auth-gate` со ссылкой `buildLoginHref({redirect, intent:'plan-trip'})`;
2. `initialValues` = `buildTripPlanPrefill(params)` — prefill из статьи travel:
   `buildTripPlanCreateHref` кладёт в query `source=travel`, `sourceTravelId`,
   `sourceTravelTitle`, `sourceTravelUrl`, `sourceTravelDescription`; заголовок
   и описание обрезаются по словам (`TITLE_MAX 96`, `DESCRIPTION_MAX 420`);
3. дефолтная дата — `getDefaultTripStartDate()`: ближайшая суббота (если сегодня
   суббота, то следующая);
4. валидация yup: `seatsTotal` 1..50, `visibility ∈ {public, private}`;
5. `useCreateTrip` → `POST /trips/planned/` → `router.replace('/trips/plan/{id}')`;
   при `visibility === 'public'` дополнительно инвалидируется `publicTripsAll`;
6. **приём точек маршрута** (#3298, #3416 п.1). Форма может прийти с точками, и тогда после создания
   поездки они сохраняются её маршрутом вторым запросом — тем же, что у конструктора
   (`useUpdateTripRoute` → `PUT /trips/planned/{id}/route/`); только после него открывается поездка.
   Источников два, оба читает экран `plan/create.tsx`:
   - **черновик плана ассистента** — `?source=plan&draft=<id>`: план лежит в `AsyncStorage`
     (`utils/tripPlanDraft.ts`: одна запись, сутки), в адресе только идентификатор. Форма получает
     название, описание по дням и дату окончания (`buildTripPlanPrefillFromDraft` из
     `utils/tripPlanDraftIntake.ts`), маршрут — точки в
     порядке дней с номером дня (`dayNumber`, #1845): статья — «Место» с привязкой `placeId`, квест —
     обычная точка. Черновик удаляется после сохранения маршрута. Владелец черновика — вошедший при сохранении (`owner`) либо гость: гостевой принимает и вошедший после входа, черновик одного аккаунта другой аккаунт и гость не получают, запись удаляется;
   - **одна точка материала** — параметр `sourcePoint=<lat>,<lng>` рядом с `sourceTravelTitle`
     (`buildTripPlanRoutePrefill`, там же): квест из ответа ассистента встаёт точкой маршрута
     (`buildTripPlanCreateHrefFromQuest` получает координаты карточки).
   **Три модуля — три набора зависимостей** (страж бюджета бандла, 15.11.2026). `utils/tripPlanLinks.ts`
   грузит страница статьи (`CTASection`): в нём только сборка ссылки, координаты точки —
   чистая функция `formatSourcePoint` без импортов. `utils/tripPlanDraft.ts` — хранилище черновика, из
   зависимостей один `AsyncStorage`: его грузят экран ассистента и форма. `utils/tripPlanDraftIntake.ts` —
   превращение черновика и параметра ссылки в точки маршрута и подстановку формы: его грузит только
   `plan/create.tsx`. Импорт хранилища или приёма точек из `tripPlanLinks.ts` добавил странице статьи
   лишний eager-запрос (19 при потолке 18) и остановил выкат; граф импортов держит
   `__tests__/utils/tripPlanDraft.test.ts`.
   Над кнопкой формы стоит строка «В маршрут поездки встанут N точки» (`TripRouteDraftNotice`). Если
   поездка создана, а маршрут не сохранился, вторая поездка не создаётся: кнопка отправки выключена,
   вместо неё — «Сохранить точки ещё раз» и «Открыть поездку без точек». Гость с черновиком входит и
   возвращается в ту же форму с тем же идентификатором.

Точки и порядок (`RouteBuilder`):

- источники точек: поиск по сайту (`fetchPlacesCatalog` + `fetchTravels`,
  по 6 записей, порог 2 символа, `AbortController` на каждый ввод), адресный
  поиск `AddressSearch` с вводом координат, ручной ввод имя/lat/lng/описание,
  клик по карте (`onAddPointFromMap` сразу открывает форму редактирования),
  шаблон маршрута. Все они собраны в одной форме `RoutePointAddForm`, которая
  живёт внутри секции «Точки маршрута» сразу под списком — в обеих раскладках;
- адресный поиск стоит в обеих формах точки (#1782). В добавлении выбор
  результата заполняет координаты и пустое название, сохраняя выбранный чип
  типа и уже набранные название с описанием. Форма остаётся открытой: название
  можно исправить, точка создаётся только кнопкой «Добавить точку», отмена
  оставляет маршрут прежним. Тип `place` при этом понижается до `custom` (#1532: `place` без
  `placeId` бэкенд отклоняет вместе со всем маршрутом), а название и описание в
  режиме «Место» с экрана уходят и потому не читаются. В правке тот же
  `AddressSearch` только подставляет координаты выбранного места
  (`handleEditAddressSelect`) и заполняет имя, если оно пустое, — имя
  принадлежит пользователю, а поля широты и долготы остаются ручным путём.
  Подсказки идут через свой шлюз `POST /api/routing/address-search/`
  (`useAddressLookup` → `useAddressSearchQuery`, `api/addressSearch.ts`,
  #4118/#4320/#4449), тем же слоем, что и поля «Старт/Финиш» карты; публичный
  Nominatim для автодополнения не используется. На лету — только без кириллицы;
  кириллица («Острава») ищется по Enter или кнопке «Найти» явным поиском
  `mode: "search"`, смещённым к последней точке маршрута (`focus`). Язык
  интерфейса уходит в `lang` и входит в ключ
  `queryKeys.routingAddressSearch(text, locale, mode, focus)`; контракт режимов,
  строки и состояний отказа — `docs/features/map.md` → «Клавиатура и адреса
  маршрута» и «Подсказки на лету и явный поиск адреса (#4449)»;
- раскладки две и выбирает их экран (`layout`): `stack` — две колонки на
  desktop, форма правки отдельной секцией панели; `mapFirst` — мобильная
  (#1691): карта блоком 42% высоты вьюпорта, ниже строка «транспорт · итог»,
  затем панель обычным контентом страницы. В мобильной строке точки остаётся
  один вход в правку (вся строка + карандаш), а перестановка и удаление живут в
  раскрытом инлайн-редакторе внутри карточки точки; клавиатурный и a11y-путь
  перестановки — на ручке перетаскивания (`accessibilityActions`);
- карточка точки в обеих раскладках: ручка перетаскивания в левом жёлобе, шапка
  «номер + тип + управление» одной строкой, под ней название, описание,
  координаты и бронь на всю ширину карточки. Управление в шапке — правка и
  удаление на desktop, только правка на mobile: панель `stack` шириной 380
  оставляет карточке ~356px, и прежние ручка плюс четыре иконки по 44dp
  забирали 232 из них — тексту точки доставалось ~90px, описание переносилось
  по слогам. Перестановка стрелками поэтому живёт в редакторе точки в обеих
  раскладках. Длинное описание свёрнуто до трёх строк с кнопкой «Показать
  полностью» (`TripPlanCollapsibleText` с вместимостью строки по замеренной
  ширине колонки): иначе одна точка с логистикой выдавливала из ограниченного
  по высоте списка все остальные;
- порядок меняют три пути с общей арифметикой в `routePointReorder.ts` и общим
  входом `RouteBuilder.handleReorder`: стрелки (клавиатура/a11y), drag&drop
  (`useRoutePointDrag`) и «Предложить оптимальный порядок» (#1899,
  `RouteOrderSuggestion`). Третий путь спрашивает порядок у
  `POST /routing/optimize/`, показывает предпросмотр и по «Применить» подаёт
  перестановку в `handleReorder` последовательными ходами `moveItem`; первая и
  последняя точки закреплены контрактом, поэтому кнопка активна с четырёх точек, а
  ответ для изменившегося черновика не показывается и не применяется. `moveItem`,
  `remapIndexAfterMove` (открытая форма редактирования едет за своей точкой) и
  `resolveDropIndex` (по центру перетаскиваемой строки и измеренным
  `onLayout`-габаритам, а не по «дельта / высота строки», потому что строки
  разной высоты);
- дни сворачиваются (#2058, макет `trips-plan-route-tab-mock.md` §3). Больше
  15 точек с днями — все дни свёрнуты по умолчанию, строки свёрнутого дня не
  монтируются; заголовок дня — кнопка ≥ 44 px (`aria-expanded`) с датой
  (`formatTripDayMonth`), числом точек (plural) и суммой прямых отрезков дня.
  Сами раскрываются день точки, открытой в форме (из списка, попапа маркера или
  тапом по карте), день только что добавленной точки и день, куда точку
  перенесли полем дня; свернуть день может только человек. Состояние — сессия
  экрана (`routeDayCollapse.ts` + `useRouteListMapFocus`), шаблон и импорт
  возвращают свёрнутый вид, на бэкенд ничего не уходит. При ≤ 15 точках свёртки
  нет: все строки на месте, заголовок дня — подпись без кнопки, но с той же
  строкой «дата · число точек · км». Разворот дня на desktop подгоняет липкую карту под его точки
  (`focusIndices` → `fitBounds`), на mobile то же делает `[⌖]` в заголовке и
  поднимает страницу к карте (web — `scrollIntoView`, native —
  `PlannerPageScrollView`). Перетаскивание при свёрнутых днях ограничено днём
  точки (`dropScope`): замеры строк свёрнутых дней устарели, а перенос в другой
  день — полем дня в форме;
- точку правят не только из списка, но и прямо на карте (#1781). Маркер
  владельца перетаскивается (`draggable` + `dragend` на web, `L.marker` с
  `divIcon` и сообщения `ROUTE_POINT_MOVED`/`ROUTE_POINT_TAP` в native-WebView);
  дроп отдаётся наружу как намерение `RoutePointMove` — карта маршрутом не
  владеет, координаты применяет `RouteBuilder.handleMovePoint` с тем же
  округлением до шести знаков, что и ручной ввод, и с синхронизацией полей
  открытого редактора этой точки. Тап по маркеру даёт правку и удаление: на web
  кнопками в popup, в native — карточкой действий поверх карты. У гостя маркер
  не тянется и кнопок нет: обработчики уезжают в карту только владельцу.
  Первое же перетаскивание ставит защёлку авто-подгонки кадра — дальше видом
  управляет пользователь. Ту же защёлку ставит показ дня на карте (#2058/#2059:
  разворот дня на desktop или `[⌖]` на mobile): поздняя подгонка под весь
  маршрут — догрузившийся трек из файла, новая точка вне кадра, смена способа —
  кадр дня больше не перебивает. Снимает защёлку только оптовая замена маршрута —
  применение шаблона или импорт трека, — и приходит она явным сигналом:
  `RouteBuilder` считает такие замены сам и отдаёт картам счётчик
  `routeReplacementToken`. По самим точкам замену не опознать — повторное
  применение того же шаблона возвращает неперетащенные точки с прежними
  координатами, а сравнение по `id` бесполезно тем более: при сохранении
  маршрута бэкенд пересоздаёт строки точек и выдаёт им новые `id`
  (`ROUTE_POINT_COORDINATE_PRECISION` осталось общим округлением ручного ввода и
  координат дропа, ключом защёлки оно больше не служит). Новый путь оптовой
  замены обязан вызвать `markRouteReplaced()`, иначе кадр останется там, куда
  его увёл пользователь;
- локальный `route` — черновик. Серверные геометрия, `routingState`, сводка и
  профиль высот держатся за **координатной** сигнатурой
  (`previewPointsKey(routablePreviewPoints(route), transport)`), а не за полной
  `routeSignature()`: они зависят только от координат и транспорта, поэтому
  правка названия или описания точки их не обесценивает и не запускает
  построение маршрута. Как только координаты разошлись с сохранёнными, линию и
  цифры даёт живое превью (см. ниже), а экспорт отдаёт ровно то, что на карте;
- если координаты совпадают, но сохранённый healthy `routingState` приехал без
  пригодной `routeGeometry` и без декодированной полилинии высот, тот же preview
  engine временно владеет всей отображаемой триадой `geometry + state + summary`.
  Старые healthy status/summary на это время не показываются; success ставит
  плотную геометрию целиком, failure — explicit direct state с retry. Шапка
  страницы также скрывает raw summary для этой inconsistent пары, чтобы старые
  километры не жили отдельно от presentation owner (#873);
- «Сохранить маршрут» → `PUT /trips/planned/{id}/route/` с `order: i + 1`.
  Правило применения ответа то же, что у перестроения: ответ ложится в черновик,
  только если за время запроса черновик не разошёлся с тем, что ушло на сервер
  (`submittedRouteSignature`). **Разошёлся — на экране остаются правки
  пользователя, а не серверный ответ** (#1824): потерять уже введённое хуже, чем
  на минуту разойтись с сервером. Расхождение при этом не тихое —
  `hasUnsavedRouteChanges` считается уже от нового `trip.route`, поэтому кнопка
  сохранения остаётся на месте и называет своё действие; отдельного сообщения
  специально нет, чтобы не заводить текст под состояние, которое пользователь и
  так видит по кнопке. Повторное сохранение безопасно: `PUT` заменяет маршрут
  целиком, дублей точек разошедшийся черновик не создаёт. Синхронный лок
  (`routeSaveLockedRef` до `mutate`, снятие в `onSettled`) не даёт отправить
  второй `PUT` повтором нажатия в одном тике — `disabled` кнопки держится на
  `isPending`, а он появляется только со следующим рендером. Тот же тик закрыт и
  у второй ветки кнопки: когда точки не менялись и нажатие только догружает
  оригинал, повтор ловит `originalUploadLockedRef` — иначе второй multipart того
  же файла уходил бы параллельно первому, а завершение первого удаляло бы
  кэш-копию из-под второго и показывало ошибку загрузки на успешно загруженном
  файле. По отказу хранилища лок снимается вместе с успехом, поэтому обещанный
  ретрай той же кнопкой остаётся рабочим;
- удаление сохранённого оригинала (`DELETE` по `routeId` выбранного файла,
  #2069) черновик точек не трогает и ответом его не затирает, но тот же
  синхронный лок (`routeFileDeleteLockedRef`, один на все файлы) у него есть по
  той же причине: `disabled` кнопки
  держится на `isPending`, и повтор нажатия в одном тике слал второй `DELETE`
  того же файла — второй отвечал `404`, и пользователь получал «не удалось
  удалить» на уже удалённом файле. Снятие лока идёт в `onSettled`, чтобы отказ
  не запирал кнопку до перезагрузки экрана. Этим закрыты все мутации МАРШРУТА в
  `RouteBuilder`: PUT маршрута, PATCH транспорта и типа велосипеда, загрузка и
  удаление оригинала. Шестая мутация того же компонента — пересчёт высот —
  дедуплицируется не локом, а ключом запроса (`elevationRefreshKeyRef`, см.
  выше); мутации соседних панелей экрана поездки (RSVP, приглашения, отчёт,
  оценка) в этот разбор не входили;
- смена транспорта и типа велосипеда — тот же `PATCH` по поездке, поэтому у них
  один лок (`transportMutationLockedRef` синхронно до `mutate` + проверки
  `isPending`) и одна строка ошибки; ответ применяется только если черновик не
  разошёлся с тем, что было в момент старта мутации. Лок сохранения маршрута
  учитывается тем же гардом (`canCommitRouteRebuild`), и наоборот: две мутации
  одного маршрута не стартуют одновременно.

### Расчёт расстояний и route summary: кто пишет сводку

Сводка приходит из трёх мест, и это разные вещи:

1. **Бэкенд, поле `route_summary` в детали поездки** → `mapRouteSummary`
   (`distance_km`, `duration_min`, `elevation_gain_m`, `stops_count`, `provider`,
   `updated_at`).
2. **Живое превью и ремонт saved healthy/null** (`#1490`, `#873`): пока
   координаты черновика не совпадают с сохранёнными или сохранённый healthy
   status остался без usable geometry, дистанцию, время и геометрию даёт **тот же
   движок, что и `/map`** — `useTripRoutePreview` → `TripRoutePreviewEngine` →
   `components/map-core/useMapRouting.ts` → `useRouting`
   (`POST /routing/route/` → ORS → Valhalla → OSRM). Своей цепочки провайдеров у
   планировщика нет и быть не должно.
   - дебаунс 500 мс по всему запросу (точки + транспорт); пока дебаунс не догнал
     правку, движок не монтируется и старый ответ на карте не держится;
   - набор и сброс высоты — из `useElevation` (пеший и велосипедный режимы);
     профиль высот превью собирается общим `buildElevationProfile` по редким
     замерам Open-Meteo, разложенным обратно на плотную геометрию маршрута;
   - деградация (`useRouting` вернул ошибку и прямую линию) **не выдаётся за
     маршрут**: геометрии нет, `RoutingState.provider = 'direct'`, на карте
     пунктир, под картой баннер `RoutingStatus` «Прямая линия» с «Повторить».
     Повтор — это перемонтирование движка по `key={retryToken}`: деградированный
     ответ намеренно не кэшируется (`ROUTING-ORS-001`);
   - **#2065**: у СОХРАНЁННОГО маршрута (живое превью не владеет тройкой,
     `routingState === trip.routingState`) причина деградации в шапке карты и в
     мобильной строке итога получает свою кнопку «Повторить» —
     `components/trips/planning/useSavedRouteRetry.ts`. Она не трогает движок
     превью: по нажатию уходит существующий owner-only
     `POST /trips/{id}/route-summary/ {provider:'ors', force_refresh:true}`
     (`useRefreshTripRouteElevation`), успех инвалидирует `plannedTrip(id)` —
     причина, карта и цифры обновляются тем же путём, что и ручной пересчёт
     высот. Видна только владельцу и только при временной причине
     (`routingStateRetryable`, таблица §2
     `docs/features/trips-plan-route-tab-mock.md`); disabled на время запроса и
     ещё 10 с после ответа — у ORS 429 в этом же списке кодов;
   - `public`/`mixed` не прокладываются вовсе: `provider = 'schematic'`, прямые
     линии с подписью «Схематичная линия», в «Итоге» только остановки;
   - «Остановки» — это **число точек маршрута**, ровно как считает бэкенд
     (`stops_count = len(route_points)`, `trips/views.py`, точки без координат
     тоже входят). Экран берёт счётчик из текущего списка точек в обеих ветках,
     поэтому он не прыгает при переключении между серверной сводкой и превью и
     видит добавленную точку без координат сразу, не дожидаясь сохранения.
   Прежней клиентской оценки `estimateRouteSummary` (haversine + `distanceKm × 8`
   + средние скорости) в проекте **больше нет** — она удалена вместе с fallback в
   `mapTrip` и мок-мутациями; регресс закрыт гардом в
   `__tests__/trips/plannedTripsAdapter.test.ts`. Пока бэкенд не посчитал сводку,
   `routeSummary` равен `null`, и это честное «сводки нет», а не выдуманные цифры.
3. **Отдельный эндпоинт `/trips/{id}/route-summary/`** → `mapTripRouteElevation`:
   `status`, `provider`, `ascent_m`, `descent_m`, `polyline`, `calculated_at`.

На бэкенде запись `TripRouteSummary` ведут **два независимых writer'а**, и они
затирают поля друг друга (дефекты заведены как #1336):

- `_upsert_planned_route_summary()` — срабатывает на `PUT .../route/` и при смене
  `transport_mode`; жёстко пишет `ascent_m=None, descent_m=None, polyline=None`,
  поэтому `elevation_gain_m` в детали поездки всегда 0 и высот нет;
- `_ors_route_summary_payload()` — только owner-only
  `POST /trips/{id}/route-summary/ {provider:'ors', force_refresh:true}`; даёт
  ascent/descent и 3D-полилинию, но пишет `geometry=None`, из-за чего
  `route_geometry` в детали становится `null` и линия маршрута пропала бы.

Обход на фронте живёт в двух местах:

- `RouteBuilder` делает **ровно один** пересчёт ORS на маршрут: ключ
  `${tripId}:${routeSignature}:${transport}:${bikeType}` в `elevationRefreshKeyRef`,
  условие — владелец, координаты совпадают с сохранёнными, профиля ещё нет и
  `provider === 'ors'`; прямая линия не пересчитывается, у неё высот нет;
- декодированная 3D-полилиния подставляется как геометрия, если основная
  `trip.routeGeometry` не содержит хотя бы двух finite координат; пустой или
  испорченный массив не блокирует usable `routeElevation.geometry`.
  Декодер — `decodeEncodedPolyline(polyline, {precision: 5, dimensions: 3})`,
  профиль строится тем же `buildElevationProfile`, что и у travel details.

`useTripRouteDisplay` — единый presentation owner для карты, `RouteSummaryBar`,
профиля и экспорта. Он принимает только целую saved- или preview-триаду; raw
комбинация `ORS healthy + geometry null` никогда не распадается по потребителям.
Сначала owner дожидается уже начатого `GET route-summary`: in-flight cache не
считается геометрией текущего маршрута и не запускает параллельный routing POST.
Если свежей полилинии нет, shared engine начинает repair; owner-only elevation
refresh в это время не стартует и не гоняется с ним за тот же маршрут.

`isRouteApproximate(routingState)` = `provider === 'direct' || isOptimal === false`;
при этом экран поездки показывает предупреждение и `routingStateHint`, а экспорт
подменяет описание файла на пометку о приблизительности.

Отдельный канонический форматтер расстояния — `utils/distanceCalculator.ts`
(`formatDistance`, `formatDistanceMeters`, #1440). Он выбирает м/км
(`< 1 км` → метры), число целых километров начинает печатать с
`integerFromKm` (по умолчанию 10; `ROUTE_DISTANCE_FORMAT` поднимает порог до
1000 для маршрутных панелей), а сам разделитель дроби и разрядов берёт из
локали через `formatNumber` из `i18n/format.ts`. Там же живут haversine
`calculateDistance` и грубая оценка времени `calculateTravelTime`
(car 50 / bike 15 / foot 5 км/ч) — в сводке маршрута они не участвуют: дистанцию
и время планировщик берёт только из ответа движка маршрутизации.

### Переезды внутри поездки (#2056)

Контракт — `openspec/changes/trip-route-transfer-legs/`, бэкенд #2055
(`trips/route_legs.py`), раскладка — `trips-plan-route-tab-mock.md` §6.

- **Способ прибытия.** Форма точки (`RouteArrivalModeField`, черновик —
  `useRoutePointDraft.editArrival`): «Как вся поездка», поезд, перелёт, автобус,
  паром, трансфер; у первой точки поля нет. Значение уезжает полным PUT как
  `arrival_mode` (#2067), смена способа показывает «Сохранить маршрут».
- **Прогоны.** `tripRouteLegs.splitRouteSegments` повторяет `split_route_legs`:
  точка `i ≥ 1` со способом закрывает прогон `[start, i)` и даёт переезд
  `i − 1 → i`; прогон держит только точки с координатами и короче двух точек
  пропускается; переезд меряется по прямой (как `_route_distance_m`), без
  координат конца — 0 км. Маршрут без переездов — один прогон, как до #2056.
- **Сводка.** `route_summary.distance_km`/`duration_min` — только прогоны,
  `transfer_distance_km` — сумма переездов, `legs[]` — отрезки со срезами
  `geometry_slice` склеенной `route_geometry`. Адаптер переводит
  `from_order`/`to_order` в индексы `route` и отбрасывает отрезок с незнакомым
  способом, чужим `order` или битым срезом (`RouteSummary.legs`,
  `transferDistanceKm`; у сводки без #2055 оба `undefined`).
- **Превью.** `useTripRoutePreview` режет черновик на прогоны, и
  `TripRoutePreviewEngines` монтирует по движку на прогон (`POST
  /api/routing/route/` на каждый); переезды не прокладываются.
  `combinePreviewRuns` склеивает тройку, как `combine_route_legs`: геометрия
  прогонов подряд (деградировавший — своими точками), пара точек переезда,
  отрезки со срезами; профиля высот у маршрута с переездами нет.
  `previewRouteShapeKey` без переездов равен прежнему ключу точек, с ними —
  отпечаток прогонов и концов переездов без способа: «поезд → самолёт» не
  выбрасывает сохранённую геометрию.
- **Карта.** `routeLineSegments` — `null` без переездов (одна линия, как было);
  с ними прогоны рисуются своими срезами (прогон `provider: direct` —
  приблизительным стилем только он), переезд — дуга `transferArc` цвета
  `infoDark` пунктиром `2 8`. Web — `Polyline` с классом
  `metravel-route-transfer`; native — отрезки в payload планировщика
  (`routePointMarkers.lineSegments`), в WebView их рисует `drawRouteLines`
  (`nativeRoutePointMarkersScript.ts`), кадр — по всей `routeLine`.
- **Список и итог.** Плашка `RouteTransferLegBadge` над точкой переезда:
  «Перелёт · 431 км» (Feather: перелёт `send`, поезд `git-commit`, автобус
  `truck`, паром `anchor`, трансфер `shuffle`; подписи общие с печатью —
  `ARRIVAL_MODE_LABEL`). `routeMetricsLine` дописывает «Переезды K км» (строка
  итога на телефоне, шапка карты, плашка шапки, карточка поездки),
  `RouteSummaryBar` — плитку «Переезды». Длина дня в заголовке группы переезд
  не считает, как печать (#2068).
- **Проверки.** jest: `__tests__/trips/tripRouteLegs.test.ts`,
  `tripRoutePreviewRuns.test.ts`, `plannedTripsRouteLegs.test.ts`,
  `__tests__/components/trips/tripRoutePreviewEngines.test.tsx`,
  `routeTransferLegs.ui.test.tsx`, `tripPlanRouteMapTransferLegs{Web,Native}.test.tsx`,
  `__tests__/components/MapPage/Map/nativeRouteTransferLines.test.ts`; e2e на
  моках 1440 и 390 — `e2e/planned-trip-transfer-legs.spec.ts`.

## Форматирование и локализация

`components/trips/planning/tripPlanFormatting.ts` (214 LOC) — единственный
презентационный слой планировщика:

- словари с ленивыми геттерами (`get car() { return i18nT(...) }`), чтобы метки
  пересчитывались при смене локали: `TRANSPORT_LABEL`, `BIKE_TYPE_LABEL`,
  `VISIBILITY_LABEL`, `VISIBILITY_HINT`, `PLAN_STATUS_LABEL`, `ROUTE_POINT_LABEL`,
  `RSVP_LABEL`; отдельно иконочные словари `TRANSPORT_ICON_NAME`,
  `VISIBILITY_ICON_NAME` (иконка обязана совпадать с подписью — «глаз» рядом с
  «Личная» читался как публичность, #1314), `ROUTE_POINT_ICON_NAME`;
- цвета из темы: `planStatusColor`, `rsvpColor`;
- `formatDistance(km)` — только прочерк для пустого маршрута, остальное делегирует
  каноническому форматтеру; `formatDuration`, `formatElevation`;
- `routeSummaryLine(summary)` → «252 км · 4 ч 12 мин · 3 остановки», где
  склонение остановок берётся через `selectPlural` из `i18n/format.ts`;
- `humanizeRoutingReason` переводит машинные коды бэка
  (`not_enough_points`, `route_provider_unavailable`, `ors_*`, `*_not_configured`)
  в человеческий текст; латинские коды без совпадения намеренно **не** показываются
  пользователю, кириллический текст пропускается как есть;
- `formatTripDisplayDate` / `formatTripDateTime` делегируют
  `utils/tripDateTime.ts`.

Locale-sensitive части проходят через `i18n/format.ts`:
`formatNumber` (расстояния), `formatDate` (даты в `tripDateTime.ts`,
`LONG_DATE`/`SHORT_DATE` через `Intl.DateTimeFormatOptions`), `selectPlural`
(остановки). Каталожная часть — `components/trips/tripFormatting.ts`:
`TRIP_STATUS_LABEL`, `APPLICATION_STATUS_LABEL`, `tripStatusColor`,
`applicationStatusColor`, `formatTripDates`, `formatSeats`, `tripCardMeta`.

Границы дат: `utils/tripDateTime.ts` — `parseTripDateTime` (ISO с офсетом →
локальный день + время), `serializeTripStart` (обратно в ISO при
create/update), `formatTripDateRangeShort`. Нормализация живёт на границе API,
поэтому формы работают с локальными `YYYY-MM-DD` и `HH:mm`.

## Экспорт маршрута

Сборка файлов вынесена в `components/trips/planning/tripRouteExport.ts`, потому
что кнопки скачивания стоят в двух местах — во вкладке «Экспорт» и прямо в
конструкторе (#1304), и файл обязан собираться одним путём:

- `buildTripRouteExportInput(trip)` — waypoints из точек с координатами; трек =
  usable отображаемая геометрия, иначе прямые между waypoints. Любой waypoint
  fallback считается приблизительным независимо от сырого `routingState`, а
  описание файла заменяется предупреждением; вкладка экспорта использует тот же
  `useTripRouteDisplay`, поэтому после repair success экспортирует ту же плотную
  геометрию, что карта;
- `useTripRouteExport(trip)` — состояние `exportingAction`/`exportError`,
  `disabled` при менее чем двух точках с координатами, аналитика
  `trackRouteExported`;
- `TripRouteDownloadButtons` — общая пара кнопок; подписи различаются по
  платформе: web «Скачать GPX/KML», native «Поделиться GPX/KML».

**Экспорт не web-only.** `shouldRenderTripRouteExportMenu(platformOS)` возвращает
`true` для `web`, `ios` и `android`, то есть на всех платформах, где приложение
реально работает; ветка `trip-plan-export-unavailable` с текстом «Экспорт
маршрута доступен в веб-версии и мобильном приложении» достижима только для
остальных значений `Platform.OS`. Различается механизм сохранения
(`utils/routeExport/save.ts`):

- web → `downloadTextFileWeb`: `Blob` + `URL.createObjectURL` + скрытый
  `<a download>`, revoke через 1 с (обход Safari);
- native → запись во временный файл через `expo-file-system/legacy` и
  системный share-лист `expo-sharing`; если `Sharing.isAvailableAsync()` вернул
  `false` или нет `cacheDirectory`, функция возвращает `false` и UI показывает
  ошибку, а не молчит.

`TripRouteExportMenu` дополнительно строит deeplink'и в навигаторы
(`ROUTE_NAVIGATORS`, `buildNavigatorUrl`; `TRANSPORT_MODE` схлопывает
`public`/`mixed` в `driving`), Garmin/Komoot — через GPX + импорт. Внешние
ссылки этого меню идут только через `openExternalUrl`.

Ссылки внутри описания поездки и описаний точек маршрута — отдельный контракт
(#1494, `TripPlanLinkedText`): на web сегмент рендерится настоящим `<a href>`
(RNW `href`/`hrefAttrs`; внешние — `target="_blank" rel="noopener"`, внутренние
metravel.by — относительный путь без `target`), поэтому работают средняя кнопка
мыши, контекстное меню и «копировать адрес ссылки». Сам адрес всё равно проходит
через `normalizeExternalUrl` из `utils/externalLinks.ts`, на native открытие идёт
через `handleRichTextLinkPress`. Автолинк ловит `https://`, `www.` и голые
домены по закрытому списку TLD; выделение текста включено на web и iOS и
выключено на Android (RN #22811). Найденные в описании ссылки дублируются
чипами в блоке «Ссылки» (`TripPlanLinksBlock`, ключ `tripsStatic:plan.links.title`).

Компактная шапка вкладки «Маршрут» (#1691) обрезает описание до двух строк, и
логистика внутри текста — автобусы до старта и с финиша — была видна только
после перехода на соседнюю вкладку. `TripPlanCollapsibleText` (#1844) рисует под
таким описанием кнопку «Показать полностью»/«Свернуть»
(`tripsStatic:plan.description.expand|collapse`), не меняя контракт
`TripPlanLinkedText`. Переполнение оценивается по самому тексту
(`estimateTripPlanTextLines` × `tripPlanTextCharsPerLine(width)`): `onTextLayout`
в react-native-web не реализован, а компактная шапка живёт на всей мобильной
ширине, поэтому вместимость строки считается по вьюпорту. Ошибка оценки
безопасна в одну сторону — пока текст считается помещающимся, `numberOfLines`
не передаётся вовсе, так что спрятать текст без кнопки разворота нельзя.

До #2060 предел строк описания приходил только под компактной шапкой
(mobile); на desktop `numberOfLines` не передавался вовсе, и описание в
6 274 знака (поездка-эталон #2058) уводило `trip-plan-tabs` на 2 116 px вниз.
Теперь desktop сворачивает описание до 8 строк тем же `TripPlanCollapsibleText`
и той же кнопкой; mobile — по-прежнему 2 строки под компактной шапкой
`route`-вкладки. Вместимость строки для desktop считается не по вьюпорту
целиком, а по колонке `inner` (`plannedTripScreen.styles.ts`,
`PLANNER_INNER_MAX_WIDTH = 860`) — `app/(tabs)/trips/plan/[id].tsx` передаёт
`tripPlanTextCharsPerLine(Math.min(width, PLANNER_INNER_MAX_WIDTH))` как
`charsPerLine`, иначе на широких мониторах кнопка появлялась бы позже, чем
текст реально переполняет свёрнутую колонку. Короткое описание (≤ 8 строк) на
desktop по-прежнему рендерится целиком без кнопки.

### Разметка текста плана (#2070)

Описание поездки и описания точек хранятся обычной строкой (#1494, #1601), но
при показе разбирается лёгкая разметка — `components/trips/planning/tripPlanRichText.ts`,
один разбор на экран (`TripPlanLinkedText`) и печать (`print/tripPlanPrintHtml`):

- строка `# …` или строка ЗАГЛАВНЫМИ (≥ 3 букв, ≤ 60 знаков) — заголовок раздела;
  буква вплотную к цифре (код брони `X7K2QP`, трасса `E40`) заголовком не делает;
- строка `## …` и первая строка абзаца (после пустой строки или заголовка
  раздела), начинающаяся с даты (`27.09`, `04–11.10`; месяц двумя цифрами
  01–12, поэтому время `14.00` и дробь `5.5 км` днём не считаются), — заголовок
  дня; если и следующая строка начинается с даты, это список («26.09 · отель»),
  а не заголовок, а однострочный абзац с датой (дальше пустая строка или конец
  текста) остаётся обычной строкой — так одиночная запись под «НОЧЁВКИ» не
  становится заголовком;
- `- `, `• `, `* ` — пункт списка, `1. ` / `2) ` — нумерованный пункт;
- `**жирный**`, `*курсив*`, `_курсив_` — только по границам слов, поэтому
  `snake_case` и подчёркивания в адресах курсивом не становятся;
- подпись до «: » в начале строки («Ночь: », «Автобус 201: ») выделяется сама;
  время `08:10` и `https://` подписью не считаются.

Разметка рисуется вложенными `Text` в одном корневом `Text`: `numberOfLines`
свёрнутого описания, выделение и ссылки (`splitTripPlanLinkedText` внутри каждого
фрагмента) работают как для обычного текста; пропсы компонента не менялись.
Блок «Ссылки» (`extractTripPlanLinks`) ищет адреса в тех же фрагментах, поэтому
`**https://…**` не уводит чип на адрес с хвостом маркеров.

### Панель оформления в редакторе (#2072)

Разметку выше ставят кнопки, а не ручной набор: «Заголовок», «Список»,
«Нумерованный список», «Жирный», «Курсив» (`TripPlanFormatToolbar`, Feather
`type`/`list`/`bold`/`italic`, для нумерованного — глиф «1.», цели 44×44). Панель
стоит под полем описания поездки (обычный и полноэкранный режим
`TripPlanDescriptionEditor`) и под полем описания точки (`RoutePointEditForm`,
выделение ведёт `useTripPlanTextFormatting`) — на всех ширинах: системное меню
выделения на Android и iPhone рисуется над текстом и закрыло бы панель сверху
(`docs/RULES.md`, «Rich-text editor toolbars»). Под обычным полем и в подвале
полноэкранного — подсказка по синтаксису.

Правила кнопок — чистая функция `applyTripPlanFormat`
(`components/trips/planning/tripPlanFormatActions.ts`), формат хранения не
меняется:

- «Жирный»/«Курсив» оборачивают выделение в `**…**`/`_…_`; курсор внутри
  слова — оборачивается слово, между словами — пара маркеров с курсором внутри;
  пробелы по краям и маркер строки (`- `, `## `, `1. `) остаются снаружи
  маркеров, многострочное выделение оборачивается и снимается построчно
  (разметка действует в пределах строки);
- курсив соблюдает границы слова разборщика: слово, прилегающее к `_` или
  букве (snake_case, адрес), берётся целиком до пробелов, а текст с `_`
  оборачивается `*…*` — подчёркивания внутри слов и адресов не удаляются;
- «Заголовок»/«Список»/«Нумерованный список» ставят `## `, `- `, `1. `… всем
  непустым строкам выделения, заменяя чужой маркер; если маркер уже у всех —
  снимают его;
- после нажатия выделение остаётся на тексте, поэтому повторное нажатие снимает
  оформление; фокус возвращается в поле.

Прокрутка планировщика (`PlannerPageScrollView`) держит
`keyboardShouldPersistTaps="handled"`: на Android и iPhone кнопка под полем
срабатывает с первого касания при открытой клавиатуре.

### Подсказки службы metravel-assist в планировщике (#2911)

Два блока под флагами смыслового подбора и ассистента (`docs/features/ai-picks.md`,
`docs/features/ai-assistant.md`); без флага сборка не содержит ни блоков, ни
`api/aiPicks`/`api/aiAssist`, и запросов к `/ai/*` планировщик не делает.

- «Рядом с маршрутом» (`RouteNearSuggestions`, слот `nearRouteSection` в
  `RouteBuilderLayout` под списком точек в обеих раскладках; `RouteBuilder` грузит его
  `React.lazy` по литеральному `process.env.EXPO_PUBLIC_AI_PICKS`): точки маршрута с
  координатами → `useAiNearRoute` (`hooks/useAiPicks.ts`: дебаунс 800 мс, ключ
  `queryKeys.aiNearRoute(<отпечаток lat/lng до 3 знаков>, locale)`, час в кэше, одна
  попытка) → `POST /ai/near-route` (статьи и квесты индекса в 30 км от ближайшего
  сегмента маршрута, ближние первыми). Карточки `AiPickCard` в `CardRail`, под каждой
  «Добавить в маршрут» → `RouteBuilder.handleAddAiPoint`: статья — точка «Место» с
  `placeId` (как выбор в поиске по сайту), квест — `custom` с координатами источника,
  описание — сниппет карточки. Источник, уже стоящий в маршруте (`placeId`) или
  добавленный отсюда, скрыт; пустой ответ, ошибка, маршрут без координат — блока нет.
  Сохранение — обычное: точка уходит в `PUT` маршрута только по «Сохранить».
- «Черновик описания» (`TripDescriptionDraftPanel` под подсказкой синтаксиса в
  `TripPlanDescriptionEditor`; редактор грузит панель `React.lazy` по литеральному
  `process.env.EXPO_PUBLIC_AI_ASSISTANT`, экран поездки передаёт `aiDraftPlanText =
  buildTripDraftText(trip)` — название, сохранённые точки по порядку, даты, транспорт):
  «Предложить описание» → `POST /ai/author-draft {kind: 'trip'}` (2–3 варианта ≤ 600
  знаков только по плану) через общий `useAuthorDraft` (#2885). «Вставить» заполняет
  пустое поле; непустое — кнопка «Заменить» и `confirmAction` перед заменой целиком.
  Кнопка активна от `AI_AUTHOR_DRAFT_TRIP_MIN_TEXT_CHARS` (40) знаков плана; состояния
  loading / limit (429) / unavailable (503, сеть) — как у помощника автора.

### Печатная версия плана (#2068)

Во вкладке «Экспорт» (только web) под навигаторами стоит «Распечатать план»
(`components/trips/planning/print/TripPlanPrintButton.tsx`). Кнопка получает ту
же `displayTrip`, что и GPX/KML, — с разрешённой геометрией, иначе карты дней
рисовались бы по прямой. Устройство модуля `print/`:

- `tripPlanPrintModel.ts` — чистая раскладка без React: дни по `dayNumber`
  (дата = старт + N − 1, точки без дня — последней группой; без дней весь
  маршрут — одна группа «Маршрут»), ночёвка дня, переезды и длина дня.
  Ребро «точка k−1 → k» принадлежит дню точки назначения; ребро к точке с
  `arrivalMode` (#2067) — переезд и в длину дня не входит. Длина считается по
  сохранённой `routeGeometry`: точки привязываются к вершинам линии поиском
  только вперёд с узким запасом (`ANCHOR_TOLERANCE_KM`, 30 м сверх ближайшего),
  берётся первое прохождение и пропускается вершина предыдущей точки — иначе
  кольцо Mullerthal (Эхтернах в начале и в конце) привязывало середину поездки к
  финишу, а точки одного квартала слипались. Сумма — `haversineKm` без
  округления: `calculateDistance` округляет отрезок до 0,1 км и обнулил бы
  плотную линию. Переезд к точке без координат переходит на ребро до следующей
  точки с координатами. Без сохранённой линии расстояния считаются по прямой, и
  модель помечает их `approximate`. Карта дня — самый длинный прогон без
  переездов (≥ 2 точек); утренний путь от ночёвки открывает прогон точкой
  прошлого дня (длина дня его уже считает), кроме ребра короче 30 м. День из
  одних переездов карту не получает.
- `tripPlanPrintHtml.ts` — самодостаточный A4-документ: сводка, таблица дней,
  описание поездки, по листу на день (карта, точки с типом, переездом и бронью
  ночёвки), чеклист #1839 по категориям с квадратиками, лист заметок. Сводка
  прямой линии подписана «Дистанция по прямой», как в `RouteSummaryBar` (#2057).
  Весь текст пользователя проходит `escapeHtml`; панель с кнопкой «Печать»
  скрыта `@media print`.
- `printTripPlan.ts` — открывает окно ДО первого `await`
  (`openPendingBookPreviewWindow`, иначе блокировщик всплывающих окон; хелпер
  открывает `about:blank` без `noopener`, иначе `window.open` возвращает `null`
  и писать документ некуда — так же терялось окно печати квестов), грузит
  чеклист (`fetchTripGear` — только владельцу и участнику «еду», тот же гейт,
  что у `TripGearChecklist`; ошибка — чеклист не печатается), рисует карты дней
  `generateCanvasMapSnapshot` (тот же генератор, что у печати квестов; чанк не
  загрузился — план печатается без карт) и пишет HTML в окно. Аналитика —
  `trackRouteExported(id, 'print')`.

Подписи — ключи `trips:components.trips.planning.print.*` литералами: web-инлайнер
i18n подставляет только строковые литералы, ключ из шаблонной строки на сайте
дал бы «Перевод недоступен».

Шаринг самой поездки — `utils/tripPlanLinks.ts`: `buildTripPlanPath/Url`
(id проходит `/^[1-9]\d*$/`, иначе пустая строка), `buildTripShareText`,
`buildTripTelegramShareUrl` (`https://t.me/share/url?...`).

## Кросс-платформенность

- **Единственный платформенный форк компонента** — `TripPlanRouteMap.tsx`
  (native, 275 LOC) против `TripPlanRouteMap.web.tsx` (661 LOC) при одинаковом
  `Props`. Web использует React-Leaflet напрямую (`MapCanvas`, `useMapInstance`,
  `useMapApi`, `ensureLeafletCss`); native переиспользует общий
  `components/MapPage/Map` (Leaflet в WebView, `Map.android` = ре-экспорт
  `Map.ios`) с явным приведением пропов, потому что TypeScript для
  `@/components/MapPage/Map` резолвит web-вариант. Обе версии делят константы
  поповера слоёв и высоту встроенной карты 320.
- Форк на уровне роутов: `.native.tsx` есть у `index`, `my`, `community`, `[id]`;
  у `plan/*` его нет вовсе.
- Инлайновые платформенные ветки: `Platform.OS === 'web'` для `<input type="date">`
  против `Modal` + `MiniCalendar` в редакторе поездки, резервы под док,
  подписи кнопок экспорта.
- Ловушки, зафиксированные комментариями в коде: `flexBasis: 0` у кнопок экспорта
  обрезал native-подпись на 393 dp — поэтому `flexGrow: 1, flexBasis: 'auto',
  minWidth: 200`; `padding` контейнера ScrollView на Android не давал дотянуться
  до CTA — поэтому пустой `View` вместо `paddingBottom`.
- `RouteElevationProfile` грузится через `safeLazy` с `retries: 1`, чтобы
  транзиентный отказ Metro async-require не оставлял пустую секцию под картой.
- trips-роутов **нет** в `scripts/generate-sitemap.js` и у них **нет** своего
  потолка в `config/bundle-budget.json`.

## Тесты

Unit/component (Jest):

- `__tests__/components/trips/routeNearSuggestions.test.tsx`,
  `routeBuilder.nearRoute.test.tsx`, `tripDescriptionDraftPanel.test.tsx`,
  `tripPlanDescriptionEditor.aiDraft.test.tsx`, `__tests__/hooks/useAiNearRoute.test.tsx`,
  `__tests__/api/aiPicksNearRoute.test.ts`, `__tests__/scripts/ai-assist/nearRoute.test.ts`
  — подсказки службы в планировщике (#2911).
- `__tests__/trips/api.publicTrips.test.ts`, `plannedTripsAdapter.test.ts`,
  `plannedTripsTransport.test.ts`, `plannedTripsRoutePayload.test.ts`,
  `plannedTripsRouteElevation.test.ts`, `plannedTripsBikeType.test.ts`,
  `api.tripChat.test.ts`, `api.tripTelegramGroup.test.ts` — адаптеры и payload
  (в `plannedTripsRoutePayload` — #1843: поля брони уезжают плоскими ключами и
  только у ночёвки, пустые текстовые — пустой строкой);
- `__tests__/trips/publicTripCatalogUtils.test.ts`, `tripFormatting.test.ts`,
  `tripPlanFormatting.test.ts`, `tripDateTime.test.ts`,
  `tripDateGovernance.test.ts` — презентационный слой и даты;
- `__tests__/components/trips/**` — `tripCreateForm`, `MyCreatedTripsList`,
  `MyTripsDashboard`, `TripPlanCard`, `TripParticipantsList`, `TripRatingPanel`,
  `TripsPageSeo`, `tripInvitePanel`, `tripReportForm`,
  `tripRouteExportMenu`, `tripTelegramGroupCard`, `tripConsent`,
  `tripPlanLinkedText`, `routeBuilder.pointDescription`, `tripFallbackCover`,
  `publicTripFallbackCover`, `tripPlanRouteMapFullscreen`,
  `tripPlanRouteMapLayers`, `tripPlanRouteMapNative`,
  `routeBuilder.overnightBooking` (#1843 — блок брони появляется и исчезает по
  типу точки, доезжает до PUT нормализованным, правка одной только брони
  считается несохранённой, у не-ночёвки полей нет);
- `__tests__/utils/overnightBooking.test.ts` — контракт полей брони: разбор
  времени и цены, безопасность ссылки, и то, что ни один ключ брони не уходит в
  payload точки другого типа;
- `__tests__/app/` — `plannedTripScreen.states`, `plannedTripScreen.routeExport`,
  `plannedTripsScreen.redirect` (редирект `/trips/plan` → `/trips/my`),
  `tripCreateScreen.authGate`, `tripDetailScreen.dockReserve`;
- `__tests__/hooks/usePlannedTripsApi.transport.test.tsx`;
- `__tests__/utils/tripPlanDraft.test.ts`, `__tests__/app/tripCreateScreen.planDraft.test.tsx` — приём
  точек маршрута в форме новой поездки (#3298, #3416 п.1);
- `__tests__/utils/tripPlanLinks.test.ts`, `shareTripPlan.test.ts`,
  `routeExport.test.ts`, `routeExportSave.test.ts`;
- фикстура `__tests__/fixtures/tripRouteSummaryOrs.json`.

E2E (Playwright):

- `e2e/public-trips.spec.ts` — двухаккаунтный флоу против реального дев-бэка,
  без `page.route`: аккаунт B подаёт заявку, аккаунт A одобряет; идемпотентность
  обеспечивает `e2e/helpers/tripApplicationsReset.ts` (удаление заявок через
  Django admin, потому что `PATCH` в статус `new` возвращает 400);
- `e2e/planned-trips.spec.ts` — happy-path планировщика; мокается локально
  только `POST /trips/planned/`, глобальный trip-mock флаг намеренно не
  включается, чтобы не сломать реальное покрытие public-trips.

Не покрыто отдельными тестами (по составу `__tests__`): `RouteBuilder` как целое,
`PublicTripsCatalog`, `PublicTripDetail`, `OrganizerApplicationsPanel`,
`TripChatPanel`, `useRoutePointDrag`, `routePointReorder`.

## Известные ловушки

| Ловушка | Механизм |
| --- | --- |
| `VISIBILITY_OPTIONS` без `followers` | БЭК (`PlannedTripUpdateSerializer`) хранит только `is_public`, и `followers` молча деградировал в «Личная». Поэтому в `plan/[id].tsx:54` и `TripCreateForm:44` список ограничен `['public','private']`, хотя тип `TripVisibility` и словари `VISIBILITY_LABEL/HINT/ICON` всё ещё содержат `followers` — мёртвая, но типобезопасная ветка |
| `order` точек 1-based | Развёрнутый бэкенд подставлял `order or index + 1`, из-за чего falsy `order: 0` первой точки совпадал со второй и весь `PUT` падал на `unique_together (trip, order)` — маршрут из двух и более точек не сохранялся вовсе (#1303) |
| Сводка теряет то высоты, то геометрию | Два writer'а `TripRouteSummary` на бэке (см. выше, #1336); фронт компенсирует одним ORS-пересчётом и подстановкой полилинии как геометрии |
| Владелец теряет свои кнопки | `isOwner` вычисляется из `authStore.userId`. `usePlannedTrip` ждёт `authReady`, иначе холодная загрузка кэширует `isOwner=false`; `select` пересчитывает бит на каждую смену личности, чтобы гостевой/чужой кэш не прятал контролы весь stale-период |
| Фоновый рефетч стирал ввод | В `plan/[id].tsx` `setEditValues` не вызывается, пока `isEditing`; иначе `refetchOnWindowFocus` затирал несохранённую форму |
| `?edit=1` не закрывался | Deeplink потребляется один раз через `editDeeplinkConsumedRef`, иначе каждый рефетч заново включал `isEditing` |
| Двойной PATCH при смене транспорта | Инвариант «ровно один PATCH» держится на `transportMutationLockedRef` (синхронно до `mutate`), а не на `disabled` дочернего контрола |
| Прыжок формы редактирования точки | После reorder индекс редактируемой точки перекладывается `remapIndexAfterMove`, иначе сохранение уходило в соседнюю строку |
| Drop не туда | `resolveDropIndex` считает по центру строки и измеренным `onLayout`-габаритам: строки разной высоты, «дельта / высота строки» врёт |
| Первый тап по CTA терялся | `keyboardShouldPersistTaps="handled"` в `[id].native.tsx` |
| Статус своей заявки «пропадает» | API его не отдаёт; пока грузится `useMyTripApplications`, показывается `trip-apply-status-loading`, иначе форма предлагалась бы уже подавшему |
| Пустой фильтр по региону в «Моих поездках» | `mapTrip` для planned trip всегда пишет `region: ''` |
| Шаблон маршрута обнуляет маршрут | `mapTemplate` возвращает `points: []`, а `handleApplyTemplate` подменяет весь `route` |
| RSVP схлопывается | `setRsvp` отправляет только `accepted`/`declined`; `maybe` и `invited` на бэк не доезжают |
| Пустая карта ≠ рабочий контракт | В `__DEV__` фолбэк на мок срабатывает на `0/404/501`, а `matchesFilters` доfильтровывает уже отфильтрованный сервером набор — диагностировать нужно по network, а не по «UI не упал» |

## Открытые вопросы и зависимости от бэкенда

1. `featured`: интерфейс `PublicTrip` утверждает, что поля ещё нет в BE-сериализаторе,
   `mapTrip` — что оно пришло с commit 3d7f4f2. Что реально отдаёт прод, по коду
   не установить.
2. Обложка публичной поездки: BE-каталог её не отдаёт вовсе. Планируется ли
   `cover_url` в `PublicTripCatalog`-сериализаторе — не установлено.
3. `endDate`: каталожный сериализатор не отдаёт конец поездки; есть ли поле в
   детальном сериализаторе — по коду не проверить, `fetchPublicTrip` его не читает.
4. `contactNote` и `TripApplicant.activitySummary`/`badges` существуют в домене,
   но не заполняются ниоткуда. Планируемый источник неизвестен.
5. `minDistanceKm`/`maxDistanceKm` в `CommunityTripsFilters`: поддерживает ли
   `/public-trips/?content_type=community_route` фильтр по расстоянию — не
   установлено; сейчас параметры не отправляются.
6. `report`/`publishedToCommunity`/`startPoint` в `PlannedTrip` всегда пусты
   после рефетча — отдаёт ли их `GET /trips/planned/{id}/`, по коду не видно.
7. `report.photoUrls` всегда `[]`: где хранятся загруженные фото отчёта —
   не установлено.
8. #1336 (два writer'а `TripRouteSummary`) на момент написания не закрыт;
   после фикса обход в `RouteBuilder` и подстановку `routeElevation.geometry`
   можно снимать — но подтверждения статуса тикета в репозитории нет.
9. `/trips` отсутствует в `scripts/generate-sitemap.js` и в
   `config/bundle-budget.json`: намеренное решение или пробел — не установлено.
10. `RouteTemplate` приходит без точек и с захардкоженным транспортом. Отдаёт ли
    `/trips/route-templates/` точки в другом формате — не проверено.
11. Native-варианта у `/trips/plan/*` нет; проверялся ли планировщик на реальном
    Android/iOS в текущем виде — в репозитории evidence нет.
12. `EXPO_PUBLIC_TRIPS_MOCK` покрывает и public-trips, и planned-trips одним
    флагом; разделение не предусмотрено.
13. `/trips` объявлен в `HEADER_NAV_ITEMS` как primary, но `CustomHeaderNavSection`
    его исключает. В какой именно поверхности шапки/меню пункт реально виден
    пользователю — по прочитанному коду не установлено.
14. **#1843, поля брони ночёвки — не вопрос, а точная зависимость от бэкенда.**
    Фронтовая часть готова целиком; чтобы бронь пережила перезагрузку, в
    `../metravel-backend` нужно (проверено по исходнику 07.09.2026):
    - `TripRoutePoint` (`trips/models.py`, НЕ абстрактный `RoutePointBase` —
      иначе поля разъедутся ещё и на шаблоны и предложения, которым бронь не
      принадлежит) + миграция: `address = CharField(max_length=255, blank=True,
      default='')`, `booking_url = URLField(max_length=500, blank=True,
      default='')`, `price = DecimalField(max_digits=10, decimal_places=2,
      null=True, blank=True)`, `checkin_time = TimeField(null=True, blank=True)`;
    - четыре имени в `TripRoutePointSerializer.Meta.fields`
      (`trips/serializers.py:910`);
    - в `validate_route_point_attrs` (`trips/serializers.py:882`) — отказ, когда
      любое из полей непусто у точки с `point_type != 'overnight'`, тем же
      стилем, что связка `travel`/`title`/координат;
    - четыре ключа в `_planned_route_point_payload` (`trips/views.py:1259`):
      метод собирает payload белым списком, и без правки ровно этого метода
      поля не доедут до сериализатора даже после миграции — PUT
      `/trips/planned/{id}/route/` пересоздаёт точки именно через него.
    Шаблоны маршрута (`TripRouteTemplatePoint`) бронь намеренно НЕ несут: чужая
    бронь в переиспользуемом шаблоне — не данные шаблона.

## Связанные документы

- [social-trips-gamification-roadmap](./social-trips-gamification-roadmap.md) — планы и статус областей
- [map](./map.md) — общий map-слой, который переиспользует `TripPlanRouteMap`
- [travel](./travel.md) — источник prefill для `/trips/plan/create`
- [places](./places.md) — точки, попадающие в маршрут через поиск по сайту
