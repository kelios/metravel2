# Фича: map

**Последняя актуализация:** 2026-08-13

**Ответственный домен:** frontend map/places

**Канонический обзор проекта:** [Архитектура и функциональность Metravel](../ARCHITECTURE.md)

## Назначение документа

Этот файл описывает текущие frontend-границы map-фичи: маршруты, движки,
platform adapters, data flow и минимальную проверку. Он не является
production-readiness отчётом. Реальная доступность результатов, кластеров,
маршрутизации и внешних слоёв зависит от backend/external services и должна
подтверждаться runtime evidence для конкретной задачи.

## TL;DR

- Web-карта использует Leaflet и React Leaflet.
- Основная Android-карта использует Leaflet внутри `react-native-webview`;
  `react-native-maps` в текущем map path не используется. `Map.ios.tsx` остаётся
  отдельным iOS renderer; он проверяется только в iOS-specific map scope.
- Общий screen/controller слой выбирает platform adapter через `MapPanel`.
- Встроенная карта деталей travel имеет отдельные реализации
  `TravelMap.web.tsx` и `TravelMap.native.tsx`; это не тот же renderer, что
  основная `/map`.
- Общими должны оставаться DTO точек, координатная валидация, popup/card model,
  navigation actions и UX-контракт. Web React Leaflet и native WebView renderers
  не нужно сливать в один cross-platform god-component.

## Статус по поверхностям

| Поверхность | Реализация в репозитории | Что требует отдельной проверки |
| --- | --- | --- |
| `/map` на web | React Leaflet, filters, radius/route modes, panels, overlays | browser flow, console/network, backend payloads |
| `/map` на Android | Leaflet HTML/JS в WebView, RN bridge, offline tile cache | при Android-specific изменении: локальная USB device build, permissions, WebView messages, tiles/offline |
| iPhone | `Map.ios.tsx` содержит WebView renderer | active release scope; simulator + physical iPhone map QA |
| Embedded travel map | React Leaflet на web, Leaflet-in-WebView на native | travel detail interaction и route-point parity |
| `/places` | отдельный places catalog поверх нормализованных map points | см. `docs/features/places.md`; backend-dependent |
| Quest maps | отдельные quest adapters | не принадлежат основной map renderer; проверяются quest-сценарием |

Наличие компонента или unit-теста не подтверждает доступность backend endpoint,
API key, WFS/Overpass/OWM provider либо корректную работу на реальном устройстве.

## Маршруты и точки входа

| Route / surface | Файл | Ответственность |
| --- | --- | --- |
| `/map` web | `app/(tabs)/map.web.tsx` | hydration gate, SEO, Leaflet CSS, lazy screen shell |
| `/map` native | `app/(tabs)/map.tsx` | тонкий route к `screens/tabs/MapScreen.tsx` |
| Map screen | `screens/tabs/MapScreen.tsx` | композиция map canvas, desktop/mobile chrome и screen states |
| `/places` | `app/(tabs)/places.tsx` | каталог точек; отдельный owner, общий point/place contract |
| `/travels/:param` map section | `components/travel/details/sections/TravelDetailsMapSection.tsx` | встроенная карта и route points на detail page |
| `/quests/map` | `app/(tabs)/quests/map.tsx` | quest map route, не основной `/map` renderer |

## Ownership и слои

| Слой | Основные файлы | Что ему принадлежит |
| --- | --- | --- |
| Route | `app/(tabs)/map.tsx`, `app/(tabs)/map.web.tsx` | entry point, SEO/hydration shell |
| Screen composition | `screens/tabs/MapScreen.tsx`, `screens/tabs/map.styles.ts`, `screens/tabs/mapScreenHelpers.ts` | desktop/mobile composition, screen-level state wiring |
| Facade | `hooks/useMapScreenController.ts` | объединение coordinates, filters, data, route и panel controllers |
| Focused controllers | `hooks/map/` | `useMapCoordinates`, `useMapFilters`, `useMapDataController`, `useMapTravels`, `useMapClusters`, `useRouteController` |
| Engine boundary | `components/MapPage/MapPanel.tsx` | выбор web/native renderer и общий prop contract |
| Web renderer | `components/MapPage/Map.web.tsx`, `components/MapPage/Map/*` | React Leaflet canvas, markers, clusters, layers, popups, route line |
| Native renderer | `components/MapPage/Map.ios.tsx`, `components/MapPage/Map.android.tsx` | Leaflet WebView, RN↔WebView bridge, native tiles/offline, native map UI API |
| Shared map chrome | `components/MapPage/MapCanvas.tsx`, `MapScreenParts/`, `MapMobile/`, `MapBottomSheet*`, `MapMobileLayout.tsx` | loading, panels, mobile sheet, floating controls |
| Place surface | `components/MapPage/Map/createMapPopupComponent.tsx`, `Map/PlacePopupCard/`, `MapPlaceBottomCard.tsx` | единый content/action model для popup и mobile bottom card |
| Embedded travel renderer | `components/MapPage/TravelMap.web.tsx`, `components/MapPage/TravelMap.native.tsx` | карта внутри travel details, отдельный platform adapter |

`components/MapPage/Map.android.tsx` переэкспортирует `Map.ios.tsx`: обе native
платформы используют один WebView renderer. Импорт `components/MapPage/Map`
разрешается непосредственно в `.web`, `.ios` или `.android` renderer
соответствующей сборки; отдельного generic fallback нет.

## Platform engines

| Concern | Web | Android/iOS |
| --- | --- | --- |
| Движок | Leaflet + React Leaflet | Leaflet внутри `react-native-webview` |
| Runtime loading | `useLeafletLoader`, web CSS/runtime loaders | inline Leaflet assets из `utils/leafletInlineAsset.ts` |
| Markers/clusters | React components/layers | сериализованный payload, injected JS, server cluster data |
| Overlays | `config/mapWebLayers.ts`, `utils/mapWebOverlays/*` | тот же сериализуемый набор layers; числовые weather labels — один контроллер `utils/mapWeatherLabels.ts` (ячейки = тайлы фиксированной сетки `k/x/y`, кэш температуры 20 мин, патч `{add, removeKeys}`, ≤16 подписей вне зон кнопок и шторки, панель под маркерами; #2661): web применяет патч в `weatherTempLabelsOverlay.ts`, native считает и запрашивает OWM на стороне RN (`useNativeWeatherLabels`), WebView только рисует `__metravelSetWeatherLabels` |
| View commands | Leaflet refs/API | `injectJavaScript` через `MapUiApi` |
| Map events | React Leaflet handlers | `WebView.onMessage` |
| Offline map data | point-index package only; no tile bulk download | transparent seven-day cache of tiles actually viewed; lawful PMTiles option is documented in ADR 0004 but remains `wont_do` until the owner approves its license and budget |

### Desktop-ветка `/map` (ширина ≥ 768): одна модель на всех платформах

Desktop web, iPad и Android-планшет рендерят одну desktop-ветку
`components/MapPage/MapScreenParts/MapScreenDesktop.tsx`: строку «панель |
карта» делает #2155, модель панели — #2172. Платформа меняет только движок
(тень, касания), а не модель взаимодействия:

- Состояний два: панель развёрнута или свёрнута в полосу 56 с иконками «Места»,
  «Маршрут», «Фильтры». Состояния «скрыта» нет: невидимая панель в строке
  оставляла пустую колонку, на iOS мёртвую, на Android нажимаемую.
- Кнопка сворачивания `map-panel-collapse-button` — одна и та же кнопка у
  правого края панели на всех платформах, различается только родитель. На web
  она ребёнок панели за её краем: DOM доводит касание. На native она сосед
  панели в строке, в той же точке и внутри границ строки. Android раздаёт
  нативное касание по границам родителя, и ребёнок за краем панели отдавал тап
  ещё и WebView карты под ним: во вкладке «Маршрут» ставилась точка (#2172,
  проверка #2113). По той же причине у шеврона, «Развернуть панель», вкладок
  шапки, «Подсказки», «Слои» и «Радиус» нет `hitSlop`: JS-цель на Android
  растёт на `hitSlop`, а нативное касание за границей кнопки уходит в карту.
  Таргет — собственный бокс 44.
  Дикторы (#2243): порядок чтения задают разные правила — iOS читает
  сабвью в порядке монтирования, а Fabric монтирует соседей, отсортировав их по
  `zIndex` (`ConcreteViewShadowNode.h`, `sliceChildShadowNodeViewPairs.cpp`);
  Android сортирует детей контейнера по геометрии (`ViewGroup.ViewLocationHolder`,
  STRIPE: при вертикальном перекрытии меньший `left` первым). Видимый шеврон
  обязан рисоваться над краем карты (`zIndex` 1002), поэтому на обеих
  платформах он читался после панели. Механизм один: видимый шеврон скрыт от
  дикторов, а его двойник `map-panel-collapse-a11y` (та же подпись и роль,
  кадр шеврона, `pointerEvents="none"`, активация `onAccessibilityTap` на iOS и
  действием `activate` на Android) стоит первым в строке без `zIndex` в слоте
  `collapseToggleLead` от левого верхнего угла строки (`left 0`). Проп
  `experimental_accessibilityOrder` не годится: его читают только при нативном
  флаге `enableAccessibilityOrder` (по умолчанию `false`,
  `ReactNativeFeatureFlags.js:251`, `RCTViewComponentView.mm:452-453`,
  `ReactViewManager.kt:102`), включить его можно только нативной сборкой. Так
  VoiceOver и TalkBack читают «Свернуть панель» до вкладок и содержимого
  панели. После
  нажатия «Свернуть панель» фокус диктора переводится на «Развернуть панель»,
  после «Развернуть панель» — обратно на «Свернуть панель»
  (`AccessibilityInfo.sendAccessibilityEvent(ref, 'focus')` из эффекта коммита,
  когда целевой узел уже смонтирован); иконки полосы фокус не переносят. Web
  сохраняет DOM-модель фокуса. Контроль — `MapScreenDesktop.native.test.tsx`.
  Внутри открытого поповера касание мимо карточки забирает его подложка, а не
  карта.
- `MapPanelHeader` — только desktop-шапка: ряд принадлежит только вкладкам.
  Три вкладки во всю ширину в порядке полосы 56 — «Места» (`map-panel-tab-travels`,
  бейдж счётчика «999+» справа от иконки), «Маршрут» (`map-panel-tab-route`),
  «Фильтры» (`map-panel-tab-filters`, вид `activeTab === 'search'`, выбран на
  старте); вкладка — колонка «иконка (+ бейдж) над подписью», бокс 44 без
  `hitSlop`, ровно одна `selected` в `tablist`. Доступное имя начинается с
  подписи: «Места: 1 234 точки» — полный счёт; для локальной выборки
  «Места: Загружено: 3 точки». Другие имена — «Маршрут», «Фильтры». Нормативы и
  бюджет ширины — `docs/design/map-panel-header-tablet.md` (#2217); бюджет из
  `getStyles()` держит `__tests__/app/mapLayout.test.ts`. «Сбросить фильтры» —
  `filters-reset-button` в подвале вкладок «Фильтры» и «Маршрут» (тот же
  `FiltersPanelFooter`, что в телефонной шторке); «Подсказки» — кнопка на карте.
  Телефонная шторка — свой слой `MapMobileLayout`.
- «Радиус» и «Слои» — круглые кнопки 44 в верхнем ряду у правого края карты на
  всех платформах, «Подсказки» (`map-desktop-help-button`) — под «Слоями».
  Верхний ряд держит не больше двух кнопок: он делит полосу с пилюлей «Искать в
  этой области» по центру карты (#2217); новые кнопки ставятся вниз по краю.
  «Радиус» и «Слои» работают через тот же `MapUiApi`. Плавающей кнопки фильтров и native-пилюли
  радиуса нет. Аппаратная Back на Android сначала закрывает открытый поповер, как
  в телефонной раскладке.
- «Подсказки» стоят на карте и нажимаются и при свёрнутой панели, а шаги 2–4
  тура указывают на вкладки шапки, которых в полосе 56 нет. Поэтому при
  свёрнутой панели кнопка сначала разворачивает панель, затем запускает тур
  (#2263): карточка шага стоит под своей вкладкой, а не по центру окна, и на
  native текст шага не отсылает к невидимым вкладкам. Контроль —
  `MapScreenDesktop.native.test.tsx`, `__tests__/routes/map-screen.test.tsx` и
  «Map tour with the panel collapsed (#2263)» в `e2e/map-page.spec.ts`.
  Набор шагов выбирает нарисованная раскладка (`layout` у `MapOnboarding`), а
  не платформа (#2303): desktop-ветка — шаги на вкладках `map-panel-tab-*`;
  телефон (mobile web и native одинаково) — `getPhoneOnboardingSteps`: вводный
  шаг, затем кнопки верхнего ряда `map-mobile-filters-button`,
  `map-mobile-open-list`, `map-mobile-route-button`. Цель каждого телефонного
  шага обязана существовать в `MapMobileTopOverlay` — это держит
  `MapOnboarding.phoneTargets.test.tsx`; подсветку и границы карточки на 390 —
  «layers card carries the map tour entry (#2251)» в
  `e2e/map-mobile-route-toolbar.spec.ts`.
- Безопасную зону ветка берёт сама, одним правилом `getDesktopBranchInsets`
  (`screens/tabs/mapDesktopInsets.ts`) для всех сторон. Сверху: на native у
  `/map` нет шапки приложения, поэтому строка, кнопки на карте, их поповеры и
  плашка «нет сети» сдвигаются на `insets.top` (#2172). По бокам: телефон
  Android в ландшафте (≥ 768 dp, edge-to-edge) попадает в эту ветку с вырезом
  камеры сбоку — поля строки (`mapContainer`), шеврон (`collapseToggleInPanel`
  читает те же `desktopRowPaddingLeft/Top`), «Слои», «Радиус», «Подсказки» и
  их поповеры (`DESKTOP_LAYERS_FAB_RIGHT`/`DESKTOP_RADIUS_FAB_RIGHT` +
  `insets.right`) сдвигаются на `insets.left`/`insets.right` (#2233). Кнопки
  внутри карты (`MapCanvas`) едут вместе со строкой. На web место держит
  страница, отступы 0. Связи держит `__tests__/app/mapLayout.test.ts`.
- Только web по природе: ручка ширины (мышь), сохранённые ширина и
  свёрнутость (localStorage). На native ширина панели 360, свёрнутость живёт в
  памяти экрана.
- Декор карточек (радиус 20, рамка, тень) общий. Тень на web — CSS, на native —
  `shadows.medium`/`elevation`; тень карты рисует `mapHost`, а `mapArea`
  обрезает WebView. Высота карты не превышает хост (`minHeight: 0`), а
  `Map.ios.tsx` пересчитывает Leaflet при смене и ширины, и высоты контейнера.
- Панель (`rightPanel`) своё содержимое не обрезает: на web desktop за её правый
  край выходят кнопка сворачивания и ручка ширины, на native `overflow: hidden`
  снял бы тень. Поэтому углы скругляют дети: верхние — шапка `tabsContainer`
  (`PANEL_RADIUS`, на web с #2245, на native с #2172), нижние — `panelContent`
  (24). Любой новый крайний ребёнок панели с собственным фоном обязан делать то
  же, иначе в тёмной теме по углам торчат «уши» цвета `surface` на `background`
  (`MAP-PANEL-UNCLIPPED-CORNERS-001`). Инвариант держат тест-отношение в
  `__tests__/app/mapLayout.test.ts` и проба «Map panel corners (#2245)» в
  `e2e/map-page.spec.ts` (820/1180/1440, светлая и тёмная тема).

Регрессия: `__tests__/components/MapPage/MapScreenDesktop.native.test.tsx`
(iOS и Android на ширине планшета; на web шеврон остаётся ребёнком панели),
`__tests__/components/MapPage/MapPanelHeader.test.tsx` (три вкладки, одна
выбрана, действий в шапке нет), `__tests__/app/mapLayout.test.ts` (бюджет
ширины вкладки), e2e `map-panel-tabs-production-smoke.spec.ts` (768–1440, панель
320, пять языков, «999+»: содержимое вкладки не выходит за неё) и тот же замер на
820 в `map-page.spec.ts`.

Действия над картой на планшетной ширине одинаковы на web и native (#2219):

- «Моё местоположение» — круглая кнопка 44 у левого края карты под полосой
  шеврона (`left 16`, `top = DESKTOP_MAP_LEFT_COLUMN_TOP` = 72, отсчёт от
  `mapArea`). На web её рисует Leaflet-колонка `MapControls`, в native WebView
  плавающих контролов нет — ту же кнопку в той же точке рисует `MapCanvas`
  (`map-desktop-locate-button`, имя «Показать моё местоположение», без
  `hitSlop`); различие — только движок. Масштаб и «Показать все места»
  плавающими кнопками на native не добавляются: масштаб — жестом, «Показать
  всё на карте» работает из поповера «Слои» (#2218).
- «Искать в этой области» (`map-search-this-area-desktop`) — пилюля вверху
  карты на всех платформах: после значимого сдвига в режиме «Радиус», без
  `hitSlop` (#2236), гейт `!isMobile` без `isWeb`. Центр — не карта, а
  свободная полоса верхнего ряда `desktopSearchAreaBand`: от края досягаемости
  шеврона (`DESKTOP_SEARCH_AREA_BAND_LEFT` = 40) до «Радиуса»
  (`DESKTOP_SEARCH_AREA_BAND_RIGHT` = 104 от правого края карты, от бокового
  инсета не зависит). Полоса — один flex-ряд (#2304): в нём пилюля качества
  геолокации и «Искать в этой области», ни один не абсолютный, поэтому они не
  пересекаются никогда. Приоритет у действия: пока оно видно, пилюля качества
  сворачивается до иконки (сообщение остаётся её доступным именем, на web —
  `role="img"` и подсказка `title` при наведении); действие
  центруется в остатке и не шире его (`maxWidth: '100%'`, одна строка с
  многоточием). Ни одно не выходит за полосу — ни к «Радиусу», ни к шеврону, —
  ни на какой ширине от 768, ни при вырезе, ни в длинной локали (замеры: Android
  807 dp с вырезом 48 — было −17,8 dp; iPad 820 — пилюля качества
  [432–792] закрывала действие [497–699]).
- Всё, что над картой внутри `mapArea`, живёт в одном слое `MapOverlayLayer`
  (`map-overlay-layer`): пилюля, «Моё местоположение», пилюля качества
  геолокации, гео-баннер. Слой — последний ребёнок `mapArea`, `box-none`, без
  elevation; у поверхности карты (`MapPanel`, native `mapContainer`) elevation
  нет. Причина (#2219, Android): JS-цель касания выбирается по `zIndex`, а
  нативное — соседям по Z (elevation) раньше индекса; поверхность карты с
  elevation 8 забирала нативное касание у кнопок с тенью 2 — нажатие «Моё
  местоположение» во вкладке «Маршрут» ставило ещё и точку маршрута.

Регрессия — `__tests__/components/MapPage/MapCanvas.test.tsx` (ios и android на
планшетной ширине, телефон и web), `mapOverlayLayer.native.test.tsx` (любой
интерактивный узел над картой — внутри слоя, слой после карты, elevation нет),
геометрия полосы на 768/807/820 с инсетом и без — `__tests__/app/mapLayout.test.ts`.
Нижний край ветки на native — над плавающим доком (#2243-III): строка
(`mapContainer.paddingBottom`) и поповеры «Слои»/«Радиус» (`maxHeight` до дока,
`getDesktopPopoverMaxHeight`) берут его высоту у единственного владельца
`useDockReservePx`; web держит свой резерв (`usesWebBottomDock`). Раньше на iPad
док закрывал подвал панели («Сбросить», «Построить маршрут»), касание уходило
во вкладку дока.

Открытый пробел (порядок дикторов): контролы над картой («Искать в этой
области», «Моё местоположение» — в `MapOverlayLayer` после карты; «Радиус»,
«Слои», «Подсказки» — в слое оверлеев экрана после строки) читаются после узла
карты. Двойники для них потребовали бы поднять состояние поповеров из
`MapScreenDesktopOverlays`; чистое решение — `experimental_accessibilityOrder`
после включения нативного флага (нужна нативная сборка).

### Web cold-start viewport and tiles

На основной web-карте готовность Leaflet и готовность базовой OSM-подложки —
разные события. `useMapController` передаёт `initialResultsSettled` через
`MapPanel` только web-renderer. Пока первый map data request остаётся в состоянии
`loading`, query выключен из-за потери focus либо новый anchor ещё проходит
debounce/placeholder fetch, `MapLogicComponent` не применяет radius auto-fit, а
`useMapInstance` не создаёт tile/overlay layers. После settled result set карта
синхронно применяет один стартовый fit и только затем разрешает подключение
слоёв. Retryable first-frame pane error получает один следующий animation frame
до разрешения fallback, поэтому он не открывает transient placeholder tiles.
Для settled empty result явный fallback — fit валидного radius circle; если fit
намеренно недоступен, сохраняется безопасный исходный viewport.

При открытии web-карты геолокация не запрашивается. В чистом компактном
вьюпорте документ может заранее загрузить плитку известного центра по
умолчанию. Сохранённая область и вход по ссылке отключают эту подстановку.

Гейт монотонный для смонтированного `MapContainer`: последующие background
refetch, pagination, pan/zoom и переключение `radius`/`route` не снимают и не
пересоздают базовый слой. С #2450 защёлка живёт в самом `useMapController`
(`initialResultsSettled` — `useState`, один переход `false → true`), поэтому
флаги `loading/isFetching/isPlaceholderData/isDebouncingFilters` в
`mapPanelProps` не входят и не перерисовывают рендерер на каждом тике
запроса. Это не debounce и не затрагивает Android WebView renderer, который
сохраняет собственный tile lifecycle.

### Web-слой мест и кластеров (#2451, поезд MAP-PERF 17.10.2026)

- Серверные кластеры рисует `Map/ServerClusterLayer.tsx` — один императивный
  `L.layerGroup` на карту с keyed-diff по `cluster.key` (центр до 4 знаков +
  count): повтор того же набора — 0 add / 0 remove, группа удаляется только при
  размонтировании; попапов и RN-поддерева у кластера нет, тап даёт
  `onClusterTap()` и `onClusterZoom({center, bounds, key, items})`. Иконки —
  один `divIcon` на класс `size|label|theme` (`Map/serverClusterIcons.ts`).
- Отдельные места (серверные `markers`, кластеры из одной точки через
  `splitSingletonClusters`, а без серверных данных — клиентские точки) рисует
  всегда смонтированный `MarkerClusterGroup` с ключом `placeKey`; переключения
  слоёв по порогу зума больше нет, на границе меняются только элементы.
  Следствие: соседние одиночные точки бэка могут клиентски сгруппироваться.
- Состояние вьюпорта и запроса кластеров живёт в листе внутри `MapContainer`
  (`Map/MapWebPlacesLayer.tsx`, `useServerPlaceLayerData` в
  `useMapRenderData.ts`): ответ кластеров не перерисовывает дерево `Map.web`.
  `MapWebLeafletCanvas` в `React.memo`, обработчики `useMapEvents` стабильны
  (`createStableMapEventsHook`), колбэки `RoutingMachine` мемоизированы.
- `Map.web` не подписан на `useBottomSheetStore`: высота листа читается
  `getState()` внутри обработчиков (фит, автопан попапа —
  `useMapPopupAutoPan` получает геттер), паддинг фита —
  `Map/mapFitBoundsPadding.ts` с устойчивой identity.
- Маркер места на web — `buildPlaceMarkerIconHtml` (`mapMarkerStyles.ts`): ≤2
  DOM-узла, птица как SVG data URI фоном, без `will-change`/`translateZ`, тень
  ≤8 px; кластер — 1 узел без бесконечного пульса. Native WebView держит прежний
  `buildBirdMarkerHtml`, но без `will-change`/`translateZ` на каждом маркере
  (полный перевод на лёгкий вариант — после замера на эмуляторе). `geoBanner` на mobile web — непрозрачный фон без `backdropFilter`.
- Тайлы (`useMapInstance`): `updateWhenIdle: L.Browser.mobile`, `keepBuffer:
  mobile ? 2 : 4`.
- Встроенная карта статьи (#3574) использует тот же `MarkerClusterGroup`.
  Выбранный ID связывает метку с карточкой. Запрос фокуса раскрывает группу
  через `zoomToShowLayer`, а тап по метке открывает попап.

Статический HTML bootstrap заранее загружает Leaflet/MarkerCluster CSS и может
сделать только connection-level preconnect к внешнему proxy в local/dev. Он не
подставляет guessed OSM URL в preload или SSG shell image: до settled data fit
неизвестны финальные zoom и tile coordinates, поэтому любой такой запрос мог бы
стать отдельным лишним уровнем до runtime base-layer attach.

Для всех web-карт (основная `/map`, карта квеста, встроенные карты travel,
планировщик, точки пользователя) действует общий контракт «первый кадр карты =
итоговая геометрия»: `utils/loadLeafletRuntime.ts` отдаёт движок только после
`whenLeafletCssReady()` из `utils/ensureLeafletCss.ts` — leaflet.css применён
(self-hosted или CDN-копия) либо подключён полный закреплённый vendor CSS из
`utils/leafletCssAsset.ts` — сразу после ошибки CDN-копии или не позднее 1 с.
Состояние загрузки сохраняется на link, поэтому уже случившаяся ошибка также
завершает ожидание. Ожидание идёт параллельно с JS-чанком и не роняет загрузку.
Без него первые кадры рисовали тайлы, SVG-слой маршрута и контролы в обычном
потоке, а приход стиля переставлял их в `position:absolute` — layout shift 0,11
на каждой перезагрузке карты квеста на desktop (#2324). Признак применённого CSS —
`.leaflet-pane { z-index: 400 }`; у `.leaflet-map-pane` своего z-index нет.
Регрессия — `e2e/quest-map-leaflet-css-first-frame.spec.ts` (leaflet.css
задерживается намеренно).

### Native bridge ownership

`components/MapPage/Map.ios.tsx` владеет протоколом основной native-карты:

- RN → WebView (#2453, поезд MAP-PERF): независимые каналы с diff по ключу
  вместо одного снимка состояния — `__metravelSetMarkers({add, removeKeys,
  reset?, pointsOnly, usesServerClusters})` по `placeKey`,
  `__metravelSetClusters({add, removeKeys, reset?})` по ключу кластера,
  `__metravelSetRoute(route)`, `__metravelSetCenter({lat,lng})`; плюс user
  location, zoom, overlays, resize invalidation и пакетные ответы тайлов
  `__metravelSetTiles([[key,dataUrl],…])`, `__metravelSetTileNetwork(online,
  forceRedraw?)`, `__metravelCaptureTiles(keys, gen)`. Генераторы скрипта —
  `Map/nativeMapLayersScript.ts`, diff на стороне RN — `Map/nativeMarkerDiff.ts`
  и `Map/nativeMapChannelController.ts`; `__metravelRenderPoints` остаётся
  совместимой обёрткой. Повтор того же набора — пустой diff, `clearLayers` не
  вызывается, смена центра или маршрута не пересериализует маркеры;
- WebView → RN: `READY`, `SELECT_PLACE`, `MAP_CLICK`, одно `MAP_VIEWPORT
  {lat,lng,zoom,bbox,byUser,centerMoved}` через 300 мс после `moveend`/`zoomend`
  (парсер `MAP_MOVED` оставлен для совместимости), `TILE_REQ` (только fallback),
  `TILE_CANCEL`, `MAP_TILES_STATE`, `TILE_CAPTURE`, `TILE_CAPTURE_DISABLED`.
  Приёмник вьюпорта в `Map.ios.tsx` проходит через общий
  `resolveViewportPublication` (`hooks/map/mapViewportCoverage.ts`): вьюпорт
  внутри уже загруженной области не трогает state и не даёт запроса кластеров;
- при серверных данных кластеров карта рисует только серверные `markers` (даже
  пустые), без подстановки всего списка `travelAddress`;
- `__metravelScheduleInvalidate` → `invalidateSize` запускается только на
  `rn-layout`/`resize`/`ready` (каскад коалесцируется в
  `components/map-core/leafletWebViewHtml.ts`), не на `moveend`/`zoomend` и не
  после рендера точек; `zoomAnimation`/`markerZoomAnimation` включены;
- dynamic payload передаётся через безопасную JSON-сериализацию и
  `injectJavaScript`, а не через пересборку HTML на каждое изменение данных;
  #5409 — страница WebView остаётся той же при смене темы. Команда
  `__metravelSetTheme` обновляет CSS и цвета контуров Canvas без перемещения карты.
  После настоящей перезагрузки `READY` и `onLoadEnd` получают текущую палитру.
  На мобильном экране приложения `MapScreenShell` закрывает тайлы под системной
  строкой непрозрачным фоном `surface` высотой `insets.top` без перехвата касаний.
- `onMapUiApiReady` отдаёт **полный** `MapUiApi` (`types/mapUi.ts`), собранный
  `Map/nativeMapUiApi.ts` (#2218): `zoomIn`/`zoomOut`, `centerOnUser`,
  `fitToResults` (кадр по текущим местам, одиночное место — зум 14),
  `fitToCoords`, `focusOnCoord`, `setOverlayEnabled`; `capabilities` —
  `canCenterOnUser: true`, `canFitToResults` = есть места, `canExportRoute: false`.
  Чего у движка приложения нет, то явный no-op с честной capability:
  `exportGpx`/`exportKml` (экспорта файлом нет), `setBaseLayer` (подложка одна,
  выбор подложки поповер показывает только при нескольких базовых слоях).
  Объявлять API приложения через `Pick<MapUiApi, …>` нельзя: так потребители
  поповера «Слои» и `showAllPlaces` молча получали пустоту. Контракт держит
  `__tests__/components/Map.ios.test.tsx` («#2218: … full MapUiApi contract»).
- Подгонка «под все места» после действия, меняющего набор («Сбросить всё» в
  ряду чипов, `map-mobile-show-all`), идёт по результатам **после** сброса, на
  web и native одинаково: `useFitToResultsWhenSettled` взводит запрос и
  выполняет `fitToResults` только когда нет debounce (флаг ожидания
  синхронный), запроса и placeholder прежнего набора; ядро читает последний
  API из ref, который карта пишет в своём эффекте раньше эффектов экрана.
  Раньше подгонка шла через кадр по набору до сброса (Android: одно место
  «Амбар» → zoom 14; из пустого результата карта не двигалась). Контроль —
  `__tests__/hooks/useMapScreenController.showAllFit.test.ts`.

### Native base tile lifecycle

`components/MapPage/Map/nativeTileBridgeScript.ts` владеет базовой подложкой
для iOS и Android (Android — реэкспорт `Map.ios`). С #2452 (поезд MAP-PERF
17.10.2026) владелец загрузки тайлов в онлайне — сам WebView: тайл ставится как
`<img crossOrigin="anonymous" src=шаблон>` (тот же `/proxy/tiles/osm/{z}/{x}/{y}.png`,
прокси отдаёт `Access-Control-Allow-Origin: *`), поэтому работают HTTP-кэш
WebView, параллельность браузера и отмена снятых тайлов (`_removeTile` подменяет
`src` и шлёт `TILE_CANCEL` раз в кадр). До этого каждый тайл шёл через RN как
base64 отдельным `injectJavaScript` (≈30 сообщений и 0,5–0,7 МБ через мост на
экран, 3 параллельных загрузки, FIFO без отмены) — главная причина «карта
тупит» в приложении.

Мост остаётся запасным путём и каналом офлайн-кэша:

- сетевая ошибка тайла → один `TILE_REQ {…, fallback: true}`; RN отвечает из
  дискового кэша или качает с ретраями (#1561) и инжектит пакетом
  `__metravelSetTiles` не чаще раза в кадр (`Map/nativeTileFallbackQueue.ts`:
  LIFO, 4 параллельно, тайлы прежнего зума получают пустой ответ сразу);
- офлайн (NetInfo) → слой целиком на мостовом пути; переход offline → online —
  ровно один `redraw()` через `__metravelSetTileNetwork(online, forceRedraw?)`
  (контроль MAP-IOS-TILE-GRAY-001 / #1665 сохранён); уход в офлайн redraw не
  делает, иначе тайлы из HTTP-кэша WebView сменились бы мостовыми, которых на
  диске может не быть;
- дисковый кэш (7 дней, формат прежний) наполняется БЕЗ повторной загрузки:
  после `MAP_TILES_STATE` (событие `load` слоя, несёт `bbox`/`zoom`) RN считает
  недостающие тайлы вьюпорта (`listViewportTiles` + `hasFreshCachedTile`, ≤48)
  и инжектит `__metravelCaptureTiles(keys, gen)`; WebView в idle рисует уже
  загруженные и ещё стоящие в DOM картинки в canvas и отвечает `TILE_CAPTURE
  {gen, tiles:[[z/x/y, dataUrl],…]}` пакетами ≤8; RN проверяет ключ `z/x/y`,
  PNG base64 и размер ≤400 КБ и пишет файл (`writeTileDataUrlToDisk`), ничего не
  инжектируя обратно. `movestart`/`zoomstart` и новый `gen` обрывают захват;
  `SecurityError` (tainted canvas, прокси без CORS) один раз шлёт
  `TILE_CAPTURE_DISABLED` и выключает захват до перезагрузки страницы, в
  двойную сетевую загрузку не откатывается. Bulk/prefetch регионов по-прежнему
  запрещён политикой tile.openstreetmap.org.

Инварианты мостового пути (действуют для fallback и офлайна):

- **ключ pending уникален на DOM-тайл.** Leaflet отдаёт в `createTile`
  ОБЁРНУТЫЕ координаты (`_wrapCoords`), поэтому на низком зуме несколько разных
  DOM-тайлов приходят с одинаковыми `z/x/y`. Ключ вида `z/x/y` их склеивал:
  вторая запись затирала первую, первый `<img>` навсегда оставался без `src` и
  без `done()`, то есть под `.leaflet-tile { visibility: hidden }`. `z/x/y`
  едут в сообщении отдельными полями — RN качает тайл по ним, а не по ключу;
- **нижняя граница зума считается от вьюпорта** (`NATIVE_BASE_MIN_ZOOM_SCRIPT`,
  глобалка `__metravelBaseMinZoom`). Ниже неё один мир Leaflet уже/ниже экрана
  и тайлов на остальную площадь просто не существует: подложка вырождается в
  серое поле независимо от сети. На iPhone 13 mini граница — z2;
- **граница едет за размером вьюпорта.** Стартовый замер берётся из
  `window.innerWidth/innerHeight` до layout, а WebView отдаёт финальный размер
  позже (RN-layout вкладки, поворот — тот же F-17-сценарий, ради которого живёт
  каскад `__metravelScheduleInvalidate` → `invalidateSize`). Поэтому мост
  подписан на `resize` и пересчитывает границу от `map.getSize()` через
  `map.setMinZoom`; если текущий зум оказался ниже новой границы, Leaflet сам
  подтягивает карту наверх. Нулевой `map.getSize()` (схлопнутый контейнер
  скрытой вкладки, промежуточный layout) означает «размер неизвестен», а не
  «нужен низкий зум», и игнорируется: иначе fallback опустил бы уже посчитанную
  границу обратно в серое поле. Формула берётся из одной глобалки
  `__metravelResolveBaseMinZoom`, её паритет с TS-версией закреплён тестом;
- **пустой ответ = ошибка тайла, а не успешная загрузка.** `done(null, img)` на
  пустом `dataUrl` вешал `leaflet-tile-loaded` на пустую картинку, и провал
  сети выглядел как здоровая карта. Теперь летит `tileerror` и растёт счётчик
  `failed`;
- **ретраи живут в RN** (`Map/tileFetchRetry.ts`): Leaflet тайл не
  перезапрашивает, поэтому единственный 429/503 из nginx-зоны при бурсте зума
  (#807) иначе консервировал бы серую клетку. Окно — две попытки поверх первой
  (400 мс, 1200 мс), уход в офлайн ретраи прекращает;
- **снятый с карты тайл чистит свою pending-запись** (`_removeTile`), иначе
  гонка зума копила записи до конца сессии.

Счётчики для разбора серой подложки на устройстве (IOS-07) читаются из WebView
через `window.__metravelGetTileStats()` → `{ requested, loaded, failed,
dropped, pending }`; сам слой лежит в `window.__metravelBaseTileLayer`, потому
что события `tileerror`/`load` живут на слое и на карту не всплывают.

Регрессия: `__tests__/components/MapPage/Map/nativeTileBridge.lifecycle.test.ts`
гоняет реальный Leaflet 1.9.4 через zoom-цикл до нижней границы на размерах
iPhone 13 mini и падает, если хоть один DOM-тайл остался без ответа. Уникальность
ключа наблюдаема только на кадре, где вьюпорт ШИРЕ мира (fallback-граница на
ландшафтном 1366 px): на телефоне граница z2 держит мир не уже экрана,
обёрнутые координаты там не повторяются вовсе и ключ `z/x/y` дефекта не
показывает — отдельный кейс держит именно этот кадр.

Сам lifecycle-тест монтирует мост своим `L.map({ minZoom })`, поэтому остаётся
зелёным, даже если проводка пропадёт из реального HTML. ПРОДОВУЮ сборку движка
(преамбула до `L.map`, `minZoom: window.__metravelBaseMinZoom`, тот же
`buildNativeTileBridgeScript`) держит `buildNativeMapHtml — engine regression
invariants` в `__tests__/components/map-core/leafletWebViewHtml.test.ts`.

Позиция пользователя на Android следует атомарному визуальному контракту:

- явный trusted target одной WebView-командой сначала создаёт accuracy-круг и
  общий с mobile web GPS-маркер (размер и цвет — `USER_LOCATION_MARKER_SIZE` /
  `USER_LOCATION_MARKER_COLOR` в `mapMarkerStyles.ts`, #1780: синяя точка в белом
  кольце, намеренно не бренд-оранжевая, чтобы «я» не путалось с POI-пином), а
  затем центрирует карту по той же координате;
- user-location pane находится выше POI/cluster `markerPane`, но ниже tooltip и
  popup, поэтому «Вы здесь» не скрывается маркерами и не перекрывает подсказки;
- сам GPS-маркер не перехватывает события, поэтому совпадающие POI/кластеры
  остаются доступными для нажатия, как на mobile web; у всего visual-only pane
  отключён DOM hit-testing, чтобы viewport-sized accuracy canvas не перекрывал
  нижний `markerPane`;
- ошибка отрисовки очищает визуальный слой и center target: состояние «камера
  центрируется, но точки нет» не допускается.

Тот же pane-контракт с #1780 действует и на web (`MapLayers.tsx`): маркер «вы
здесь» живёт в собственном pane `metravel-user-location` (z-index 625,
`pointer-events: none`), а не в общем `markerPane` (600) — иначе Leaflet
сортирует его с POI и кластерами по широте, и кластер севернее закрывает точку
целиком. Ловушка при правке: `utils/leafletFix.ts` патчит `Map.getPane` в
get-or-create, поэтому проверка «pane ещё нет» не работает — `getPane` сам
создаёт узел, но БЕЗ стилей. Стиль применяется безусловно, `createPane` остаётся
фолбэком для ванильного Leaflet.

С #1813 это правило живёт в одном месте — `components/MapPage/Map/ensureMapPane.ts`.
Новый pane веб-карты заводится только через него: хелпер знает все особенности
патча (get-or-create без стилей; detached-заглушка мёртвой карты, отсекаемая по
`isConnected === false`; контейнер карты или общий `mapPane`, которые тот же
патч отдаёт после `map.remove()` — стилизовать их нельзя, `pointer-events: none`
убил бы интерактивность всей карты) и возвращает имя pane либо `undefined` —
сигнал остаться в штатном pane Leaflet. Потребители: маркер «вы здесь»
(`MapLayers.tsx`) и оба слоя маршрута (`MapRoute.tsx`, `RouteLineLayer.tsx`).

`TravelMap.native.tsx` имеет более узкий отдельный bridge для embedded travel
map (`POINT_SELECT`, `CLEAR_SELECTED_POINT`, `OPEN_URL`, `RESIZE`). Изменение
одного bridge не означает автоматический parity второго.

При развитии bridge нужно выносить typed DTO, message validation, coordinate
normalization и escaping в общие модули, сохраняя renderers раздельными.

## Данные и backend contracts

Backend-facing map adapter — `api/map.ts`; React Query ownership находится в
`hooks/map/*` и использует ключи из `api/queryKeys.ts`.

| Функция | Endpoint family | Примечание |
| --- | --- | --- |
| `fetchTravelsForMap` | `GET /api/travels/search_travels_for_map/` | paginated radius/filter/search data |
| `fetchMapClusters` | `GET /api/map/clusters/` | bbox/zoom, optional query/category/radius; backend-dependent |
| `fetchTravelsNearRoute` | `POST /api/travels/near-route/` | GeoJSON route + tolerance |
| `fetchFiltersMap` | `GET /api/filterformap/` | map filter dictionaries |
| `fetchTravelsNear` | `GET /api/travels/{id}/near/` | `404` нормализуется в empty result |
| `searchAddresses` (`api/addressSearch.ts`) | `POST /api/routing/address-search/` | подсказки «Старт/Финиш» и точек поездки (#4118, шлюз #4320); без запасного геокодера |
| popular/month/random | `/api/travels/popular/`, `/of-month/`, `/random/` | discovery data used around map surfaces |

### Категории и область счётчиков (#2382)

- Чипы типов точек используют только `categoryTravelAddress`. Словарь приходит
  из `/api/filterformap/` в `categories`; legacy `categoryTravelAddress` остаётся
  fallback формы ответа. Поле `filterValues.categories` сохраняет совместимость
  состояния, но не формирует фильтр путешествий на карте.
- `resolveMapCategorySelection` — единый map-specific resolver для радиуса,
  кластеров, маршрута и офлайн-индекса. Он распознаёт зарегистрированные числовые
  URL-ID (`?categories=43`) и имена, сохраняет неизвестные токены и OR всего
  выбора. Состояния словаря `loading`, `ready` и `error` различаются; успешный
  пустой словарь не считается загрузкой. Числовой ID получает приоритет перед
  совпадающим числовым именем другой категории.
- Серверное сужение по категориям разрешено только при готовом словаре и полном
  покрытии выбора зарегистрированными ID. Текущий radius transport принимает
  не более 50 ID; выбор из 51 категории не превращается в усечённый OR из 50.
  При неполном покрытии radius/cluster requests не получают частичный список
  ID, а список и маркеры используют полный локальный OR по загруженным точкам.
  Для построенного маршрута и офлайн-индекса категории также фильтруются локально.
  Неизвестные выбранные чипы остаются видимыми и снимаются по одному.
- API total обозначает точки, не уникальные физические места. Координаты не
  используются для превращения total в число мест; existing point identity и
  устранение точных дублей сохраняются. `totalScope='radius'` используется только
  для серверного radius total, `loaded` — для локального OR, маршрута, офлайн и
  ответа без total. Общий formatter локализует «точки» и префикс «Загружено» во
  всех RU/BE/UK/PL/EN.
- SEO-заголовок и description карты называют Беларусь во всех RU/BE/UK/PL/EN
  (решение владельца 02.11.2026, #2938, отменяет #2382), бренд — «Metravel».
  Единственный источник — ключи `map:constants.mapSeo.title/description`:
  их читают и рантайм-head (`constants/mapSeo.ts`), и статический head/H1
  (`utils/seoRoutes/staticRoutes.js`, H1 = title без « | Metravel»).
- Числа категорий вычисляются по загруженным страницам; повтор имени категории
  внутри одной точки не увеличивает счётчик. Панель явно показывает область
  «Счётчики — по загруженным точкам», включая мобильную панель. Новая страница
  обновляет эти числа. Точные facet-счётчики всего радиуса остаются backend
  dependency: нужны агрегаты с теми же radius/anchor/query/category semantics и
  point identity. Локальные числа и mocked totals не подтверждают её завершение.

Карта также зависит от:

- `config/mapWebLayers.ts` и `utils/mapWebOverlays/*` для OSM/Overpass,
  WFS и weather overlays;
- `api/external/serverRouting.ts` (`POST /api/routing/route/`) как
  канонического routing path;
- client-side ORS/OSRM/Valhalla adapters как compatibility/failure fallback;
- geolocation permissions и platform network state;
- env key names из runtime config. Значения ключей в документацию и логи не
  копируются.

### Лицензии и атрибуция внешних картографических провайдеров

- Все стандартные OSM-подложки, включая PNG/PDF-снимки карты, загружаются
  только через MeTravel OSM proxy и показывают `© OpenStreetMap contributors`
  со ссылкой на страницу copyright. Прямые OSM tile-hosts и CARTO basemaps
  запрещены guard-скриптом.
- CARTO не используется, пока коммерческая лицензия не подтверждена отдельно.
- Каждый активный OpenWeather-слой, включая числовые температурные подписи,
  добавляет в Leaflet обязательные текст `Weather data provided by OpenWeather`,
  ссылку на OpenWeather и официальный логотип. Это provider-owned wording и
  поэтому намеренно не локализуется.
- Отсутствие API key скрывает OpenWeather-слои; наличие ключа не доказывает
  тариф или договор и проверяется отдельно перед релизом.

Некоторые API adapters возвращают empty payload при recoverable/expected error.
Поэтому пустая карта должна диагностироваться по network/API evidence, а не
объявляться успешным backend contract только потому, что UI не упал.

### Один физический объект с несколькими источниками

Физическое место и запись точки внутри статьи — разные сущности. Если несколько
статей описывают один объект, карта показывает один marker/hit target на
канонической координате места и сохраняет все связанные материалы внутри одной
карточки.

Целевой additive DTO:

```ts
type MapPlaceMarker = {
  placeId: string | number;
  name: string;
  address: string | null;
  lat: number;
  lng: number;
  sourceCount: number;
  primarySource: MapPlaceSource;
};

type MapPlaceSource = {
  // Production currently serializes `source_id` as the bare point-id string;
  // the client canonicalizes it to `travel-address:<point_id>`.
  sourceId: string;
  pointId: number;
  travelId: number | null;
  articleTitle: string;
  articleUrl: string | null;
  thumbnailUrl: string | null;
  thumbnailWidth: number | null;
  thumbnailHeight: number | null;
};
```

- Группировка опирается только на стабильный `placeId`, назначенный данным.
  На проде это UUID-строка (`01409e46-…` у Национальной библиотеки), не
  numeric `point_id`. Ни расстояние, ни совпадение названия/адреса не являются
  достаточным identity: соседние здания, корпуса, входы и смотровые площадки
  нельзя склеивать эвристикой. Legacy-точка без `placeId` остаётся отдельным
  marker.
- Нормализация выполняется один раз за обновление dataset через `Map` за `O(n)`;
  popup не запускает новый поиск и не пересобирает marker-слой при перелистывании.
  Marker payload несёт только `sourceCount` и `primarySource`. При
  `sourceCount > 1` остальные короткие summary загружаются по
  `GET /api/map/places/{placeId}/sources/` только после открытия карточки и
  кэшируются по `placeId`; галереи и rich text в этот ответ не входят.
- Карточка показывает счётчик `1/N` и локально перелистывает источники. Фото,
  заголовок материала и ссылка на статью относятся к активному source;
  название/адрес, координаты, навигация, сохранение и travel-status относятся к
  каноническому месту и не меняются при перелистывании.
- Одновременно монтируется только активное фото через общий media-компонент;
  допустим prefetch только следующего thumbnail. Полный массив sources не
  сериализуется в native WebView marker payload. Desktop popup, mobile-web
  bottom card, Android и iPhone используют один source-pager model, а не четыре
  platform-specific карусели.
- Один источник остаётся прежним одиночным popup без pager. Для нескольких
  источников доступны явные previous/next controls с локализованными
  accessibility labels для RU/BE/UK/PL/EN; горизонтальный swipe по фото
  добавляется только на native. На web его нет намеренно: карточка глушит
  pointer-события своим DOM-гардом (`usePopupDomGuard`), а тап по фото открывает
  полноэкранный просмотр, поэтому жест там недоставляем и двусмыслен.

### Фокус карты по точному ID места

При открытии карты по ссылке с ID выбирается указанная точка. На 1440 px
попап показывает название, категорию и действие «Страница» исходного места.
На 390 px эти данные находятся в нижней карточке. Две записи на одних
координатах сохраняют свои названия и материалы. Если точная запись пока
не разрешилась, карта может центрироваться, а попап открывается после
появления выбранной записи. Переход без ID использует имеющийся фокус по
координатам.

## Client state

| Owner | Роль |
| --- | --- |
| React Query | map travels, server clusters, filters и cache invalidation |
| `stores/mapPanelStore.ts` | active panel/tab и screen commands |
| `stores/routeStore.ts` | route points, geometry и route state |
| `hooks/useMapScreenController.ts` | screen-level derived state и stable callbacks |
| component state | selected place, WebView readiness, local popup/layout state |

### Контракт вьюпорта и запросов (#2450, поезд MAP-PERF 17.10.2026)

Жест на карте не равен сетевому запросу. Общие для web и native правила живут в
чистом модуле `hooks/map/mapViewportCoverage.ts`:

- опубликованный snapshot вьюпорта (`{bbox, zoom}`) берётся с запасом
  `VIEWPORT_MARGIN_RATIO = 0.35` с каждой стороны; новый snapshot публикуется
  только когда видимая область вышла за покрытие или сменился округлённый зум
  (`resolveViewportPublication`). Сдвиг до трети экрана — без запроса. Web —
  `useMapViewportSnapshot`, native — приёмник `MAP_VIEWPORT` в `Map.ios.tsx`;
- `useMapClusters` привязывает bbox запроса и ключа кэша к тайловой сетке
  текущего зума (`snapBBoxToTileGrid`): возврат в район попадает в кэш;
- запрос кластеров удерживается, пока карту двигаем мы
  (`programmaticMoveSignal` → `useProgrammaticMapMoveSettled`), и после смены
  радиуса до прихода нового вьюпорта (окно 900 мс, только web — native-карта
  после смены радиуса не рефитит и шлёт запрос сразу после дебаунса,
  `awaitRadiusRefit: false`): смена радиуса — один запрос кластеров и один
  запрос списка;
- `mapPanelProps.initialResultsSettled` — защёлка контроллера; флаги
  `loading/isFetching/isPlaceholderData/isDebouncingFilters` в пропсы рендерера
  не входят, статус показывают только статусные элементы UI;
- авто-фит радиуса (`MapLogicComponent`) ужимает вид до загруженных точек только
  когда они — весь набор (`travelsTotal <= loaded`), иначе показывает круг; пока
  активный запрос не устоялся (placeholder прежнего радиуса/якоря), контроллер
  передаёт `travelsTotal: null`, и фит после смены радиуса — всегда круг;
- потеря фокуса экрана приостанавливает запросы, но не сносит данные и `total`;
  возврат со свежим фиксом геолокации (< `LOCATION_REFOCUS_TTL_MS`, 5 мин) не
  заказывает новый фикс и не меняет объект координат.

Замер «до/после» — `.codex-temp/map-perf/probe.mjs <baseUrl> <cpuRate>`
(Playwright, Pixel 5, CPU ×4): запросы `/api/map/clusters/` на жест, DOM-мутации
панели карты, число маркеров, итоговый зум.

### Город вне области и вход в карту квестов (#3229)

После успешного пустого поиска мест в текущей области (`В этой области совпадений нет.`)
панель радиуса показывает «Найти город вне области» (`MapCitySearchRecovery`,
`hooks/map/useMapCitySearch.ts`). Только нажатие запускает явный поиск своего шлюза
`POST /api/routing/address-search/` (`useAddressSearchQuery` с `mode: 'search'`,
#4449: кириллица находится; публичный
Nominatim `/search` с клиента не вызывается — страж
`__tests__/config/address-search-nominatim-governance.test.ts`), без refetch на
focus/reconnect и без автоповторов; ввод, смена области, радиуса, категорий и языка
лукап не запускают и снимают старое предложение. Предлагается только сам населённый
пункт: `category` ответа `place=city|town|village|hamlet|municipality` или граница
`boundary=administrative` в слое `city`; улица или музей с тем же именем городом не
становятся. Отказ шлюза — ошибка с повтором (лимит 429/503 называется прямо), а не
«город не найден»; повтор ждёт `Retry-After`. С кандидатами всегда видна атрибуция
OSM.

### Поиск города за пределами области

На мобильном и десктопном вебе карта сохраняет запрос и действующий радиус
до выбора города. Пустой успешный результат оглашается отдельно от сетевой
ошибки. При ошибке доступен повтор. Запуск поиска и выбор города возвращают
потерянный клавиатурный фокус в поле поиска. Польская подсказка к категориям описывает
выбор типа места.

### Заголовок текущей области

После явного выбора города семантический заголовок и title называют текущий
город на языке интерфейса. Базовый `/map` использует утверждённый заголовок
Беларуси. У страницы один runtime-заголовок и общий canonical.
Кнопка с подписью радиуса называет текущую область, включая окрестности Минска при
старте по умолчанию, и открывает существующий выбор города. На телефоне верхний ряд
карты — одна строка (12.12.2026): значение радиуса стоит бейджем на кнопке ◎,
область названа в её имени, а подпись с выбором города живёт в поповере ◎.

### Ручной выбор города

После запрета геолокации веб-баннер открывает существующий выбор города в
панели фильтров. В поле города появляется фокус. Закрытие редактора сохраняет
прежние фильтры, радиус и выбранный город. При временной ошибке рядом с ручным
выбором остаётся повтор геолокации.

### Просмотр приглашения и область поиска

На 390 и 1440 px открытое приглашение временно задаёт центр радиусного поиска.
Подпись называет выбранное приглашение. Пока его координаты загружаются,
прежние результаты области не отображаются в качестве новых. Закрытие
приглашения возвращает прежний центр и сохранённый радиус. Прямой URL
`place_request_id` воспроизводит тот же сценарий.

**«Откуда» и «Что ищем» — разные условия (#3567).** Выбор города
(`useMapScreenController.selectCity` → `useMapController.searchAtCity`) делает его
городом отправления (`useDepartureOriginStore.setOrigin`, общий с каталогом
модуль `utils/departureOrigin.ts`), снимает текст «Что ищем» и переносит камеру
(`focusOnCoord`, z12); радиус и категории остаются. Имя города не фильтрует
места: «Откуда: Kraków» даёт столько же точек, сколько пустой поиск в том же
радиусе. Город виден чипом «Расстояния от: …» над полем поиска
(`FiltersPanelRadiusSection`, тот же `DepartureOriginPicker`, что в каталоге,
#3918; крестик снимает выбор) и в подписи радиуса
(«50 км · Kraków»). Центр радиус-запроса — `resolveMapQueryAnchor`
(`hooks/map/mapQueryAnchor.ts`): «Искать в этой области» → `lat`/`lng` ссылки →
город отправления (адрес `from*`, затем сохранённый выбор) → геопозиция/кэш →
дефолтный центр. Выбор города или «Моё местоположение» снимает якорь места и
убирает его параметры из ссылки. Без
геопозиции и без выбора подпись — «N км от центра карты», не «от Минска».

Адрес /map (#3567, только web, только в фокусе и только на пути `/map`):
`radius` (включая значение по умолчанию, чтобы ссылка работала с любыми локальными настройками),
`search` (текст «Что ищем», ключ как у каталога),
`categories` (ID словаря, иначе имя) — `hooks/map/useMapUrlStateSync.ts`, запись
через `history.replaceState` с паузой 300 мс; `from`/`from_lat`/`from_lng` —
`useDepartureOriginUrlSync`. При входе их читает `useMapUrlAnchors`
(`readMapUrlState`). При переходе внутри приложения карта применяет параметры
Expo Router до того, как он обновит адрес. При «Назад» и «Вперёд» она читает
выбранную запись истории, включая локальные изменения через `replaceState`.
Прочие параметры писатель не трогает, неизвестные
игнорируются. Формат фиксирует `__tests__/hooks/map/mapUrlState.test.ts`. Ссылка «Квесты на карте» —
`LinkPressable` на существующую `/quests/map` без параметров города.

Флаг «вид выбрал пользователь» (#2790: зум-кнопки, выбор места/города) принадлежит
конкретному экземпляру карты (`programmaticMoveSignal.ts`, WeakSet по Leaflet map):
модульный флаг переживал переход внутри приложения и отключал стартовую подгонку
следующей карты (`/quests/map` после выбора города открывалась на z11 без квестов).
Приёмка на проде 13.11.2026 (сборка `0ec665f68`): `.codex-temp/task3229/acceptance/run-auto.js`
— реальный Nominatim, якорь каталога по `where`, камера по двум OSM-тайлам (невязка ≤ 3 px).
Стартовая подгонка различает две цели (#3397, `resolveFitFloor` в `Map/mapFitFloor.ts`):

- **круг радиуса** (`/map`): на узкой панели действует «пол» #1348 —
  `MAP_COMPACT_MIN_FIT_ZOOM`, круг частично уходит за край;
- **набор точек** (поверхность без круга, `showRadiusCircle={false}`): в кадр
  ставится сам набор, «пол» круга к нему не применяется. Единственный предел —
  зум, на котором один мир ещё закрывает высоту панели (`getWorldCoverZoom` в `mapFitFloor.ts`:
  696 px → z2). Набор шире этого центрируется на `coordinates` вызывающего, а не
  на середине между выбросами.

`/quests/map` — поверхность каталога: `pointsOnly` + `showRadiusCircle={false}`.
Как радиусный поиск с заглушкой `radius="2000"` она рисовала кластеры мест
общего каталога (`/api/map/clusters/`) вместо квестов, отбрасывала квесты дальше
2000 км от центра масс и на телефоне открывалась на z11 без единого квеста.
У `pointsOnly`-поверхности нет подсказки порядка координат
(`getHintCenterLatLng` → `null`): точки пишет сама поверхность в каноническом
`lat,lng`, а центр масс каталога переставлял пары, которые в перевёрнутом виде
лежат к нему ближе (Тбилиси `41.7,44.8`). Native-карта использует тот же
контракт поверхности каталога (#3424): `pointsOnly` отключает запросы кластеров
мест, а существующий WebView renderer подгоняет вид по границам всех квестов.

**Цель кадра поверхности (`pointSetFit`, #5467).** Поверхность каталога может
сузить кадр, не трогая маркеры: `{ key, points?, passive? }`. `undefined` —
поверхность кадром не управляет, `null` — цели нет, в кадре весь набор. Новый
`key` двигает карту один раз, обновление точек под тем же ключом — нет. Каталог
передаёт человека с квестами в 50 км, а если их нет — с пятью ближайшими
(`utils/questMapFocus.ts`). `passive` — цель пришла сама (позиция определилась
поверх открытой карты) и уступает жесту человека; явный выбор «Рядом» не уступает.
Web — `Map/usePointSetFit.ts` (холодный старт — `fitPoints` в `MapLogicComponent`),
native — поле `fit` канала `__metravelSetMarkers`. «Показать всё» и нижний зум
считаются по всему набору. Ближе z14 на web (на холодном старте — z16, предел
`MapLogicComponent`) и z15 на native кадр не подходит.

Android переэкспортирует iOS renderer; координаты в нём читаются как `lat,lng`
без подсказки от центра масс. Для native-каталога нижний зум определяется
подгонкой всего набора с отступами, если она требует зума ниже обычной
границы `__metravelBaseMinZoom`: высотный floor z2 обрезал бы Нью-Йорк и Токио на телефоне.
`nativeTileBridgeScript` сохраняет цель-точки и пересчитывает её при resize;
`nativeMapLayersScript` снимает эту цель при выходе из `pointsOnly`. Только явный native-флаг `questCatalog` (встроенный каталог и /quests/map)
использует дробный шаг fit 0.25 вместо округления вниз до z0; один
неанимированный `setView` центрирует проекцию мира по высоте, если мир ниже
окна, не отбрасывая точки, и избегает промежуточного кадра тайлов при сбросе
фильтра. При этом полосы за пределами проекции допустимы на глобальном
масштабе, но незагруженная подложка внутри мира — ошибка. Точки самого каталога
кластеризуются в WebView уже встроенным `leaflet.markercluster`: число и
идентичность квестов остаются исходными, на максимальном масштабе совпадающие
точки раскрываются spiderfy. Основная радиусная карта сохраняет свой целый
шаг зума, серверные кластеры, защиту от серого поля и высотный floor. Личные точки и планировщик маршрутов
с `pointsOnly` сохраняют свой прежний режим без кластеризации каталога.
До результата видна загрузка, при неуспешном
первом чтении — ошибка с повтором, при успешном пустом наборе — сообщение об
отсутствии координат. Native-кнопкой «назад» владеет шапка приложения.

Резерв под нижнюю панель принадлежит только `/map` (`readMapSheetReserve` в
`Map/mapFitBoundsPadding.ts`, #3397). Хранилище панели (`bottomSheetStore`)
глобальное и переживает экран — вкладки остаются смонтированными. Карта на
любой другой поверхности панели над собой не имеет: после `/map` карта квестов
наследовала резерв 631 px при собственной высоте 696 px, доступная высота
становилась отрицательной и подгонка упиралась в `maxZoom` 16. Проба перехода —
`.codex-temp/task3397/probe-link.js`.
То же владение у СОСТОЯНИЯ панели (#3428): тап по маркеру сворачивает панель
только на `/map`. На карте квестов обработчик `handleMarkerZoom` считает панель
свёрнутой — раньше тап по маркеру квеста сворачивал панель `/map` за спиной
пользователя (проба `.codex-temp/task3428/probe.js`).

### Строка «Опишите, что ищете» (#2887, флаг `EXPO_PUBLIC_AI_PICKS`)

Панель фильтров в режиме радиуса (`components/MapPage/FiltersPanelBody.tsx`)
подключает `components/MapPage/MapIntentRow.tsx` отложенным чанком по
литеральному флагу (как `TravelWizardStepExtras`/`RouteBuilder`, #2738): без
`EXPO_PUBLIC_AI_PICKS` в сборке нет ни строки, ни `api/aiMapIntent`, и панель не
делает запросов к `/ai/*`. Ручные фильтры, `mapFiltersStorage` и
`useMapFilters` не меняются.

- Описание → `POST /ai/intent {q, locale}` службы metravel-assist
  (`api/aiMapIntent.ts`, `fetchWithTimeout` 8 с) → JSON по схеме
  `scripts/ai-train/osm_filter_schema.json` (`{categories, radius_km, center,
  constraints}`; навык набора `osm_intents`, `services/ai-assist/README.md`).
- Маппинг — чистая `utils/mapIntent.ts`: `categories` схемы — это категории
  слоя POI (`OsmPoiCategory`, список `OSM_POI_CATEGORY_IDS` в
  `utils/overpass/buildOverpassQuery.ts`, страж
  `__tests__/scripts/ai-train-osm-filter-schema.test.ts`), а не словарь типов
  мест `categoryTravelAddress`, поэтому они уходят в слой `osm-poi`
  (`onOverlayToggle`/`mapUiApi.setOverlayEnabled` включает слой,
  `mapUiApi.setOsmPoiCategories` ставит категории); `radius_km` → фильтр
  `radius` ближайшим значением `RADIUS_OPTIONS`; `center.name` → первый ответ
  явного поиска своего шлюза (`useAddressSearchQuery` с `mode: 'search'`, #4449) →
  `mapUiApi.focusOnCoord` (зум 12 для 10 км,
  иначе 11 — `minZoom` слоя POI) плюс фильтр `address`. Якорь радиуса
  (`useMapCoordinates`) при этом не двигается: радиус точек сайта остаётся от
  позиции посетителя, слой POI следует за вьюпортом.
- Чипы «Понял так: …» показывают применённые категории, радиус и центр;
  «Сбросить» возвращает радиус, адрес, категории слоя по умолчанию и прежнее
  состояние слоя (значения до первого запроса, не промежуточные). Пожелания
  `constraints` (`dogs/camper/kids/free`) фильтра на карте не имеют — строка
  называет их подсказкой «фильтра „…“ на карте пока нет», а не теряет.
- Отказ службы (422 `invalid_intent`, 503, таймаут, сеть) — подсказка
  «недоступно», 429 `limit` — «лимит исчерпан»; строка и введённый текст
  остаются, ручные фильтры работают. Тексты — `aiPicksStatic:mapIntent.*`
  (RU/BE/UK/PL/EN).
- Известное ограничение: чекбоксы категорий в `FiltersPanelMapSettings` держат
  своё локальное состояние и не отражают категории, выставленные строкой;
  при включении слоя панель настроек может перезаписать категории своими
  дефолтами, поэтому строка повторяет свои следующим тиком.
- Тесты: `__tests__/components/MapPage/MapIntentRow.test.tsx` (применение,
  сброс, constraints, отказы), `FiltersPanel.mapIntent*.test.tsx` (флаг
  вкл/выкл, режим маршрута), `__tests__/utils/mapIntent.test.ts`,
  `__tests__/api/aiMapIntent.test.ts`; сервер —
  `__tests__/scripts/ai-assist/{intent,osmFilterSchema}.test.ts`.

## Point/place mobile contract

- Mobile web, Android и iPhone сохраняют одинаковый порядок данных и действий
  как design-инвариант. Общие responsive-изменения проверяются на
  desktop/mobile web; native map evidence требуется только на платформе с
  затронутым platform-specific поведением.
- Маркер открывает point/place surface; travel detail point-card tap только
  фокусит/подсвечивает marker, но не открывает popup автоматически.
- Карточка использует общий `PlacePopupCard` content model через
  `createMapPopupComponent`; mobile wrapper — `MapPlaceBottomCard`.
- Bottom-card layout (mobile web sheet ≤560, native bottom card, tablet card):
  hero-фото занимает всё место над фиксированным низом, а place info (категория/
  расстояние-чипы, название, адрес, координаты с copy и share-иконка) рисуется
  подписью на фото поверх статического градиента. Строка ♥ + «Был / Хочу /
  Планирую» — последняя строка этой же подписи (#1779): на скриме она не
  стоит высоты карточки и сохраняет видимую подпись статуса. Под фото остаётся
  только ряд icon-действий с точкой; «Сохранить» в нём нет — точку сохраняет ♥
  в подписи (08.11.2026). У точки без фото подписи нет, и там
  координаты с ♥/статусом делят ОДИН ряд, а не два полноширинных. Вся карточка
  видна без скролла; навигация раскрывается отдельным `ActionListSheet`.
  ⤢ expand при этом переезжает в верхний правый угол фото.
- Координаты доступны для копирования; internal article/travel routes остаются
  внутренней навигацией, external map apps открываются через централизованные
  external-link helpers.
- Navigation choices при наличии координат: Google Maps, Apple Maps,
  Organic Maps, Waze, Яндекс Карты, Яндекс Навигатор и OpenStreetMap.
- Travel status должен быть понятен текстом (`Был здесь`, `Хочу поехать`,
  `Планирую`), а не только безымянной иконкой.
- ♥ в карточке списка мест и в попапе = эта точка в «Мои точки», а не статья
  (08.11.2026); отдельного «Сохранить» нет. Контракт — `docs/features/places.md`.

Канонические UI-правила находятся в [docs/RULES.md](../RULES.md).

Вход в тур по карте на телефоне (#2251, `MAP-ONBOARDING-PHONE-ENTRY-001`):
строка «Показать подсказки по карте» (`map-mobile-help-button`, иконка
`help-circle`, видимая подпись) внизу карточки «Слои и настройки карты»
верхнего ряда (`MapMobileLayersPopover`, проп `onShowHelp` передаёт только
`MapMobileTopOverlay`). Отдельной иконки в ряду нет: ряд на 320 уже ужимается.
Нажатие закрывает карточку и вызывает `restartMapOnboarding()`. Нажатие до
монтирования тура (`shouldLoadOnboarding`) запоминается и проигрывается при
монтировании; при открытом cookie-баннере тур ждёт его закрытия (оверлеи по
одному, #607/#1008). Desktop-ветка входа в карточке не получает — у неё своя
кнопка «Подсказки» на карте. Контроль —
`__tests__/components/MapPage/MapMobileTopOverlay.help.test.tsx`,
`MapOnboarding.test.tsx` и шаг «layers card carries the map tour entry» в
`e2e/map-mobile-route-toolbar.spec.ts`.

Иконки верхнего ряда (#2777, `MAP-TOOLBAR-ICON-SEMANTICS`): глиф действия
карты берётся из одного словаря `components/MapPage/mapActionIcons.ts`
(`MAP_ACTION_ICON`) — мобильный ряд, тур и desktop-панель. «Моё
местоположение» — единственный прицел; вход в маршрут — развилка `git-branch`
(тот же глиф, что у сегмента «Маршрут»), а не стрелка `navigation`; сброс —
`rotate-ccw`, а не «развернуть». Кнопка сброса (`map-mobile-show-all`) есть,
только когда сбрасывать есть что: выбраны категории/поиск без ряда чипов или
радиус не по умолчанию (`useMapMobilePointSummary`). Сброс и вход в маршрут —
подписанные плитки «иконка над подписью» («Сброс», «Маршрут»,
`MapToolbarLabeledButton`): горизонтальная пилюля рядом с «Маршрутом» на 320 не
помещается (262dp на ряд против ~342), а плитка 60→50dp даёт минимум ряда
4·38 + 2·50 = 252; под подпись сжатой плитки остаётся 48dp, самая длинная
(«Маршрут») ≈ 46.6dp. Подписи — не длиннее 8 символов во всех локалях; остальные
кнопки — знакомые глифы, подсказки первого захода даёт тур, и шаг тура
показывает глиф той кнопки, на которую указывает. Контроль —
`__tests__/components/MapPage/mapActionIcons.test.tsx` и форма ряда в
`npm run guard:screen-actions`.

Список «Места рядом» (#2776, `MAP-NEARBY-CARD-TITLE-HIERARCHY`): у legacy-точки
без `place_id` бэкенд кладёт в `name` название статьи, а имя места — в
`address`. `buildPlaceTitleParts` по `place_id`/`primary_source.article_title`/
`title` узнаёт это и делает заголовком место, а статью — строкой «Из статьи …»
(тот же util у попапа, списка, кластера и рекомендаций). У карточки — расстояние
с подписью точки отсчёта: «от вас» при известной позиции, иначе «от центра
поиска» (центр радиус-запроса из `mapPanelProps.coordinates`); время в пути —
только от пользователя. Порядок (`TravelListPanel/nearbyOrder.ts`): места-цели
по расстоянию, служебные категории (парковка, остановка, аптека, больница, почта
— по id справочника) после них. Бэкенд отдаёт выдачу страницами по `id`, поэтому
сортируется загруженное: показанные карточки при догрузке страницы не
переставляются, новая страница сортируется и встаёт в хвост. Глобально
ближайшие первыми — только серверной сортировкой по расстоянию.

## Клавиатура и адреса маршрута

- В веб-форме маршрута поля показывают независимые черновики старта и финиша. Введённый
  текст сам по себе не меняет подтверждённые точки. Пока есть черновик, форма
  скрывает прежние метрики и приостанавливает расчёт и смену транспорта.
  На мобильном вебе это действует и для сводки над открытой шторкой. Если
  валидатор отклоняет точку, черновик остаётся доступен для исправления.
  «Отменить правку» восстанавливает подтверждённые поля и сводку без запроса.
- Подсказки адресов (`AddressSearch`, общий для «Старт/Финиш» карты и форм точек
  поездки) идут только через свой шлюз `POST /api/routing/address-search/`
  (#4320, `api/addressSearch.ts`). Публичный Nominatim и демо Photon для
  автодополнения не используются ни основным, ни запасным путём. Режимы шлюза и
  правила ввода — ниже, «Подсказки на лету и явный поиск адреса (#4449)». Ключ
  кэша общий для всех полей и держит локаль, режим и округлённый центр
  (`queryKeys.routingAddressSearch(text, locale, mode, focus)`). Отказ шлюза —
  честная ошибка с кнопкой «Повторить»:
  429/503 — «поиск временно ограничен», 502 и нарушенный ответ — «служба не
  ответила», без статуса — «проверьте соединение»; «ничего не найдено» только
  при успешном пустом ответе. Строка подсказки: название и тип объекта через
  i18n (`addressSearchKind.ts`: известные `category`, затем `layer`; неизвестное и
  `house` — без типа), второй строкой улица, место и страна; под списком
  `© OpenStreetMap contributors`. Названия приходят местными из OSM и не
  переводятся. Страна без названия (нет `Intl.DisplayNames`, Android/Hermes) во
  второй строке опускается, а не показывается кодом «PL» (#4449). Тот же шлюз и
  та же строка подсказки — в поиске места мастера статьи и заметки
  (`LocationSearchInput`), поиске города (`useMapCitySearch`) и поиске места
  «Моих точек» (`useUserPointsGeocode`); прямого поиска Nominatim в клиенте нет
  (#4449).
- На web стрелки перемещают активный вариант в списке адресов. Enter при
  активном варианте передаёт его координаты в общий валидатор точки; Enter без
  активного варианта — явный поиск (`search`) по тексту поля, фокус остаётся в
  поле (`blurOnSubmit={false}`), и стрелки идут по его ответу. Escape закрывает
  список, а Tab покидает поле без выбора. Финиш становится доступен после
  подтверждения старта.

### Подсказки на лету и явный поиск адреса (#4449)

Шлюз `POST /api/routing/address-search/` (#4320, #4450) работает в двух режимах,
ответ и коды отказа у них одинаковые:

- `suggest` (по умолчанию, тело без `mode`) — HeiGIT Photon, подсказки на лету.
  Photon не находит русские названия («Минск», «Брест», «Краков»,
  «Минск-Пассажирский» — прод-проба 21.12.2026), поэтому подсказки на лету уходят
  **только без кириллицы во вводе** (`addressSearchAllowsLiveSuggest`, блок
  U+0400–U+052F; латиница с польской диакритикой — да). Запрос — после паузы
  ввода 500 мс, от 3 символов. При кириллице живых запросов нет вовсе.
- `search` — серверный Nominatim, только по явному действию пользователя;
  находит любую письменность. Глобально 1 запрос/с с ожиданием слота на сервере,
  10 в минуту на клиента, кэш 7 суток. `focus {lat,lng}` смещает выдачу (viewbox,
  не фильтр); без него выдача смещена к Беларуси и Польше.

Правила полей с подсказками — один хук `hooks/useAddressLookup.ts` для
планировщика (`AddressSearch`), мастера статьи и заметки (`LocationSearchInput`):

1. Кириллица без нажатия — под полем «Нажмите Enter, чтобы найти» (web) или
   «Нажмите «Найти», чтобы найти место» (native: клавиша клавиатуры
   `returnKeyType="search"`); в поле видна кнопка «Найти» (лупа). Та же подсказка —
   при пустых подсказках на латинице: явный поиск может найти больше.
2. Enter без активного варианта или «Найти» — **один** запрос `mode: "search"`
   для любой письменности; ответ показывается тем же списком (тип объекта, улица
   второй строкой, атрибуция `© OpenStreetMap contributors`, клавиатура web как
   выше), пока текст поля тот же. Пустой ответ — «ничего не найдено».
3. Квота: повторный Enter по тому же тексту, пока запрос в пути или после ответа,
   нового запроса не шлёт (тот же ключ React Query, `staleTime` 10 мин). Тексты
   короче 2 символов явный поиск не отправляют (граница шлюза).
4. `focus` передаётся только там, где есть осмысленный центр: «Старт/Финиш» `/map`
   — уже выбранная точка маршрута, форма добавления точки поездки — последняя
   точка маршрута (домен поездки `[lng, lat]` → `{lat, lng}`), «Мои точки» —
   геолокация или центр коллекции. Мастер, заметка, поиск города и AI-интент центр
   не передают. Центр округляется до сотых, чтобы ключ кэша не дробился сдвигом
   карты.

Поверхности, которые уже запускаются действием, сразу идут в `search`: поиск
города на `/map` («Найти город вне области»), «Откуда едем» на главной, в каталоге
и на `/map` («Найти «…» среди всех городов» или Enter без совпадений), центр
AI-интента. «Мои точки» ищут место на карте только по Enter в поле поиска списка
или кнопке «Найти «…» на карте» на карте (появляется, когда в коллекции по
запросу ничего нет), а не по вводу.

Отказы явного поиска (`searchAddresses` в `api/addressSearch.ts`):

- `503 address_search_busy` — штатный ответ, когда двое ищут одновременно:
  **один** тихий повтор через `Retry-After` (не дольше 3 с; пустой — через 1 с).
  Ожидание и повтор отменяются вместе с `signal` React Query, когда текст сменился
  или поле ушло со страницы. Повтор тоже busy — честный отказ «поиск временно
  ограничен» с «Повторить».
- Остальные 503 (`provider_rate_limited`, `address_search_budget_exhausted`,
  `provider_access_denied`), 429, 502, офлайн — сами не повторяются; текст отказа
  тот же, что у подсказок. `Retry-After` 429/503 запоминается на режим и на весь
  JS-контекст (`addressSearchCooldownMs`): до его конца «Повторить» недоступна, а
  Enter, «Найти» и ввод запрос не шлют — запрос этого режима отказывает тем же
  «поиск временно ограничен» без сети, так что поле не молчит. Пауза
  соблюдается в `searchAddresses`, а не выключением запроса: конец паузы сам
  ничего не повторяет. Текст поля или язык ушли от явного поиска — он закрыт:
  возврат к тому же тексту ничего не шлёт до нового Enter, ожидание busy
  отменяется. `ApiError.retryAfterHeader` для этого
  несёт заголовок любого отказа; статус проверяет потребитель
  (`api/clientResponse.ts`).
- Вкладки карты и выбор транспорта имеют по одной точке входа Tab. Стрелки
  перемещают фокус и выбор. В веб-подсказке фокус остаётся внутри диалога,
  Escape закрывает его, после закрытия фокус возвращается к кнопке входа.
- Встроенные web-карты статьи и квеста обновляют подсказки и доступные имена
  кнопок Leaflet при смене языка, сохраняя масштаб и атрибуцию.

## Route mobile chrome contract

Мобильный экран карты полноэкранный, поэтому всё, что стоит поверх полотна, —
это отнятая у карты площадь. Бюджет режима маршрута (`MapMobileTopOverlay`):

- под тулбаром иконок живёт РОВНО один ярус маршрута высотой 44dp;
- пока заданы не оба конца, этот ярус — выбор старта
  (`map-mobile-route-start-selector`); обе его пилюли начинают маршрут заново,
  поэтому у готового маршрута это не контрол, а «уничтожить маршрут» в один тап;
- как только точек две, ярус занимает сводка (`map-mobile-route-summary`) одной
  строкой «дистанция · время» с крестиком. Подпись состояния рисуется ТОЛЬКО у
  ненормальных состояний («Маршрут обновляется», «Прямая линия»): «Маршрут
  готов» рядом с цифрами ничего не добавляет, а на 375dp усекался до
  бессмысленного «Маршрут …». Полная фраза остаётся в `accessibilityLabel`
  строки, поэтому скринридер состояние не теряет; выбор старта возвращается на
  следующем входе в режим маршрута («Очистить маршрут» в тулбаре сбрасывает
  точки и переводит карту обратно в режим мест);
- ярус не пустеет, пока роутинг считает геометрию: `addPoint` обнуляет маршрут,
  а выбор старта к этому моменту уже уступил слот, поэтому на время расчёта
  строку держит статус «Маршрут обновляется» без чипов метрик. Признак ожидания —
  отсутствие геометрии в сторе (`route?.distance ?? null`), а НЕ `isBuilding`:
  запрос стартует через дебаунс (`useRouting.ts`, `ROUTE_DEBOUNCE_MS`), и на это
  окно ярус пустел бы снова, дёргая смещение поповеров на 50dp и обратно;
- клиентский лимитер (`routeCache`: 500 мс между запросами, 30 в минуту)
  откладывает построение, а не отменяет его (#2481): короткое ожидание — тихая
  склейка как дебаунс, без ошибки; минутный потолок — честная «Прямая линия» с
  `rate_limit` (не в кэш) и авто-повтор по сбросу окна. Регресс —
  `__tests__/components/MapPage/useRouting.rateLimitDeferral.test.ts`;
- у яруса ожидания крестика нет — закрыть можно только готовую сводку: dismiss
  ожидания пришлось бы хранить отдельным ключом, и один раз закрытое ожидание
  гасило бы ярус у всех последующих построений маршрута;
- в этой строке ужимается только подпись состояния: крестик стоит вне
  ужимаемого контейнера, поэтому длинная локаль времени или крупный системный
  шрифт на узком экране обрезают метрики, а не выталкивают единственную кнопку
  «скрыть сводку» за край пилюли;
- подсказка «коснитесь карты» — часть той же фазы построения: она стоит на том
  же смещении, что и ярус, и при двух заданных точках не показывается вовсе,
  иначе легла бы поверх сводки;
- одновременно два яруса не стоят никогда: до #1699 селектор (44dp) и карточка
  сводки (68dp) складывались в 118dp сверх тулбара, и на iPhone от карты
  оставалась полоса (отчёт TestFlight 1.0.5, iPhone 16 Pro);
- смещение яруса — `MAP_ROUTE_ROW_STACK_OFFSET` из
  `MapMobileTopOverlay.styles.ts` (высота ряда + зазор стека): у вертикали один
  источник правды, как у `MAP_FILTER_CHIPS_STACK_OFFSET` в `mapFilterChips.ts`;
- регресс держат `__tests__/components/MapPage/MapMobileTopOverlay.routeRow.test.tsx`
  и шаг «сводка заменяет выбор старта» в `e2e/map-mobile-route-toolbar.spec.ts`;
- над native-картой нет `hitSlop`, таргет — собственный бокс 44/48 (#2236,
  `MAP-OVERLAY-HITSLOP-LEAK-001`): одно касание — одна реакция. На Android кольцо
  `hitSlop` отдаёт касание кнопке в JS, а нативное касание — WebView карты под
  ней (`MAP_CLICK`: лишняя точка маршрута, закрытая карточка места). Касается
  тулбара, выбора старта, подсказки маршрута, плашки пустого состояния, поповера
  «Слои» (крестик — рамка 44×44 внутри карточки), шапки нижней шторки, нижней
  карточки места и полноэкранной карты квеста. Контроль — правило
  `MAP_OVERLAY_HITSLOP_*` в `scripts/guard-touch-targets.js` (`npm run lint`,
  охват `components/MapPage/**` и `components/quests/QuestFullMap*.tsx`, baseline
  ноль, исключения «файл → причина» — только сплошные панели и `Modal`) и
  render-тест `__tests__/components/MapPage/mapOverlayNoHitSlop.native.test.tsx`
  под ios и android (ловит проп через spread, хелпер и `Platform.select`).

Смена вкладки не уничтожает построенный маршрут (#2252, `MAP-ROUTE-CLEARED-ON-FILTERS-001`).
«Фильтры» — вкладка и иконка свёрнутой полосы на desktop-ветке, значок фильтров в
верхнем ряду и кнопка открытия фильтров в списке на телефоне — идут через один
обработчик `handleSelectSearchTab` (`screens/tabs/MapScreen.tsx`), который только
переводит карту в режим мест (`setMode('radius')`), как вкладка «Места» (#211).
Точки, геометрия и сохранённое состояние (`points` в persist `routeStore`) остаются:
в режиме мест линия маршрута не рисуется, возврат во «Маршрут» показывает те же
точки. Стирают маршрут только явные действия: «Очистить маршрут», переключатель
«Радиус/Маршрут» в панели фильтров и кнопки «начать маршрут заново» (выбор старта,
«Маршрут сюда»). Регресс держат `__tests__/routes/map-screen.test.tsx` (desktop-вкладка,
полоса и телефонный `onOpenFilters`).

Собранный маршрут не стирается и из карточки места (#3580, #3583). «Указать
старт» в гео-баннере (`map-geo-manual-start`) начинает маршрут заново, поэтому
показывается только в режиме маршрута без точек. В режиме маршрута карточка
места на `/map` (опция `offerRouteEndpoints` у `createMapPopupComponent`: popup
desktop и `MapPlaceBottomCard` на телефоне; карты статьи и квеста её не
передают) вместо «Маршрут от меня» показывает одну кнопку
`popup-route-endpoint-action`: «Старт здесь» без точек, «Финиш здесь» при
непустом маршруте. Она ставит или заменяет конец через
`routeStore.setEndpoint`, общий с полями «Старт/Финиш». Регресс держат
`__tests__/stores/routeStore.test.ts`,
`__tests__/components/MapPage/createMapPopupComponent.test.tsx`,
`PlacePopupCard.test.tsx` и `MapCanvas.test.tsx`.

## Проверки по scope

Ближайшие test surfaces:

- `__tests__/components/MapPage/` — renderers, panels, popup/card, markers,
  clusters и bridge-adjacent helpers;
- `__tests__/hooks/useMap*` и `__tests__/hooks/useMapScreenController*` —
  data/filter/route controller behavior;
- `__tests__/api/fetchMapClusters.test.ts` и
  `__tests__/api/fetchTravelsForMap.whereEncoding.test.ts` — backend adapter;
- `__tests__/integration/map-route.integration.test.ts` — routing integration;
- `e2e/map-page.spec.ts`, `e2e/map-mobile-panel-content.spec.ts`,
  `e2e/map-mobile-route-toolbar.spec.ts`, `e2e/points-map-popup.spec.ts`,
  `e2e/map-popup-close.spec.ts` — deterministic browser flows. Route behavior is
  asserted from DOM/API state; artifact-only screenshots without a baseline are
  not treated as regression tests.

Минимальный выбор проверки:

- docs-only изменение: structural Markdown/link/path check;
- map logic/API change: ближайшие targeted Jest tests + `npm run check:fast`;
- видимый map UI change: targeted checks + desktop/mobile browser screenshots,
  console/network review + тот же flow на локальной Android USB-сборке;
- native renderer/bridge/offline change: targeted Jest + локальная Android
  build/install на USB device + тот же mobile-web flow;
- широкий cross-platform map change: `npm run check:preflight` после проверки
  operation gate.

Все Jest/Playwright/full gates запускаются с учётом общего quality-gate lock из
`docs/TESTING.md`.

## Технический долг

- `Map.ios.tsx`, `Map.web.tsx` и `useMapScreenController.ts` остаются крупными
  orchestration/bridge hotspots; extraction выполняется небольшими
  behavior-preserving шагами по текущему complexity guard и board task.
- Main map, embedded travel map и quest maps частично дублируют HTML/JS bridge,
  marker, resize, popup и escaping logic.
- Необходимо расширять typed bridge DTO и coverage до снятия широких map
  exclusions из `jest.config.js`.
- Backend cluster/search/route contracts и external overlay providers требуют
  runtime verification; dev/test fallback не является production evidence.

## Product orientation

1. первый экран объясняет сценарий выбора места, а не только инструменты карты;
2. discovery/search path визуально предшествует route-building для нового
   пользователя;
3. результат явно показывает anchor и radius;
4. marker/card flow остаётся понятным без icon-only догадок.

## Связанные документы

- [Архитектура и функциональность](../ARCHITECTURE.md)
- [Project rules](../RULES.md)
- [Testing guide](../TESTING.md)
- [Places feature map](./places.md)
- [Travel feature map](./travel.md)
