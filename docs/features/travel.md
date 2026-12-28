# Фича: travel

**Последняя актуализация:** 2026-09-06 (сверены владельцы стейта; остальные
разделы правились позже заявленной даты — точная история в `git log -- <файл>`)

**Ответственный домен:** frontend travel

**Канонический обзор проекта:** [Архитектура и функциональность Metravel](../ARCHITECTURE.md)

## Назначение документа

Этот файл описывает текущие frontend-маршруты и ownership списка, публичной
детали и create/edit wizard. Он не подтверждает production readiness backend
операций. Publish/moderation, comments, rating, favorites, route files и upload
flows остаются backend-dependent и требуют runtime evidence для конкретной
задачи.

## TL;DR

Travel-домен состоит из трёх разных поверхностей:

1. list/search — `components/listTravel/`;
2. public detail — route `/travels/:param` и `components/travel/details/`;
3. create/edit wizard — routes `/travel/new`, `/travel/:id` и
   `components/travel/upsert/`.

`/travels/:param` — публичная деталь по slug/id. `/travel/:id` — редактирование,
а не detail route. Это различие обязательно сохранять в ссылках, SEO и тестах.

## Статус по поверхностям

| Поверхность | Реализация в репозитории | Что требует отдельной проверки |
| --- | --- | --- |
| Public catalog/search | pagination, filters, sorting, responsive cards | list/facets API, empty/error/stale states |
| User-owned list | auth-aware drafts/published filters | реальный user-scoped backend payload |
| Public detail | id/slug load, hero, content, map, deferred sections, SEO | API/media/comments/rating runtime и performance |
| Create/edit wizard | six steps, autosave, draft recovery, preview, publish step | upsert/upload/moderation contract и auth/access |
| Route files | list/upload/delete/download adapters | backend endpoint and multipart/download evidence |
| Embedded map | React Leaflet web / Leaflet-in-WebView native | browser and device point/card parity |

Наличие UI, adapter или mock/test path не означает, что соответствующий backend
contract развёрнут и готов на production.

## Маршруты и ownership

| Route | Route-файл | Feature owner | Назначение |
| --- | --- | --- | --- |
| `/search` | `app/(tabs)/search.tsx` | `components/listTravel/ListTravelRoute.tsx` | публичный поиск/каталог с filters и SEO |
| `/metravel` | `app/(tabs)/metravel.tsx`, `metravel.native.tsx` | `components/listTravel/ListTravelBase.tsx` | список текущего пользователя, включая auth-aware states |
| `/travelsby` | `app/(tabs)/travelsby.tsx` | `components/listTravel/ListTravelRoute.tsx` | публичный discovery/catalog surface |
| `/travels/:param` | `app/(tabs)/travels/[param].tsx` | `components/travel/details/TravelDetailsContainer.tsx` | публичная detail page по ID или slug |
| `/travel/new` | `app/(tabs)/travel/new.tsx` | `components/travel/upsert/UpsertTravelRoute.tsx` | создание travel через wizard |
| `/travel/:id` | `app/(tabs)/travel/[id].tsx` | `components/travel/upsert/UpsertTravelRoute.tsx` | загрузка и редактирование существующего travel |

Route-файлы остаются тонкими: hydration/SEO/back handling и передача управления
feature-компоненту. Data flow и business state принадлежат hooks/API слоям.

### Колонка фильтров `/search`: место поздних групп (#4304)

Группы «Язык материала», «Длительность маршрута» и «Прикреплённый трек» существуют,
только когда ответ со счётчиками принёс все их значения. Пока ответа нет
(`facetCountsPending`), их свёрнутые заголовки уже стоят на своих местах без
вариантов (`buildTravelFilterGroups`); ответ без этих значений убирает группу.
Место строки «Сохранённые условия» держит `catalogPresetsPlaceholder` до конца
проверки сессии. Без этого колонка на desktop сдвигалась уже нарисованной.

### Предпросмотр авторского черновика на web

Команда «Открыть путешествие» открывает новую вкладку с экспортированной
оболочкой `/travel/new?previewTravel=<positive numeric id>`. Адрес остаётся
`/travel/new` до первого commit React: SSR и первый клиентский render показывают
один и тот же spinner. `LazyUpsertTravelRoute.web.tsx` после commit и готовности
проверки cookie-сессии выполняет `router.replace('/travels/<id>')`, не монтируя
мастер. Ранний `history.replaceState` в HTML нарушает этот контракт (#2695).

На исходном `/travel/new` публичный hero-preloader не запускается и не создаёт
pending/target globals. Авторские детали читает существующий API-клиент с
HttpOnly cookie; анонимный GET закрытого черновика по-прежнему возвращает 404.
Публичный preload сохраняет `credentials: 'omit'`; запоздавший async-скрипт
отказывается от чтения, если его исходный target уже отличается от маршрута.
Неверный preview id оставляет обычный create flow; edit и native bridge не
используют. Регрессии: реальная SSR/hydrate-пара spinner, eligibility preload и
`e2e/travel-draft-owner-preview.spec.ts` с настоящей cookie-сессией и UI popup.

## Travel SEO metadata

Публичная деталь использует сохранённый `meta_description`, если после перевода
в обычный текст и очистки пробелов он содержит не менее 80 символов. Общий helper
`utils/seoText.js:getStoredTravelSeoDescription` ограничивает HTML-экранированное
значение бюджетом 160 символов; корректное значение в бюджете не меняется.
Здесь нет эвристик удаления эпиграфа, приветствия или маршрутной строки из тела.
Пустое, некорректное или короткое значение сохраняет прежний body/context
fallback. Пока данные статьи не загружены, клиент оставляет SSG-описание на месте.
SSG размещает три description-тега до ранних head-скриптов и помечает их
происхождение. Существующий critical-head owner сохраняет непустое значение
с этой меткой даже при совпадении с generic-prefix эвристикой; отмеченное пустое значение
и непомеченные placeholders сохраняют прежний fallback. Charset остаётся первым.

Поле проходит через `scripts/lib/travelDetail.js`; SSR loader
(`components/travel/details/travelRouteLoader.ts`) и travel head viewmodel используют
один helper (`buildTravelSeoDescription`) для description/OG/Twitter. Текущая detail-мета авторитетна: пустое значение не
заменяется старой метой из списка. Article JSON-LD серверного HTML получает уже выбранное
описание; FAQ и клиентские body-derived structured data сохраняют своих владельцев.
Название, canonical, URL и тело статьи этот выбор не меняет. Editorial content
не переводится клиентом; app-owned i18n keys не добавляются.

Регрессии: `__tests__/utils/seoText.test.ts`,
`__tests__/components/travel/travelDetailsContainerViewModel.test.ts` и
`__tests__/app/html.head-fallback.test.ts` (настоящий critical-script и порядок парсинга).
Для metadata-only редакторской задачи достаточно разрешённого изменения поля
`meta_description`; правка лида/тела не требуется. Страницу рендерит SSR loader на
запрос (#2766), поэтому пересборка фронтенда после записи не нужна; приёмка — сверка
raw HTML прода с гидрацией.
Google может выбрать собственный сниппет; #2700 подтверждает переданную мету,
а #2658 отдельно ведёт редактуру и 28-дневный замер CTR.

Автор правит `meta_description` сам на шаге «Публикация» мастера (#2885,
`components/travel/PublishSeoCard.tsx`): многострочное поле со счётчиком до
`TRAVEL_META_DESCRIPTION_MAX_LENGTH` (160, `utils/travelFormUtils.ts`); длиннее —
счётчик и рамка красные, ввод ограничен 255 (CharField сервера). Поле входит в
`TravelFormData` (пустая строка по умолчанию, загрузка — `transformTravelToFormData`)
и уходит полным `PUT /travels/upsert/` вместе с формой (`saveFormData` режет до 255);
узкий `PATCH /travels/{id}/content/` его не принимает (сериализатор отклоняет
неизвестные поля), поэтому автосейв с изменённой метой идёт полным путём
(`planTravelContentSave`). В рекомендуемом чек-листе — пункт «SEO-описание»
(`useTravelPublishChecklist`): выполнен при длине 1…160 без пробелов по краям,
иначе кликабелен и прокручивает к карточке на том же шаге
(`TravelWizardStepPublish.handleNavigateToIssue`, ключ `meta_description`
не входит в блокирующие модерацию `moderationIssues`).

## List/search architecture

| Owner | Ответственность |
| --- | --- |
| `components/listTravel/ListTravelBase.tsx` | screen-level list orchestration, auth/list mode, responsive layout |
| `components/listTravel/ListTravelRoute.tsx` | стабильный route-facing export |
| `components/listTravel/hooks/useListTravelData.ts` | paginated list queries и mutations wiring |
| `components/listTravel/hooks/useListTravelFilters.ts` | filter/query parameters |
| `components/listTravel/hooks/useListTravelInitialFilter.ts` | route/query initial state |
| `components/listTravel/hooks/useListTravelExport.ts` | list export surface |
| `components/listTravel/RenderTravelItem.tsx`, `TravelListItem.tsx` | card rendering/actions |
| `api/travelListQueries.ts` | public list, facets, random/near-location adapters |
| `api/travelUserQueries.ts` | user-scoped travels, drafts/published status filtering |

List mode определяется route/path context. Public list по умолчанию фильтрует
publish/moderation, а user-owned запросы могут включать drafts только при
подтверждённом auth path.

### Первый кадр desktop-фильтров (#2765)

На web от 1440 px первые две группы открыты уже при появлении боковой
панели. `ListTravelBase` передаёт известную ширину через `SidebarFilters`
в `ModernFilters`: собственный hydration-safe snapshot дочернего компонента
не должен повторно создавать узкий кадр. При настоящем SSR без известной
ширины сохраняется безопасный нулевой snapshot.

Design evidence: нормативные состояния этой панели — загрузка пустого
справочника, готовые строки, ручное сворачивание и мобильный overlay.
В загрузке раскрытая группа содержит нейтральный каркас с геометрией
`filterOption` (44 px и обычный межстрочный отступ). Пока число строк
неизвестно, каркас занимает как минимум высоту viewport: следующие заголовки
монтируются после ответа на итоговых местах. Они не должны заранее существовать
в обрезанной области: перенос таких узлов в viewport Chrome считает сдвигом
даже при коротком ответе справочника. Готовые данные при обновлении
не заменяются каркасом. На 390/1280 и native начальные группы свёрнуты.

Постоянный контроль: Jest `ModernFilters` проверяет известную ширину
родителя при нулевом snapshot, загрузку и сохранение ручного выбора;
`e2e/search-filter-first-frame.spec.ts` — первый кадр `/search` и CLS ≤0,01.
Production-приёмка: 390 → 1280 → 1440, первый и готовый кадр,
console/network и отсутствие `filter-scrollview` среди источников сдвига.

### Условия каталога в адресе и «Откуда едем» (#3569, #3567)

Условия публичного каталога живут в query: писатель `applyCatalogStateToSearchParams`
(`components/listTravel/utils/catalogUrlQuery.ts`) и читатель
`buildListTravelInitialFilter` (`listTravelBaseModel.ts` + `useListTravelInitialFilter.ts`
+ `TRAVEL_LIST_FILTER_PARAM_KEYS`) покрывают одни и те же ключи, включая
`countries`, `transports`, `year`. Ссылка и перезагрузка воспроизводят выдачу.

Город отправления — отдельное условие, а не текстовый поиск по месту:
`{ name, lat, lng }` в `stores/departureOriginStore.ts` (persist), в адресе —
`from`/`from_lat`/`from_lng` (`utils/departureOrigin.ts`). Один выбор на каталог
и карту (`components/listTravel/DepartureOriginPicker.tsx`, lazy). Адрес при
входе важнее сохранённого выбора (`useDepartureOriginUrlSync`). До гидратации
`useDepartureOrigin` отдаёт `null` (`useSyncExternalStore`, серверный снимок).

Интерфейс выбора (#3918): свёрнутый — одна «таблетка» «Расстояния от: <город> ▾ ×»
(без города — «Выбрать город»); крестик внутри неё снимает город. Редактор — одна
строка: поле, лента подсказок с прокруткой и «Отмена»; поиск по всем городам, его
статус и ответ геокодера идут в ту же ленту. Пояснение, что делает выбор, — подсказка
поля для скринридера. Редактор сразу показывает популярные города отправления
(`utils/departureCities.ts`: Беларусь, Польша, Вильнюс, Рига; подписи
«Город, Страна» — локализованный справочник). Ввод сужает этот список мгновенно и
без сети: начало названия на любом языке, без регистра и диакритики. Поиск по всем
городам — явный поиск своего шлюза `POST /api/routing/address-search/`
(`mode: "search"`, серверный Nominatim, кириллица находится; #4449), а не
публичный Nominatim; бюджет шлюза общий, поэтому он вызывается только явным
«Найти «…» среди всех городов» или Enter без совпадений (Enter с совпадением
выбирает первую подсказку). Подпись ответа геокодера — первое и последнее звено
(«Krackow, Германия»), одинаковые подписи схлопываются, атрибуция OSM — ссылкой.
В публичном каталоге выбор города включает «Ближе · <город>», только если
пользователь не выбрал порядок явно. Автоматический порядок не записывается в
память сортировки. При снятии города расстояние заменяется предыдущим подходящим
порядком или релевантностью, а активный порядок не по расстоянию сохраняется.
На главной и карте контекста нет: выбор меняет только город (карта — свой `onChoose`).

Над карточками каталога — поиск и одна строка управления (`CatalogControlsRow`,
#3918); на телефоне `/travelsby` над ней ещё строка H1. Без города, фильтров и
действий строки управления нет. Строка не переносится, лишнее листается вбок
внутри неё (`EdgeFadeScrollRow`, затухание и шеврон у края).

```text
/search от 768 px     | город | чипы, ссылки на каталоги (лента) | Сравнить маршруты |
/search на телефоне   | город  чипы  │ Сравнить маршруты  ссылки (одна лента)        |
/travelsby от 768 px  | H1 | Идеи и города ▾  город  чипы (одна лента)               |
/travelsby, телефон   | H1, под ним та же лента                                       |
```

«Сравнить маршруты» — действие над выдачей: пока первая выдача грузится, кнопка
стоит на своём месте выключенной (#4304), повторное нажатие закрывает режим.
Выбор и таблица сравнения открываются под строкой. Кнопка города:
«Откуда едем» или выбранный город; подпись «Расстояния от:» рядом с городом
видна в `/search` с окна 1536 px, на меньшей ширине она остаётся в имени кнопки. Открытый редактор
города занимает строку целиком (`DepartureOriginRowContext`), чтобы фильтры не
прыгали при вводе. Чипа «Сортировка: …» в активных условиях нет — сортировку
показывает и меняет только переключатель тулбара.

Строка поиска переносит свои кнопки сама, когда колонка уже ~970 px (открытая
панель фильтров при окне 1024 px).

Точка отсчёта всегда названа: выбранный город важнее геопозиции. На карточке
`/search` видно «➤ 120 км» — город назван рядом в «Расстояния от»
(`CardDistanceOriginNamedContext`, #3919), озвучивается полная подпись; на
остальных поверхностях (статья, профиль, /travelsby) — «Kraków — 120 км». Без
точки расстояния нет (#3566). Страны карточки —
первые две и «+N» за остальные. Сортировка `sort=distance`
берёт ту же точку и подписывает её: «Ближе ко мне» / «Ближе · Kraków» / без
точки — «Ближе к Минску» (сервер считает от Минска).

### Значки попутчиков на карточке и в статье

Макет #4251, общий для 390 и 1440 px, светлой и тёмной тем. В сетке каталога,
на главной, в профиле автора и в рекомендациях используем строку метаданных
под обложкой. В статье значки идут в кратких фактах перед категориями.

```text
Карточка  | страна и автор          | лапа  ребёнок | рейтинг |
Статья    | дата   дни   страна     | лапа  ребёнок | категории … |
```

Слова «лапа» и «ребёнок» обозначают контуры 18×18 на сетке 24×24 с линией 2.
У лапы подсказка «С собакой», у лица ребёнка «С ребёнком». Цвет вторичного
текста темы. Каждый значок имеет имя на языке интерфейса, обе подписи входят
в имя ссылки. Значки не меняют действие карточки и не получают отдельный фокус.
Длинное место сокращается в прежней строке. Факты в статье можно переносить.

| Значения companions | Вид справа от места |
| --- | --- |
| 9 | Лапа |
| Любое из 3, 4, 5, 8 | Один ребёнок |
| 9 и детская категория | Лапа, затем ребёнок |
| Нет данных, пусто, только 10 или другие ID | Обычная строка без зазора |

Источники — публичная карточка и деталь #4250, справочник
`GET /api/getFiltersTravel/`. Значки описывают конкретную поездку.
Загрузка и ошибка сохраняют существующие состояния карточки.

### Подборка «Замки и дворцы» и совпавшие точки

На 390 и 1440 px чип «Замки и дворцы» остаётся частью существующих подборок
главной. Под заголовком карточки идут длительность и расстояние, затем при
наличии `matched_points` отдельная текстовая строка с иконкой точки и названием
первого места. Для двух или трёх переданных мест справа закреплено `+1` или
`+2`. Длинное имя сокращается в пределах строки, полное имя входит в доступное
название карточки. Строка входит в карточку и не становится отдельным действием.
Обычная выдача и альтернативы без совпадений используют прежнюю карточку.

### Заголовок общего каталога маршрутов

На 390 и 1440 px рамка поиска, фильтры и сетка сохраняют прежний порядок.
Перед гидратацией видимая подпись под каркасом карт повторяет семантический H1
нейтрального общего каталога. После выбора Польши меняются фильтр и выдача.
Во вкладке остаётся нейтральный title с суффиксом MeTravel, у `/travelsby`
сохраняются заголовок и title о Беларуси.

### Шапка хаба `/travelsby`

Шапка хаба (`components/listTravel/BelarusTravelHub.web.tsx`) — H1 и строка
управления из раздела выше; с 768 px они стоят в одном ряду, на телефоне H1 над
лентой. Город отсчёта и быстрые фильтры каталог передаёт в хаб через
`CatalogHubControlsContext`.

Кнопка «Идеи и города» раскрывает под строкой панель: описание, подборки по
интересам (стрелка), путеводители по городам (шеврон) и ссылки на соседние
каталоги. Состояние панели держит экран `travelsby.tsx`: хаб
монтируется заново, когда приходит чанк каталога. Панель всегда в разметке, в закрытом виде — `display: none`, поэтому
описание и все ссылки хаба есть в статическом HTML. Заголовок «Все маршруты по
Беларуси» остаётся визуально скрытым H2 вне панели.

Пока введён поисковый запрос, хаб уходит под результаты, а строка управления с
городом и фильтрами остаётся над ними. Значения, зависящие от ширины, — в
`belarusTravelHubLayout.ts`; правило первого кадра хаб выводит рядом с собой, в
общий critical CSS оно не входит.

### Счётчик фильтров и пустая выдача поиска

На 390 и 1440 px панель и строка поиска показывают одно число выбранных
фильтров относительно текущих значений по умолчанию. При пустой выдаче
сообщение содержит название выбранной страны. Кнопки сброса и повторной
проверки сохраняют существующие действия. Превью места в поиске ведёт к
выбранной записи карты. Для холодной ссылки в каталоге мест требуется
надёжное разрешение точки по ID.

### Сезонные альтернативы и пустой поиск

На `/travelsby` и в общем каталоге строка поиска и панель фильтров сохраняют
выбранный месяц до действия пользователя. Когда сервер вернул выдачу без
выбранного месяца, над карточками отдельно видны число точных совпадений и
число альтернатив. Подпись перечисляет фактически снятые условия. Кнопка
снятия месяца меняет только это условие. При точной выдаче показывается
обычный счётчик. Если серверу нечего предложить, сохраняется пустое состояние.

На 390 и 1440 px советы о правописании и ключевых словах доступны как текст.
Сброс остаётся отдельной кнопкой и возвращает выдачу раздела. Пользователь
клавиатуры может пройти от строки поиска к сбросу через обычный порядок Tab.

### Область подборки месяца

В «Подборке месяца» на `/travelsby` страна Беларуси применяется в запросе
до серверного отбора карточек. На `/search` гостям доступна глобальная
подборка. Кэш различает обе области. Когда в разделе нет подходящих маршрутов,
вкладка показывает местное пустое состояние. Порядок карточек и действие
открытия статьи используют существующие компоненты.

## Public detail architecture

| Owner | Ответственность |
| --- | --- |
| `components/travel/details/TravelDetailsContainer.tsx` | critical/deferred shell composition, SEO, history, error/loading states |
| `hooks/travel-details/index.ts` | агрегирует data/layout/navigation/performance/menu/scroll hooks |
| `hooks/useTravelDetails.ts` | route param, id/slug query, preload/stale-data integration |
| `api/travelDetailsQueries.ts` | detail by id/slug, resolver/fallback/cache policy |
| `TravelDetailsCriticalShell.tsx`, `TravelDetailsHero.tsx` | first-screen hero/content shell |
| `TravelDetailsDeferredRuntimeSlot*`, `TravelDetailsDeferred*` | map, points, comments и другие тяжёлые sections |
| `sections/TravelDetailsMapSection.tsx`, `TravelRouteMapBlock*` | embedded map/route line composition |
| `components/MapPage/TravelMap.web.tsx`, `TravelMap.native.tsx` | platform renderers встроенной travel-карты |

Секция «Экскурсии» (`sections/ExcursionsSection.tsx`) и пункт навигации `excursions`
из `components/travel/sectionLinks.ts` гейтятся ОДНИМ предикатом
`canRenderBelkrajWidget(travel.travelAddress, travel.countryCode)`
(`components/belkraj/belkrajAvailability.ts`: координаты первой точки + production +
страна из allowlist `SUPPORTED_BELKRAJ_COUNTRIES`). Секция показывается для любой
страны каталога партнёра (не только BY), а реальный `countryCode` уходит в URL
виджета — без верного кода tripvenue промахивается городом даже по поддержанной
стране. Подробнее про allowlist и подмену города — `docs/features/quests.md`.

Квесты города в статье показаны дважды (#3221). В начале текста —
`sections/TravelQuestTeaserLine`: одна строка-ссылка «<Город>: N бесплатных
квестов-прогулок» на страницу города (или на единственный квест). Под текстом —
полный блок с карточками (#2774), он не сокращается. Обе точки читают один
подбор. На сайте (`TravelQuestTeaserLine.web.tsx`) это `linkGraph` серверного
загрузчика: строка есть уже в серверном HTML и не сдвигает страницу. В
приложении (`TravelQuestTeaserLine.tsx`) — тот же запрос
`useQuestsForLocation`, что у полного блока (`travelQuestLocationQuery.ts`
даёт обоим одинаковый ключ React Query, второго запроса нет). До ответа места
под строку нет: у большинства статей квестов рядом нет, и резерв сдвигал бы их
текст при каждом открытии, а при сбое сети — уже во время чтения; строка
появляется (и сдвигает текст на свою высоту) только у статей с квестами. Число
пишется, только когда подбор не заполнен до потолка в 6 квестов: иначе
настоящее число квестов города неизвестно. Клик уходит в `quest_card_click` с
`source: travel_detail_top`, у нижнего блока — `travel_detail`.

У статьи с занятиями «в дорогу» (#4275) на web эту строку заменяет строка
«В дорогу: …»: она перечисляет занятия статьи и квест города и прокручивает к
блоку «В дорогу» после текста, где квест стоит одной из строк (клик —
`source: travel_detail_in_trip`). Если блок оказался пуст, возвращается обычная
строка квестов. Правила блока — [games](./games.md), раздел «Блок занятий».

Сбой подбора статью не роняет (#3927). `travelLinkGraphLoader` при 503 публикации,
общем 503 шлюза, обрыве сети или непригодном ответе отдаёт статью с `linkGraph` в
состоянии `pending` или `error` — без квестов и связанных статей. Такой документ
несёт `Cache-Control: no-store`, `Retry-After: 5` и
`X-Metravel-Travel-Graph-State` и в кэш SSR не попадает.

### Категории точек в статье

Чип использует числовой ID категории из деталей точки. Данные `travelAddress`
и `coordsMeTravel` связываются по ID точки. Подпись берётся из существующего
справочника на текущем языке. Если для нескольких ID ещё нет подписей,
исходная строка названий показывается как текст. Переход в `/travelsby`
доступен для подписей, связанных с подтверждённым ID.

### Статья не найдена

В веб-статье HTTP 404 из загрузчика или API показывает один локализованный H1,
такой же заголовок вкладки и ссылку на `/search`. При сетевом сбое остаётся
кнопка повтора. Для 429 и нескачанной офлайн-копии сохраняются отдельные
состояния. Серверный статус отсутствующей статьи остаётся 404.

### Доступные имена галереи

Веб-стрелки используют переведённые подписи предыдущего и следующего фото.
Оформление наведения и клавиатурного фокуса привязано к DOM-меткам стрелок.
Стрелки и свайп продолжают менять текущий кадр.

### Раскрытие списка точек статьи

Веб-список объявляет, сколько точек добавилось и сколько видно всего. Пока
есть следующая порция, кнопка остаётся в фокусе. После последней порции
фокус переходит к первому доступному действию новой точки, если исчезновение
кнопки его сбросило.

### Клавиатура меню навигаторов

На десктопном вебе Enter переводит фокус с кнопки навигаторов на первый
пункт. Стрелки перемещают фокус внутри списка. Escape и выбор провайдера
возвращают фокус на кнопку, а Tab продолжает обход страницы. Мобильное меню
открывается и закрывается тапом.

### Belkraj на Android и iPhone

На Android `BelkrajWidget.android.tsx` показывает сами экскурсии: фото слева
(104 dp), название, описание и рейтинг справа, ниже — ссылка на весь каталог
этого места. Источник — тот же `buildBelkrajWidgetUrl` с координатами первой
точки, реальной страной и постоянным партнёрским id. `belkrajNativeData.native.ts`
получает HTML без credentials и извлекает только поля карточек; HTML, GTM,
скрипты и iframe не исполняются. Изображения ограничены HTTPS-фотографиями
экскурсий на известных доменах партнёра. Нажатия открывают конкретную экскурсию
или каталог через `openExternalUrl`.

Парсер расположен в `.native.ts`; Android подключает его нейтральным импортом,
а web и iPhone выбирают свои варианты виджета без этого парсера. Проверка состава
web-бандла следует платформенному разрешению и всем локальным value-рёбрам,
включая динамические: явный импорт native-файла из web не скрывает `htmlparser2`
от контроля. Type-only импорты не являются runtime-рёбрами.

Design evidence: вертикальные строки соответствуют mobile-layout партнёра;
компонент использует `ImageCardMedia` с contain/blur, тему приложения и свободную
высоту текста. Загрузка показывает skeleton, ошибка/пустой или изменившийся
документ — сообщение с повтором; дедлайн 15 секунд включает чтение ответа.
Смена точки и выход отменяют запрос, карточки предыдущего места не остаются.
Проверка на Android: travel и шаг квеста, BY/PL, светлая/тёмная тема, крупный
шрифт, ошибка/повтор и переход на выбранную экскурсию (`AND-USB-31`).

На iPhone сохраняется `BelkrajWidget.native.tsx`: ссылка «Экскурсии рядом с этим
местом» открывает в браузере ту же подборку с координатами/страной, которую
показывает web. Это не главная страница Belkraj. Решение #2135 сохраняет
сторонний документ и его трекеры за пределами iPhone-приложения.

Инвариант: **на web и Android** пункт меню существует ровно
там, где секция рендерится. Разъезд даёт либо пустую карточку-призрак с одним
заголовком, либо живую ссылку в никуда — оба состояния уже ловились (#1452). Регресс
закрыт с обеих сторон: `__tests__/components/travel/sectionLinks.test.ts` (сторона
ссылки) и `__tests__/components/travel/ExcursionsSection.gate.test.tsx` (сторона
секции) — иначе замена условия в одном месте прошла бы зелёной.

Асинхронная секция «Похожие статьи» (#3395) — оговорка к инварианту: её наличие известно
только из ответа соседей, поэтому до ответа пункт показывается оптимистично и пропадает,
если ответ пустой или упал (`hooks/useAiSimilarAvailability.ts`, `docs/features/ai-picks.md`).

Известное исключение: сам пункт навигации ограничен `platform === "web" || "android"`
(`sectionLinks.ts`), тогда как секцию `TravelDetailsMapSection` рендерит на всех
платформах. На iOS секция видна, а пункта в списке секций нет — дореформенное
поведение, к гейту Belkraj отношения не имеет; трогать его нужно отдельной задачей.

Detail data может загружаться по numeric ID или slug. Web direct-load path также
учитывает preload из `app/+html.tsx`; SPA navigation не должна ждать stale preload
другого travel. Recoverable public errors могут читать stale payload, поэтому
runtime-проверка должна различать свежий backend response и stale fallback.

Первый web snapshot при SSR/hydrate воспроизводит сериализованные loader data
либо generic loading shell сервера. Успевший direct-API preload и клиентский
QueryClient cache становятся видимыми после гидратации. При обычном CSR mount
готовые данные доступны синхронно; native data path сохраняется. Регрессии:
`__tests__/hooks/useTravelDetails.hydration.dom.web.test.tsx`.

### Hero/media contract

- Web hero/slider media сохраняет стабильную геометрию `70vh`.
- Main image, blurred surround и slider chrome появляются как единый первый
  визуальный state после готовности runtime; interaction-gated activation не
  используется.
- Картинки серверного острова тела статьи (`[data-ssr-html-island]`) не делят
  канал с LCP-фото. Это часть самого инертного прохода:
  `toInertHtml(html, { deferImages: true })` (`utils/inertHtmlDeferredImages.ts`)
  кладёт адреса `<img>` в `data-deferred-*`, в `src` — прозрачная заглушка той же
  пропорции, а сразу за картинкой — свой `<noscript>` с ней же
  (`src/srcset/sizes/alt/width/height`) для читателя без JS; браузер с JS
  его не загружает. Авторские `noscript` и `data-deferred-*` проход по-прежнему
  выбрасывает, `toInertHtml` остаётся последним шагом стока. Адреса возвращает
  оболочка документа по `load`/`error` LCP-картинки либо по гидратации (правило
  шрифта иконок), клиентский остров — при монтаже
  (`utils/richTextDeferredImages.ts`); дальше `loading="lazy"` (#3316).
- Первопартийные фото острова адресуются тем же построителем, что и полный
  рендер (`components/travel/stableContent/articleBodyImageUrls.ts`): `src` —
  запасная ступень, `srcset`/`sizes` — десктопная лестница (её же получает
  `noscript`), мобильная — в `data-deferred-srcset-mobile`. Вьюпорт при
  построении не читается, поэтому разметка сервера и первого клиентского прохода
  совпадает; лестницу по вьюпорту (`articleBodySlots.ts`, порог мобильного слота)
  выбирают обе реализации выпуска. Адрес оригинала без `w` из острова в сеть не
  уходит: бэкенд отдаёт на него мастер с `no-store`, а полный рендер потом
  перекачивал тот же кадр ступенью. Внешние картинки остаются как есть. Сторож —
  `scripts/verify-live-web-ssr.js` (#3408).
- Картинка острова несёт резерв места полного рендера: `width`/`height`
  (объявленные редактором, из имени файла либо запасные 800×450 с
  `data-aspect-fallback`) и `aspect-ratio` в `style`. Расчёт один —
  `utils/richTextImageReserve.ts`, его берут и `normalizeImgTags`, и остров
  (`buildArticleBodyIslandHtml`, `articleBodyIsland.ts`). У
  запасного резерва остров пишет `aspect-ratio:auto 800/450`: после загрузки кадр
  принимает пропорцию файла средствами CSS, как полный рендер делает скриптом.
  Выпуск адресов сначала снимает заглушку (`src`), затем выдаёт `sizes`,
  `srcset`, `src`. Со стоящей заглушкой `sizes` заново выбирает уже загруженную
  картинку, Chrome снимает с элемента ленивый режим и следующий `srcset`
  запрашивает сразу — статья с 251 фото уходила в сеть 251 запросом. Между
  выпуском и загрузкой файла коробку держит только резерв (#3414). Сторожа —
  `articleBodyIslandImages.test.ts`, порядок правок в
  `richTextDeferredImages.test.ts`, отказ `scripts/verify-live-web-ssr.js` на
  отложенном кадре без резерва.
- Остров и полный рендер имеют одну блочную структуру (#4418): фасады
  YouTube/Instagram вместо живых `iframe`, деление абзаца «фото + подпись»,
  группы и обтекание фото, рамки кадра, подписи Instagram, списки и якоря
  заголовков строит общий `articleBodyStructure.ts` (раскладка картинок —
  `articleBodyLayout.ts`), обтекание текстом — `groupInlinePhotoFlow`.
  Остров отличается только адресами и резервом картинок. `sizes` по-прежнему
  считается по разметке автора, до раскладки, как у полного рендера. Строит
  остров только сервер (`articleBodyIslandSource.ts`, ветка
  `process.env.EXPO_SERVER`); клиент при гидрации берёт отрисованную разметку из
  документа по ключу тела статьи (`data-ssr-html-island-source`), поэтому
  структура статьи не входит в стартовый бандл страницы. Переход внутри
  приложения, смена языка контента и повторный монтаж с другим телом статьи
  острова не имеют (ключ тела не совпадает с серверным узлом) и идут через
  плейсхолдер расчётной высоты до полного рендера. Подмена острова
  происходит, когда он касается экрана; читатель, пролиставший сразу к концу
  текста, стоит под всем телом статьи, и любая разница высот сдвигает экран
  целиком: на статье 201 тело росло на 1075 px (CLS 0,89 на 390 px).
  Сторожа — `articleBodyIsland.structure.test.ts`, `articleBodyIslandSource.test.ts`
  и `@travel-island-swap-cls390` в `e2e/travel-cls-production-smoke.spec.ts`
  (остров есть только в SSR-документе; гейт держит чанк `StableContent`, пока
  бросок не уведёт читателя под тело, и меряет высоту тела и layout-shift только в
  кадре подмены).
- Изменения slider/details/media обязаны проходить обе стороны bilateral
  contract: `npm run verify:slider` и `npm run verify:slider-perf`, с запуском
  через общий quality-gate lock по `docs/RULES.md`.

## Create/edit wizard architecture

| Owner | Ответственность |
| --- | --- |
| `components/travel/upsert/UpsertTravelRoute.tsx` | сессия редактора и form error boundary |
| `components/travel/upsert/EditorSession.tsx` | жизнь редактора: поддерево формы живёт до явного выхода из мастера |
| `components/travel/UpsertTravel.tsx` | SEO wrapper и controller/view composition |
| `components/travel/upsert/useUpsertTravelController.ts` | auth/access, form data, filters, draft recovery, wizard state |
| `components/travel/upsert/UpsertTravelView.tsx` | loading/error/access states и wizard chrome |
| `components/travel/upsert/WizardStepRouter.tsx` | выбор одного из шести step components |
| `components/travel/note/TravelNoteFlow.tsx` | двухэкранный редактор заметки (`publication_format: 'note'`) |
| `hooks/useTravelFormData.ts` | load/save/upsert, marker/media state и autosave contract |
| `hooks/useTravelWizard.ts` | step navigation, validation и publish transition |
| `hooks/useDraftRecovery.ts` | local draft persistence/recovery |

Шаги wizard:

1. `TravelWizardStepBasic.tsx`;
2. `TravelWizardStepRoute.tsx`;
3. `TravelWizardStepMedia.tsx`;
4. `TravelWizardStepDetails.tsx`;
5. `TravelWizardStepExtras.tsx`;
6. `TravelWizardStepPublish.tsx`.

### Сессия редактора (#3400)

Экран вкладки `/travel/<id>` остаётся смонтированным, пока автор ходит по сайту
его же кнопками и вкладками. Сессия редактора — всё поддерево формы: данные,
загрузка статьи, автосохранение, шаг мастера. У неё один владелец, `EditorSession`.

- Уход на другую вкладку приложения сессию не завершает. Возврат показывает
  набранное, статья с сервера не перечитывается, автосохранение скрытой формы
  продолжает работать.
- Браузерные «Назад» и «Вперёд» выходом не считаются, но исход зависит от
  истории навигатора. Если экран редактора уже был в его состоянии (повторный
  заход), экран остаётся смонтированным: набранное на месте, автосохранение
  скрытой формы его отправит. При первом заходе навигатор размонтирует экран
  сам: несохранённое уходит в локальный черновик, а возврат читает статью с
  сервера и предлагает черновик восстановить. Набранное не теряется в обоих случаях.
- Явный выход завершает сессию: кнопка выхода мастера с любым исходом («правок
  нет», «Сохранить и выйти», «Выйти без сохранения») и уход после подтверждённой
  публикации, отправки на модерацию (в мастере и в заметке) или решения модератора. Поддерево
  размонтируется, когда экран ушёл из фокуса. Следующий вход читает статью с
  сервера (`GET /api/travels/<id>/`).
- «Выйти без сохранения» дополнительно отменяет отложенное автосохранение и
  удаляет локальный черновик: отброшенные правки не уходят на сервер и не
  предлагаются к восстановлению. Выход без правок черновик не трогает —
  непринятое предложение восстановить его остаётся.

Новый способ покинуть мастер по решению пользователя вызывает
`useEndEditorSession()`, а не сбрасывает части формы по одной.

Служебный alt картинки веб-редактора — оформление для доступности, а не текст
статьи (#3427, #3434). Его исключает зарегистрированный image blot при чтении
форматов Quill (Delta/history) и экспорте HTML в буфер обмена. Поэтому undo/redo
и вырезание/вставка не превращают этот alt в авторский. Явно заданный alt,
включая совпадающий со служебным текст, сохраняется; маркеры происхождения в
сохраняемый HTML не добавляются. Интеграцию проверяет настоящий Quill в
`QuillEditor.web.openWithoutInput.test.tsx`; тест хука формы проверяет только
его собственный контракт загрузки и автосохранения.
Экспорт текущего DOM для HTML-режима, ручного сохранения и toolbar/media-правок
использует тот же serializer из `articleEditorQuillHelpers.ts`. Фильтрация
центрального `fireChange` применяется только к точной копии текущего DOM;
отдельная авторская HTML-замена сохраняет свой alt.

Намеренно пустой Quill scaffold — результат редактирования, а не пропавшее
начальное содержимое (#3434). Он не запускает setText/paste/remount и не
уничтожает Undo. Здоровая инициализация завершается один раз; отложенный
initial-sync проверяет актуальное принятое/эмитированное HTML перед timeout
и idle работой. Локальная правка делает прежнюю работу неактуальной, тогда
как настоящее внешнее обновление по-прежнему проходит synchronization/repair.
Это проверяется настоящим ArticleEditor/Quill с controlled parent и задержанным
acknowledgement, включая positive initial-empty/late-nonempty controls.

Граница немедленного focusout flush — весь существующий ArticleEditorShell,
включая свой toolbar. Переход к собственной Undo/HTML/media-кнопке не отправляет
pending parent change до native click: ранняя валидация могла передвинуть кнопку
между down/up. Переход наружу или null destination сразу flush'ит изменение,
в том числе при уходе из toolbar. Ref следует normal/fullscreen Shell без нового
wrapper; viewport для content/media helpers, history и IconButton не меняются.
Real-parent/real-Quill boundary tests и настоящий production cut/Undo/redo на42b
подтвердили неизменный DOM и стабильную цель native down/up/click.

Resize/orientation и изменение одного scroll owner будят прежнюю coalesced
safe-release транзакцию удержанной высоты статьи без polling. Видимый запас без
безопасного якоря остаётся удержанным. Положительные retained-slack сценарии
проверены19 real-DOM controls; живая mobile приёмка подтвердила healthy resize,
но положительное physical-held состояние в ней NOT_OBSERVED. Это явный предел
production evidence, а не основание снимать высоту без проверки. Native branch
controls не заявляют физическую device/performance-проверку.

### Помощник автора: заголовок, лид, SEO-описание (#2885)

Под `EXPO_PUBLIC_AI_ASSISTANT` (`utils/aiAssistantConfig.ts:isAiAssistantEnabled`)
в карточке «SEO-описание» шага публикации живёт панель
`components/travel/upsert/AuthorAssistantPanel.tsx`: три кнопки — «Предложить
заголовок / лид / SEO-описание» — просят у службы metravel-assist
`POST /ai/author-draft {text, kind, locale}` (клиент `api/aiAssist/authorDraft.ts`,
таймаут 20 с, адрес — `getAiPicksBaseUrl`) варианты по плоскому тексту описания
статьи (`htmlToPlainText`, хвост длиннее 8000 знаков отбрасывается). Панель
грузится отложенным чанком по литеральному `process.env.EXPO_PUBLIC_AI_ASSISTANT`
(#2738): без флага её кода нет в сборке и запросов к `/ai/*` страница не делает.
Кнопки активны от `AI_AUTHOR_DRAFT_PANEL_MIN_TEXT_CHARS` (1000) знаков текста, иначе
подсказка с текущей длиной. Состояния: idle → loading → variants | limit
(`429 limit`, 5 запросов/сутки/IP) | unavailable (`503`, сеть, таймаут).
«Вставить»: заголовок → `name`; лид → первым абзацем `description` как `<p>` с
экранированным текстом перед существующим HTML, без разбора остального
(ARTICLE-FORMAT-PRESERVATION-001; редактор шага 1 подхватит новое значение при
монтировании); SEO-описание → `meta_description`. Сервер: промпт «только по
тексту, ничего не выдумывать, без ссылок», ответ на языке `locale`, страж ссылок,
обрезка по бюджету (`AI_AUTHOR_DRAFT_SHAPES` в `api/aiAssist/policy.ts`) —
`services/ai-assist/README.md`. `kind: 'trip'` зарезервирован за #2911.
Регрессии: `__tests__/scripts/ai-assist/authorDraft.test.ts`,
`__tests__/api/aiAssist/authorDraft.test.ts`,
`__tests__/components/travel/upsert/{AuthorAssistantPanel,PublishSeoCard,useTravelPublishChecklist.seo}.test.*`.

### Вход в авторство из статьи (#2677)

Общее приглашение рядом с гостевым CTA сохранения открывает `/travel/new` с
ограниченным контекстом `source_travel_id`, `country`, `place`; все переходы через
регистрацию и вход сохраняют этот адрес. Автор исходной статьи приглашения не видит.
Нормативные состояния и responsive-макет:
`docs/design/travel-article-share-trip-2677.md`.

Имя места (город, затем первая именованная точка) становится редактируемым `name`;
страна точно сопоставляется существующему каталогу и редактируется на первом шаге
этого сценария. Исходные текст, фото и координаты не копируются. Контекст не
расширяет backend payload и не подменяет источник аналитического провайдера.
Одноразовое предзаполнение входит в чистую baseline до autosave; восстановленный
черновик, редактирование существующей поездки и пользовательский ввод имеют
приоритет. Обычные входы в мастер сохраняют прежнее поведение.

### Короткая заметка о поездке (#2666)

`/travel/new?mode=note` открывает тот же Travel в двух экранах
(`components/travel/note/TravelNoteFlow.tsx`, логика —
`components/travel/note/useTravelNoteFlow.ts`, правила — `utils/travelNote.ts`):
1) «Фото» — 1–10 кадров галереи, первое открывает заметку; 2) «Место и рассказ» —
поиск места, название (подставляется из места и редактируется) и простой текст,
который уходит в `description` абзацами `<p>`. Любой другой `mode` и вход без
параметра — прежний шестишаговый мастер.

- Формат хранит сервер: `publication_format: 'full' | 'note'` (#2699). Новая
  заметка отправляет `note` первым же сохранением; дальше редактор выбирается по
  полю записи, а не по URL. Суперадмин открывает чужую заметку в полном мастере:
  одобрение и отклонение живут только в его шаге публикации.
- Черновик создаётся по первому выбранному фото (`resolveTravelId` у
  `GallerySection`/галерей web и native), не при открытии страницы.
- Страна точки берётся из выбранного места по каталогу стран; если её не удалось
  сопоставить, место не сохраняется (сервер не примет точку заметки без страны).
- Поиск места заметки и шага «Маршрут» мастера (`LocationSearchInput`) — свой
  шлюз `POST /api/routing/address-search/` (#4449, общий с планировщиком карты,
  хук `useAddressLookup`): подсказки на лету — только без кириллицы, от 3 символов
  после паузы ввода 500 мс; кириллица («Париж», «Тбилиси») — по Enter или кнопке
  «Найти» одним явным поиском `mode: "search"`, при кириллице без нажатия под
  полем подсказка «Нажмите «Найти»/Enter». Центр выдачи не передаётся. Без
  автоповторов, кроме одного тихого повтора занятого слота; отказ шлюза — ошибка с
  «Повторить», а не «ничего не найдено». Контракт режимов —
  `docs/features/map.md` → «Подсказки на лету и явный поиск адреса (#4449)».
  Шлюз знает страну только кодом,
  а `/api/countries/` сопоставляется по имени (кодов в нём нет), поэтому имя страны
  выбранной точки даёт один обратный геокод по выбору (`reverseGeocodePoint`, как
  при тапе по карте; адаптер `components/travel/locationSearchPlace.ts`). Нет ответа
  или код спорит с кодом подсказки — страны нет, она не угадывается.
  Категории статьи и точки не запрашиваются.
- Готовность к отправке (`getNoteModerationIssues`) повторяет серверную: ровно
  одна точка со страной, не меньше 50 видимых символов (символы Unicode без
  невидимых Cc/Cf, как `len()` на сервере), 1–10 фото галереи. Плюс название от 3
  символов: без него сохранение подставило бы служебный плейсхолдер черновика.
  Шаг новой заметки хранится под своим ключом (`metravel_travel_wizard_step_new_note`),
  чтобы брошенный полный мастер не открывал заметку сразу на втором экране.
  Отправка — та же каноническая команда `intent='submit'`; после неё экран
  «Отправлено на модерацию». Чек-лист и проверки модератора в полном мастере для
  заметки используют этот же набор.
- События `route_create_started`, `route_create_publish_attempt`, `travel_publish`
  и остальные события создания маршрута несут `mode: 'note' | 'full'`.
- Входы (#2829): призыв статьи «Были здесь?» ведёт в заметку, второй кнопкой —
  в полный мастер; оба с контекстом статьи (`source_travel_id`, `country`,
  `place`). «Короткая заметка» стоит рядом с полным мастером в меню аккаунта и в
  листе «Ещё». Ссылку строит только `buildTravelArticleCreateIntentHref(intent,
  mode)`, поэтому вход и регистрация гостя возвращают его в тот же режим.
  `content_create_cta_click` у входов в мастер несёт `mode`. Плитка «Создать» в
  шапке профиля остаётся одной: пятый чип — предел полосы на 320 px (#2141).

### Media upload contract

- Native-редактор фото точки: после таймаута сообщение остаётся над сохранением
  до явного закрытия или нового выбранного фото (#3313 → #3452). Отмена picker
  его не очищает; другая точка/новое открытие редактора не наследует ошибку.
  Немедленный тост, блокировка сохранения и остальные коллекции сохранены.

- Desktop web сохраняет drag-and-drop как дополнительный способ загрузки
  обложки и фотографий галереи; выбор через системный file picker остаётся
  доступным по нажатию.
- Mobile web и Android используют touch-first действия в одинаковом порядке:
  `Выбрать из галереи`, затем `Сделать фото`. На мобильных поверхностях не
  показываются desktop-инструкции про перетаскивание файлов и большая dropzone.
- Mobile web camera action использует системный image input с
  `capture="environment"`; Android использует `expo-image-picker` и штатные
  media-library/camera permissions. Отмена picker не считается ошибкой.
- Нормативные состояния: idle, selecting/cancelled, uploading/progress,
  success, permission denied, validation/upload error, existing image/remove.
  Подписи, ошибки и accessibility labels локализуются в RU/BE/UK/PL/EN.
- Upload data contract не зависит от платформы: реальный файл отправляется в
  текущий multipart `uploadImage` flow с `file`, `collection` и `id`; preview
  или mock не подменяет серверную загрузку после появления travel/point id.

Create flow синхронизирует выданный backend ID в route params после первого
успешного save. Draft recovery не заменяет server save и не является
подтверждением publish/moderation.

### Media upload contract

- Desktop web сохраняет drag-and-drop и выбор файлов для обложки и галереи.
- Mobile web и Android используют touch-first действия в одном порядке:
  «Выбрать из галереи», затем «Сделать фото»; drag-and-drop copy и большая
  desktop dropzone на этих поверхностях не показываются.
- Mobile web gallery input использует `accept="image/*"`, camera input —
  `accept="image/*"` и `capture="environment"`; Android использует
  `expo-image-picker` с gallery/camera permission paths.
- Нормативные состояния: idle, selecting/cancelled, uploading/progress,
  success, permission denied, validation/upload error и existing image/remove.
- Multipart upload contract не меняется: `file`, `collection`, `id`; gallery
  maxImages, delete и reorder сохраняют существующие API shapes.

## Data/API ownership

Server state хранится в React Query и использует централизованные query keys.
Zustand/context остаются для client/UI state.

| Module | Endpoint family / role |
| --- | --- |
| `api/travelListQueries.ts` | `GET /api/travels/`, `/facets/`, `/random/`, `/near-location/` |
| `api/travelUserQueries.ts` | `GET /api/travels/` с user/status `where` contract |
| `api/travelDetailsQueries.ts` | `/api/travels/{id}/`, `/by-slug/{slug}/`, `/resolve-slug/{slug}/` |
| `api/misc.ts`, `api/miscOptimized.ts` | `GET /api/getFiltersTravel/` — семь массивов `{ id: number, name: string }` плюс `sortings`; страны отдельно из `/countriesforsearch/` или `/countries/` как `{ country_id: number, title_ru: string }` |
| `api/misc.ts` | `PUT /api/travels/upsert/` |
| `api/travelsMutations.ts` | `DELETE /api/travels/{id}/` |
| `api/travelsFavorites.ts` | mark/unmark favorite actions |
| `api/travelRating.ts` | travel rating POST и user-rating lookup |
| `api/comments.ts` | `/api/travel-comments/` tree/CRUD/like/reply |
| `api/travelRoutes.ts` | `/api/travels/{id}/routes/` list/upload/delete/download |
| `api/instagramPublish.ts` | optional Instagram publish integration |

### Social publish UI contract

Шаг 6 wizard использует одну карточку публикации для owner/admin и не смешивает
две разные операции:

- Instagram action публикует подготовленную галерею и caption в подключённый
  Instagram Business account;
- Facebook action публикует link-post на зафиксированную сервером Metravel Page:
  текст поста плюс canonical URL сохранённой статьи `/travels/{slug}`; preview
  берётся из Open Graph страницы, а Page ID не редактируется и не передаётся
  клиентом.

Normative states для обеих actions на desktop web, mobile web, Android и iPhone:
`idle`, `connecting`,
`publishing`, `published`, `already_published`, `not_connected`, `error`.
Используются существующие `Button`/Feather primitives; видимые подписи и
accessibility labels локализуются в RU/BE/UK/PL/EN. Facebook action остаётся
скрытой до появления подтверждённого backend capability, чтобы UI не предлагал
неработающую публикацию. Токены Meta, app secret и целевой Page ID принадлежат
backend-конфигурации и никогда не попадают в frontend bundle или request body.

`getFiltersTravel` не содержит `countries` или `year`: `countries` объединяются
клиентом только после отдельной runtime-валидации country endpoint, а `year`
остаётся пользовательским selection/input state. Невалидный обязательный массив
или item не считается пустым успешным справочником и должен попасть в query
error/retry path; кэшировать можно только последнюю валидную структуру.

### Backend-dependent границы

- `publish`, `moderation` и `enforce_moderation_validation` должны проверяться
  реальным upsert response, а не только состоянием формы;
- point/media upload завершается только после server IDs и upload response;
- comments/rating/favorites требуют auth/error/empty evidence;
- route file preview/upload/download зависит от server multipart/parser contract;
- stale public cache обеспечивает degraded read, но не подтверждает свежесть API;
- optional external/Instagram/Telegram integrations не считаются готовыми без
  configuration и runtime evidence.

Frontend не должен маскировать отсутствующий backend contract permissive mock
fallback. Backend blockers оформляются как `area=back` задачи.

## Client state

| Owner | Роль |
| --- | --- |
| React Query | lists, detail, facets, ratings, route files и server mutations |
| `hooks/useFavoritesData.ts` | favorites cache/sync (React Query, #994) |
| `hooks/useRecommendedTravels.ts` | recommendations cache (React Query, #994) |
| `hooks/useViewHistory.ts` | история просмотров (React Query, #994) |
| `stores/travelSectionsStore.ts` | commands для detail sections |
| `stores/travelStatusStore.ts` | `visited/planned/wishlist` и calendar state |
| wizard hooks/component state | текущий step, draft/autosave, local form/media state |

## Route points и map contract

- Detail point cards и `/map` используют общий point/place content/action model
  там, где это возможно.
- Клик по point card или изображению фокусит и поднимает marker, но не открывает
  popup автоматически; popup открывает явный marker tap.
- Web embedded map использует React Leaflet; native embedded map — Leaflet в
  WebView. Это отдельные adapters от основной `/map`, поэтому parity проверяется
  отдельно.
- Выбранный ID хранится в модели секции и передаётся карте и списку (#3574).
  На web используется `MarkerClusterGroup`, в native WebView —
  `nativeRouteClusterScript.ts`. При выборе карточки карта раскрывает
  кластер со связанной меткой. Подсветка и фокус передаются через мост
  без пересборки HTML карты.
- Координаты доступны для copy, internal detail/article links остаются internal,
  external navigation проходит через centralized link helpers.
- Navigation set: Google Maps, Apple Maps, Organic Maps, Waze, Яндекс Карты,
  Яндекс Навигатор, OpenStreetMap.
- Travel status виден текстом: `Был здесь`, `Хочу поехать`, `Планирую`.
- Сообщение о закрытом или неясном доступе к точке (#4357, бэкенд #4415):
  пункт «Сообщить об изменении доступа» в «⋯» карточки точки и кнопка строки в
  режиме списка. Пункт есть только у точек из `point_ids` ответа
  `GET /api/travel-point-access-reports/capability/?travel_id=`; 404 или ответ не
  по контракту скрывают его. Хозяин действия и диалог грузятся из
  `travelPageDeferredWidgets`. Тело POST — только `schema_version`, `travel_id`,
  `point_id`, `issue` и одно из `observed_on`/`observed_month`. Ссылку-источник
  сервер не принимает. Отправка только после шага подтверждения; отмена не
  делает запрос и возвращает фокус на действие точки. Гость уходит на вход с
  `?accessReport=<id точки>` и после входа видит диалог этой точки. В аналитику
  уходит `travel_point_access_report_sent` только с `issue`. Очередь
  `pending_review` разбирает администратор на `/app-stats`: панель скрывается
  при 401/403/404, решение `reviewed`/`dismissed` статью не меняет.

- «Доступ и правила» (#4356, бэкенд #4414): блок в начале секции карты по полю
  `access_decision_v1` ответа detail. Поле приходит только браузеру и приложению:
  в SSR его нет, срок свежести держит сервер, поэтому сохранённые копии статьи
  поле не хранят (`saveStaleTravelDetail`, белый список офлайн-снимка, форма
  редактора), а гостевая копия в памяти живёт не дольше `staleTime` запроса —
  10 минут (`GUEST_TRAVEL_CACHE_TTL_MS`). Разбор —
  `readTravelAccessDecision`: чужая версия, статья или точка и любое нарушение
  контракта скрывают блок целиком. Официальная проверка (дата и источник), наш
  визит и «Не подтверждено» подписаны раздельно. «Показать старт на карте» —
  общий фокус точки статьи. Правка статьи или точки снимает запись на сервере до
  нового review и approve.
  Web-заглушка секции карты резервирует высоту блока по числу правил
  (`TravelAccessDecisionReserve`): без неё рост секции в одном кадре с прокруткой
  давал CLS 0,46 на 390 px.

Канонические UI-правила находятся в [docs/RULES.md](../RULES.md), map ownership —
в [map feature map](./map.md).

### Ранний резерв GPX-профилей (#3436)

Web использует валидный `route_track_files_count` из initial SSR loader и
нормализованных данных статьи: deferred-placeholder и первый кадр карты
резервируют 560 px на файл до загрузки списка/парсинга. Отсутствующий,
некорректный или нулевой count не добавляет слот. Резерв сохраняется через
парсинг и Suspense графика; готовые профили видны сразу, а существующий
measured-flow снимает излишек. Один файл может содержать несколько профилей:
count не подменяет фактический результат парсинга. Web SVG держит
`CHART_HEIGHT` и при общем `height:auto` для media. Native, timing запросов и
геометрия данных не меняются.

Для смешанного GPX (#4254) в одном файле может оказаться несколько независимых
линий. До замены пустой области измеряем её начало относительно блока карты.
Когда графики перерастают занятое место и эта граница уже выше линии чтения,
поток сохраняет положение видимых точек. При чтении карты сохраняется положение
карты. Быстрая проверка фиксирует высоту блока, позицию точек, число графиков
и отсутствие оставшегося резерва. На SSR шаги по 400 px доводят начало
описания до видимой части страницы перед ожиданием полного HTML.

На production `4c1de3a60d4ecfbf62d2ae60f46f541b0d9f3532` прошли 45 полных
fresh-guest прокруток от начала статьи шагом 400 px: 544 — mobile/desktop
12/12 при 220 ms; 470 — mobile 5 при 220 ms, desktop 8/8 при 220/450 ms.
Max CLS `0.009893247492972202`, источников points/map и `route-elevation-*` — 0;
достигнут реальный низ, профили загружены, резерв убран. После подтверждённого
пересечения чужой нагрузки исходные случаи 43/45 исключены и заменены двумя
новыми тем же harness: итог — 43 чистых исходных + 2 замены. Slow-reader,
реальная статья 967 без файлов, natural surplus и touch/swipe прошли;
`verify:slider` 2/2 и `verify:slider-perf` 37/37 обновлены на том же app SHA.
Raw/provenance: `.codex-temp/sprint35-frontend/fresh45-aggregate-4c1.json` и
`controls-runtime-4c1.json`.
Console/network raw не объявлены чистыми: сохранены policy/Tripvenue/Instagram
наблюдения и same-origin tile `ERR_ABORTED` без доказанной причины отмены.
Они не блокируют неизменённый CLS/profile/count/reserve/bottom gate по
классификации координатора; причина tile cancellation не оценена и не исправлена.
Точная таблица и ограничения capture —
`.codex-temp/sprint35-frontend/fresh45-console-network-ownership-4c1.json`.

Guard `@route-profile-ssr-count` в существующем
`e2e/travel-cls-production-smoke.spec.ts` сверяет id/slug и целочисленный
неотрицательный count исходного HTML 544/470/967 с настоящим detail API.
Он использует только GET, без hydration, подмены данных и новой allowlist;
запуск требует `ROUTE_PROFILE_EXPECTED_SOURCE_SHA`. Его test SHA отделён от
app SHA. Guard прошёл независимое ревью/финальный gate, scoped TS/ESLint,
OpenSpec strict, diffcheck и checkfast (6 paths/1 lint target). Три новых
GET-only случая прошли 3/3: 544 SSR/API 1/1, 470 1/1, 967 0/0, с pin4c1
до и после каждого случая. As-tested source base —
`eb4f7e25e909b5f4b36c92aea64f1849ca3ad1cd`, diff fingerprint —
`706e47d83f1139a16d36c002a80093e2460d69aa8cd542c7d605966ec90b2da3`;
коммит test/docs и закрытие борда фиксируются отдельно после обычных hooks.
Это не означает выкат более новых Map/API изменений. Полный e2e TypeScript остаётся NOT PASS:
6 прежних ошибок в 3 неизменённых specs; он не заменён scoped проверкой.

## Проверки по scope

Ближайшие test surfaces:

- list: `__tests__/components/listTravel/`,
  `__tests__/api/fetchTravels.userScoped.test.ts`;
- detail: `__tests__/components/travel/TravelDetails*`,
  `__tests__/hooks/useTravelDetails*`, `__tests__/api/travels*.test.ts`;
- wizard: `__tests__/components/travel/TravelWizard*`,
  `__tests__/components/travel/UpsertTravel*`;
- map/route points: `__tests__/components/travel/TravelDetailsMapSection.test.tsx`,
  `__tests__/components/travel/TravelRouteMapBlock.test.tsx`,
  `__tests__/components/travel/TravelMap.native.test.tsx`;
- browser: `e2e/travel-detail-page.spec.ts`,
  `e2e/travel-full-flow.spec.ts`, `e2e/travel-crud.spec.ts`,
  `e2e/travel-wizard.spec.ts`, `e2e/travel-route-line.spec.ts`.

Минимальный выбор проверки:

- docs-only изменение: structural Markdown/link/path check;
- list/detail/wizard logic: ближайшие targeted Jest tests +
  `npm run check:fast`;
- visible web flow в `testing`: browser screenshot + console/network check;
- route-point native behavior в `testing`: локальная Android build/install и device flow;
- travel hero/slider/media: `npm run verify:slider` и
  `npm run verify:slider-perf` через общий quality-gate lock;
- medium/cross-cutting change: code-level checks до review;
  `npm run check:preflight` после review в `testing` и operation gate.

## Технический долг

- Актуальные oversized hotspots и порядок extraction живут в
  complexity guard и MCP task board, а не дублируются моментальными LOC в этом
  файле.
- `ListTravelBase`, recommendations, slider/publish/point-list modules требуют
  постепенного behavior-preserving split по ownership, а не переписывания всего
  travel flow.
- Embedded travel map и основная map-фича повторяют часть marker/WebView/resize
  logic; shared DTO/escaping нужно расширять без слияния platform renderers.
- Jest coverage всё ещё исключает часть map/editor/media surfaces; coverage gap
  не следует путать с отсутствием targeted tests.
- Backend-dependent publish/moderation/media/comments/rating/route-file paths
  должны закрываться adapter tests и реальным API evidence.

## Performance contract

- [Travel details performance contract](../TRAVEL_PERFORMANCE_REFACTOR.md)
  фиксирует текущие hero/loading/bundle gates без исторического iteration log.
- Любые Lighthouse цифры считаются актуальными только для указанной даты,
  production build или real URL.

## Связанные документы

- [Архитектура и функциональность](../ARCHITECTURE.md)
- [Project rules](../RULES.md)
- [Testing guide](../TESTING.md)
- [Map feature map](./map.md)
- [Calendar feature map](./calendar.md)

### Язык авторского текста на веб-странице (#3644)

Язык интерфейса не меняет язык опубликованного заголовка и тела статьи. Если
детальный API отдаёт поддерживаемый явный `content_locale`, он приоритетен.
Без поля применяются только проверенные декларации
`AUTHORED_TRAVEL_LOCALE_DECLARATIONS_V1` (не язык браузера, авторского профиля,
страны или предполагаемый язык по алфавиту).

`content_locale` заполняет сервер: при сохранении статьи без языка вне черновика
он ставит `ru`, `be`, `uk` или `pl`, если это доказывает её текст (контракт —
`docs/api/travel-cards-and-language.md` бэкенда). Клиент язык по-прежнему не
угадывает. На карточке каталога подпись языка видна, только когда он отличается
от языка интерфейса.

Фильтр языка материала в публичном поиске (#5452) предлагает только языки с
положительным счётчиком из полного проверенного набора серверных фасетов
для текущих условий. Нулевые невыбранные языки скрыты; уже выбранный язык
остаётся доступен для снятия выбора, даже если его счётчик стал нулевым.
Пока значения отсутствуют, устарели или некорректны, новые варианты не
предлагаются и прежние счётчики не считаются текущими. Неизвестный язык
не считается русским; отсутствие фильтра по-прежнему означает любой язык.
Правило общее для web, Android и iOS; запросы, URL и счётчики API не меняются.

Редактор добавляет или обновляет декларацию только после проверки опубликованных
заголовка и основного текста. Берёт из публичной карточки точные `id`, канонический
`slug` и `content_updated_at`, указывает подтверждённый язык и источник проверки.
Смена даты авторского текста, слага, отсутствие ревизии или снятие публикации
отключают декларацию до повторной проверки. Чужие записи и неизвестные языки не
обозначаются. При добавлении серверного поля для записи проверенную декларацию
можно удалить после подтверждения API. Текст статьи и даты при этом не меняются.

В router SSR и после гидрации `lang` принадлежит только H1 и проверенному
авторскому телу. Подсказка внутри раздела статьи показывается на языке интерфейса,
если языки различаются. Навигация, возврат к каталогу, SEO URL и нативный интерфейс
остаются без изменений.

### Возврат к карточке публичной выдачи

Обычное открытие статьи в той же вкладке запоминает конкретную запись
истории, ключ карточки и её положение внутри списка. При Back или «К
результатам» список восстанавливает положение и фокус только после
подтверждённого возврата к этой записи с теми же фильтрами. Попытки ограничены
и отменяются, когда читатель взаимодействует со страницей. Новая вкладка,
прямой вход, переход на другую выдачу и браузер без подходящего API сохраняют
обычную навигацию без принудительного восстановления.
