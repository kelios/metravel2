# Фича: quests

**Последняя актуализация:** 2026-09-06

**Ответственный домен:** frontend quests (агент `quest-expert`; контент —
`quest-editor`, гео — `quest-geo-verifier`, трение — `quest-friction-analyst`)

## Разделы

Документ большой: читайте нужный раздел, а не файл целиком —
`awk '/^## <название>/,/^## /' docs/features/quests.md`.

- `Назначение документа`
- `TL;DR`
- `Точки входа`
- `Ключевые компоненты`
- `Модель данных`
- `Серверный стейт (React Query)`
- `Клиентский стейт`
- `Офлайн и кэш`
- `Язык контента`
- `Пользовательские флоу`
- `Правила проверки ответа`
- `Телеметрия и тестовые данные`
- `Кросс-платформенность`
- `SEO и SSG`
- `Внешние зависимости`
- `Тесты`
- `Известные ловушки (механизм, а не симптом)`
- `Открытые вопросы и долги`
- `Связанные документы`

## Назначение документа

Карта frontend-границ фичи городских квестов: маршруты, слои, модель данных,
серверный/клиентский стейт, флоу прохождения, правила зачёта ответа, телеметрия,
кросс-платформенность и покрытие тестами. Это не отчёт о production-готовности:
доступность конкретных эндпоинтов (отзывы, оценка, near-location) подтверждается
runtime-доказательствами под задачу, а не наличием кода.

## TL;DR

- Квест — бесплатный пеший (или вело-) маршрут по точкам города: intro → N
  шагов с заданием и проверяемым ответом → финал с текстом и видео.
- Данные приходят одним бандлом `GET /api/quests/by-quest-id/{quest_id}/`;
  новый формат содержит `answer_input`. В офлайн-копии остаются только
  параметры ввода, для проверки ответа требуется сеть (#4238).
- Прохождение работает у гостя (ответы на 2 любые точки — гейт считает ответы,
  а не номер шага), локально в AsyncStorage и на
  сервере (`/quest-progress/`); локальное и серверное состояние не выбирают
  победителя, а сливаются (`utils/questProgressMerge.ts`).
  Лимит берётся из storage-free `utils/guestQuestLimits.js`; после него нужен
  вход или бесплатная регистрация. Карточка старта (#3219): над кнопкой
  «Начать квест» стоит строка «Бесплатно · без гида · N точек · время»
  (`QuestIntroSummary`). Это единственный счёт точек до старта, его
  расшифровывает `QuestTrustBar` (обязательные / по желанию / старт / финал).
  Если длительности нет в данных, её нет и в строке. Квест на территории
  замка или музея по билету (тег `ticket-required`, `isTicketRequiredQuest` в
  `utils/questTags.js`, #3822) начинает строку с «Вход по билету» вместо
  «Бесплатно»; в каталоге у него бейдж «Нужен билет», в карточке города — чип,
  а подборка «Вход по билету» (`utils/questThemeRegistry.ts`, без второй
  подписи на карточке) собирает такие квесты. `isAccessibleForFree` в JSON-LD
  страницы берётся только из `trip_facts.is_free` бэкенда
  (`quests/services/web_snapshot.py`, функция `_trip` учитывает
  `ticket-required` с #3835). Кандидатов на тег ищет
  `scripts/scan-quest-ticket-candidates.js`. Если метки ещё загружаются или
  неизвестны, строка начинается с «Без гида». Билетная метка из детали или
  списка города действует сразу. Пустой список для построения карты сам
  по себе не подтверждает бесплатный вход (#3916).
  Под строкой условий стоит «Проходите квест самостоятельно, в своём темпе».
  В билетном квесте с обязательной точкой и указанными часами работы
  `resolveQuestAdmission` добавляет совет уточнить часы перед поездкой.
  Для этого нужны явные роли всех нумерованных точек. Фасад музея может
  быть виден с улицы, поэтому по тексту часов не определяем необходимость
  входа, дни работы или выходные. Учитываем только роль `required`.
  Это же правило действует в фактах HTML и meta description
  (`utils/questSeo.js`, при нехватке места укорачивается заголовок).
  В описании города, FAQ каталога и подсказке формы контактов объясняем
  самостоятельный формат (#3284) без обещания доступности в любой день. Счётчик «Задания: x / y»
  появляется после старта (`isQuestIntroActive`). Условие аккаунта
  (`guestLimit`) стоит под кнопкой и сформулировано мягко, без «войдите /
  зарегистрируйтесь». FAQ приложения (RU/BE/UK/PL/EN), статический
  HTML и FAQPage JSON-LD используют этот же лимит и шаблон перевода (#2404).
- Перенос гостевого прогресса при регистрации по письму (#2739, бэк — #2749).
  Ссылку подтверждения почтовое приложение открывает своим браузером, где
  локальной гостевой копии нет. Поэтому форма регистрации с `intent=quest`
  перед отправкой шлёт снимок (`utils/questGuestHandoff.ts` →
  `POST /quest-progress/guest-handoff/`) под `session_key` телеметрии попыток и
  передаёт тот же ключ в регистрацию (`quest_handoff_session_key`).
  Подтверждение создаёт прохождение аккаунта и отвечает `quest_handoff`
  (`quest_id`, `redirect_path`, `answered`): экран `accountconfirmation` ведёт в
  квест, а не на главную; путь принимается только вида `/quests/<city>/<quest>`.
  До выката бэка отказ снимка (401 detail-маршрута, гость шлёт его без
  авторизации) и ответ без `quest_handoff` дают прежнее поведение.
  Потерю видно в журнале попыток: `npm run quest:audit-guest-progress-loss`
  (повтор принятого ответа на тот же шаг другой сессией в течение часа после
  гостевого; сильный сигнал — 2+ шага).
- Зачёт прохождения — не «дошёл до финала», а «отвечено ≥ ⌈2/3⌉ обязательных
  точек» (`utils/questCompletionPolicy.ts`, #1443).
- Оценка ответа живёт ровно в одном модуле (`utils/questAnswerEvaluation.ts`),
  что охраняется guard-скриптом; там же — пауза против перебора (#1428).
- Каталог `/quests`, лендинги городов и стран имеют SSG-слой и alias-роутинг
  (`utils/questCityAlias.js`, `utils/questCountryLanding.js`), проверяемый
  гейтом в `build-prod.sh`.
- Фильтры «с собакой» и «сколько идти» (`screens/tabs/QuestCatalogFacetControls.tsx`)
  над списком стоят одним прокручиваемым рядом постоянной высоты: числа приходят после
  каталога и расширяют чипы, перенос сдвигал бы список (#4304). В панели фильтров чипы
  переносятся.
- Фильтр «Проверенный маршрут» (длина, способ, препятствия; #4561,
  `screens/tabs/QuestRouteFilterControls.tsx`) — свёрнутая строка панели и drawer.
  Запрос фактов уходит только после раскрытия. Варианты появляются, когда полный ответ
  подтвердил хотя бы один маршрут, иначе панель пишет «Проверенных маршрутов пока нет.»,
  а карточки не меняются. Выбранный вариант держит строку раскрытой; неизвестные
  значения строгий фильтр исключает.
- Карта квеста — отдельный renderer от основной `/map`: web React Leaflet
  (`QuestFullMap.tsx`), native Leaflet-в-WebView (`QuestFullMap.native.tsx`).

## Точки входа

| Route / surface | Файл | Ответственность |
| --- | --- | --- |
| `/quests` | `app/(tabs)/quests/index.tsx` (19 LOC) → `screens/tabs/QuestsScreenRoute.tsx` → `screens/tabs/QuestsScreen.tsx` | каталог: города/фильтры/поиск, список ↔ карта, SEO-интро и FAQ |
| `/quests/map` | `app/(tabs)/quests/map.tsx` | все квесты точками на общей `Map`/`Map.web`; web и native — поверхность каталога (`pointsOnly`, без круга радиуса, вид по набору точек — `docs/features/map.md`, #3397/#3424). Загрузка, ошибка с повтором и успешный пустой набор различаются; native-навигация назад принадлежит шапке. Статический сегмент, матчится раньше `[city]` |
| `/quests/scenario` | `app/(tabs)/quests/scenario.tsx` (9 LOC) → `screens/tabs/QuestScenarioScreen.tsx` (435 LOC) | DIY-лендинг «квест-бук для печати»; тоже статический сегмент перед `[city]` |
| `/quests/{city}` | `app/(tabs)/quests/[city]/index.tsx` | лендинг города: сегмент — numeric `city_id` ИЛИ alias (`minsk`); сегмент, равный alias квеста без id (`grodno-royal`) → `router.replace` на канонический `/quests/<cityId>/<alias>`; неизвестный сегмент → терминальный экран `components/quests/QuestNotFoundScreen.tsx` (ссылки «Все квесты», «Квесты в Беларуси», 4 популярных, `noindex`), не редирект (#2896); каталог не загрузился (сеть) и кэша нет → `components/quests/QuestLandingLoadError.tsx` с «Повторить», не «не найдено»; маркер `notFound` SSR-loader'а остаётся в силе (#2914) |
| `/quests/country/{country}` | `app/(tabs)/quests/country/[country]/index.tsx` | web-лендинг страны: валидный ISO alpha-2 из каталога → стабильный alias (`BY → belarus`, `PL → poland`); неизвестный alias → тот же `QuestNotFoundScreen` (`kind="country"`, #2896); упавший каталог без кэша → `QuestLandingLoadError` (#2914); native → `/quests`. Из сайдбара каталога не открывается (#2011): там страна фильтруется на месте; ссылки на лендинг даёт серверный HTML каталога и лендингов городов (SSR-проекция `scripts/lib/questWebProjection.js`) |
| `/quests/{city}/{questId}` | `app/(tabs)/quests/[city]/[questId].tsx` (688 LOC) | деталь и прохождение: bundle, прогресс, гость/consent, SEO+JSON-LD, модалка отзывов; несуществующий квест (404 `by-quest-id`) → `QuestNotFoundScreen` (`kind="quest"`, через `QuestAddressNotFound`), сбой сети/5xx → экран ошибки с «Повторить» и своим текстом (#3227) |
| Промо на главной | `components/home/HomeQuestsPromoSection.tsx` | сразу после hero: 6 карточек (desktop) / 4 (mobile) через `useQuestsPreview(6)` + подарочный вход-блок → `/quests/scenario`; отбор — популярные (`?sort=popular`: прохождения, просмотры, id), а не первые по id (#1798); серверный двойник — `discovery.preview` SSR-проекции (`selectPopularQuests`, те же 8 ссылок тем же правилом), рендерится внутри `#root` (#2766) |
| Промо в travel-детали | `components/travel/details/sections/QuestForCitySection.tsx` (+ `Deferred*.tsx` / `Deferred*.web.tsx`) | «квест по этому городу» на странице путешествия |

Отдельного city-alias route на уровне Expo Router нет: alias — это тот же
сегмент `[city]`, разрешаемый `resolveQuestCitySegment(cityParam, quests)` по
списку квестов. Canonical лендинга — alias-вариант, если alias есть, иначе
`city_id`.

Country route — отдельный статический сегмент `country`, поэтому не конфликтует
с `[city]`. `buildQuestCountryLandingGroups()` сначала валидирует ISO-код и
группирует каталог по стране, затем применяет city alias merge внутри каждой
страны. Missing/invalid code не создаёт страницу; список активных стран не
хардкодится.

## Ключевые компоненты

```
<QuestByIdScreen>                    app/(tabs)/quests/[city]/[questId].tsx
 ├─ <InstantSEO> + JSON-LD + патч <head>
 ├─ <QuestConsentGate>               (авторизованный, согласие не выдано)
 └─ <QuestWizard>
     ├─ useQuestWizardProgress       (состояние прохождения + слияние)
     ├─ useQuestReminder             (native-only, .web = no-op; геофенсинг удалён — PERM-4)
     ├─ useQuestScreenHeader         (телефон: название, (i), офлайн, «⋯» — в строке экрана, #2148)
     ├─ <QuestHeaderPanel> | <QuestCompactSidebar>     questWizardShell
     ├─ <QuestGuestGate>             (гость исчерпал бесплатные точки)
     ├─ <QuestStepCard>              questWizardStepCard
     │   ├─ evaluateQuestAnswer / describeQuestAnswer
     │   ├─ recordQuestAnswerAttempt (очередь телеметрии)
     │   └─ <QuestPointNavigator>    (.native — компас; .web — null)
     ├─ <QuestDesktopMapPanel> → <QuestFullMap[.native]>
     ├─ <QuestExcursionsInline|Sidebar>   (одна секция «Экскурсии рядом»)
     ├─ {relatedTravelsSlot} = <TravelsForQuestSection>
     └─ <QuestFinalePanel>
         ├─ видео/постер (useQuestFinaleMedia)
         ├─ <QuestReviewSection>  (звёзды + текст, один POST /quest-reviews/)
         └─ <QuestPioneerBlock>   (только при засчитанном прохождении)
```

«Экскурсии рядом» на карточке шага — **ровно одна секция**. `QuestExcursionsInline`
показывает Belkraj-виджет; интеграция Travelpayouts удалена 30.10.2026;
отдельной native-секции с тем же заголовком быть не должно — именно её задвоение
чинил #1452. Рисовать обвязку (разделитель + карточка + заголовок) можно только когда
есть что показать: гейт виджета живёт в `components/belkraj/belkrajAvailability.ts`
(`canRenderBelkrajWidget` — координаты, `NODE_ENV === 'production'` и страна из
allowlist), оттуда же его берут оба варианта `BelkrajWidget`, чтобы предикат не
разошёлся с поведением самого виджета. Web показывает iframe партнёра; Android
показывает готовые native-карточки из данных того же документа, без исполнения
HTML/GTM (дизайн, состояния и проверки — `docs/features/travel.md` → «Belkraj
на Android и iPhone»). iPhone сохраняет карточку-ссылку «Экскурсии рядом с этим
местом», которая открывает ту же подборку
(`buildBelkrajWidgetUrl`) во внешнем браузере: документ виджета грузит GTM
партнёра; iPhone не исполняет этот документ внутри приложения (#2135,
App Review 5.1.2(i)). Если виджет недоступен, секция возвращает `null`.
На debug/dev-client сборке Belkraj закрыт гейтом, секция экскурсий скрыта.

**Belkraj — allowlist стран, а не только Беларусь.** Каталог партнёра (belkraj.by →
tripvenue) покрывает десятки стран — Польша, Литва, Чехия, Грузия, Турция, ОАЭ,
Италия и т.д.; полный перечень кодов — `SUPPORTED_BELKRAJ_COUNTRIES` в
`components/belkraj/belkrajAvailability.ts`. Для страны, которой в каталоге НЕТ, виджет
отвечает не пустым списком, а тихой подменой на белорусский город: квест по Лимасолу
(`limassol-lionheart`, `country_code=cy`) показывал минские экскурсии, Цюрих/Рейкьявик/
Мальдивы — тоже Минск (проверено на проде 2026-08-24). Из другого origin счётчик
результатов недоступен, поэтому «есть ли результат» решается ДО рендера по стране
первой точки — отсюда allowlist. Второй столп корректности — параметр `country` в URL:
tripvenue резолвит по ближайшему городу каталога и без верного кода промахивается даже
по поддержанной стране (Варшава без `country` → «Бобинка», с `country=PL` → «Варшава»),
поэтому в URL всегда уходит реальный код страны точки, а не BY. Явный `countryCode`
важнее координат; без него координатный фолбэк распознаёт только Беларусь. Allowlist
снят живой пробой и со временем дрейфует — метод пересборки описан в комментарии к
`SUPPORTED_BELKRAJ_COUNTRIES`. Автоконтроля дрейфа (CI-гарда) нет: выпадение страны из
каталога партнёра при коде, оставшемся в allowlist, снова даст подмену города без
сигнала в тестах — пере-проба ручная. У квестов в неподдержанной стране блок экскурсий скрыт на всех платформах. Тот же
гейт стоит на travel-секции «Экскурсии» (`ExcursionsSection`) и на ссылке в
`buildTravelSectionLinks`.

Осознанный пробел покрытия: гейт `belkrajAvailability` доверяет явному `countryCode` и
координатно распознаёт только Беларусь — он НЕ тянет `getCountryCodeByCoords`/
`geoCountryOutlines`, чтобы не утащить их в бандл квестов (см. bundle-budget). Поэтому
мульти-страновой travel `countryCode` списком («ru, in») в Belkraj-секции скрыт, даже
если первая точка в стране каталога, а одиночный код с координатами вне этой страны
ушёл бы в URL как есть. У квестов `countryCode` всегда одиночный, их это не задевает.

| Файл | LOC | Зона ответственности |
| --- | --- | --- |
| `screens/tabs/QuestsScreen.styles.ts` | 1287 | **>800, кандидат на распил** — стили каталога (список/карта/сайдбар/лендинг города) |
| `components/quests/printable/styles.ts` | 886 | **>800, кандидат на распил** — CSS печатной книги квеста |
| `components/quests/QuestWizard.tsx` | 813 | **>800, кандидат на распил** — оркестратор прохождения: шаги, финал, офлайн, печать, аналитика |
| `components/quests/QuestFullMap.native.tsx` | 783 | native-карта квеста: WebView + Leaflet, bridge, PNG-экспорт, GPX |
| `components/quests/questWizardStepCard.tsx` | 775 | карточка шага: ввод, вердикт, паузы, подсказка, пропуск, POI-инфо, зум фото |
| `components/quests/QuestFullMap.tsx` | 739 | web-карта квеста поверх `MapCanvas`, модалка навигации, экспорт GeoJSON/GPX |
| `components/quests/questWizardShell.tsx` | 720 | шапка/компакт-сайдбар: прогресс, полоса шагов, меню действий |
| `screens/tabs/QuestsScreen.tsx` | 710 | каталог: выбор города, «Рядом», поиск, kids/bike-фильтры, режим карты |
| `app/(tabs)/quests/[city]/[questId].tsx` | 688 | роут детали: bundle+прогресс+гость+consent, SEO/JSON-LD, слоты рейтинга и бейджа |
| `api/quests.ts` | 659 | типы `ApiQuest*`, все запросы каталога/бандла/прогресса/телеметрии, офлайн-фолбэки |
| `screens/tabs/QuestsContentPanel.tsx` | 602 | правая колонка каталога: поиск, список/`FlatList`, карта, SEO-интро |
| `utils/questAdapters.ts` | 544 | API → frontend: `adaptStep/adaptBundle/adaptMeta`, `buildAnswerChecker` |
| `components/quests/questWizardSections.tsx` | 538 | десктоп-панель карты, экскурсии, партнёрский блок, `QuestFinalePanel` |
| `hooks/useQuestsApi.ts` | 471 | `useQuestsList/Preview/Bundle/Reviews`, `useQuestProgressSync` |
| `screens/tabs/QuestScenarioScreen.tsx` | 435 | лендинг печатного сценария (`HowTo`/`ItemList` JSON-LD) |
| `screens/tabs/QuestCard.tsx` | 432 | карточка квеста каталога |
| `screens/tabs/QuestsScreen.helpers.ts` | 431 | каталог городов, фильтры kids/bike/nearby/map-area, geolocation |
| `components/quests/useQuestWizardProgress.ts` | 422 | вся модель прохождения: сид, слияние, пропуски, пороги, персист |
| `components/quests/QuestPrintable.tsx` | 354 | генерация печатной HTML-книги (web-only) |
| `screens/tabs/QuestsSeoIntroFaq.tsx` | 343 | SEO-интро и FAQ каталога; на `/quests` его рендерит SSR, он же даёт `FAQPage` JSON-LD |
| `components/quests/questNativeMapHtml.ts` | 340 | Leaflet-HTML для native-карты квеста |
| `components/quests/QuestPointNavigator.native.tsx` | 327 | компас/дистанция до точки (native) |
| `utils/questAnswerTelemetry.ts` | 292 | офлайн-очередь попыток ответа, батчи, бэкофф |
| `components/quests/QuestForCityCard.tsx` | 292 | карточка «квест по этому городу» |
| `utils/questProgressMerge.ts` | 289 | монотонное слияние снапшотов прогресса |
| `utils/questForLocation.ts` | 247 | клиентский подбор квестов по городу/стране/координатам |
| `components/quests/questNativeMapPng.native.ts` | 234 | снимок native-карты в PNG и шаринг |
| `components/quests/QuestReviewsModal.tsx` | 233 | читалка чужих отзывов |
| `components/quests/QuestReviewSection.tsx` | 223 | форма отзыва после прохождения |
| `components/quests/questOfflineMapExport.ts` | 222 | GPX/GeoJSON маршрута, «открыть в приложении» |
| `components/quests/questRouteGeometry.ts` | 215 | построение трека foot/bike, замыкание кольца |
| `components/quests/QuestConsentGate.tsx` | 163 | согласие `CONSENT_TYPES.QUEST_START` перед стартом |
| `components/quests/questStepDistance.ts` | 150 | длина перегона, признак «точка далеко», «закончить здесь»; считает от последней отвеченной точки, поэтому на первой обязательной точке до первого ответа вместо него стоит строка `quest-step-not-there-yet` («Ответ ищут на месте…»): без кнопок и геолокации, ответ из дома не запрещает |
| `utils/questAnswerEvaluation.ts` | 131 | **единственная** точка оценки ответа + классификация паттерна |
| `components/quests/QuestGuestGate.tsx` | 110 | мягкий гейт гостя |
| `api/questBundleCache.ts` | 101 | чтение/запись офлайн-кэша бандла и списка |
| `utils/questAudience.ts` | 92 | теги `kids/teens/age-*`, `bike`/`velo`, `loop`/`circular` |
| `utils/questCityAlias.js` | 87 | alias городов; общий модуль для SSG-скриптов и роута |
| `utils/guestQuestProgress.ts` | 83 | гостевой прогресс в AsyncStorage, `GUEST_QUEST_FREE_STEPS = 2` |
| `utils/questPopularity.js` | 135 | правило популярности (зеркало серверного `?sort=popular`); общий модуль для приложения и SSG |
| `utils/questRatingOrder.ts` | 89 | правило порядка по рейтингу (зеркало серверного `?ordering=-rating_avg`), порог публичности из `api/questRating` |
| `stores/questFontScaleStore.ts` | 53 | zustand+persist: масштаб шрифта визарда (1 / 1.15 / 1.3) |
| `utils/questCompletionPolicy.ts` | 42 | порог зачёта ⌈2/3⌉ обязательных точек |

Порог guard-скрипта — 800 LOC (`npm run guard:file-complexity`); LOC сверять
перед работой, цифры выше — снимок на дату актуализации.

## Модель данных

### Что приходит с бэка (`api/quests.ts`)

- `ApiQuestMeta` — элемент каталога: `id` (numeric PK), `quest_id` (строковый
  слаг), `title`, `points`, `city_id`/`city_name`, `city_alias` (публичный
  сегмент `/quests/<alias>`, #2211: единственный источник alias — фронт берёт
  его в `buildQuestCityAliasMap`; пустая строка = у города alias нет; эвристика
  по `quest_id` работает только для записей без поля — офлайн-кэш, старый
  ответ, #2212), `country_*`, `lat/lng`,
  `duration_min`, `difficulty`, `tags` (объект-словарь), `pet_friendly`,
  `cover_url`, `media` + снапшот рейтинга/прохождений (`rating_avg`,
  `rating_count`, `user_rating`, `completions_count`, `is_completed_by_me`,
  `first_completer`). `withQuestMetaDefaults` доставляет отсутствующие поля и
  индексирует `dominant_color` обложки (`indexMediaImage`, #1208).
- Совместимость объединённых городов (#2372): optional `city_legacy_ids:
  number[]` в метаданных и `city.legacy_ids: number[]` в бандле. Адаптеры
  переносят их в `cityLegacyIds`/`city.legacyIds`, отсутствующее поле означает
  `[]`. Общая модель `questCityAlias` хранит прежние IDs отдельно в
  `legacyCityIds`, сохраняя `cityIds` и canonical текущими. Живые IDs имеют
  приоритет; неоднозначный прежний ID не выбирает произвольный город.
  Runtime resolver, offline by-city и SSG принимают прежние числовые ссылки;
  SSG создаёт для них landing и оба файловых варианта каждого quest slug.
  Детальный route загружает бандл по slug независимо от сегмента города.
- `ApiQuestBundle` — деталь: `steps` (массив ИЛИ JSON-строка), `intro` (шаг,
  JSON-строка или `null`), `finale {text, video_url, poster_url}`,
  `storage_key`, `city`, `cover_url`, `media` + необязательный рейтинг-снапшот.
  `tags` в деталь НЕ приходят.
- `ApiQuestStep` — `id`/`step_id`, `title`, `location`, `story`, `task`, `hint`,
  `answer_input` либо прежний `answer_pattern` (`{type, value}` | строка | `null`, легаси —
  `answer_type`/`answer_value`), `lat/lng`, `maps_url`, `image_url`,
  `input_type`, `order`, `is_intro`, `geo_verify {enabled, radius_m}`,
  `poi_info {is_museum, opening_hours, ticket_price, website}`. Подпись строки
  цены зависит от типа места (#5290): у музея — «Билеты» / «Билет: …», у
  остальных мест (кафе на привале, смотровая) — «Цена» / «Цена: …». Правило
  одно — `questPoiPriceKind` (`utils/questPoiPrice.js`) — для карточки шага
  (`questWizardStepCard.tsx`), страницы города (`QuestCityLandingSections.tsx`,
  поле `isMuseum` места в `utils/questCityWalk.js`) и SSG-текста
  (`buildQuestPointFacts` в `utils/questStoryText.js`, `questWebProjection.js`).
- `ApiQuestProgress` — `id`, `quest`, `user`, `current_index`, `unlocked_index`,
  `answers`, `attempts`, `hints`, `show_map`, `completed`, `skipped`,
  `early_finish`, `completed_at`.

Координаты приходят числом ИЛИ строкой; `coordNum` парсит и в DEV логирует
невалидное вместо тихого `NaN`.

### Серверная проверка и переход с прежнего формата (#4238, backend #4232)

- `answer_input.mode` принимает `checked`, `any`, `any_text` или `any_number`.
  Свободный текст учитывает `min_length`. Клавиатуру для `checked` задаёт
  `input_type`. Отсутствие правила означает `checked`. Публичные метаданные
  имеют приоритет при смешанном ответе. Подсказка с решением и ключ для
  печати доступны лишь для старых правил. В публичной выжимке маршрута со
  скрытыми ответами остаются места и факты без непроверяемых фрагментов историй.
- `POST /api/quest-steps/{numericId}/check-answer/` принимает строку `answer`
  до 512 символов. Только `200` с булевым `correct` считается попыткой.
  При отсутствии связи ввод остаётся в текущем сеансе для повторной отправки.
  400 означает ошибку ввода, 404 требует обновить квест, 429 задаёт общую
  паузу по `Retry-After`. Телеметрия свободных ответов не содержит текст.
- В `answers[step_id]` хранится принятая строка. Локальный `completed`
  запрашивает зачёт. Награду открывает `completed: true` серверной записи
  текущего игрока. Сеть и очередь могут отложить подтверждение. После 400
  по `completed` клиент сохраняет ответы без зачёта, допускает исправление
  и повтор. Порог равен двум третям обязательных точек с округлением вверх.
  Пропуск закрывает точку для финиша, сохраняя знаменатель. Ранний финиш
  снимает требование дойти до конца. Перенос гостя сохраняет строки через
  `guest-handoff`. При регистрации в другом браузере текущий сервер сохраняет
  ответы и пропуски, но не переносит признак раннего финиша.
- Пока `QUEST_SERVER_ANSWER_CHECKS` выключен, свежий бандл с ключом сохраняет
  локальный подбор словоформ и опечаток. В `questAnswerMatching.test.ts`
  есть сопоставимые пары для RU, BE, UK, PL и EN. Серверу нужны опубликованные
  варианты для форм, которые различаются после нормализации.
- До переключения владелец #4232 сверяет результаты `audit_quest_answer_rules`,
  варианты переводов и `input_type`, обновление установленных Android/iOS
  и старых вкладок web. Старый клиент трактует отсутствие ключа как `any`.
  Нужны обновление или ограничение старых версий, удаление оставшихся пакетов
  с ключами и обновление публикаций, CDN и HTTP-кэшей квестов. После переключения
  проверить отсутствие ключей в бандле, шагах, вступлении и публикациях.
  Для отката сначала вернуть выдачу старого формата и обновить публикации,
  затем откатывать клиент. Старые копии с ключами не восстанавливать.

#### Редакторские скрипты: откуда правила ответа (#5265)

Публичный бандл — только мета. Правила (`answer_pattern`) скрипты берут из
staff-списка `/api/quest-steps/?quest=<pk>` под сессией QA104 и сверяют его с
публичным бандлом: состав, порядок, роли, текст. Общий вход —
`scripts/lib/questEditorBundles.js` (сканы, сверка, синхронизация) и
`api.getEditorBundle` (`quest-translate`); проверки —
`scripts/lib/questTranslation/editorSource.js`. Нет прав, правила нет или оно
не разбирается, шаги разошлись — команда останавливается без записи и без
отчёта. Явное `any` остаётся `any`; запасного чтения из публичного бандла нет.

```bash
node scripts/get-quest-token.js                                  # сессия QA104 один раз
npm run quest:scan-hint-leak -- --quest-id=<quest_id>            # прод: ответы в отчёте скрыты
npm run quest:scan-hint-leak -- --source=scripts/<город>-quest-data.js  # локально, без сети, с ответами
node scripts/sync-quest-data-from-prod.js --source=<файл> --dry-run
```

На `http://localhost:8000` нужен явный `--token`. Битое правило одного квеста
останавливает обход каталога: ошибка называет квест и `step <id>` — поправить
правило и повторить.

Запись из локального файла (`sync-quest-to-prod.js`,
`migrate-quest-from-file.js`) проверяет правила всей партии до первой записи:
нет правила, тип неизвестен или значение битое — отказ с номером шага.
`migrate-quest-from-file.js` так же проверяет вступление: он пишет и его правило.
`update-quest-content.js` проверяет до первой записи те правила, которые есть в
снимке (шаг без `answer_pattern` правило на проде не меняет), а
`apply-quest-patches.js` — правило каждого патча перед его отправкой.

Публичную мету по числовому id (`/api/quests/<pk>/`) читают сбор и сверка книг
(`scripts/books/`), экспорт индекса ассистента (`scripts/ai-index/export.ts`) и
выгрузка корпуса модели (`scripts/ai-train/export_corpus.py`,
`sources/site_translations.py`): правил им не нужно, протокол клиента они
называют. Нового читателя без заголовка ловит
`__tests__/scripts/questProtocolReaders.test.ts`.

`upload-quest-media-prod.js` и `upload-missing-quest-covers-prod.js`
читают адреса файлов через `by-quest-id` с заголовками протокола и служебного
запроса (`X-MeTravel-Render`). Перед каждым PATCH проверяют идентификаторы
и после 2xx, 5xx, HTTP 408 или обрыва связи перечитывают тот же объект.
При 2xx и изменении URL результат `observed` сообщает только о смене адреса.
В остальных случаях `unknown` означает, что исход неизвестен. Публичный URL
могла изменить параллельная загрузка. Без серверного подтверждения именно
этой операции и её содержимого оба скрипта после любого PATCH завершаются
с кодом 1. Повторно не загружать без независимого подтверждения (#5302).
Отсутствие назначенного файла или цели также даёт код 1. Код 0 возможен
при успешной репетиции или когда загружать нечего.
Проверка отсутствия обложки не защищает от другой записи между GET и PATCH.
Если в ответе нет идентификатора финала, скрипт не отправляет видео.

Не готовы к переключению #4318 и до него не переводились: разовые
`migrate-<город>-quest.js`, `add-quest-*.js`, `reorder-quest-*.js`,
`fix-polotsk-quest-points.js`, `fix-warsaw-cafe-point.js`, `update-warsaw-steps.js`,
`normalize_quest_covers_prod.py`. Они читают
старый бандл без заголовка протокола, а `migrate-*` и `update-warsaw-steps.js`
ещё и подставляют `any` вместо пропущенного правила; перед повторным запуском
перевести на общий вход.

#### Подготовка протокола клиента (#5236, backend #5234, переключение #4318)

`X-MeTravel-Quest-Protocol: 2` добавляется только к адресному чтению бандла,
проверке ответа и семейству `quest-progress`, в том числе к повторному запросу
после обновления или снятия токена. Это признак совместимости, не разрешение
на чтение ключей. Пока серверная защита выключена, прежний формат продолжает
работать.

HTTP 426 с кодом `quest_client_upgrade_required` и числовым
`minimum_protocol >= 2` означает отдельное состояние: кэшированный бандл
не подменяет ошибку. Авторитетный отказ 4xx (кроме временных 408/429)
удаляет тёплые данные адреса и его языковых/URL-алиасов из React Query;
повторная сетевая ошибка не возвращает сохранённый пакет, пока живой ответ
не подтвердит точный публичный идентификатор. В `quest-bundle:denial:v1:`
хранится ограниченный (128 записей) нейтральный маркер пакета, не аккаунта и
не локали: статус и при точном 426 минимальный протокол, без ответов и токенов.
Перед чтением уже сохранённого пакета в сети ставится durable pending fence;
его собственная обычная сетевая ошибка снимает только этот pending, а прерванная
проверка или отказ остаётся закрытым до подтверждённого живого ответа.
Неизвестный либо повреждённый локальный каталог не считается отсутствием пакета.
При отказе записи маркера приложение не запускает управляемую перезагрузку,
пока повтор не подтвердит запись; ранее сохранённый пакет и прогресс не удаляются.
При полном отказе всех durable writes и принудительном завершении процесса
вне приложения после отказа проверки ответа/прогресса (без предварительного
pending) долговечность такого нового маркера не гарантируется. SSR не читает
и не пишет локальную клиентскую границу.
Пользователь видит обновление приложения (официальная
витрина из app identity) или перезагрузку страницы. На шаге ответ не засчитывается
и не записывается как неудачная попытка. Черновик текста сохраняется отдельно
от принятого ответа, в существующем owner/quest recovery namespace. Изменения
ввода объединяются по шагу, поэтому фоновый 426 бандла не теряет последние
символы до отправки ответа. При обновлении дождаться записи именно этой области;
ошибка записи блокирует перезагрузку, а смена сессии отменяет старую команду.
Подтверждённый или явно очищенный ответ удаляется из черновиков. Очередь
прогресса сохраняется на диске, автоматические повторы блокируются для этого
владельца до следующего запуска клиента; очередной писатель проверяет владельца
и ревизию сессии до отправки и после ответа. Снимок прогресса хранит
неизменяемый контекст владельца, адреса и поколения, поэтому поздний отказ А
не перепривязывает его к Б и не меняет состояние другого сеанса. Если требование
обновления пришло только на чтении или сохранении прогресса, тот же экран
восстановления заменяет визард и очередь не повторяет запросы. Подписка на
паузу владельца закрывает визард также при 426 фоновой доставки или удаления
из другой записи; следующий владелец не наследует подписку предыдущего.

Публикации и переключение остаются отдельными этапами #4318. Инструменты
авторства (перевод, анализ правил, синхронизация контента) не могут использовать
публичный формат в качестве источника правила после переключения; это
отдельный блокер подготовки staff-only источника, с отказом при отсутствующем
или неполном правиле, без возврата ключей через заголовок 2.

### Что делает `questAdapters`

- `adaptBundle` парсит `steps`/`intro` из строки, **сортирует по `order`**
  (стабильно, без `order` — в конец), отделяет intro (`is_intro` или ключ
  `intro`), адаптирует шаги по одному — падение одного шага не роняет маршрут.
  Если intro нет ни явного, ни в шагах, синтезируется стартовый экран с
  `answer: () => true` и координатами города.
- Для свежего бандла прежнего формата `adaptStep` строит `answer` — функцию-чекер из `buildAnswerChecker(type,
  value)`, `answerDisplay` (человекочитаемый ответ для «страницы ведущего» в
  печати), `inputType` (`resolveStepInputType`), `poiInfo`, нормализует
  переводы строк из числовых HTML-сущностей (`normalizeQuestText`).
- `adaptMeta` превращает `tags`-объект в массив ключей и выводит `ageCategory`
  через `getQuestAgeCategory`.
- `normalizeQuestCountryCode` — без фолбэка по координатам: таблица контуров
  стран вынесена из слоя данных квестов (#1393), `country_code` непустой у всех
  139 квестов прода (замер 2026-08-10).
- Чекер несёт метаданные на самой функции: `_answerType`, `_isAny`,
  `_freeTextMinLength` — их читает `describeQuestAnswer`.

## Серверный стейт (React Query)

| Query / Mutation | Файл | Ключ | Примечания |
| --- | --- | --- | --- |
| `useQuestsList` | `hooks/useQuestsApi.ts` + `hooks/questsListQuery.ts` | `['quests','catalog',locale]` | единственное определение запроса; весь каталог одним компактным ответом `GET /quests/?compact=1&page_size=1000` (#3459, #3476): сетка показывает первые 24, «Показать ещё», поиск, порядок по стране посетителя и фильтры работают по уже загруженному каталогу; старый лимит бэкенда дочитывается по размеру выборки; `staleTime` 30 мин, `gcTime` 60 мин (`hooks/questsListCachePolicy.ts`) |
| `useQuestsPreview(limit)` | `hooks/useQuestsApi.ts` | `['quests','preview',limit,locale]` | `GET /quests/?sort=popular&page_size=N` одним запросом (при `400` — повтор без `sort`); `initialData` — топ-N по популярности из каталога той же локали с наследованием `dataUpdatedAt` |
| `useQuestBundle` / `useQuestRatingMeta` / `useQuestCompletionMeta` / `useQuestPioneerMeta` | `hooks/useQuestsApi.ts`, `hooks/useQuest*Meta.ts`, `hooks/questBundleQuery.ts` | `['quest-bundle', slug, locale]` | один сырой бандл для страницы, breadcrumbs и метаданных; полный каталог для детали не загружается (#1992) |
| `useQuestReviews` | `hooks/useQuestsApi.ts` | `['quest', questId, 'reviews']` | `staleTime` 60 с |
| `useQuestReview` | `hooks/useQuestReview.ts` | `['questUserReview', userId, id]` | один `POST /quest-reviews/`; personal review изолирован по аккаунту, после успеха инвалидируются каталог/detail/публичная читалка |
| `useQuestForLocation` | `hooks/useQuestForLocation.ts` | `['quests-near-location', key, locale]` | серверный score/distance; при `404` — клиентский фолбэк по каталогу |
| `useTravelsForQuest` | `hooks/useTravelsForQuest.ts` | `['travels-for-quest', term]` | обратная перелинковка квест → travel |

`questBundleQueryOptions` задаёт единый запрос для страницы, мета-хуков,
breadcrumbs и секции заметок посадочной города: общий ключ, время жизни и
ожидание смены credentials. Кэш под этим ключом — ещё и источник ЧИСЛОВОГО
`id` квеста для `POST /quest-progress/` (`api/quests.ts`,
`readOrCreateProgress`): сырой `GET /quests/by-quest-id/<slug>/` ради одного
целого числа остался только фолбэком для флаша очереди прогресса без экрана
квеста (#1992). Значит у ключа обязан оставаться писатель: если экран перестанет
класть бандл под него, создание прогресса тихо вернётся к третьему запросу
бандла на открытие. В кэше
лежит сырой API-бандл; `useQuestBundle` адаптирует его для визарда. Метаданные
обновляются после входа/выхода, подтверждённого завершения/сброса и сохранения
отзыва; личные поля снимаются сразу при смене аккаунта. Отсутствующий или ещё
загружающийся бандл не запускает полный каталог ради пустых счётчиков.

`tags` пока отсутствуют в `QuestBundleSerializer`. Классификация для карты и
запасная обложка берутся из `/quests/by-city/{cityId}/` с выбором текущего
`quest_id`; это ограниченный список одного города. Полный каталог и
`fetchQuestsCompactCatalog` ради этих полей не запрашиваются. Отдельная
компактная коллекция/рекомендации после финиша сохраняет свой контракт #1484.

Локаль в ключах и префиксы «все локали» — раздел «Язык контента» (#2197).

Единый ключ каталога `['quests','catalog',locale]` принадлежит потребителям полного каталога: экрану
квестов и лендингам. Промо главной использует отдельное превью, деталь — бандл.
Разные `staleTime` под одним ключом ломают дедупликацию.

## Клиентский стейт

| Owner | Где | Отвечает за |
| --- | --- | --- |
| `useQuestWizardProgress` | `components/quests/useQuestWizardProgress.ts` | `currentIndex`, `unlockedIndex`, `answers`, `attempts`, `hints`, `showMap`, `skipped`, `earlyFinish` + производные пороги |
| AsyncStorage (авториз.) | ключ = `{bundle.storage_key}__u{userId}` (`utils/questProgressStorage.ts`); пока `userId` не подтянулся — `__u:pending` | локальный снапшот прогресса, включая `skipped`/`earlyFinish`/`updatedAt`/`answeredAt`. Привязка к аккаунту (#1456): на общем устройстве запись предыдущего пользователя не находится и не сливается с прогрессом следующего. Записи под старым ключом без `__u` не мигрируются — владельца у них нет |
| AsyncStorage (гость) | `guestQuestProgress:v1:{questId}`, ключ визарда `guest_{storageKey}` | гостевой прогресс до логина |
| AsyncStorage (доставка прогресса) | `quest_progress_queue_v2`, `quest_progress_deletions_v1` (`utils/questProgressQueue.ts`) | снапшоты, ждущие отправки (#1922), и намерения удалить строку сброшенного прохождения, не подтверждённые сервером (#2043). Пока удаление ждёт, писатель и чтение при открытии квеста строку не трогают, а намерения уходят раньше снапшотов |
| AsyncStorage (телеметрия) | `quest_attempts_queue_v1`, `quest_attempts_session_v1`, `quest_attempts_rejected_v1` | очередь попыток, ключ сессии прохождения и карантин отвергнутых событий (счётчик, статус, причины, последние 50 событий; читается `readQuestAttemptRejections()`) |
| AsyncStorage (каталог) | `STORAGE_SELECTED_CITY` | выбранный город каталога |
| Zustand | `stores/questFontScaleStore.ts` (persist) | масштаб шрифта визарда |
| Модульное состояние | `questWizardStepCard.tsx` (`stepCooldowns`), `questAnswerTelemetry.ts` | паузы между попытками и очередь доставки — переживают перемонтирование карточки |

`skipped` и `earlyFinish` остаются в локальном снапшоте для офлайн-работы и с
#1632 синхронизируются с серверными `skipped`/`early_finish` через
`toQuestProgressServerPayload`. Ответ старого сервера без этих полей читается
как пустой пропуск без падения.

## Тематические подборки (#2377)

- Тема — именованная коллекция поверх `meta.tags`; реестр один —
  `utils/questThemes.ts`: `{ id, tags[], icon, season? }`. Квест входит в тему,
  если несёт хотя бы один из её тегов (`isQuestInTheme`). Сезон — свойство
  темы, не квеста: `season` — id сезона оформления сайта, окно включительно, с
  переходом через Новый год (`isQuestThemeActive`), по локальной дате клиента.
  Стартовый реестр:
  `halloween` (1.10–1.11, тег `halloween`), `christmas` (15.11–14.01, тег
  `christmas`), вечные `legends` (`mystic`/`myth`/`mystery`/`ghost`),
  `detective`, `fairytale`. Порядок реестра = порядок показа: сезонные впереди.
- «Для кого квест» (владелец 23.12.2026): `first-visit` «Впервые в городе»,
  `for-locals` «Для местных», `city-event` «События города» — у взрослого квеста
  ровно один такой тег, решают точки маршрута (скилл `metravel-quest` → «Главное
  в квесте»). `puzzle` «С загадками» собирает теги `logic` и `puzzle`. В реестре
  тройка стоит сразу за сезонными, в ленте чипов — перед «Вело». Бейджа на
  карточке у всех четырёх нет (`cardBadge: false`): иначе он встал бы почти на
  каждый кадр и вытеснил «Легенды», «Детектив» и «Сказки».
- Жанр и формат (`secondary: true`: `legends`, `detective`, `fairytale`, `puzzle`,
  `ticket`) в сайдбаре лежат в свёрнутой группе «Жанры и формат»
  (`quests-sidebar-secondary-themes`), чтобы страны не уходили за первый экран
  шторки; выбранная подборка держит группу раскрытой. В ленте чипов группы нет.
- Срез каталога — тот же слот выбора, что город и страна:
  `__theme__:<id>` (`toThemeSelectionId`/`parseThemeSelectionId` в
  `utils/questCatalogSelection.ts`, зеркало `__country__:`); счётчики
  (`cityQuestCountById`), заголовок панели, SEO-title
  (`quests:screens.tabs.QuestsScreen.themeTitle`), сброс и восстановление
  выбора (#2320) работают без второго поля состояния. `QuestsScreen` строит
  `themeSlices` только из АКТИВНЫХ тем с ≥1 квестом — пустая тема и тема вне
  сезона не рендерятся ни строкой сайдбара (`quests-sidebar-theme-<id>`), ни
  чипом мобильной панели (`quests-show-theme-<id>`). Сохранённый выбор темы
  вне её сезона всё равно отдаёт квесты темы: окно дат прячет вход, а не
  ломает восстановленный срез. Валидатор выбора в `QuestsScreen` считает тему
  валидной по реестру (`selectedTheme`), без окна сезона; id темы, которой нет
  в реестре, сбрасывается в «Все квесты». Карта темы, как у страны и
  виртуальных срезов, центрируется по своим квестам.
- Прямые ссылки (#2403): `/quests?theme=<id>` и alias
  `/quests/theme/<id>` выбирают активную зарегистрированную тему после trim и
  lowercase. Само присутствие `theme` приоритетнее сохранённого выбора:
  пустое, повторённое, неизвестное или несезонное значение выбирает и сохраняет
  «Все квесты». Без параметра прежнее восстановление сохраняется, включая
  зарегистрированную тему вне сезона. Alias — фиксированный внутренний Redirect
  на каталог; детальный запрос квеста не выполняется.
  Новый параметр применяется один раз; новое native-событие ссылки применяет
  даже повторённый URL после ручного выбора. Обычный ререндер и ручной сброс его
  повторно не применяют. Generation guard защищает от позднего storage/profile
  результата. Поздний переход из профиля на фокусе сохраняет свою разовую передачу.
  Head-script использует тот же чистый реестр и календарь локальной даты,
  при явном параметре не читает сохранённый срез. Вводка «Все квесты» не скрывается
  из-за старого города, когда URL недействителен. Сезон/теги/переводы не меняются.
  Первый web-рендер остаётся нейтральным, как статический HTML; URL применяется
  после гидратации до чтения сохранённого выбора. На native параметр доступен сразу.
- Раскладка карточки каталога (`screens/tabs/QuestCard.tsx`) одна на любой ширине
  и платформе (владелец 12.12.2026: «не видно фото из-за кучи подписей»). Поверх
  фото (`quest-card-media-<id>`) — только угловые бейджи статуса: расстояние,
  «Пройден», сложность, возраст, «Вело», билет, тема. Город, название в две строки,
  мета-чипы (точки, время, оценка, отзывы, прохождения) и строка первопроходца /
  «Будьте первым» стоят в блоке под фото. Затемняющего градиента и постоянного
  кружка «play» на кадре нет; стрелка — только ховер мышью на web. Блок под фото
  лежит слоем над нажимаемой поверхностью карточки (web-ссылка, native Pressable):
  подписи пропускают нажатие к карточке, кнопка отзывов открывает читалку. Каркас
  загрузки резервирует фото + `QUEST_CARD_DETAILS_HEIGHT`.
- Бейдж карточки каталога (`quest-card-theme-<id>`) — одна подпись:
  `getPrimaryQuestTheme` берёт первую активную тему реестра, в которую входит
  квест, поэтому `['halloween','mystic']` в октябре подписан «Хэллоуин», в
  остальное время — «Легенды и призраки». Стек правых бейджей — статусы квеста:
  сложность → возраст → «Вело» → билет. Бейдж темы в стек не входит (#5287): он
  стоит в левом нижнем углу кадра (`questCardThemeBadge`: `bottom`/`left`,
  `maxWidth: 85%`). В стеке длинная подпись («Рождество и Новый год») вставала
  вторым рядом на правую половину кадра 358×238 и закрывала главный объект
  обложки; обложка рисуется с героем вне правого верхнего угла, а не вне всей
  верхней половины. Новый бейдж-статус идёт в правый стек, новая длинная подпись
  — в нижний угол. Плитка посадочной города (`QuestForCityCard`) бейдж темы пока
  не несёт.
- Окно сезона не копируется: `season` темы — это id сезона оформления сайта
  (#2376, `constants/seasonalThemes.ts`), а `isQuestThemeActive` сверяет сезон с
  `getSeasonalThemeByCalendar`, который учитывает общие правила и приоритеты.
  «Сайт переоделся» ⇒ «подборка уже есть»: подборка открывается не позже
  оформления (ранний показ — ниже) и считается в одном месте; сезон без записи
  в реестре оформления — неактивен (подборка не появится, а не висит круглый
  год).
- Ранний показ и ручная тема (#2409): сезонная тема несёт `previewFrom`
  (`christmas` 15.11, `halloween` 1.10) и активна от него до конца окна сезона
  оформления (`getQuestThemePreviewWindow` берёт `to` из фиксированного правила
  сезона) — витрина появляется раньше, чем сайт «переоделся»; окна оформления
  не меняются. Тема без `previewFrom` живёт в окне сезона, как прежде. Кроме
  того, тема активна в любой день, когда её сезон — сезон оформления сайта
  (`useTheme().activeSeasonalTheme`, в том числе ручной выбор): каталог
  (`getActiveQuestThemes`) и бейдж карточки (`getPrimaryQuestTheme`) получают
  его третьим аргументом `isQuestThemeActive`. Правило одно —
  `questThemeActiveCore` в `utils/questThemeRegistry.ts`, самодостаточная
  ES5-функция: head-script `/quests` встраивает её через `toString()`. Deep
  link (`resolveQuestThemeQuery`, head-script) живёт в окне дат темы без ручной
  темы сайта: срез выбирается до того, как `ThemeProvider` прочитал настройку
  оформления, иначе статический HTML и React разошлись бы.
- Бэкенд о темах не знает; серверный `tagsAnyOf` остаётся для будущей
  тематической SEO-посадочной (отдельная карточка; текущий
  `/quests/theme/<id>` — только redirect), который обязан читать
  тот же реестр. Канонические теги тем — таксономия скилла `metravel-quest`.

## Офлайн и кэш

- `fetchQuestsList` сохраняет полный публичный каталог под ключом
  `quest-list:v2:{locale}` и читает его при сетевой ошибке. На Android хранится
  отдельный файл, в браузере — запись IndexedDB, на iOS — запись AsyncStorage.
  При обновлении Android и web читают прежнюю копию AsyncStorage для того же
  языка до перехода к другим языкам. Её удаляют после успешного сохранения
  новой копии на этом языке. Превью не заменяет полный список.
- Ключ каталога общий на устройство, а не на аккаунт, поэтому персональные поля
  (`is_completed_by_me`, `user_rating`) снимаются и при записи, и при чтении
  (`stripPersonalQuestFields`, #1793): иначе после выхода или смены аккаунта
  офлайн-каталог показывал чужие «Пройден». Общие поля (`rating_avg`,
  `rating_count`, `completions_count`, `views_count`, `first_completer`) в кэше
  остаются, и на эту же гарантию полагаются офлайн-ветка
  `fetchQuestsCompactCatalog` и офлайн-отбор популярных для промо-блока.
- Офлайн-фолбэк превью отдаёт не первые N кэша, а топ-N по популярности
  (`selectPopularQuests`, #1798): в кэше лежит каталог в порядке id, серверной
  сортировки в этой ветке нет.
- Бандл: `readCachedQuestBundle` сначала спрашивает единый `OfflineCatalog`
  (`services/offline/questOfflineAdapter.ts`, `schemaVersion: 1`), затем —
  легаси-конверт `quest-bundle:{questId}` c
  `QUEST_BUNDLE_CACHE_VERSION = 1`; успешная миграция в каталог удаляет легаси-
  ключ (односторонняя миграция, чтобы не осталось двух writable-источников).
- `writeCachedQuestBundle` **await-ится** в `fetchQuestByQuestId`: онлайн-ответ
  не должен проиграть гонку force-stop до коммита офлайн-снапшота. Исключение —
  читатели квеста, который посетитель не открывал: городская посадочная зовёт
  `fetchQuestByQuestId(questId, { persistOffline: false })` (#1569), иначе её
  заметки заняли бы слоты «недавних» чужими квестами.
- `publicQuestSnapshot` удаляет правила из шагов и вступления при записи
  и чтении. Старые закреплённые пакеты обновляются при первом обращении
  с сохранением фото. При отказе записи в памяти остаётся очищенная копия.
  GET бандла обходит HTTP-кэш. Восстановление React Query фильтрует старые
  записи тем же списком разрешённых ключей, что и запись.
- Общий офлайн-бандл не является источником личного статуса: при записи и
  чтении снимаются `is_completed_by_me` и `user_rating`, включая старые
  сохранённые пакеты. Публичные рейтинг, счётчик и первопроходец сохраняются
  (#1992); личный прогресс по-прежнему имеет отдельного владельца.
- Сохранение квеста в визарде: `fetchQuestByQuestId` → `saveQuestOffline({
  pinned: true, includePhotos: true })`; состояние берётся из
  `useOfflineCatalog()` по `type === 'quest' && pinned`.
  В браузере до клика обозначается открытая вкладка, не переносимый файл
  (#4172); закрытие и перезагрузка без сети не гарантируются. GPX/печать
  остаются отдельными действиями, только когда соответствующий экспорт доступен.
- Список офлайн-ассетов квеста — обложка, картинка intro, картинки шагов,
  постер финала (`buildQuestAssetSources`).

## Перевод квеста

Перевод — часть авторинга и правки русского источника (#2206), после заливки
и контрольного GET. Источник — `ru`, целевые локали — текущий набор из
`i18n/config.ts` (сейчас `be`, `uk`, `pl`, `en`). Публикация русского квеста
сама по себе не означает, что работа на остальных языках завершена.
Перевод и запись выполняются в рамках явно разрешённой редакционной работы;
эта инструкция не разрешает менять тексты или писать в API при обычном аудите.
Стиль, формат артефактов и независимая смысловая проверка —
`docs/QUEST_TRANSLATION_GUIDE.md` → «Как устроен конвейер».

После создания квеста или изменения русского текста:

1. Сохранить в ignored каталоге исходный русский бандл и текущие переводы
   затронутых пар через `GET /api/quests/{id}/translations/{locale}/`;
   после разрешённой правки источника проверить контрольный GET.
2. Прочитать `npm run quest:translations:status -- --json` по всем локалям.
   Для точного списка шагов использовать
   `GET /api/quests/translations/status/?locale=<код>`: `missing_step_ids`,
   `stale_step_ids`; `finale` — отдельное поле `none|missing|stale|ok`.
   В CLI `stale` — число квестов с устаревшими шагами, `incomplete` — число
   опубликованных переводов с отсутствующими шагами, а не число самих шагов.
   До исправления #2291 нулевой CLI `stale` не доказывает актуальность финала:
   сверять поле `finale` ответа API, включая финал без изменений шагов.
3. Для каждой затронутой локали выполнить
   `npm run quest:translate -- prepare --quest <quest_id> --locale <код>`.
   Новому квесту требуется весь перевод; опубликованному — недостающие и
   устаревшие шаги и финал. Остальные шаги сохраняются. `prepare` только
   готовит задание: по `<quest_id>.task.json` агент `quest-translator`
   пишет `<quest_id>.json` в `.codex-temp/quest-translations/<locale>/`.
4. Выполнить
   `npm run quest:translate -- check --quest <quest_id> --locale <код>`,
   передать `<quest_id>.review-task.json` независимому `quest-translator`
   для `<quest_id>.review.json` и повторить `check`. Если русский источник
   изменился после `prepare`, заново выполнить `prepare`, сверить новый
   снимок с переводом, обновить затронутые поля и повторить весь цикл
   `check` → независимый вердикт → `check`. Один повторный `check` читает
   прежний `.task.json` и не обновляет источник. После правки файла перевода
   нужен новый смысловой вердикт; старый вердикт к новым байтам неприменим.
5. При зелёных структурных и смысловой проверках и разрешённой публикации —
   `npm run quest:translate -- upload --quest <quest_id> --locale <код> --publish`.
   Повторить для всех целевых локалей, проверить бандл через
   `GET /api/quests/by-quest-id/<quest_id>/?lang=<код>` и статус до/после.
   Недостающие и устаревшие шаги и финал должны исчезнуть из отчёта;
   если ручные шаги остались stale, зафиксировать незавершённую работу.
   Для нового города проверить локализованное название; при разрешённой
   записи использовать
   `npm run quest:translate -- city-name --city <id> --locale <код> --name "<название>"`
   из стайл-гайда; название города — отдельная разрешённая запись.

Ручные шаги `origin: human` при `upload` сохраняются. Обычное обновление
missing/stale не перезаписывает их; если ручной шаг остался stale, это
незавершённая работа, а не нулевой долг.

Ошибка варианта ответа только на одном языке исправляется в переводе этой
пары, русский `answer_pattern` ради неё не меняется. Если источник не менялся,
пара опубликована/актуальна и все её шаги `origin: machine`, обычный `prepare`
сообщает «переводить нечего». Для разрешённой точечной правки создать свежее
полное локальное задание:
`npm run quest:translate -- prepare --quest <quest_id> --locale <код> --force`.
Эта команда не пишет в API. Взять сохранённый текущий перевод пары, изменить
только согласованный вариант ответа, сохранить остальные поля/шаги, `origin`,
`step_id` и порядок. Затем полный цикл `check` → независимый вердикт → `check`
и разрешённый `upload --publish` без `--force`; сверить GET и точный
before/after diff всей пары. Полное задание проверяет весь перевод, а не
только исправленное поле.

Если в паре есть ручные шаги, этот forced-рецепт неприменим: полное задание
требует `origin: machine` у всех переводимых шагов, а `upload --force`
отключает сохранение ручных шагов всей пары. Не менять их происхождение ради
проверки и не обещать безопасную точечную перезапись. Это ограничение текущего
CLI, отдельное от finale-selection #2291. При необходимости передать точную
пару/шаг, снимок и отказ конвейера в Problem Memory для source-backed
доработки либо реально существующего редакторского процесса. До подтверждения
такого пути правка остаётся незавершённой; русский источник не трогать.

Откат: сохранённый перевод пары восстанавливается через тот же конвейер после
повторных проверок. Если неверный перевод нужно срочно снять с показа,
разрешённая команда
`npm run quest:translate -- upload --quest <quest_id> --locale <код> --unpublish`
пишет проверенный локальный артефакт черновиком, и игрок возвращается на
русский источник. Это запись всего перевода, а не отдельный переключатель;
не выполнять её с чужим или несверенным артефактом.

Линтеры русского источника: `npm run quest:scan-mixed-script-text` и
`npm run quest:scan-answer-reachability` читают локальный русский data-файл
или API-бандл без `lang`. Они не подтверждают качество перевода; перевод
проверяется `quest:translate check` и независимым смысловым вердиктом.

Еженедельный контроль выполняет владелец аналитического разбора квестов
(роль `growth-analyst`, в рамках порученного разбора): к существующему
аналитическому проходу `quest:funnel` добавляется сводка переводов.
Это runbook, а не утверждение, что уже работает еженедельная автоматизация.
После `npm run quest:funnel` прочитать
`npm run quest:translations:status -- --json` без фильтра локали. В том же
отчёте сохранить дату, количества missing/draft/stale/incomplete по локалям
и списки устаревших шагов/финалов из API статуса. Если устаревших шагов или
финалов больше нуля, передать `ticket-board` конкретные пары и числа для
обновления: сначала Problem Memory и полный борд, затем дополнить существующую
карточку либо создать связанную. Не создавать дубль активной #2202 и не
переводить контент автоматически во время аналитического прохода. Ошибка
доступа к сводке — «нет данных», а не нулевой долг. Этот шаг не создаёт
расписание: запуск по поручению владельца; отдельная автоматизация требует
явного запроса.

## Язык контента

Квесты — первый потребитель content-locale контракта (#2193 бэк, #2197 фронт;
OpenSpec change `openspec/changes/add-quest-content-localization/`, решение D5).
Квест запрашивается на языке интерфейса; на каком языке он пришёл на самом деле,
говорит ответ. Перевода нет — приходит русский источник.

- **Запрос.** Единственный резолвер — `getQuestContentLocale()`
  (`api/questContentLocale.ts`, возвращает `getActiveLocale()`). Каждое чтение
  каталога и бандла в `api/quests.ts` (список, compact, preview, by-quest-id,
  by-city, near-location, `/quests/{id}/`) добавляет `lang` через
  `withQuestLang`. Отзывы, прогресс и попытки ответа — не контент, `lang` не
  несут. Фетчеры принимают `locale` опционально (по умолчанию — резолвер);
  `queryFn` передаёт локаль из своего ключа явно, чтобы ключ и запрос не
  разошлись. Клиентского чтения `/quests/cities/` сейчас нет.
- **Ответ.** `content_locale`, `available_locales` (элемент каталога и бандл),
  `source_locale` (бандл), `city_name_canonical` (каталог), `city.name_canonical`
  (бандл, `/quests/cities/`). Шаги поля не несут — язык шага = `content_locale`
  бандла. Ответ без полей (старый бэкенд, кэш до переводов) читается как `ru`.
- **Модель.** `QuestMeta.contentLocale` / `availableLocales` /
  `cityNameCanonical`, `FrontendQuestBundle.contentLocale` /
  `availableLocales`, `QuestCity.nameCanonical`, `QuestStep.contentLocale` —
  у каждого шага и интро (по нему #2196 выбирает правило проверки ответа).
- **Ключи React Query.** Локаль — последний элемент каждого контентного ключа:
  `['quest-bundle', slug, locale]`, `['quests', 'catalog', locale]`,
  `['quests', 'preview', limit, locale]`,
  `['quests', 'compact-catalog', userId, locale]`,
  `['quest-city-classification', cityId, locale]`,
  `['quests-near-location', loc, locale]`. Префиксы «все локали» —
  `questBundles()`, `questBundleAllLocales(slug)`, `questsCatalogAllLocales()`,
  `questsCompactCatalogAllLocales(userId)`; через них
  `api/questsCatalogInvalidation.ts` ставит и снимает «Пройден», обновляет
  `completions_count` и снимает личные поля при смене identity на копиях всех
  языков. `['quests', 'catalog']` не накрывает preview и compact — прежнее
  разграничение с `exact: true` сохранено формой ключа. Смену identity
  переживают ровно `['quests', 'catalog', locale]` и
  `['quest-bundle', slug, locale]` (`api/identityQueryCache.ts`). Хуки берут
  локаль реактивно — `useQuestContentLocale()` (подписка на `languageChanged`
  экземпляра i18n, им управляет `LocaleProvider`; `useLocale()` бросает вне
  провайдера), поэтому смена языка меняет ключ и перезапрашивает квест без
  перезагрузки. Не-хуковые места — через резолвер.
- **Офлайн.** Каталог — `quest-list:v2:{locale}`; чтение: своя локаль, затем
  остальные `SUPPORTED_LOCALES`, затем легаси `quest-list:v1` (это `ru`, не
  мигрируется; первая запись v2 его удаляет — дальше он недостижим). Сохранённый квест — **одна** запись `quest:{questId}` в
  `OfflineCatalog`, а не `quest-bundle:{questId}:{locale}` из D5: снимок несёт
  `content_locale`, поэтому любая сохранённая копия читается как есть (лучше
  пройти квест на другом языке, чем потерять его без сети), а список офлайна не
  дублирует один квест по языкам. Пометку языка показывает UI (#2198). Легаси-
  ключ `quest-bundle:{id}` (v1) читается как раньше — это `ru`;
  `QUEST_BUNDLE_CACHE_VERSION` не поднят: форма бандла выросла только
  необязательными полями.
- **Адрес города.** Эвристика alias (`questCityAliasName` в
  `utils/questCityAlias.js`) мерит `city_name_canonical` →
  `cityNameCanonical` → `city.name_canonical`, затем прежнее имя: локализованное
  «Kraków» не должно двигать `/quests/<alias>`. Отображаемое имя группы
  (`cityName`) остаётся локализованным. Сборочные скрипты (SSR-проекция,
  `generate-sitemap.js`) `lang` не передают и отдают алиасу записи API целиком —
  статика остаётся русской, адреса до = после. Контроль — фикстура всех городов
  прода `__tests__/fixtures/questCitiesLocalized.json`.
- **Телеметрия.** `recordQuestAnswerAttempt` шлёт `locale` = язык контента шага
  (`step.contentLocale` из `questWizardStepCard`), фолбэк — язык интерфейса.
- **Гварды.** `__tests__/api/questContentLocale.contract.test.ts` — каждое
  чтение несёт `lang`, каждый контентный ключ кончается локалью, новые фетчеры и
  ключи обязаны быть классифицированы.

### Язык контента: пометка fallback

Design evidence #2198. Перевод идёт волнами, поэтому при не-русском интерфейсе
часть квестов приходит на русском источнике, а офлайн-копия — на языке, на
котором её сохранили. Это состояние экрана, а не поломка, и оно подписано.

| Состояние | Условие | Что видно |
| --- | --- | --- |
| Контент на языке интерфейса | `contentLocale` бандла = локаль интерфейса | пометки нет |
| Контент на другом языке | перевода нет, пришёл источник | пометка |
| Офлайн-копия на другом языке | сохранённый снимок с другим `content_locale` | та же пометка |

- **Текст.** `quests:components.quests.QuestContentLocaleNotice.availableIn`
  («Квест пока доступен на языке: {{language}}») — на desktop и подписью для
  диктора; на телефоне — короткая `availableInShort` («Язык квеста:
  {{language}}»): полная польская строка на 320 не влезала в одну строку и
  теряла название языка (приёмка #2198). Название языка —
  `getLocaleDisplayName` из существующих `language.*`. Иконка Feather `globe`,
  токены `surfaceMuted`/`border`/`textMuted`, чип-таблетка как у
  `QuestProgressPendingNotice`: кегль 12, вертикальный отступ 4 — строка
  ~22 px. Пометка пассивная; полное название языка и полная подпись для
  диктора сохраняются, обрезка названия языка недопустима.
- **Место.** Своего отступа или нового резерва в шапке нет (#2105). В
  compact-mobile ветке `contentLocaleSlot` — отдельный пассивный слот языка:
  пометка находится рядом с кнопкой маршрута внутри существующей строки
  44 px, как sibling route `Pressable`, а не внутри его области нажатия.
  Нажатие на язык не открывает маршрут; кнопка сохраняет полную подпись для
  диктора и все количества маршрута. Для языка одного отдельного
  `statusSlot`-ряда нет. Неотправленное прохождение и статус фото отзыва
  остаются в `statusSlot` отдельным рядом над навигацией. Когда пометки нет,
  прежняя ветка строки маршрута сохраняется. В некомпактной tablet-ветке,
  на desktop и в экране согласия существующие размещение и
  `completionSlot`-контракт сохраняются: этот перенос касается только
  compact-mobile. Пометка видна до старта и на шагах; шапку не перекрывает.
  Полный язык и читаемые количества нельзя скрывать или обрезать ради fit.
  Для compact-mobile состояния без pending/photo неизменны гейты
  `firstContentTopRatio <= .155` и `pinnedChromeRatio <= .197`. Fit на
  320/390 и эти бюджеты доказываются browser evidence после выката;
  инструкция и фиксированная высота строки не являются runtime PASS.
- **Где решается.** `useQuestForeignContentLocale(bundle.contentLocale)` в
  `components/quests/QuestContentLocaleNotice.tsx` сравнивает язык контента с
  `useQuestContentLocale()` (регион отбрасывается: `pl-PL` = `pl`).
- **Смежные поверхности.** Печать ставит `<html lang>` по языку текста шагов
  (`resolvePrintableLocale` в `QuestPrintable.tsx`); подписи печати остаются на
  языке интерфейса. Текст шаринга финала и локальные напоминания берут название
  квеста из бандла — после перевода они на языке контента без отдельной правки.
  Поиск каталога (`createQuestCatalogSearch` в `utils/questCatalogSearch.ts`)
  сверяет запрос со всеми названиями города, известными каталогу: у
  непереведённого квеста `city_name` — русский источник, и «Kraków» ему
  приносит переведённый квест того же города (канонический id из
  `buildCanonicalQuestCityIndex`, город под двумя `city_id` — целиком). Группа
  города строится по `cityNameCanonical`, а не по локализованному имени: иначе
  перевод одного квеста записи 92 отрывал её от Гомеля 19. Чип города берёт имя
  на языке интерфейса, если оно есть хоть у одного квеста. Город, у которого не
  переведён ни один квест, по локализованному имени не находится: каталог не
  несёт имени города на языке интерфейса отдельно от языка контента
  (бэк: `city_name(instance.city, content.locale)`), это долг `area=back`.
  Сравнение прощает форму записи (#3239): запрос и текст квеста сводятся к
  одному латинскому скелету (`normalizeQuestSearchText`: кириллица →
  транслит, диакритика снята, `ł/w/cz/sz` → запись транслита), слово
  сравнивается по основе (`stemQuestSearchToken`: «Гродна» = «Гродно»), теги
  ищутся словарём `TAG_SEARCH_TERMS` на всех языках интерфейса («замок» →
  `castle`), а «для детей» и «велосипед» — теми же предикатами, что и
  фильтры каталога. Другие слова темы («wigilia», «сочельник», «новогодний»,
  «мистический» → `TAG_QUERY_WORDS`, #5535) сравниваются с целым словом запроса, а не
  ложатся в текст квеста: иначе «Сочи» находил бы «сочельник». «Новый год» и
  «Christmas Eve» сводятся к теме фразой, поэтому «Nowy Sącz» праздничных квестов не
  приносит. Запрос, который начинается вопросительным словом («gdzie spotykają się
  wigilie», «куда сходить с детьми»), при нуле точных совпадений ищется по словам
  от четырёх букв, известным каталогу, и тоже помечается «похожие квесты»; без вопросительного слова
  неизвестное слово не отбрасывается («замок Воронеж» — ничего не найдено). Опечатка (Дамерау–Левенштейн, 1 правка до 7 букв, 2 —
  длиннее) допускается только вторым уровнем, когда точных совпадений нет
  совсем: иначе «Пинск» приносил бы Минск. Такая выдача упорядочена по
  близости, а заголовок говорит «похожие квесты»; пустой результат даёт
  действия «Попросить квест» и «Очистить поиск». Индекс строится один раз на каталог.
  Движки поиска и порядка по месту (`utils/questCatalogRuntime.ts`) живут за
  async-границей (`screens/tabs/useQuestCatalogEngines.ts`): запрос чанка
  стартует с исполнением каталога, параллельно гидратации, и в стартовый чанк
  `__shared:quests-catalog` они не входят. Запрос, введённый раньше прихода
  движка, держит выдачу в состоянии загрузки, а не «ничего не найдено». Сбой
  загрузки чанка повторяется сам (через 1, 2 и 4 с); исчерпанный ряд начинается
  заново со следующим запросом или сменой выдачи.
  Тем же чанком едет отложенная отправка замера поиска
  (`utils/questCatalogSearchAnalytics.ts`): она работает только после запроса
  посетителя. Модуль берёт зависимости только из стартового бандла — импорт
  модуля, общего с другим экраном, сменил бы набор его потребителей и раскладку
  общих чанков (плюс файл и рост `total.gzip`), поэтому проверку запроса
  `isAnalyticsSearchTerm` делает хук каталога.
  Разбор событий карты (позиция игрока, сдвинутая область) живёт в ленивой
  `screens/tabs/QuestsMapSection.tsx`: экран отдаёт ей хранилища `setUserLoc`
  и `setPendingMapArea` как есть. Общий текст сбоя геолокации при отказе без
  причины (не загрузился модуль запроса позиции) не зависит от гео-чанка:
  экран передаёт пустое сообщение с `geoFailed`, а панель при отказе чанка
  показывает тот же текст сама (#5416).
- **Не входит.** Бейджи языка на карточках каталога — вернуться, когда
  переведено больше половины квестов; отдельный переключатель языка квестов.
- **Контроль.** `__tests__/components/quests/QuestContentLocaleNotice.test.tsx`
  (три состояния), `__tests__/utils/questCatalogSearch.test.ts`,
  `__tests__/utils/questCityCanonical.test.ts`, экран
  `quest-run-intro-foreign-content` в `e2e/mobile-screen-budget.spec.ts`
  (польский интерфейс, непереведённый квест, бюджет экрана прохождения).
  Квест сценария выбирается по данным каталога — без `pl` в
  `available_locales`, а не по фиксированному id; все экраны прохождения
  меряются на `QUEST_RUN_VIEWPORTS` (320×640 и 390×844).


### Короткое окно прохождения (#2198)

Расширение 23.10.2026: web-деталь использует одну строку экрана до 1280 CSS px,
включая tablet/landscape; при высоте <840 CSS px панель маршрута/прогресса
переходит в существующую прокрутку чтения. Политика общая для глобальной шапки,
резерва первого кадра и визарда (`components/layout/questHeaderPresentation.ts`).
На wide desktop сохраняются бренд-строка с навигацией/языком и сайдбар квеста;
дублирующая строка крошек над сайдбаром не рисуется. До 1280 доступ к навигации
сайта и языкам остаётся в существующем доке «Ещё». Native-контракт ниже сохранён.
Отдельной ленты языковых версий над квестом нет: запрос контента следует локали
сайта, а существующая пассивная пометка сохраняется при языковом фолбэке.
Цель приёмки: закреплённый верхний chrome ≤20% на 320×640, 390×844, 718×735,
960×640, 1024×768, 1440×900 и 844×390; нижний док в этот верхний бюджет не входит.
Change: `openspec/changes/compact-quest-detail-top-shell/`; source implementation
не заменяет post-review browser evidence точного выложенного SHA.
Переход через 1280 px сохраняет один ScrollView и поддерево ответа: сайдбар
становится соседом области чтения. Открытый лист маршрута и активный ввод
откладывают передачу панели сайдбару; после закрытия листа фокус получает
текущая точка сайдбара. При возврате в компактное окно строка экрана сразу
получает заголовок и действия, а читаемый контент остаётся смонтированным.

Web-уведомление о сети располагается над доком. На время offline, сообщения о
восстановлении и его выхода оно получает отдельный приоритет в
`utils/bottomChromeReserve.ts`: consent/install временно уступают место без
изменения сохранённого состояния. «Ещё» и существующий keyboard inset снимают
только физический резерв уведомления, сохраняя приоритет до завершения его
цикла. Позиция уведомления сразу считается от дока, поэтому короткое окно не
накапливает высоту трёх плашек. CSS padding чтения и числовой reserve для
автоматического показа ответа используют одну эффективную высоту;
native-поведение сохранено. Приёмка 24.10.2026 на `c6c628b87`: семь размеров в
двух темах, offline resize/draft, More, приоритет на 600×320 и возврат плашек
прошли; подробный receipt — в change `compact-quest-detail-top-shell`.

Согласованный контракт: при compactNav (<600 CSS px), мобильной строке экрана
и layout-высоте без клавиатуры <840 CSS px единственная панель маршрута, языка
и статусов находится в начале существующего ScrollView. На 840+ и широких
экранах остаётся прежнее размещение. Это общая доменная компоновка; нативная
ветка не получает отдельную визуальную политику. Runtime-приёмка текущего
пакета проводится на desktop web и mobile web по Task Contract.

Ряд маршрута сохраняет 44 px, полный язык — пассивный сосед кнопки, pending
и фото — отдельный семантический ряд. Короткая компоновка убирает только
внешние вертикальные резервы шапки и входа в прокрутку; горизонтальные 16 px,
внутренние отступы задания, глобальная строка экрана и док сохраняются. Вход
в прокрутку одинаков для всех состояний: интро, шаг и финал начинаются сразу
под рядом маршрута (у финала `completionScreenInContentFlow` снимает его
4 px `marginTop`; на 840+ и desktop отступ прежний). Приёмка 09.10.2026: финал
на 320×640 стоял на 102 px (.159 > .155) только из-за этих 4 px.

Лист маршрута, фокус поля, открытая клавиатура и прокрутка откладывают перенос
при изменении высоты, ширины 599↔600 и ориентации. После завершения
взаимодействия применяется последнее актуальное размещение с компенсацией
читаемой позиции. Позиция — строка у верхнего края видимой области чтения
(рамки ScrollView), а не координата окна: над рамкой в двух компоновках
закреплено разное (54 px строки экрана против 106 px строки с шапкой), и прежняя
компенсация по окну на 320×640→390×844 уводила верх задания на 24 px под
закреплённую шапку. Читатель в начале (задание не уходило за верх рамки)
остаётся в начале — прокрутка 0; иначе та же строка остаётся у верха рамки.
На web смещение читается живым `scrollTop`, а не последним событием прокрутки.
Жест читателя, начатый во время переноса, отменяет компенсацию. Прежние
ScrollView/ref и поддерево задания сохраняются;
только штатный переход точки возвращает начало. После закрытия листа фокус
возвращается на доступную кнопку маршрута или текущей точки.

Design evidence: [парный макет](quest-short-viewport-shell-design.md).
Исходные first-content markers/collectors и пределы .155/.197 неизменны;
проектные 98/110 px не являются результатом измерения. Постоянный контроль —
mounted regression short/tall/width/interaction и исходные14cases/56rows
320×640/390×844 обе темы с RU/translated/foreign контролями после выката.

## Пользовательские флоу

### Общая оболочка раздела

`QuestSectionFrame` владеет левой панелью каталога и мобильным drawer:
`QuestsScreen` передаёт действующий controller, а сценарий, страна и карта —
`QuestPublicPageFrame`, который использует те же данные/селекторы и `QuestsSidebar`.
На информационных страницах выбор города открывает его каталог, остальные
срезы передаются в `/quests` штатным `STORAGE_PENDING_CATALOG_SELECTION`.
С карты квестов (`/quests/map`) срез уходит на `/quests?view=map` (#3653,
`buildQuestCatalogHandoffPath`): каталог открывается картой, а отказ геолокации
у «Рядом со мной» оставляет карту и даёт выход — фокус в поиск города и, где
панель городов в drawer, кнопку «Выбрать город» (`useQuestCatalogViewMode`).
Условия каталога живут в адресе (#3606, `utils/questCatalogUrl.ts`,
`useQuestCatalogUrlSync`): `/quests?q=…&city=…|country=…&slice=…|theme=…&view=map`.
Запись — `history.replaceState` с паузой 300 мс, без навигации роутера и только
после восстановления выбора; страница города `/quests/<город>` адрес не трогает.
Ссылка с любым условием задаёт выбор целиком и важнее хранилища (первый эффект,
SSR-кадр нейтрален, скрипт головы прячет вводку по тем же параметрам); «Назад» на
адрес, записанный самим каталогом, состояние не сбрасывает. «Рядом» в адрес не
пишется. Пустой `/quests` — по-прежнему сохранённый выбор.
Если в адресе два условия или больше, скрипт головы резервирует один ряд чипов
до первого кадра. Внешний слот сохраняет тот же размер по фактическому набору
условий, пока отдельный чанк чипов загружается. При поиске в выбранном городе
или стране заголовок вкладки включает место
и итоговое число квестов, например «Поиск квестов: Краков — 0 квестов | MeTravel».
В каталогах `/quests` и `/{locale}/quests` счётчики стран опираются на состав
совпадающей публикации `quests/web/discovery` и после фонового обновления
личного прогресса из `/api/quests/?compact=1`.
Сырой десктопный HTML показывает эти же строки стран в слоте сайдбара до
загрузки интерактивной панели. На узком экране панель стран открывается в drawer.
Каталожные эффекты возврата, поиска, запроса геопозиции и review prompt там
не запускаются. Городской маршрут уже использует `QuestsScreen route`.

`QuestPageColumns` содержит один рекламный узел: до 1600 px он идёт после
контента, от 1600 px — справа, сохраняя место для левой панели и карты шага.
Без переданного provider нет пустой рекламной колонки. Каталог, сценарий,
страна и общая карта не показывают предложения Travelpayouts.
Выдуманные город и координаты для Belkraj не подставляются.
Экран прохождения сохраняет собственную панель маршрута, reading scroll/ref
и Belkraj, передавая единственный provider в ту же
компоновку. Второй каталоговый сайдбар и дублирующая реклама не создаются.
Геометрия рекламы и мобильной кнопки навигации живёт в
`questPageColumnsLayout.ts` и попадает в critical CSS до гидратации.

Сетка страны меряет фактическую ширину основного контента через
`useQuestGridCardWidth`, поэтому боковые колонки не искажают размеры карточек.

1. **Каталог `/quests`.** `useQuestsList` → `buildQuestCityCatalog` группирует
   по городам/странам. Фильтры: `ALL_QUESTS_ID`, `NEARBY_ID` (geolocation,
   `DEFAULT_NEARBY_RADIUS_KM`), `KIDS_FILTER_ID`, `BIKE_FILTER_ID`,
   `REVIEWED_FILTER_ID`, свободный текстовый поиск (сужает выбранные условия,
   #3605), режим карты с фильтрацией по видимой области. Выбор города
   персистится.
   Место и подборка — независимые условия (#3605): слот выбора хранит пару
   `<место>&<подборка>` (`parseQuestCatalogSelection` / `applyQuestCatalogSelection`
   в `utils/questCatalogSelection.ts`; одиночное значение — прежний id). Выбор места
   сохраняет подборку и наоборот, выдача — пересечение, а поиск сужает её
   (`screens/tabs/questCatalogResults.ts`). При двух условиях и больше над
   результатами ряд чипов «снять условие» (`QuestsActiveConditions`,
   подписи — `screens/tabs/questCatalogConditions.ts`; ряд, сообщение геолокации,
   запись адреса и заголовок суженного каталога грузятся по требованию); пустое пересечение — состояние «Нет квестов под
   все условия» со «Сбросить все условия». Если тот же запрос находит квесты по всему
   каталогу (`searchTotal`, #5536), состояние называет их число и главной кнопкой
   «Показать N квестов» снимает место, подборку и фильтры, сохраняя запрос.
   **«Попросить квест» (#5537)** — `useQuestRequest` в чанке пустых состояний, окно
   `QuestRequestDialog` грузится по нажатию. Действие есть на пустом поиске, на пустом
   пересечении и строкой над «похожими квестами»; его нет у личных срезов и «С отзывами»
   (квесты есть, пуст срез), при сбое поиска или проверки маршрутов и в режиме карты
   (там пустых состояний нет). Просьба уходит письмом через `sendFeedback`
   (`POST /api/feedback/`): текст, строка поиска, место и подборка, путь страницы; имя не
   спрашиваем — профиль или «Гость каталога». На сервере просьба не хранится, поэтому
   отказ отправки и случайное закрытие не стирают введённое. В аналитику — только факт
   `quest_request_sent`. Счётчики мест (города, страны, «Рядом») учитывают активную подборку
   (#4000), а счётчики подборок — активное место (#4311). В обоих случаях это
   то же пересечение, что и выдача без свободного поиска (`countQuestCatalogPlace`).
   Нулевые места и необязательные подборки не обещаются; выбранное условие доступно
   для снятия. В общем каталоге пустые личные «Пройденные» сохраняют пояснение.
   Хаб Хеля (#4189): строки подбора и сводка разделяют проверенную прогулку
   и автоквест с пешим финалом. Это подсказки для выбора, а не схема маршрутизации:
   дистанции, геометрия, карта и экспорт не меняются (#4188 отдельно).
   Страны в сайдбаре и drawer (#2011, `openspec/specs/quest-catalog-sidebar/spec.md`):
   строка страны — только тумблер раскрытия её городов (`aria-expanded`), на
   другой экран она не ведёт. Первым пунктом раскрытой страны с ≥2 городами
   идёт «Все квесты страны» — фильтр на месте в том же слоте выбора
   (`__country__:<ISO>`, `utils/questCatalogSelection.ts`): сетка = квесты всех
   городов страны, заголовок «Квесты: <страна>», сохраняется и валидируется как
   город. Группы, выбор страны и раскрытие — `screens/tabs/useQuestCountrySelection.ts`:
   страны свёрнуты при входе, страна активного выбора раскрывается один раз на
   смену выбора, свёрнутая страна с выбором внутри несёт маркер.
   Личные срезы «Пройдено мной» / «Ещё не пройдено мной» (#1791, владелец —
   `screens/tabs/useQuestPersonalSlices.ts`) — строки в сайдбаре и мобильном
   drawer рядом со «С отзывами», по флагу `isCompletedByMe` из того же ответа
   каталога. Строки видны только вошедшему: у гостя флаг всегда `false`.
   «Ещё не пройдено мной» появляется после первого прохождения и пока срез не пуст:
   при нуле прохождений они дословно повторяют весь каталог, а на закрытом
   каталоге вели бы в пустую сетку без объяснения. «Пройдено мной» доступен и с
   нулём — пустой срез объясняется отдельным состоянием с кнопкой «Выбрать
   первый квест». Выбор персистится как и городской, но сбрасывается при
   выходе из аккаунта; до `authReady` восстановленный личный срез не трогается
   (web-сессия стартует гостевой и отбирала бы фильтр на каждом заходе), а
   состав среза `authReady` не ждёт — ответ каталога уже персональный
   (`Vary: Authorization`).
   «Пройдено другими» — соседний фильтр со счётчиком квестов, где
   `completionsCount > (isCompletedByMe ? 1 : 0)`: общее число завершённых
   `QuestProgress` включает личное прохождение. Квест, пройденный только мной,
   сюда не входит; пройденный мной и другим игроком входит в оба среза.
   Фильтр виден вошедшему игроку при непустом срезе, сохраняется и сбрасывается
   по тем же правилам, что личные фильтры. Счётчики означают число квестов,
   а статистика на карточке и сортировка — общее число прохождений.
   Общий офлайн-снапшот не знает личного статуса: клиентский маркер
   `personal_status_unavailable` сохраняется при обезличивании кэша и
   превращается в `personalStatusUnavailable` в адаптере. Такие записи, как и
   записи без личного флага во время смены аккаунта, не входят в «Пройдено
   другими», чтобы собственное прохождение не приписывалось другому игроку.
   Свежий ответ API возвращает доступность фильтра.
   Порядок каталога (#1790, #1988) — группа чипов в шапке рядом со сбросом
   фильтров, поверх уже выбранного среза. Состояние одно —
   `default | popular | rating` (`QuestSortOrder` в `screens/tabs/questsShared`),
   варианты взаимно исключают друг друга, по умолчанию `default` и каталог
   остаётся в порядке бэкенда. Повторное нажатие по выбранному варианту
   возвращает порядок каталога.

   - «Популярные» — правило `utils/questPopularity` (прохождения → просмотры →
     id), то же, которым бэкенд отвечает на `?sort=popular` и по которому
     отобрано промо главной. Не показывается, пока в срезе меньше двух квестов
     с `POPULAR_QUEST_MIN_COMPLETIONS` прохождениями.
   - «По рейтингу» — правило `utils/questRatingOrder`, дословное зеркало
     серверного `?ordering=-rating_avg` (`quests/catalog.py`:
     `order_by('-qualified_rating', 'id')`): публично оценённые вперёд по
     оценке, остальные хвостом в порядке каталога по id. Ключа по числу
     отзывов НЕТ — иначе клиент разошёлся бы с сервером. Публичность берётся
     из `hasPublicQuestRating` (`api/questRating`, `QUEST_RATING_MIN_REVIEWS`),
     а не из сырого `rating_avg`: агрегат из одного отзыва — вымысел (#1486).
     Вариант не показывается, пока в срезе меньше двух публично оценённых
     квестов; на 19.09.2026 их нет ни одного из 207, поэтому чип не виден и
     появится сам, когда данные дорастут.

   Ни один вариант не появляется там, где список уже упорядочен по расстоянию
   («Рядом» с координатой, «Искать в этой области»), — там смысл порядка задаёт
   близость. Свободный поиск сужает и «Рядом», и область карты, но его выдача
   идёт по релевантности, поэтому в ней порядок снова выбирается. Выбранный порядок сам возвращается к
   `default`, если перестал быть доступным после смены фильтра или города.
   Сортировка не персистится: это разовый взгляд на каталог, а не сохранённый
   фильтр.

   Порядок `default` зависит от места посетителя (#3228,
   `screens/tabs/useQuestCatalogEngines.ts` → `utils/questVisitorOrder.ts`):
   сначала квесты его страны, внутри каждой части — по расстоянию. Сигналы —
   без запроса разрешений и без бэкенда: позиция, если посетитель уже дал её
   «Рядом» или карте (тогда чистое расстояние), иначе часовой пояс устройства
   (`Europe/Minsk` → Беларусь, опорная точка Минск). Локаль сигналом не служит:
   у большинства белорусских посетителей она `ru-RU`. Неизвестный пояс — порядок
   каталога прежний. Пояс читается синхронно и только после гидратации, чтобы
   пояс сервера не попал в порядок; сортировка по нему применяется, как только
   придёт чанк движка (он грузится параллельно гидратации), и `catalog_order`
   говорит о фактически показанном порядке. Выбранный город или страна, «Рядом», область карты и
   нечёткая выдача поиска этот порядок не получают. Клик по карточке отправляет
   `quest_catalog_card_click` (`quest_id`, `position` с нуля, `catalog_order`:
   `default` | `visitor_timezone` | `visitor_location` | `popular` | `rating` |
   `distance` | `search_similarity`), открытие в новой вкладке тоже считается.
   Боковая панель стран по-прежнему ставит Беларусь первой.
2. **Лендинг города `/quests/{city}`.** Сегмент разрешается
   `resolveQuestCitySegment` (numeric `city_id` или alias); заголовок стека
   ставится по локализованному `city_name`, а не по сегменту URL; JSON-LD —
   `ItemList` + `BreadcrumbList`, позиции с непригодным сегментом отбрасываются
   через `buildQuestPath` (#1185). Неизвестный город или страна → экран
   `QuestNotFoundScreen` (noindex, выход в каталог и популярные) на том же
   адресе, без `replace('/quests')` (#2896).
3. **Деталь `/quests/{city}/{questId}`.** Загрузка идёт только при
   `useIsFocused()`. Ветки: loading → «не найдено» либо «ошибка» (обе
   `noindex, nofollow`, см. «Состояния адреса квеста» ниже) →
   гость (`QuestWizard guestMode`) → согласие (`QuestConsentGate`) → визард.
   На успешной ветке дополнительно императивно патчится `<head>` тремя
   отложенными проходами (0/120/400 мс) — на gate/loading/error ветках патч
   выключен, иначе он перетирал их `robots`/`canonical`.
   **Состояния адреса квеста (#3227).** Любая форма адреса раздела —
   `/quests/{city}/{questId}`, `/quests/{slug}`, `/quests/country/{alias}`,
   `/{be,uk,pl,en}/quests/{city}/{questId}` — сводится к одному состоянию
   функцией `resolveQuestAddressState` (`utils/questAddressState.ts`):

   | состояние | когда | экран |
   | --- | --- | --- |
   | `not_found` | `GET /api/quests/by-quest-id/<id>/` ответил 404/410; каталог ответил и не знает города, alias квеста или страны; маркер `notFound` SSR-loader'а; сегмент, из которого id не собрать (`undefined`) | `QuestNotFoundScreen`: выход в каталог, популярные квесты, `noindex, nofollow`; кнопки «Повторить» нет |
   | `error` | сеть, таймаут, 5xx, любой другой статус; упавший каталог без данных в кеше | экран ошибки с «Повторить» и текстом из `@/i18n` (`ErrorState` детали, `QuestLandingLoadError` лендингов) |

   Текст ошибки бэкенда на экран не попадает: хуки `hooks/useQuestsApi.ts`
   отдают экранам классификацию (`failure`) или факт сбоя (`failed`), а не
   `error.message`. Адрес с языковым префиксом без опубликованной версии
   отдельно спрашивает `by-quest-id` (`useQuestExistence`): публикация не
   различает «перевода нет» и «квеста нет»; квеста нет → `not_found`, квест
   есть → экран языковой версии `QuestLocaleUnavailable`. Регрессию держат
   `__tests__/routes/quest-address-family.test.tsx` (все формы адреса на
   ответах 404 и 5xx) и guard `__tests__/app/questAddressState.guard.test.ts`
   (экраны квестов не читают `.message` пойманной ошибки).
4. **Прохождение.** intro (кнопка «Начать») → шаг: история, задание, фото,
   карта, подсказка, поле ответа. Верный ответ → `answers[stepId]`, обнуление
   `attempts` и `hints`, событие `quest_point_done`, переход дальше. Сайдбар, полоса шагов и мобильный список
   «Маршрут» открывают любую точку. Прыжок на позднюю точку не помечает
   неоткрытые обязательные точки как отложенные (#4170): «отложена» только у
   точки, которую игрок явно покинул ссылкой «Пропустить шаг» или прошёл мимо
   этой ссылкой по одной. Неоткрытая точка без ответа остаётся доступной.
   И отложенные, и неоткрытые по-прежнему нужны для финала.
   Финал, который держат отложенные точки, называет их (`QuestPendingNotice`): возврат
   к каждой и «Завершить квест здесь». Если ответов хватает на зачёт, текст не зовёт
   прохождение частичным. Без ответа хотя бы на одну обязательную точку завершение не
   предлагается: прохождение не начато. Гостевой гейт после лимита точек важнее блока.
   Выходы вперёд: «пропустить шаг» (косметический), «пропустить далёкую точку»
   (`markStepSkipped`, снимает точку с гейта финала), «закончить здесь»
   (`finishEarly`), «пропустить залипший шаг» после ≥3 неверных попыток
   (#1430, тоже снимает с гейта). На каждой реальной точке есть структурная
   отметка «точка изменилась» (`QuestStepInaccuracyAction`, `POST
   /api/quest-steps/{pk}/inaccuracy-reports/`, #1579): один тап, адрес — числовой
   PK шага (`QuestStep.numericId`), поэтому на интро и на шагах без PK её нет.
   Повтор идемпотентен: ответ с `created: false` показывает «вы уже отмечали эту
   точку», а не второе спасибо. Отказ отправки не меняет состояние шага и не
   прерывает прохождение. Свободнотекстовая жалоба
   (`QuestInaccuracyReportModal`, #1480; каркас `QuestFeedbackDialog` — общий с «Попросить
   квест») остаётся отдельной: там
   произвольное сообщение редакции, здесь — сигнал о самом объекте.
5. **Финал.** `questFinished` = есть хотя бы один ответ И (гейт маршрута закрыт
   ИЛИ `earlyFinish`). Панель финала показывает текст, видео/постер (или
   YouTube-фасад), при засчитанном прохождении — `QuestPioneerBlock` и форму
   отзыва; при незасчитанном — сколько точек не хватает.
   Засчитанное прохождение даёт две кнопки: «Поделиться результатом» (лист
   `ShareQuestResultSheet`, диплом `/quests/result/<public_slug>/`, событие
   `quest_share_click`) и «Позвать друга» (#3230, `QuestFinaleInviteAction`):
   ссылка на саму страницу квеста `buildQuestInviteLink` с
   `utm_source=share&utm_medium=referral&utm_campaign=quest_invite_<slug>`
   (поверхность — в кампании, по правилу `utils/utm.ts`), системный лист
   шаринга, на десктопе без Web Share — копирование; событие
   `quest_invite_click` (`channel`: `native` | `copy`), закрытый без отправки
   лист не считается. «Следующий квест рядом» — `QuestNextStepSection`
   (#1484, `pickNextQuests`: непройденные того же города, затем в радиусе),
   клик — `next_quest_click`. Диплом ищется только по `public_slug`
   (`quests/share_cards.py` → `get_available_quest_result_card`): `share_token`
   или неизвестный slug в этом адресе дают 404 «Not found» по контракту,
   истёкшая карточка — 410.
   Финальные видео генерируются без интерфейсных надписей (#2207): Ken Burns
   сохраняет три сегмента и два xfade; AI — исходный клип, чистый стоп-кадр
   4.5 секунды и fade-out. `QuestFinalePanel` рисует поздравление через
   `questShareStatic:finaleMedia.completedCaption` (RU/BE/UK/PL/EN), город —
   из уже локализованного `bundle.city.name`. Поздравление доступно только
   при `questCompleted`, город — также у законченного неполного маршрута.
   Общая media-frame существует и для poster-only финала, без пустого video.
   Верхняя подпись пропускает касания и скрыта от скринридера как дубликат
   заголовка. Нормативный [макет 320/390/1440 и состояний](quest-finale-caption-mock.html)
   сохраняет верхнюю полосу: `mediaCaptionOverlay` (60% black) и
   `textOnDark`, контраст на самом светлом кадре ≥4.5:1 в обеих темах.
   Боковые отступы сохраняют controls. Playback скрывает подпись,
   pause/ended возвращают её; YouTube/error скрывают. Native слушает реальные
   `playingChange` и `playToEnd`, удаляет подписки и сохраняет first-frame
   poster guard. Смена квеста/источника сбрасывает playback; callbacks старого
   посещения source игнорируются, даже при возврате на прежний URI.
   Публикация #2207 единая: сначала original MP4 backups, проверенный ledger,
   textless-замена всей серии и проверка старых пяти роликов, затем один UI
   rollout. Code-only rollout поверх старых вшитых надписей запрещён.
6. **Отзывы.** `QuestReviewSection` хранит выбранные звёзды и текст локально и
   одним `POST /api/quest-reviews/` отправляет их только по кнопке; отдельного
   `/rate/` и сохранения по тапу нет (#1578). Форма доступна только после
   засчитанного `questCompleted`. `QuestReviewsModal` показывает чужие отзывы и
   открывается чипом рейтинга в шапке детали (на телефоне — пунктом «Отзывы (N)»
   в «⋯» строки экрана; там же «Оставить отзыв», #2148 — §12
   `docs/features/mobile-screen-shell-mock.md`). «Спасибо за отзыв» показывается только за
   подтверждённое сервером сохранение, при ошибке — сообщение и форма с
   введённым (#1486). Успешное сохранение шлёт `quest_review_submit`
   (`utils/questReviewAnalytics.ts`) из `onSuccess` мутации — один раз на
   отправку и никогда при ошибке. Агрегированная оценка показывается только от
   трёх отзывов: порог `QUEST_RATING_MIN_REVIEWS` / `hasPublicQuestRating`
   (`api/questRating.ts`) применяется в обеих ветках карточки каталога и в чипе
   шапки детали; ниже порога чип детали остаётся входом в читалку и показывает
   количество отзывов вместо оценки. К отзыву можно приложить до трёх фото
   (`QuestReviewPhotoPicker`, предел `QUEST_REVIEW_PHOTO_LIMIT` = серверный):
   загрузка идёт ТОЛЬКО после подтверждённого сохранения отзыва и по одному
   файлу — `POST /api/upload` адресуется PK записи QuestReview, которого до
   создания отзыва не существует. Частичный успех не откатывает отзыв: не
   доехавший снимок получает «Повторить», уже сохранённые повторно не
   грузятся. Каждая подтверждённая загрузка шлёт `quest_photo_upload`, каждая
   неудачная попытка — `quest_photo_upload_failed` (причина, размер, длительность,
   номер попытки). Загрузка
   снимает `review.moderation`, поэтому игроку показывается, что фото появятся
   после проверки. В читалке фото показываются из поля `photos` списка отзывов —
   сервер отдаёт только промодерированные и не больше трёх, клиент ничего не
   фильтрует; отзыв без фото рендерится как прежде, без пустого слота (#1579).

   **Загрузка фото после отправки (#2150).** Очередь живёт вне компонента —
   `stores/questReviewUploadStore.ts`, ключ — PK отзыва; прогон
   `runQuestReviewPhotoQueue` (`hooks/useQuestReviewPhotoUpload.ts`) идёт
   последовательно и не останавливается при закрытии окна отзыва. На web снимок
   перед отправкой проходит общий конвейер `prepareWebImageFileForUpload`
   с `maxSide` 1920 (`QUEST_REVIEW_PHOTO_MAX_SIDE`), отправка — XHR со сторожем
   простоя (`sendXhrUpload`, `UPLOAD_IDLE_TIMEOUT_MS` = 20 с без новых байт) и
   потолком ожидания ответа 65 с после отправки тела. После отправки отзыва
   вместо пикера — `QuestReviewPhotoUploadList`: один статус на снимок и одна
   итоговая строка.

   | Состояние снимка | Текст под миниатюрой | Действие |
   | --- | --- | --- |
   | `queued` | «В очереди» | — |
   | `compressing` | «Сжимаем…» | — |
   | `uploading` | процент, `formatNumber(…, { style: 'percent' })`; диктору — «Загружаем: 63 %» | — |
   | `uploaded` | «Загружено» | — |
   | `failed` | «Не загрузилось», рамка `danger` | «Повторить» (цель 44×44): догружает только этот снимок с тем же `client_upload_id` |

   Итоговая строка «Загружено N из M» — live-region. Пустой случай (отзыв без
   фото) — списка нет. Частичный успех — под списком подсказка «Отзыв сохранён.
   Нажмите «Повторить»…», когда очередь стоит и есть сбой. Когда всё стоит и
   хоть один снимок загружен — строка про модерацию. Окно закрыли посреди
   загрузки — на странице квеста вместо «Оставить отзыв» ссылка «Фото к отзыву:
   N из M», она открывает окно с той же очередью. Перезагрузка страницы очередь
   теряет: `File` не сериализуется. Повтор после потерянного ответа может дать
   дубль, пока бэк не поддержит `client_upload_id` (#2171).
7. **Печать.** `generatePrintableQuest` (web-only) собирает HTML-книгу: обложка,
   карта (SVG/canvas/Leaflet-датаурл), шаги с QR навигации, финал/диплом,
   «страница ведущего» с `answerDisplay`. Лендинг сценария — `/quests/scenario`.
8. **Офлайн-карта.** `exportQuestOfflineMap` / `openQuestOfflineMapInApp` —
   GPX/GeoJSON реального маршрута; пока `tags` не пришли (`routeMode ===
   undefined`), обе кнопки отвечают «загрузка карты», чтобы не построить пеший
   маршрут для велоквеста.
   **Ссылка на квест до старта (#3650).** Пока открыт `intro`
   (`isQuestIntroActive`), действие «Поделиться квестом» (системный лист;
   в браузере — Web Share, если `navigator.canShare` принимает данные) или
   «Скопировать ссылку» (иначе) передаёт только публичный адрес квеста:
   канонический путь страницы, у офлайн-копии — `/quests/<city_id>/<quest_id>`,
   без шага и прогресса. На ПК кнопка стоит в ряду действий панели, на телефоне —
   пункт «⋯» (`quest-menu-share`). Копирование подтверждает тост «Ссылка
   скопирована»; отказ буфера или системного листа открывает лист
   `QuestManualLinkSheet` с выделяемым адресом. Владелец —
   `useQuestScreenHeader`, после «Начать квест» действия нет.
9. **Квесты в профиле.** Вкладка «Обзор» держит два соседних блока поверх
   одного компактного каталога (`useQuestCityCollections`, отдельного запроса
   ни один из них не заводит): полосы коллекций по городам (#1484,
   `ProfileQuestCollections`, максимум 4 города с прохождениями) отвечают
   «сколько осталось в городе», а список «Мои квесты» (#1794,
   `ProfileCompletedQuests`) — «что я уже прошёл». Список отсортирован по
   городу и названию: времени прохождения в каталоге нет, а порядок id для
   истории игрока произволен. Показываются первые
   `PROFILE_COMPLETED_QUESTS_LIMIT`, остальные уводит «Показать все» — в тот же
   срез «Пройденные», что и сайдбар каталога. Передаётся он одноразовым ключом
   `STORAGE_PENDING_CATALOG_SELECTION`, который каталог забирает и удаляет на
   фокусе (`useQuestCatalogHandoff`): вкладка живёт всю сессию, `router.push`
   на соседнюю вкладку второго экземпляра не создаёт, а `STORAGE_SELECTED_CITY`
   экран читает только при монтировании — уже открытый каталог остался бы в
   прежнем срезе. Без прохождений оба блока не рендерятся вовсе.

### Посещение необязательной остановки

#3727. Точка с серверной ролью `point_role: optional` и ответом-паузой (`any`)
показывает два действия вместо одной «Далее»
(`questWizardStepCard.tsx`, `quest-step-optional-actions`):

- **«Отметить посещение»** (`quest-step-optional-visit`) идёт прежним путём
  ответа-паузы: `onAnswerAttempt` + `onSubmit('ok')` → `answers`,
  `quest_point_done`, отметка точки в маршруте;
- **«Пропустить точку»** (`quest-step-optional-skip`) вызывает только
  `onContinue`. Ответ, `quest_point_done`, попытка и счётчик гостя не меняются,
  на финале последней точки открывается финал.

Роль берётся только из `adaptPointRole` (`utils/questAdapters.ts`). Если поля
нет, точка остаётся прежней паузой с «Далее». Заголовок и `answer_type` роль не
задают. Обязательная пауза, `final` и точка `optional` с настоящим вопросом
не меняются. У далёкой необязательной точки кнопку пропуска даёт блок о
расстоянии (`onSkipFarStep`), поэтому второй пропуск в ряду не появляется.
Тесты: `questStepCardOptionalStopAndDrafts.test.tsx`,
`QuestWizard.optionalStopAndDrafts.test.tsx`.

### Фокус после перехода между точками

#3720. Карточка шага не перемонтируется, поэтому после перехода нажатый
контрол пропадает из DOM, а фокус уходит в `body`. Каждый пользовательский
переход идёт через `goToStep` в `QuestWizard.tsx`: «Далее», ответ, пропуски,
полоса маршрута и возврат к отложенной точке. `goToStep` запоминает id целевой
точки. Эффект на смену `currentStep.id` в следующем кадре вызывает
`recoverWebFocus` (`utils/webFocusRecovery.ts`) с заголовком новой точки
(`focus({ preventScroll: true })`), поэтому прокрутка остаётся прежней.

Заголовок получает `tabIndex=-1` только на web, отдельной остановки Tab нет.
Фокус не трогаем, если он уже не потерян (активатор остался, как у полосы
маршрута, или игрок ушёл в другое поле). Восстановление сессии, гидратация и
смена языка запроса на фокус не создают. Финал и native не меняются. Тест:
`QuestWizard.stepFocus.dom.web.test.tsx`.

### Черновики ответов в сеансе квеста

#3701. Непроверенный ввод хранится в `answerDraftsRef` (`Map`) экземпляра
`QuestWizard` по ключу `<questNumericId>:<step.id>`, это тот же ключ, что у пауз
#1428. Карточка берёт черновик при смене шага и обновляет его в
`onChangeText`. Принятый ответ удаляет черновик своей точки. В прогресс,
`answers`, попытки, телеметрию и на сервер черновик не попадает. Новый
экземпляр визарда (перезагрузка, уход с экрана) начинает с пустым набором, а
«Сбросить прогресс» очищает его вместе с паузами. Ошибка, пауза и проверенный
ответ на другую точку не переносятся.

### Раскрытие подсказки квеста

#3679. Кнопка подсказки (`quest-step-hint-toggle`) берёт состояние из
`hints[step.id]`. Доступное имя — «Показать подсказку» / «Скрыть подсказку»
(EN: «Show hint» / «Hide hint», ключ `skryt_podskazku_57f34c03` раньше давал
«Hide tooltip»). На web у кнопки есть `aria-expanded` и `aria-controls` на
`nativeID` области подсказки (`quest-step-hint-region`, `useId()` + `-hint`).
Скрытая область остаётся `visibility: hidden` и скринридеру недоступна.
Обработчик, мягкий старт и аналитика прежние, native без изменений.

### Ошибка пустого ответа квеста

#3678. Пустая или пробельная отправка, кнопкой или Enter, по-прежнему
останавливается до оценки ответа: нет попытки, телеметрии, `onWrongAttempt` и
паузы. На web поле получает `aria-invalid` и `aria-describedby` на сообщение
«Введите ответ», у сообщения `role="alert"` и id из `useId()`. Фокус
возвращается в поле. Для Enter на пустом поле RNW не снимает фокус после
submit (`blurOnSubmit` зависит от `value.trim()`). Правка поля или смена шага
снимают ошибку, `aria-invalid` и связь. Неверный и слишком короткий ответ
показываются как раньше, без этой связи. Тест:
`questStepCardA11y.dom.web.test.tsx`.

## Правила проверки ответа

- Типы `answer_pattern` (`utils/questAdapters.ts`): `any` (всегда true, шаг-
  пауза), `exact`, `exact_any` (JSON-массив вариантов), `range` (`{min,max}`),
  `approx` (`{target,tolerance}`), `any_text` (`{min_length}`), `any_number`,
  легаси `function` — **fail closed**: с 2026-08-17 такой шаг не принимает ответы
  и пишет предупреждение в консоль. Раньше значение исполнялось через `eval`, то
  есть бэкенд мог выполнить произвольный код в клиенте. Скрипты миграции больше
  не выпускают этот тип: при несериализуемом ответе они падают до заливки.
- **Числа цифрами и словами.** Числовые ответы и числовые варианты `exact` /
  `exact_any` сравниваются по полной исходной строке до удаления пунктуации:
  `2`, `два` и `две` обозначают одно количество. Количественные числительные
  0–999 поддерживаются для RU/BE/UK/PL/EN; большие числа вводятся цифрами.
  Значения вне безопасного диапазона JavaScript и дроби, теряющие ненулевую
  дробную часть при преобразовании в число, отклоняются и не уходят в текстовый fallback.
  `range` / `any_number` принимают целые числа, `approx` сохраняет дроби с
  точкой или запятой. `2abc`, `2.5` вместо двух и порядковое `второй` не
  засчитываются. Текстовые варианты и свободный ответ используют прежние правила.
- Нормализация — обе стороны сравнения: lowercase, схлопывание пробелов,
  удаление пунктуации, `ё → е` (`normalize`). Вид апострофа не значим во всех
  локалях: `'`, `’`, `‘`, `ʼ`, `` ` `` и `´` снимаются первым шагом по общему
  набору `ANSWER_APOSTROPHES` (#5560); числительные словами узнаются с любым
  знаком и без него (`п’ятнадцять`, `пятнадцять`). Остальные знаки снимаются по
  набору `ANSWER_PUNCTUATION`, тоже одному на все локали (#5561):
  `. , ; : ! ? … " „ “ ” « » ‹ › ‚ ( ) [ ] /`. Ответ в кавычках равен ответу
  без них. Косая черта удаляется, а не разделяет: `1961 / 1989` равно
  `1961 1989`, но не `1961/1989`. Таблица случаев общая с сервером (#5562) —
  `__tests__/fixtures/questAnswerPunctuationCases.json`. Вариант `exact_any`,
  схлопывающийся в пустую строку, выбрасывается при сборке чекера: иначе
  словарь с `"-"` принимал бы любой ввод (аудит прода 06.08.2026 — 161
  недостижимый вариант в 93 шагах).
- **Проверка текста — по профилю языка контента шага (#2196, #3816).**
  Сервис `utils/questAnswerMatching.ts` (`createQuestTextAnswerMatcher`) —
  единственное место, где решается совпадение текстового ввода с
  `exact`/`exact_any`; профили — `utils/questAnswerLanguageProfiles.ts`, ключи
  типизированы `SupportedLocale`, своего списка языков в коде проверки нет.
  Профиль задаёт нормализацию (`ru`/`be` — правило выше; `uk` —
  `ґ → г`; `pl` — без диакритики и `ł → l`; `en` — то же плюс ведущий артикль
  `the/a/an`; прочие локали — универсальное: NFKD без диакритики, регистр,
  пунктуация, пробелы), окончания языка, служебные слова, слова количества,
  связки уточнения и числительные. Проходы: строгое совпадение → словоформа
  (окончания и беглая гласная языка, слово ≥4 букв, общая часть ≥3) → описка
  (Дамерау–Левенштейн по каждому слову: 1 правка от 8 букв, 2 от 13) → то же
  после снятия ОДНОГО ведущего служебного слова или количества (количество не
  снимается, если в словаре есть число — цифрой или внутри варианта, #2853)
  → уточнение «X (Y)» / «X czyli Y», где верны обе части. Числа и числительные любого языка сайта не правятся
  опиской и не сводятся словоформой; ответ внутри фразы не ищется. Ответ
  принят, если совпал под профилем языка контента ИЛИ источника `ru`: русские
  варианты словаря принимаются в квесте на любом языке. `evaluateQuestAnswer`
  берёт `step.contentLocale ?? 'ru'`. Регрессии —
  `__tests__/utils/questAnswerMatching.test.ts` (положительные и отрицательные
  пары по каждому языку, границы опечатки),
  `__tests__/utils/questRejectedAnswerCorpus.test.ts` (реальные отказы RU) и
  `__tests__/utils/questAnswerVariantCorpus.test.ts` на выгрузке всех
  `exact`/`exact_any` прода (11 079 вариантов). Подробности и замеры порогов —
  `docs/QUEST_ANSWER_INSIGHTS.md`.
- Оценка выполняется ТОЛЬКО в `utils/questAnswerEvaluation.ts`
  (`normalizeQuestAnswerInput` + `evaluateQuestAnswer`). Прямой вызов
  `step.answer(...)` вне этого модуля и `questAdapters.ts` запрещён
  `scripts/guard-quest-answer-eval.js` (`npm run guard:quest-answer-eval`).
- `describeQuestAnswer` отдаёт вью только то, что нужно для рендера:
  `isFreeText`, `freeTextMinLength`, `isAutoPass`, `isBruteForceable`. Правила
  проверки во вью не дублируются.
- **Пауза против перебора (#1428).** `BRUTE_FORCEABLE_ANSWER_TYPES = {range,
  exact, exact_any, approx}`. После неверной попытки — пауза
  `[3000, 5000, 8000, 12000, 15000] мс`, последняя ступень действует и дальше.
  Лестница считается по неверным попыткам ТЕКУЩЕГО сеанса, живёт в модульной
  `Map` (переживает перемонтирование карточки), сбрасывается только
  `clearQuestCooldowns(questNumericId)` при сбросе прогресса. `any_number`
  намеренно НЕ в наборе: там подбирать нечего, пауза наказывала бы за опечатку.
  Enter в поле идёт через тот же гейт, что и кнопка, и источник правды —
  карта пауз, а не React-state.
- **Порог зачёта (#1443).** `questCompletionThreshold(n) = ⌈2n/3⌉`.
  `questCompleted = questFinished && stepsMissingForCompletion === 0`. Ниже
  порога — `partiallyCompleted`: финал и прогресс есть, значка, «первопроходца»
  и `completed: true` на бэкенде нет. Порог считается от **обязательных** точек
  (шаги с `_isAny` не гейтят финал и не входят в знаменатель).
- Подсказка предлагается после первой неверной попытки (`hintSuggestedAfter =
  1`), приглашение пропустить шаг — после `SKIP_SUGGESTED_AFTER = 3`; на
  свободном ответе приглашение не показывается (отказ там означает «коротко»).
- **Мягкий старт первой обязательной точки (#2905).** 55 % стартовавших
  уходили, не ответив ни разу (GA4 02–31.10.2026: `quest_start` 33 →
  `quest_point_1_done` 15). На первой точке из `requiredSteps` визард сам
  открывает подсказку (`hints[id] === undefined` → `true`, событие
  `quest_point_1_hint_open{auto}`), ссылка «Пропустить» заменена на «Открыть
  ответ и идти дальше», а неверный ответ встречает спокойный текст без красного
  (`softErrorContainer`) и ту же кнопку. Текст не ссылается на место подсказки
  (она под полем ответа): `softStart.wrong` — «загляните в подсказку», у точки
  без подсказки — `softStart.wrongNoHint` «попробуйте ещё раз» (#2914).
  «Открыть ответ» показывает
  `step.answerDisplay` тостом, засчитывает точку обычным `handleCurrentStepAnswer`
  (уходит `quest_point_done`) и пишет `quest_point_1_revealed{attempt_no}`.
  Мягкий старт не действует на свободный ответ, шаг-паузу и шаг без
  `answerDisplay` — там открывать нечего. Остальные точки прежние.
- Шаг-пауза (`any`, кнопка «Далее») пишет `quest_answer_submit{is_correct:true,
  attempt_no:1}`: до #2905 такие шаги в воронке попыток читались как «нет данных».
- **Вердикт виден без ручной прокрутки (#1072, #2271).** После появления
  обратной связи по ответу (ошибка, пауза, подсказка, приглашение пропустить)
  её низ доматывается в видимую область: над клавиатурой, если она открыта, и
  над нижним краем области прокрутки и над нижней панелью навигации, лежащей
  поверх неё (`useDockReservePx`), если закрыта (на web отправка снимает
  фокус и клавиатура уходит — это основной путь). Прокрутка минимальная и
  только когда блок не виден; поле ответа за верх области не уходит. Владелец
  — `components/quests/hooks/useQuestKeyboardReveal.ts`.

### Структурные роли точек (`point_role`)

`quest_steps.point_role` — `start | required | optional | final`. Роль видна
игроку подписью под заголовком точки (`questWizardStepCard.tsx`), суффиксом в
списке точек (`questWizardShell.tsx`), подписью на карте (`questMapPoints.ts`) и
в офлайн-экспорте, а `utils/questCountModel.ts` строит по ней знаменатель:
`progressTotal` = точки `required` и явные `final`, требующие ввода
ответа (#5329). Финал без задания (режим `any`) ничего не добавляет.
Счётчик «Задания» и полоса прогресса используют этот набор; ответ учитывается
только после проверки, а серверное подтверждение всего прохождения остаётся
отдельным состоянием. Гейт финала = `required` + `final`; порог зачёта 2/3,
аналитика и метаданные обязательных точек по-прежнему используют
`required`. Значит роль решает не только текст: точка `optional` не держит зачёт.

Правило классификации живёт в ОДНОМ месте — `scripts/lib/questPointRoles.js`, и
по нему работают все трое: заливщик новых квестов
(`migrate-quest-from-file.js`), разовый бэкфилл прода
(`npm run quest:backfill-point-roles -- --apply`) и гвардия
(`npm run quest:scan-point-roles`, exit 1 на расхождении). Ведёт авторский
заголовок: «(по желанию)» / «опционально» → `optional`; иконка привала
(`☕`, `✨`) или слово «привал» — только вместе со свободным ответом; последняя
точка маршрута → `final`, если она сама не объявлена необязательной. Тип ответа
единственным критерием быть не может: в квестах из статей (#1652) `any` стоял на
обязательных точках с плохими вопросами.

У гвардии два режима, и они проверяют РАЗНОЕ, потому что у входов разная форма
(#1810). Прод-режим (`npm run quest:scan-point-roles`) сверяет проставленное
`point_role` с ожидаемой ролью. Режим `--source` читает авторский
`scripts/<city>-quest-data.js`, где роли ещё нет — её проставит заливщик, —
и проверяет другое: что необязательность обещана СЛОВАМИ в заголовке, а не
выведена косвенно (иконка привала плюс свободный ответ) и не объявлена одним
лишь `point_role` при молчащем заголовке. Этот режим зарегистрирован в
`check:fast` по изменённым `*-quest-data.js`, то есть новый квест проверяется до
заливки. Осознанные исключения — привалы, названные без «(по желанию)» ещё до
появления правила, — лежат в `scripts/quest-point-roles-baseline.json`
(`npm run quest:scan-point-roles:baseline`); новая такая точка валит гейт сразу.

Пометка «по желанию» в названии и плашка роли — одно обещание, и показывается
оно один раз: `getQuestPointRoleAnnotation` (`components/quests/questMapPoints.ts`)
прячет плашку `optional`, когда пометку в названии узнаёт
`hasQuestOptionalTitleMarker` (`utils/questOptionalTitleMarker.js`, список фраз
на пяти языках контента, #5273). Перевод названия — свободный текст, поэтому то
же правило читает конвейер перевода: структурная проверка `optional_marker`
(`scripts/lib/questTranslation/checks.js`, #5282) не пропускает перевод, в
котором русская пометка есть, а переведённую правило не узнаёт — иначе в
приложении встали бы и слова в названии, и плашка (#2319, #4030, #5273). Роль
точки едет в задание перевода (`source.steps[].point_role`): точки `start`,
`required`, `final` проверка не трогает, точку без роли проверяет по названию.
Новая формулировка переводчика добавляется в список фраз вместе с реальным
названием в `__tests__/utils/questOptionalTitleMarker.test.ts`; прогон по
переводам локальной копии прод-базы 22.12.2026 — 600 пар, расхождений нет.

Историю стоит держать в голове при чтении старых данных: поле появилось позже
квестов, все старые строки лежали с `required`, и 05.09.2026 бэкфилл #1802
поправил 316 точек в 164 квестах (171 `optional`, 145 `final`). Семнадцать
квестов заканчиваются точкой «по желанию» и финала не имеют намеренно — выбирать
её за автора скрипт не должен.

### Нумерация точек

Номер точки рисует интерфейс — по позиции в маршруте: кружок карточки шага
(`QuestWizard.tsx` передаёт `index={currentIndex}`), список точек, печать, маркер
карты. Сквозной номер честен: он считает всё, что игрок проходит, включая
остановки «по желанию».

В названии точки (`title`) порядкового номера нет — ни в русском источнике, ни в
переводах (решение владельца 22.12.2026, #5271). Номер из названия выходит рядом
с номером интерфейса вторым: «2 | 2. Букет у каменного бортика». Прежнее правило
(#1804) требовало, чтобы два номера совпадали: вставленная остановка сдвигала
кружок, и ребёнок видел «8» рядом с «7. Логово базилишка». Без номера в названии
расходиться нечему.

- Порядковый префикс — одна-две цифры, точка или скобка, пробел, текст:
  «7. Логово», «7) Логово». Число, с которого название начинается по смыслу,
  префиксом не считается: «1812 год», «33 коровы», «1812. Пожар Москвы»,
  «3.14 и другие числа». Определение одно — `scripts/lib/questStepTitleNumber.js`.
- Стережёт `npm run quest:scan-step-numbering` (exit 1 на названии с номером):
  весь прод, с `--locale <код>` — опубликованные переводы локали (квесты без
  перевода считаются отдельно), с `--source` — data-файл. Скан входит в `quest:gates` черновика и в `check:fast` изменённого
  `scripts/*-quest-data.js`. Интро не проверяется: номера у него нет.
- Название, которое законно начинается с «12. …», — исключение с причиной в
  `scripts/quest-step-numbering-allow.json`: ключ `<quest_id>|<step_id>`;
  `<quest_id>|*` — временно весь квест, пока его переписывает другая линия.
- Перевод: структурная проверка `title_number` (`quest:translate check`) не
  пропускает номер в названии перевода, когда его нет в источнике. Срез номера
  из уже опубликованных переводов — `quest:translate fix-title-numbers`
  (`docs/QUEST_TRANSLATION_GUIDE.md`), перевод заново не нужен.
- Правится контентом, не кодом: `quest_id`, `step_id` и порядок точек при срезе
  номера не меняются, прогресс игроков цел.



## Телеметрия и тестовые данные

- Поиск в каталоге (`useQuestCatalogSearchAnalytics` в `screens/tabs/useQuestCatalogEngines.ts`,
  отложенная отправка — `utils/questCatalogSearchAnalytics.ts` в чанке движков каталога) передаёт
  `quest_search` через общий `sendAnalyticsEvent`: `source: quest_catalog`,
  `search_term` (введённая фраза), `results_count` (число совпадений во всём
  каталоге, включая ноль) и `match_mode` (`exact` | `approximate` — выдача
  нечёткого уровня поиска, #3239). Событие относится к поиску внутри `/quests`,
  городских и страновых каталогов, а не к запросам Google/Яндекса.
  Фраза приводится к нижнему регистру и обрезается по краям; допустимы 2–100
  символов. Очевидные email, URL и телефоноподобные строки (7+ цифр, в том
  числе внутри фразы) пропускаются; фрагмент только из годов 1000–2099 без
  ведущего `+` («минск 1941-1945») — название, а не номер, и уходит (#3469).
  Таймер 900 мс запускается после применения поисковой выдачи (её debounce —
  200 мс), только при готовом каталоге без ошибки и фокусе маршрута. Новый ввод,
  уход и потеря готовности отменяют таймер. Повторная отрисовка той же фразы
  не создаёт новое событие; очистка позволяет повторить поиск.
  Доставка в web GA4/Метрику использует существующее согласие на аналитику,
  очередь готовности провайдеров и исключение автоматизированных проверок;
  native-аналитика остаётся отключённой.
  В счётчике Метрики `62803912` 27.10.2026 создана отдельная JS-цель «Поиск
  квестов» (`675131356`) с точным идентификатором `quest_search`.
  Смотреть: **Отчёты → Содержание →
  Параметры целей → Поиск квестов → search_term**; `results_count` позволяет
  увидеть поиски без результатов. Параметры хранятся у конкретного события,
  поэтому этот отчёт предпочтительнее общих параметров визита.
  Исторический аудит 27.10.2026: до подключения события каталог не отправлял
  фразы; в отчёте целей за 28.09–27.10.2026 их не было. Общая автоцель поиска
  по сайту не заменяет этот контракт. Данные начинают собираться после выката,
  прошлые запросы восстановить из новой цели нельзя.
  GA4 (ресурс `362328641`): 09.11.2026 зарегистрированы event-scoped измерения
  `search_term` и `results_count` (#3183). Data API читает их с этой даты,
  более ранние события отдаются как `(not set)`. 14.11.2026 (#3379) — так же
  `match_mode`, `catalog_order` и `channel` (`quest_invite_click`). Отчёт:
  `node scripts/fetch-ga4-stats.js --quest-search --days 7` печатает фразы
  с числом поисков и отдельно фразы с `results_count = 0` — что искали и не
  нашли (чаще всего города). Строки `(not set)` и свёрнутый GA4 хвост `(other)`
  фразами не считаются и выводятся отдельной строкой.

- Попытки ответа: `recordQuestAnswerAttempt` кладёт событие в AsyncStorage-
  очередь (`QUEUE_MAX_EVENTS = 500`, `FLUSH_BATCH_SIZE = 10`), доставка —
  `POST /api/quest-answer-attempts/bulk/` с `client_attempt_id` (повтор
  схлопывается сервером в `duplicates`). Флаш на переходе шага, на уходе с
  экрана и при финале, а на web ещё и на уходе со страницы
  (`visibilitychange`/`pagehide`: cleanup-эффект при закрытии вкладки не
  выполняется); бэкофф 2 с → 60 с. 4xx кроме 429 снимает с очереди РОВНО
  виновные события — ошибки DRF по списку приходят позиционно — и кладёт их в
  карантин `quest_attempts_rejected_v1`, а не выбрасывает молча (#1719).
  Батч целиком снимается только тогда, когда позиционных данных в ответе нет.
- **Приватность:** для `any_text`/`any` сырой ввод не покидает устройство —
  уходит только `answer_length` (второй эшелон к серверному правилу #1275).
- Ключ сессии общий для гостя и залогиненного: логин посреди квеста не рвёт
  прохождение на две сессии.
- Продуктовая аналитика (`queueAnalyticsEvent`): `quest_view`, `quest_start`,
  `quest_point_1_done`, `quest_progress_25`, `quest_progress_50`,
  `quest_progress_75`, `quest_step_view`, `quest_answer_submit`, `quest_hint`,
  `quest_point_done`, `quest_finish_early`, `quest_skip_stuck_step`,
  `quest_finish` (с `early`/`partial`/`passed_count`/`steps_count`),
  `quest_completion_credited`, `quest_guest_gate_view`,
  `quest_guest_gate_login_click`, `quest_guest_gate_register_click`,
  `quest_guest_progress_migrated` (`source`: `local` — перенос в том же
  браузере, `server_handoff` — серверный перенос при подтверждении, #2739),
  `quest_attempt_batch_rejected` (#1719:
  `status`, `dropped`, `quest_id`, `platform`, имена полей-причин; на native
  аналитика намеренно no-op, поэтому там след даёт только карантин).
- **Пошаговая воронка (#1498).** `quest_step_view` (`quest_id`, `step_index`) —
  игрок открыл точку; `quest_answer_submit` (`+ is_correct`, `attempt_no`) — одна
  на каждое нажатие «Проверить»; `quest_hint` (`+ attempt_no`) — раскрытие
  подсказки. `attempt_no` в `quest_answer_submit` — номер текущей попытки,
  считая с 1; в `quest_hint` — сколько неверных попыток игрок сделал ДО
  раскрытия (0 = взял подсказку сразу). Схлопывание: просмотр и подсказка считаются один раз на точку за
  прохождение (возврат назад и повторное раскрытие аккордеона новых событий не
  дают), попытка — каждая, иначе не построить распределение провалов по
  `step_index`. `quest_step_view` уходит только когда карточка шага реально на
  экране: у гостя за лимитом бесплатных точек её подменяет собой гейт
  регистрации, и просмотр этой точке не засчитывается — иначе провал на гейте
  (`quest_guest_gate_view`) стал бы неотличим от провала на самом вопросе. Все три живут в `useQuestWizardAnalytics`; попытка приходит из
  карточки шага через `onAnswerAttempt` рядом с серверной очередью
  `recordQuestAnswerAttempt` — GA4 отвечает «на каком шаге сыплются попытки»,
  очередь «что игрок писал».
- `step_index` во всех событиях — индекс среди настоящих точек (`steps`), intro в
  него не входит. Intro больше не шлёт `quest_point_done`: он уходил со
  `step_index: -1` и завышал «пройдено точек на старт» ровно на один старт
  (#1498), поэтому исторические счётчики `quest_point_done` до 19.08.2026
  содержат по одному лишнему событию на каждый `quest_start`.
- **Сквозная воронка прохождения (`utils/questFunnelAnalytics.ts`).** Семь шагов,
  читаемых подряд в GA4; в составную цель Метрики входят пять из них (см. «Как
  читать»):

  | # | событие | когда |
  | --- | --- | --- |
  | 1 | `quest_view` | карточка квеста открыта, бандл загружен |
  | 2 | `quest_start` | игрок встал на первую настоящую точку |
  | 3 | `quest_point_1_done` | закрыта первая точка |
  | 3a | `quest_point_1_hint_open` / `quest_point_1_revealed` | мягкий старт (#2905): подсказка первой точки открыта (`auto` — визардом, иначе игроком) / ответ открыт кнопкой; через 14 дней после выката сравнить `quest_start → quest_point_1_done` с октябрём (45 %) |
  | 4 | `quest_progress_25` | закрыто ≥25 % точек |
  | 5 | `quest_progress_50` | закрыто ≥50 % |
  | 6 | `quest_progress_75` | закрыто ≥75 % |
  | 7 | `quest_completion_credited` | прохождение засчитано порогом (#1443) |

  Шаги 2 и 7 — существующие события, а не новые синонимы: заводить рядом
  `quest_completed` значило бы удвоить одно и то же попадание и развести два
  ответа на вопрос «сколько дошло до конца». `quest_finish` в воронку НЕ входит
  — оно стреляет и на досрочный выход (`early`), и на незачтённый порог
  (`partial`), то есть не равно «дошёл до конца»; это деталь «прохождение
  закончилось» и знаменатель для анализа досрочных выходов.
- **Общие измерения воронки** (`utils/analyticsContext.ts`) есть на каждом из
  семи событий и на `quest_finish`: `client_id` (тот же браузер между визитами —
  по нему считается unique user), `session_id` (визит), `auth_state`
  (`authenticated`/`guest`), `device` (`mobile`/`tablet`/`desktop`),
  `traffic_source`
  (`google`/`yandex`/`search`/`instagram`/`social`/`referral`/`campaign`/`internal`/`direct`;
  Instagram по `utm_source` и рефереру `instagram.com` — отдельный канал, #2680),
  `platform`, плюс квестовые `quest_id`, `city_id`, `run_id`, `passed_count`,
  `steps_count`, `progress_pct`, `duration_sec`.
  На границе отправки в GA4 (`utils/analytics.ts`, #2659) продуктовые
  `source`/`client_id`/`session_id` преобразуются в `ui_source`/
  `metravel_client_id`/`metravel_session_id`, чтобы не перезаписывать acquisition
  и собственные идентификаторы GA. Контекст внутри приложения, intent-события
  и Метрика сохраняют исходные имена. Для UI-разреза GA используется `ui_source`.
  - **Страна клиентом не считается.** И GA4, и Метрика проставляют гео по IP
    сами на каждое событие (в GA4 измерение `Country`, в Метрике срез
    «География»), точнее и без сетевого запроса из браузера. Отдельного
    параметра `country` в событиях нет и заводить его не нужно.
  - `traffic_source`, а НЕ `source`: имя `source` в проекте уже занято
    поверхностью UI (`quest_card`, `home_promo`, `quest_finale`, `registration` —
    `growthFunnelAnalytics`, `questRetentionAnalytics`). Под одним именем два
    словаря дали бы в GA4 одно измерение, непригодное ни для одного из разрезов.
    Поэтому у `quest_view` есть и `source` (поверхность входа, сейчас
    `quest_detail`), и `traffic_source` (канал визита) — это разные вопросы.
    Так же и `auth_state`: словарь взят у уже отправляемых событий
    (`GrowthAuthState`, `FavoritesProvider`), а не заведён свой.
  - `traffic_source` фиксируется ОДИН раз за сессию. Считать его в момент события
    нельзя: к пятой точке игрок давно ушёл с посадочной страницы, а после
    перезагрузки на внутреннем URL `document.referrer` показывает нас самих —
    поисковый переход превратился бы в `internal`. `utm_source` важнее реферера
    и читается с посадочного адреса документа (запись навигации), а не с
    текущего: к первому событию воронки SPA-переход с `/?utm_source=…` на квест
    уже убрал метку из адреса (#2680).
  - `platform` сегодня всегда `web`: согласие на аналитику читается только на
    web (`readConsent` на native отдаёт `null`), поэтому события воронки с
    native не уходят вовсе. Поле остаётся в общем блоке измерений на случай
    нативной аналитики, разрезом пока не является.
  - `city_id`, а не `city`: так город зовут `quest_card_*` и события петли
    возврата, и воронка переводит на это имя `quest_start`. События гостевого
    гейта (`quest_guest_gate_view`, `quest_guest_gate_login_click`,
    `quest_guest_gate_register_click`) остались на старом `city` — они в воронку
    не входят и переименовываются отдельной задачей. Данные `quest_start` до
    19.09.2026 лежат под старым именем.
- **Прохождение (`run_id`) живёт в localStorage**, ключ
  `metravel_quest_funnel_v1:{questId}`, и переживает перезагрузку. Это не
  украшение: квест идут пешком часами, с возвратами, и веха, живущая в рефе
  компонента, перевыстреливала бы на каждом заходе — середина воронки оказалась
  бы шире её старта. Каждая веха уходит один раз на прохождение; «Сбросить
  прогресс» заводит новое прохождение с новым `run_id` и пустыми вехами.
- **Восстановленный прогресс не засчитывается вехами.** Прогресс приезжает
  асинхронно (AsyncStorage, затем ответ бэкенда), и у квеста без intro визард
  встаёт на первую точку раньше них обоих. Поэтому «взял веху» отличается от
  «увидели чужие точки» не флагом загрузки (его порядок не гарантирован ни одним
  из трёх источников), а приростом: игрок закрывает точки по одной, и скачок
  больше чем на одну точку за тик — это восстановление, а не прохождение. Такие
  вехи записываются молча, а прохождение помечается `backfilled` и не сообщает
  `duration_sec` вовсе: раз точки старше записи, её время старта не настоящее, а
  неверное число хуже отсутствующего.
- `duration_sec` — секунды от `quest_start` до текущего шага; на
  `quest_completion_credited` это и есть время прохождения от старта до финиша.
  Считается по wall-clock из localStorage, поэтому переживает закрытие вкладки и
  корректен для квеста, растянутого на два дня.
- **Вся воронка требует согласия на аналитику** (`readConsent().analytics`): она
  пишет `run_id` и время старта в localStorage. Без согласия события не
  отправляются и запись не заводится; согласие, принятое уже внутри квеста,
  подхватывается на следующей закрытой точке — `trackQuestStart` возвращает
  признак «прохождение заведено», и хук не защёлкивает несостоявшийся старт. Отзыв
  согласия не просто глушит отправку, а СТИРАЕТ уже заведённые метки:
  `clearAnalyticsIdentity()` снимает `client_id`/`session_id`/источник визита,
  `clearQuestFunnelRuns()` — записи прохождений всех квестов; обе зовут
  `app/(tabs)/cookies.tsx` и «только необходимые» в `ConsentBanner`.
- **Как читать.** GA4 (ресурс `362328641`): Explore → Funnel exploration, семь
  шагов по именам выше. Без настройки разрезает по встроенным «Категория
  устройства» и `Country` (параметр `device` из события её дублирует и не
  зарегистрирован). Измерения `auth_state`, `traffic_source`, `quest_id`,
  `city_id` и метрика `duration_sec` (секунды, GA4 даёт и среднее)
  зарегистрированы пользовательскими определениями 23.09.2026: разрезы по ним
  есть только у событий с этой даты, задним числом GA4 их не восстанавливает.
  `run_id`/`metravel_client_id`/`metravel_session_id` не регистрируются — у каждого прохождения,
  браузера и визита своё значение, в отчётах они ушли бы в «(other)».
  Метрика (счётчик `62803912`): каждое событие приходит как `reachGoal` с тем
  же именем, на все семь имён есть JS-цели (условие «совпадает»; `quest_start`
  — старая цель с условием «содержит»). Шаги цели задаются именами, а не
  параметрами, поэтому у каждого шага воронки своё имя события. Составная цель
  «Воронка квеста: просмотр → засчитано» — пять шагов `quest_view →
  quest_start → quest_point_1_done → quest_progress_50 →
  quest_completion_credited`: больше пяти Метрика не позволяет, и шаги
  считаются в пределах одного визита, так что многодневное прохождение до
  конца в ней не доходит. Полная семишаговая воронка — в GA4.
- Разбор трения: `npm run quest:insights` (`scripts/quest-answer-insights.js`),
  читает staff-агрегат `GET /api/quests/{id}/answer-stats/`; формула
  `rejected_per_solver + 2×hint_open_rate + 3×abandon_rate`. Staff-токен из
  `.secrets/metravel-task-board.env`, в вывод не попадает.
- Серверная воронка: `npm run quest:funnel` (`scripts/quest-funnel.js`, #2061) —
  read-only SQL по прод-базе через ssh. Единица — пара «квест × сессия» из
  `quest_answer_attempt`: от первого ответа до 25/50/75 % и всех точек
  прогресса (по правилу `utils/questCountModel.ts`: обязательные при явных
  ролях, иначе все, кроме intro), с разбивкой на гостей, вошедших и
  платформы; плюс гостевой гейт, засчитанные прохождения вошедших из
  `quest_progress` и недельный тренд. В отличие от GA4 и Метрики видит
  приложения и посетителей без согласия на cookie. Верх воронки «открыли
  квест» по `views_count` не считается: счётчик накручивает сборка сайта
  (#2050). Флаги `--days`/`--since`, `--quest <slug>`, `--json`.
  Исключены staff и служебный вход, а с #2182 — и наши автоматические пробы:
  серия ≥3 гостевых web-пар одного квеста за 15 минут без неверных ответов,
  с ответом быстрее 2,5 с и парой не длиннее 3 с, плюс каждая пара, чей
  session_key хоть раз встречался у служебного аккаунта. Отчёт печатает
  строку «исключено автоматических проб: N» по обеим причинам (в `--json` —
  `excludedProbes`). Сам клиент под `navigator.webdriver` телеметрию ответов
  не пишет (`utils/questAnswerTelemetry.ts`), а GA4 и Метрика под ним не
  стартуют ни сами, ни от клика, баннера или события воронки (#2192:
  проверка в `loadAnalytics()` инлайн-скрипта `utils/analyticsInlineScript.ts`
  и в `utils/analytics.ts`; признак один — `utils/isWebAutomation.ts`).
  Приёмке «как у человека» — Chromium с
  `--disable-blink-features=AutomationControlled`.
  Засчитанные прохождения (#2191, решение владельца #2187 «а»: зачёт, значки
  и первопроходец не меняются) делятся по темпу: «на маршруте», «из дома» и
  «не определено» — в секции прохождений, в недельной таблице и в `--json`
  (`progress.pace`, по неделям `onRoute`/`fromHome`/`undetermined`). Темп —
  медиана переходов между первыми принятыми ответами на точки, склеенными по
  user_id + квест и гостевым ключам сессии того же игрока; медиана меньше
  150 с — «из дома», переход дольше 2 ч — разрыв визитов и в медиану не идёт,
  меньше двух ответов в визите — «не определено». Прежняя строка «быстрее
  15 мин» заменена этой разбивкой.
- Тестовые данные: e2e гоняются на мок-квестах (`e2e-minsk-quest`,
  `e2e-warsaw-quest`, `e2e-video-quest`, `e2e-reviews-quest`) через перехват
  роутов, продовых записей не создают. DEV-мока оценки квеста нет: рейтинг
  сохраняется только реальным `POST /api/quest-reviews/` (#1578).
  `QUEST_COMPLETION_MOCK = false` и на данные не влияет.
  Мока публичных отзывов больше нет: удалён в #1486 вместе с выдуманными
  авторами — при `404` и пустом ответе читалка честно пуста во всех окружениях.

### Гостевой барьер и подтверждённое продолжение (#4337)

Для одного квеста фильтр по одному и тому же `quest_id` на **каждом**
шаге закрытой воронки. Считать уникальных активных пользователей GA4 в
одном окне, не количество событий и не уникальные прохождения или визиты.

1. `quest_guest_fresh_start`: гость впервые открыл первую реальную точку,
   ещё ничего не отвечал; новая аналитическая запись успешно сохранена и есть
   согласие. Учитывается лишь действительно показанная точка. Это первый
   наблюдаемый старт на браузерной записи квеста, а не утверждение о первых
   визитах без согласия, с другого браузера или после очистки хранилища.
   Если запись уже завёл авторизованный заход, последующий гостевой старт
   не входит до штатного сброса: это консервативная граница измерения.
2. `quest_guest_gate_view` → `quest_guest_gate_login_click` **или**
   `quest_guest_gate_register_click` → `quest_guest_progress_migrated`.
   Факт переноса означает успешный подтверждённый перенос, а не клик,
   постановку в очередь или отсутствие необходимости в записи.
3. `quest_auth_server_answer_accepted`: уже вошедший игрок впервые закрыл
   текущую точку после положительного ответа сервера. Локальная проверка,
   восстановление, показ готового ответа и нажатие «Дальше» сюда не входят.
   Повтор на той же точке до перерендера не создаёт вторую веху; смена
   владельца или сброс отделяют старые результаты. Это подтверждение ответа,
   а не подтверждение синхронизации всего прохождения. Отчёт проверяет
   последовательность событий одного пользователя для одного квеста, но
   не связывает перенос и очередной ответ с одним экземпляром прохождения.

Две новые веб-вехи передают только `quest_id` через штатную проверку согласия;
без ответов, токенов, аккаунтов или новых идентификаторов. Разрезы
`deviceCategory` и `languageCode` — категория устройства и язык браузера,
не язык текста квеста. Метрика применима только к периоду после выката;
при знаменателе меньше 20 не сравнивать доли. Для многодневной регистрации
не подменять определение одной сессией без отдельной договорённости.

**Контроль до выката, 04–17.12.2026 (Europe/Minsk):** запрос GA4 Data API
`v1alpha:runFunnelReport`, закрытая цепочка по `wroclaw-sinner-bell`,
`quest_start{auth_state:guest}` (включает возвращения) → барьер → любой
из двух кликов → перенос: **20 → 12 → 12 → 6** активных пользователей, всё
на mobile. По браузеру: `pl-pl` 17 → 12 → 12 → 6, `en-gb` 2 старта,
`en-us` 1 старт. Все языковые знаменатели меньше 20. Рабочий GA4 не
принимает фильтры `is_resumed` и `is_correct` (HTTP 400); историческую
воронку без возвращений и с подтверждённым продолжением из этих данных
не восстановить. `quest_point_done` не является заменой.

## Кросс-платформенность

| Concern | Web | Android / iOS |
| --- | --- | --- |
| Карта квеста | `QuestFullMap.tsx` — React Leaflet поверх `MapCanvas` | `QuestFullMap.native.tsx` — Leaflet в `react-native-webview`, HTML из `questNativeMapHtml.ts` |
| Bridge карты | нет | `questMapBridge.ts`: `quest-map-png`, `quest-map-nav`, `quest-map-status`, `OPEN_URL` |
| Ленивая загрузка карты | `QuestFullMapLazy.tsx` = `React.lazy`; только mobile intro явно ждёт viewport (`200px`) с точной резервной высотой (#3440) | `QuestFullMapLazy.native.tsx` = прямой ре-экспорт (чанков нет) |
| Компас до точки | `QuestPointNavigator.web.tsx` — `null` (никаких sensor-API) | `QuestPointNavigator.native.tsx` — heading + дистанция |
| Напоминания | `useQuestReminder.web.ts` — no-op | `useQuestReminder.native.ts` → локальное уведомление «продолжить квест» |
| Печать | `generatePrintableQuest` работает | ранний `return` при `Platform.OS !== 'web'` |
| Визард | грузится через `React.lazy` + `Suspense` | прямой импорт (`QuestWizardDirect`) |
| Экспорт карты | `downloadTextFileWeb` | `expo-file-system` + `expo-sharing` |
| Партнёрский блок | Belkraj inline/сайдбар экскурсий | Belkraj в карточке «Экскурсии рядом» (`QuestExcursionsInline`); Travelpayouts удалён на всех платформах |

Поле `geo_verify {enabled, radius_m}` присутствует в типе `ApiQuestStep`, но в
коде фронтенда не читается: проверка «игрок на месте» на клиенте не реализована,
native-геозоны используют только координаты шага (см. «Открытые вопросы»).

### Media детали квеста (#3440)

Web mobile intro явно включает отложенный mount карты через
`QuestWizard` → `QuestDesktopMapPanel` → `QuestFullMapLazy`.
`useProgressiveLoad` ждёт приближения на 200 px без fallback-таймера;
placeholder и внутренний Suspense сохраняют переданную высоту360/460/520.
Desktop-карта в первом экране, текущие шаги и default consumers сохраняют
прежний прямой eager mount без observer/новой рамки/внутреннего fallback;
при cold import остаётся прежний внешний skeleton300. Режим фиксируется при
первом mount: initially default не входит в opt-in при later mobile. Только
initially opt-in сессия сохраняет рамку и ancestry renderer, а активация запоминается: rotation/смена шага не сбрасывает fullscreen/export state;
переход в eager-режим до visibility включает карту сразу. Native re-export
и renderer не меняются. Без IntersectionObserver
карта доступна сразу.

Свежий live baseline `4c1de3a60` (16.11.2026, guest RU, 3squiet без scroll):
mobile390 DPR3 — 1735608 positive Content-Length B (1695 KiB), desktop1440 DPR1 —
1524408 B (1489 KiB). Шесть same-origin OSM tiles — 241813 B.
Четыре nearby covers уже lazy: mobile356 CSS px/w640, desktop249.75/w320;
размеры и качество сохраняются. Chromium lazy preload distance не считается eager.
Регрессия `e2e/quest-detail-media-loading.spec.ts` проверяет eagerbelowfold0,
реальное появление карты/обложек после scroll, высоту слота и CLS≤0,1.
Все видимые тайлы должны декодироваться; console.error/pageerror/requestfailed
и HTTP4xx/5xx делают проверку красной. Все write-methods блокируются, кроме
точного публичного quest4 routing POST с согласованными8координатами;
performance-приёмка только на живых данных, mobile≤1600/desktop≤1780 KiB,
без повышения `pagesPerfBudgets.ts`. Desktop-потолок сдвинут 2026-12-10:
после откладывания near-location (~360 KB) первый экран стабильно 1765 KB
на обоих прогонах — видимая карта и рост JS с baseline 16.11 (1465 KB,
тайлы уже входили в ту сумму). Mobile остался ≤1600.

Production acceptance93e (`93e4d6dc9456affeb663a314b06ee22aef472315`,16.11.2026):
normal cold guest RU, noScroll3squiet, positive Content-Length sum/1024 rounded.
Два mobile390 DPR3:1386/1386KiB≤1600,64requests; два desktop1440 DPR1:
1465/1465KiB≤1489,75requests (baseline74, +1 явно сохранён). CDP wire отдельно;
потолки/формула/данные не менялись. Mobile below-fold Leaflet/vendor/CSS/tiles0;
видимая desktop map загружается eager. Natural scroll даёт реальные ORS route/
tiles, stable360 slot и CLS0. В дополнительном slot8 actual visible body340×261
проверен по всем overflow ancestors/header/nav и9/9elementFromPoint; full/crop
показывают streets/tealroute/numberedmarkers. Это не claim full420/всех markers
полностью unclipped: исходный clipping360/inner420 не менялся. Failed predicate
slot7 сохранён и классифицирован root как ошибка capture, не regression.
Все4nearby covers после natural scroll видны/decoded/lazy:356CSS/w640 приDPRcap2
в slotbucket≤720; исходный Chromium lazy-prefetch не назван eager. Console/
pageErrors/requestfailed/HTTPerrors/writes0; partner iframe вне media-assertion
scope. Ledger8/8 исчерпан, новых Quest views нет. Raw/PNG/provenance:
`.codex-temp/sprint35-frontend-3440/live-acceptance-93e-final.json`.
Canonical publish121HTML/86aliases прошёл прежние budgets; nonblocking native
SEO sitemap timeout сохранён. Full e2eTS6legacy errors остаётся NOT PASS.

## SEO и SSG

### Отдельная публикация данных и SSR (#2766 / #2771)

При capability `quest_web` schema 2 и `EXPO_PUBLIC_QUEST_WEB_RUNTIME_SSR=true`
детали RU/BE/UK/PL/EN, RU-лендинги города и страны получают одну выбранную
публичную проекцию через официальный route loader. Транспорт общий с travel
(`utils/ssr/fetchPublicRouteJson.ts`); `utils/questPublicPage.js` проверяет
идентичность пути, ревизии и разрешённые поля до рендера. Canonical, robots,
JSON-LD и видимое тело читают тот же loader result. `requested_path` может
подтверждать только проверенный сервером alias; браузер не придумывает alias
из несовпадающего canonical.

`scripts/lib/questWebProjection.js` строит безопасные intro/facts/digest/links
из согласованного приватного snapshot. Для деталей и городов порог собственного
текста остаётся `questPageDepth`: 300 слов и 30% собственных 5-грамм по виду страницы и локали.
Сырые `task`, `hint`, ответы, прогресс и полный gameplay bundle остаются на
приватном stdin сборщика. `package-quest-web-builder.js --output-dir <dir>`
создаёт автономный Node 22 artifact и SHA-256 receipt; публикация данных
использует закреплённый artifact независимо от указателя frontend-кода.

Формат обмена сборщика с воркером (#4202, #4204) выбирает воркер.
Без `QUEST_WEB_OUTPUT` сохраняются JSON схемы 2 и общий предел 32 МиБ.
С `QUEST_WEB_OUTPUT=ndjson-v1` первая строка содержит
`{"schema_version":2,"format":"ndjson-v1"}`, затем идут до 65536 объектов
страниц в порядке проекции и последняя строка `{"discovery":…}`.
Каждая строка заканчивается LF. В 128 МиБ на язык входят все байты UTF-8
его строк вместе с LF, включая страницы городов и стран для RU. Для последней
строки действует отдельный предел 32 МиБ. Число квестов, городов и стран
не ограничено (#5430): эти пределы останавливают только сломанную сборку. Воркер принимает только завершённый
поток при успешном выходе сборщика. Сначала выкатывается и закрепляется
сборщик, затем обновляется воркер. При откате порядок обратный.

`QuestPublicLoaderScreen.web.tsx` рендерит документ проекции только в серверный
HTML (поисковики, no-JS, первый кадр): `useSyncExternalStore` отдаёт серверный
снимок при SSR и гидратации, поэтому разметка совпадает, и сразу после неё
посетитель получает обычный экран приложения. Клиентская навигация монтирует
экран приложения без кадра документа (#2831, #2832).

До старта квеста (#4370) приложение показывает опубликованные ссылки своего
города и соседних городов в конце основной колонки перед встроенными экскурсиями.
С ширины 1600 px экскурсии остаются справа. Необязательный ключ `section.kind`
размечает разделы детали (`route`, `quest-links`, `nearby-cities`, `travels`,
`back`). Сервер определяет вид ссылки по разделу и проверенному пути.
`QuestPublicLoaderState.nextSteps` передаёт группы ссылок в исходном порядке
и на языке публикации. При отсутствии разметки места под блок нет. Каталог
дополнительно не запрашивается. В финале работает прежний `QuestNextStepSection`.

Неизвестный адрес (#2896): публикация отвечает 404/410, документ сервер отдаёт
кодом 404 (`handleRouteError` в `scripts/serve-web-ssr.js`; nginx с
`proxy_intercept_errors` кладёт поверх оболочку `+not-found.html`). Клиентский
же запрос данных маршрута — `/_expo/loaders/<route>`, который expo-router делает
при переходе и после гидратации оболочки — раньше получал тот же 404 и падал
`Failed to load loader data for route` (экран ошибки или пустота). Теперь
`loadQuestPublicRoute` отличает его по `Accept: application/json` (сервер
переписывает путь loader-запроса в путь маршрута до вызова) и отдаёт маркер
`{ kind: 'not_found', path, httpStatus }`; `QuestPublicLoaderScreen` передаёт
экрану `state.notFound`, метаданные берут `notFoundRouteMetadata()`. Документ
по-прежнему 404: маркер никогда не делает несуществующий адрес индексируемым. Детали квеста экран
получает проекцию loader'а как `publicProjection` — доказательство публикации
версии вместо отдельного запроса serving. Native и неактивированный web
используют прежние маршруты.
`/`, `/quests` и `/quests/scenario` получают ограниченный discovery seed без
личных данных. Seed не заменяет существующий browser cache; обычный query
проходит барьер credentials и повторно запрашивает актуальное личное состояние.
Частичная home preview не записывается как полный каталог.

Недоступная публикация роняет только страницы квестов. Каталог, сценарий и
языковые хабы отвечают 503: там квесты — сама страница. На главной квесты — один
блок, поэтому её loader при любом сбое discovery (503, 404, обрыв сети, чужой или
битый ответ) отдаёт пустую подборку `view: 'home'` с `degraded: true`: документ
остаётся серверным, блок квестов без строк не рисуется и читает каталог сам после
гидратации. Такой ответ несёт `Cache-Control: no-store` и
`X-Metravel-Quest-Discovery-State: degraded` и в кэш SSR не попадает (#3927).
Этот запасной вид работает, только если запрос дошёл до рендерера. Запрос `/`
сначала проверяет Django (`discovery_page_gateway` в `quests/services/web_gateway.py`
бэкенда): если проверенной публикации для подборки нет, он сам отвечает 503 и к
рендереру не обращается. Добавление города или квеста публикацию не закрывает:
главная, каталог, языковые хабы и `/sitemap.xml` отдают последнюю проверенную
версию без нового квеста до следующей публикации (#5362). Изменённый, скрытый,
объединённый или удалённый город, который в ней уже есть, закрывает их до неё.
Квесты в статье ведут себя так же через `travelLinkGraphLoader` — см.
[travel.md](travel.md).

Для loader-подтверждённой главной CSS определяет геометрию до JavaScript:
`HomeResponsiveStyles.web.tsx` и старый SSG adapter используют один
`homeBookGeometryCss.js`. H1, поиск, CTA, primary media и текстовые ветки
постоянны при гидратации; CSS выбирает mobile/tablet/book раскладку и 4/6
карточек промо. Проверка на браузере, включая первый кадр/CLS и сохранённую
локаль, остаётся обязательной после review и выката.

### Статическая выдача до активации capability

- Мета детали строит `buildQuestSeoMetadata` (`utils/questSeo.js`, CommonJS —
  общий модуль для приложения и сборочных скриптов): брендированный title с
  клампом длины и description с клампом до 160 закодированных символов.
- JSON-LD: деталь — `createQuestDetailStructuredData`; лендинги города и страны
  — `ItemList` + `BreadcrumbList`; каталог — `createQuestCatalogStructuredData`
  + FAQ; `/quests/scenario` — `HowTo`/`ItemList`.
- SSR (#2766): детали, лендинги городов/стран, промо и crawlable-перелинковку
  рендерит сервер Expo Router из проекции публикации
  `scripts/lib/questWebProjection.js`; статические шаблоны маршрутов
  (`quests/[city]/[questId].html`, `quests/[city].html`,
  `quests/country/[country].html`) получают только noindex-head «не найдено» в
  `scripts/postprocess-route-shells.js`. Production `sitemap.xml`
  генерирует и отдаёт Django; фронтовый `scripts/generate-sitemap.js` не входит
  в release-path.
- Интро и FAQ каталога у краулера и у пользователя — один источник:
  `screens/tabs/QuestsSeoIntroFaq.tsx` рендерится сервером на `/quests`
  (видимый блок и `FAQPage` JSON-LD); статической копии больше нет (#2766).
  Интро свёрнуто на любой ширине, полный текст остаётся в разметке: на
  телефоне (<768 px) — чип, три строки и «Подробнее» (#2781); с 768 px —
  одна строка: текст в одну строку, «Подробнее» и ссылка на сценарий в ряд,
  чтобы сетка квестов начиналась сразу под шапкой. Ряд переносится: ссылка,
  не поместившись, уходит на вторую строку. Первый кадр до гидратации
  собирает та же раскладка в `app/global.css` по метке
  `data-quests-lead-clamped`.
- Указатель каталога (#3218): `screens/tabs/QuestsCatalogDirectory.web.tsx`
  выводит на `/quests` страны, города и квесты первой страницы обычными
  видимыми ссылками `<a href>` из данных загрузчика (`QuestDiscovery.countries`,
  `cities`, `quests`). Сетка карточек ждёт гидратации, поэтому без указателя
  в сыром HTML каталога нет ни одной ссылки на контент. Скрытого индекса нет
  (#2817). Группы указателя — независимые нативные `details/summary`, закрытые
  при открытии страницы (#3399): весь набор ссылок остаётся в серверном HTML,
  раскрытие работает без JavaScript и с клавиатуры. Пустые группы не выводятся;
  focus-outline наследуется из общего critical CSS. Макет и production-приёмка
  на 390/1980 px — `docs/design/quest-catalog-directory.md`.
  Размер каталога — одна цифра: плейсхолдер счётчика пишет
  `catalogTotal`, `ItemList` в JSON-LD несёт `numberOfItems`. Наличие ссылок на
  живой странице проверяет `npm run test:seo:prod` (`HUB_CONTENT_LINKS`).
- Детальная страница ниже порога #1930 (≥300 слов прозы, ≥30% собственных
  5-грамм) не выкладывается индексируемой: SSR-проекция считает вердикт по когорте
  своего языка (`scoreCohort` → правило `scripts/lib/questPageDepth`), и
  страница рендерится с `noindex, follow` (`quality.indexable`,
  `components/quests/runtime/questPublicSeo.ts`; партия 19.09.2026: Суботица 297
  и Ниш 299 слова — истории точек по одному предложению). Ноль индексируемых
  при непустом уровне — потерянное тело, проекция отказывает целиком.
  Django-sitemap такие адреса по-прежнему перечисляет; возврат в выдачу контентный: дописать истории
  точек.
- Выбор квеста на хабе города (#3522) — `utils/questCityPicker.js`, одна модель
  для SSR-проекции (`buildCityPickerSection`: первая секция страницы, строки-ответы
  всех квестов) и экрана (`components/quests/QuestCityPicker.tsx` в слоте
  `route.intro` над сеткой каталога; свой ленивый чанк, загружаемый вместе с
  каталогом, без собственной Suspense-границы). Возраст — только теги аудитории
  (`age-5-7` / `age-8-10` / `age-11-14` / `teens` / `kids`, приоритет как у бейджа
  карточки); квест без такого тега возраста не получает. Длина — `duration_min`
  корзинами «до 1 ч» / «1–2 ч» / «больше 2 ч». Переключатель показывается, только
  если он что-то отсекает; у города с одним квестом — строка «возраст · время ·
  точки» и «Начать квест». Статья-маршрут — реестр `QUEST_CITY_ROUTE_ARTICLES`
  (сегмент хаба → id и slug опубликованной статьи автора о самом городе: Гомель
  658, Могилёв 154); проекция ищет статью по id в `travel_links` снимка и ставит
  ссылку с её текущим slug, только если статья там есть, — переименование не
  роняет ссылку из серверного HTML; приложение ведёт по slug реестра, старый slug
  бэк отдаёт 301 и резолвит. У Барановичей такой статьи нет: 147 — дорожный маршрут через Коссово и
  Ружаны, «сам город мы толком не посмотрели». Реестр живёт в
  `utils/questCityRouteArticles.js`; статья-маршрут на странице одна: и проекция,
  и раздел «Путешествия — <город>» приложения (`TravelsForQuestSection`,
  `excludeTravelId`) её не повторяют (#3524).
- Длительность квеста на всех поверхностях (выбор, интро, шаг визарда, карточка
  каталога, карточка «квест для города», попап квеста на карте, серверная
  проекция) — один формат «45 мин» / «1 ч» / «1 ч 30 мин» из
  `utils/durationFormat.js` через `formatQuestDuration` (`utils/travelTime.ts`);
  квест без длины её не показывает (#3525, #3540). Замер 29.11.2026 по 242
  опубликованным хабам: секция не меняет ни одного вердикта индексации, минимальная
  доля своей лексики 47,9% → 46,9%.
- Собственный текст посадочной города — `utils/questCityWalk.js` (`places`
  «что увидите по дороге» + `routes` «как устроены маршруты»). Модель считается
  из бандлов квестов города и общая для публикации и экрана: SSR-проекция зовёт
  её при сборке посадочной (`buildCity`), приложение — через `hooks/useQuestCityWalk.ts`
  (React Query, максимум `QUEST_CITY_WALK_QUEST_LIMIT = 3` бандла, запрос после
  простоя, web-only). Публикуется ХВОСТ авторского `story` — предложения, которые
  дайджест детальной страницы (#1763) не взял, — поэтому город и его квест не
  повторяют друг друга (замер по проду 15.09.2026: пересечение 6-грамм 0%
  медиана, 1,5% максимум). Отбор предложений — общий модуль
  `utils/questStoryText.js` плюс строгий фильтр прогулки: вопросы, инструкции
  идущему, второе лицо и ответы ЛЮБОЙ точки квеста не публикуются.
- Без бандлов город снова становится обёрткой вокруг карточки квеста, поэтому
  `assertQuestCityLandingBundlesResolved` останавливает сборку, называя город,
  у которого не пришёл хотя бы один из разбираемых бандлов (транспортная ошибка
  `by-quest-id`: пустые заметки тонкость не доказывают). Город, чьи бандлы все
  на месте, но истории точек короче дайджеста детальной страницы и хвоста
  для заметок не оставляют (партия 19.09.2026: 15 городов по 1–2 предложения на
  точку), собирается под build-owned `noindex, follow` — как страна без
  собственного текста (#1929). Индексируемость города решает тот же порог
  #1930 по всему уровню (когорта посадочных в SSR-проекции): без заметок его не взять по построению, с одной-двумя заметками —
  тоже (партия 19.09.2026: Хаапсалу, Клайпеда, Сремски-Карловци, Сигулда,
  Тракай — 243–280 слов, 20–25% своей лексики); такие посадочные рендерятся с
  `noindex, follow`; до публикации тонкий квест ловит
  `npm run quest:scan-city-walk` (та же проекция).
  Возврат такого города в выдачу — контентный: дописать истории точек хотя бы до
  трёх предложений, чтобы после дайджеста оставался хвост. Порог объёма
  верификатор держит по-прежнему: у `quest-city` больше нет строки в
  `THIN_CONTENT_EXEMPTIONS`, уровень меряется общим правилом (≥300 слов прозы,
  ≥30% собственных 5-грамм), страницы под `noindex` остаются в замере и
  проверяются на обратное расхождение «очистила пороги, но `noindex`». Замер по
  всем 132 городам 15.09.2026: было 118/148/182 слова и 0% своих формулировок,
  стало 340/694/996 слов и 38,8–79,6% (#1569).
- До #3259 индексируемость странового лендинга считалась ТЕМ ЖЕ прозовым
  правилом (для стран снято в #3377, см. ниже), а не числом городов:
  `scripts/lib/questPageDepth.js` — одна реализация на двоих, генератор
  спрашивает её до записи страницы (`selectIndexableQuestCountryLandings`), гвард
  — после сборки, по готовому HTML. Не взяла порог — `noindex, follow` при
  сохранённом теле и ссылках. Этот тег генератор пишет БЕЗ `data-rh`
  (`injectBuildOwnedRobots`): роут страны robots не объявляет, потому что вердикт
  по тексту есть только у сборки, а `meta[data-rh]`, которого нет в клиентском
  `<Head>`, Helmet снимает при гидрации — на проде живой DOM оставался без
  robots вовсе. Гвард падает на странице, чей `noindex` помечен Helmet. Цена —
  после SPA-перехода со страны тег остаётся в DOM до перезагрузки; краулер
  грузит каждый адрес заново и этого не видит. Замер по живому каталогу 15.09.2026: ни одна из 34
  стран порога не берёт (112–270 слов прозы при 300; максимум 20,7% собственных
  5-грамм при 30% — уровень остаётся одним шаблоном), поэтому индексируемых
  страновых лендингов в том замере было ноль (#1929). В #3259/#3377 для страны
  выбран отдельный контракт хаба ссылок; города и детали сохраняют прозовые пороги.
- **Страна — хаб ссылок (#3259, решение владельца 09.11.2026).** Авторского
  текста о стране нет и не будет (#1929), поэтому страница страны — список
  ссылок: все её города, все квесты и все опубликованные статьи страны
  (`findQuestCountryTravelLinks` в `utils/questTravelLinks.js`: страна статьи
  по коду из снимка, список кодов через запятую; без кода — по названию).
  Статьи идут секциями по 200 пунктов: бэкенд принимает не больше 256 на
  секцию. Index/noindex страны решает ОДНО правило —
  `questCountryHubIndexVerdict` (`utils/questCountryLanding.js`), его зовёт
  проекция (`scoreCohort`, вид `country`) и клиентский экран страны
  (`LazyInstantSEO.robots`, #3444): городов ≥ 2 (`single-city`),
  квестов ≥ `QUEST_COUNTRY_HUB_MIN_QUESTS` = 5 (`thin-hub`; на 12.11.2026
  порог проходят 17 стран из 47). Прозовый порог для страны снят в #3377:
  бэкенд (`quests/services/web_publication.py`) проверяет не менее двух
  различных канонических ссылок на города и пяти различных ссылок на квесты
  этой страны в `page.sections[].items[].path` по доверенному snapshot каталога.
  Дубликаты, чужие страны и неопубликованные квесты порог не наполняют.
  Поля `quality` сохраняются; для городов и деталей пороги ≥300 слов и ≥30%
  собственной лексики остаются обязательными. Новый builder публикуется после
  backend, принимающего этот контракт; готовность production проверяется отдельно.
  Контроль — `__tests__/utils/questCountryLanding.test.ts` (причины вердикта) и
  `__tests__/scripts/questWebProjection.test.ts` (в странице страны все города,
  квесты и статьи страны, секции ≤ 256 пунктов).
- Приёмка #3444 (16.11.2026, published app `4c1de3a60`): Norway и Spain
  в raw HTML и после8s hydration содержат ровно один robots, соответственно
  `noindex, follow` и `index, follow`; ошибок страницы и записей API нет.
  Передача build-owned noindex городов/деталей покрыта настоящим Helmet
  regression control38/38PASS: live fixture для этого условного сценария
  не заявляется проверенной (Subotica индексируется, деталь217/subotica404;
  неверное noindex-ожидание optional Oslo сохранено отдельно).
- Внутренняя навигация на страну от индексируемости НЕ зависит:
  `questCountryLandingIsLinkable` (городов ≥ 2, #1762) по-прежнему решает, попадёт
  ли страна в блок «Квесты по странам» на `/quests` и в ссылку вверх с посадочной
  города — 18 стран из 34. Страница под `noindex` остаётся узлом графа, иначе
  «снять с претензии на поиск» превратилось бы в «выкинуть из сайта».
- `sitemap.xml` фронт не генерирует: Django включает страновые адреса по
  выбранной публичной проекции и её `quality.indexable` (#3377). Хабы ниже
  порога наполнения сохраняют `noindex, follow` и не входят в карту сайта.
- Пороги публичной статистики (#2906) — `utils/questPublicStatsPolicy.ts`, одно
  место. Шапка каталога показывает прохождения и игроков (`GET /api/quests/stats/`,
  #2761) с первого прохождения и первого игрока, каждое число по своему флагу:
  без числа игроков прохождения всё равно видны. Пороги 100/50 из #2914 сняты —
  они прятали счётчик на проде. Пока прохождений нет, полный каталог показывает
  масштаб «N квестов · M городов · K стран» (`countQuestCatalogScale`; города
  считаются группами лендингов `buildQuestCityLandingGroups`, город с двумя
  `city_id` — один). На карточке «Пройдено N раз» и «Первым прошёл …» — с первого
  прохождения, а «Будьте первым» — только при нуле прохождений (desktop-оверлей);
  лист (i) детали показывает строку прохождений по тому же правилу.

- Правило отбора популярных — `utils/questPopularity.js` (CommonJS, общий для
  приложения и SSR-проекции) и оно обязано совпадать с серверным `?sort=popular`
  (`-completions_count`, `-views_count`, `id`): приложение берёт порядок у
  бэкенда одним запросом, SSR-проекция (`discovery.preview`) сортирует уже
  выкачанный каталог локально, иначе краулер и человек видят на главной разные подборки
  (#1798).
- Гейт выката: `scripts/verify-live-quest-ssr.js` из `build-prod.sh`
  (`deploy_prod`) проверяет живой серверный HTML квеста до `finalize-code`;
  провал — `rollback-code` к предыдущей SSR-паре. Статическая проверка `dist`
  снята в #2766; sitemap (в том числе country, backend-задача `#1606`) —
  backend-owned, HTTP 200 и отсутствие 3xx проверяет post-deploy.
- Сверка `trip_facts` API с узлом TouristTrip в HTML (`timeRequired`,
  `potentialAction.distance`, `tripOrigin`, `isAccessibleForFree`) — проба в
  `npm run test:seo:prod` (`evaluateTripFacts`), а не в шлюзе выката: расхождение
  фактов не делает выкат негодным, а новая причина автоотката дороже суток до
  сигнала (#3356, пункт «а»). Там же hreflang страницы квеста: набор адресов
  совпадает с альтернативами sitemap, каждый отвечает 200 (#3329).

## Внешние зависимости

- API: `/api/quests/` (пагинация; каталог — `compact=1&page_size=1000` одним ответом, прочие списки — `page_size=100`; дочитывание до 20 страниц),
  `/api/quests/by-quest-id/{quest_id}/` (`LONG_TIMEOUT`, retry на 0/502/503/504),
  `/api/quests/by-city/{cityId}/`, `/api/quests/{id}/`,
  `/api/quests/near-location/`, `/api/quest-progress/` (+ `/quest/{questId}/`,
  `PATCH /{id}/`, `DELETE /{id}/`), `/api/quest-answer-attempts/bulk/`,
  `/api/quest-reviews/`,
  `/api/quests/quest{questId}/review/users/{userId}/`,
  `/api/quests/quest{questId}/reviews/`, `/api/quests/{id}/answer-stats/`
  (staff, только скрипт инсайтов).
- Роутинг маршрута квеста: `api/external/serverRouting.ts` → Valhalla-фолбэк
  (`questRouteGeometry.ts`), режимы `foot`/`bike`.
- Тайлы/атрибуция карты — общий контракт `config/mapWebTileContract.ts`.
- Контент квестов: `scripts/<city>-quest-data.js` + универсальная идемпотентная
  миграция `node scripts/migrate-quest-from-file.js --source-file=… --dry-run|--apply`
  (отдельный `migrate-<city>-quest.js` — только для нестандартной логики; такие
  разовые скрипты и `reorder-quest-steps-prod.js` без флага режима делают
  пробный прогон, пишут на прод только с `--apply`, а неизвестный флаг — отказ:
  `scripts/lib/one-off-write-mode.js`, #3211; с #3304 то же правило у
  `update-quest-content.js`, `upload-quest-*.js`, `add-quest-*.js`,
  `fix-quest-*.js` и остальных разовых скриптов, а `npm run guard:prod-write-mode`
  в `check:fast` перечисляет пишущие скрипты и краснеет на новом без `--apply`),
  гейт data-файла `npm run quest:gates -- --source=…`, итоговая оценка
  независимого ревью ≥8/10 перед заливкой (скилл `metravel-quest` →
  `references/quality-score.md`, правило владельца 09.11.2026),
  `apply-quest-patches.js` (патчи в `.codex-temp/quest-audit/`), `sync-quest-to-prod.js`,
  `upload-quest-media*.js`, `generate-quest-finale-videos.js`,
  `audit-quest-coordinates.js`, `quest-geocheck.js`, `quest-poi-suggest.js`.

## Тесты

Покрыто (Jest):

- адаптеры и правила — `__tests__/utils/questAdapters*.test.ts`,
  `questAnswerEvaluation`, `questCompletionPolicy`, `questProgressMerge`,
  `questAudience`, `questForLocation(+Coverage)`,
  `questSeo(.node)`, `questAnswerTelemetry`, `questPopularity` (правило
  популярности + паритет промо-блока и его SSG-двойника);
- API — `__tests__/api/quests.test.ts`, `questBundleCache`, `questRating`,
  `questReview`;
- хуки — `useQuestsApi`, `useQuestWizardProgress`, `useQuestProgressSync.offline`,
  `useQuestProgressSync.questSwitch` (смена квеста не уносит очередь и «Пройден»
  предыдущего, #1906), `useQuestForLocation`;
- визард — `questStepCardAttemptGuards`, `questStepCardFarSkip`,
  `questFinalePartialCompletion`, `QuestWizard.guestGate`,
  `QuestWizard.offline`, `questWizardHelpers`, `questWizardTouchTargets`,
  `questWizardSections.belkraj`;
- карта/экспорт — `questMapBridge`, `questMapPoints`, `questRouteGeometry`,
  `questStepDistance`, `questNativeMapPng`, `questOfflineMapExport`,
  `QuestFullMap.native`, `QuestFullMapLazy`;
- каталог/карточки — `QuestCard`, `QuestsContentPanel`,
  `QuestsScreen.helpers`, `QuestForCityCard(.native-viewport)`,
  `QuestCompletionBadge`, `QuestGuestGate`, `QuestReviewSection`,
  `TravelsForQuestSection`, `guestQuestFlow`,
  `routes/quest-screen-title`;
- скрипты/гейты — `verify-live-quest-ssr`, `scanQuestHintLeak`,
  `questAnswerInsights`, `questBundles`, `quest-finale-video-profile`,
  `helCityQuestAnswers`, `helJurataQuestAnswers`;
- store — `questFontScaleStore`; печать — `QuestPrintable`.

E2E (Playwright): `e2e/quests-list-detail.spec.ts` (каталог → деталь, далёкая
точка), `e2e/quest-video.spec.ts` (видео финала), `e2e/quest-reviews-reader.spec.ts`
(чип и читалка отзывов).

Не покрыто:

- web-`QuestFullMap.tsx` (native-аналог покрыт, web — нет);
- `screens/tabs/QuestsScreen.tsx` целиком (покрыты только helpers), `QuestsSidebar`,
  `QuestScenarioScreen`, `app/(tabs)/quests/map.tsx`, `app/(tabs)/quests/[city]/index.tsx`
  (alias-резолв покрыт только на уровне SSG-гейта);
- `QuestConsentGate`, `QuestReviewsModal`, `QuestPioneerBlock`,
  `useQuestReminder.native`, `QuestPointNavigator.native`;
- `useQuestBundle` (обогащение тегами и адресный фолбэк обложки) покрыт
  `__tests__/hooks/questDetailMetadata.test.tsx` — вместе с офлайн-веткой и
  отсутствием полного каталога на холодной детали (#1992).

## Известные ловушки (механизм, а не симптом)

- **Alias лендинга адресует город, а не `city_id`** (`QUEST-ALIAS-001`). В
  каталоге один город может иметь несколько `city_id` (Гомель 19/92, Гродно
  11/91, Могилёв 14/93). Оба получают один alias, и генерация лендингов в цикле
  по городам молча затирала предыдущую запись. Контроль —
  `buildQuestCityLandingGroups()` + отказ SSR-проекции на дубле identity; дубли
  городов в справочнике остаются задачей бэкенда.
- **Подсказка выдаёт ответ** (`QUEST-HINT-LEAK-001`). Буквальный класс ловится
  `npm run quest:scan-hint-leak` (порог совпадения 3 символа, exit 1 при
  находке, умеет работать по локальному data-файлу до заливки). По умолчанию
  сканируются два поля ШАГА — `hint` и `location` (#1467, оба вычищены до нуля)
  — и текст ИНТРО квеста против ответов всех его шагов (#1488, `--scopes`);
  `--fields=` знает ещё `title`, `story` и `task` шага, у них есть известные
  находки на проде, поэтому в умолчание они не входят. Разобранный остаток по
  интро держит `--baseline=scripts/quest-hint-leak-baseline.json`; поля шага в
  baseline не попадают никогда. Текст финала — отдельная поверхность
  (`--scopes=finale`), в умолчание не входит: его читают после последнего шага. Семантический класс (подсказка-определение) не
  ловится ничем, кроме вычитки. Кросс-шаговый класс (ответ шага N стоит в
  тексте шага M, а печать и офлайн-экспорт показывают весь квест сразу) —
  признанное ограничение формата: печатная версия по замыслу несёт отдельную
  страницу ведущего с ключом ответов.
- **Словарь не принимает написание, которое игрок читает** (`QUEST-DICT-SPELLING-GAP-001`).
  Ловит `npm run quest:scan-compound-spelling-gap` (exit 1 на находке вне
  `scripts/quest-compound-spelling-gap-baseline.json`, умеет `--quest-id`,
  `--source=<data-файл>`, `--json`) двумя механическими классами по словарю
  `exact_any`: `compound_spelling_gap` (#1536) — фраза собрана только вокруг
  одного из двух написаний, которые словарь принимает по отдельности
  («городской сад» без «городской садъ»); `split_spelling_gap` (#1907) —
  собственный `task`/`hint`/`story` шага печатает односложную форму словаря
  (длиной ≥ 6) раздельно, а словарь знает её только слитно («от bel vedere» в
  подсказке при словаре из одного «belvedere»). Нормализация общая с рантаймом
  (`scripts/lib/questAnswerNormalize`); перевод фразы, падежи и синонимы —
  соседние классы без механического признака, скан их не ловит. Граница с
  правилом 4a: дословную строку подсказки словарь принимать не может (гейт
  утечки упадёт), такой случай записывается в baseline как осознанное
  исключение, а приём остаётся у транслитераций, которые игрок набирает сам
  («бел ведере»); на прод-прогоне baseline учитывает ключи всех файлов разом.
- **Эталон ответа устаревает вместе с объектом** (`QUEST-CONTENT-ROT-001`).
  Механика сверки исправна, устаревает контент: закрытый словарь на изменяемом
  признаке (цвет, вывеска) перестаёт совпадать с реальностью. 58 шагов базы
  построены на цвете, контура проверки не существует.
- **Снимок живого контента в репозитории откатывает прод**
  (`QUEST-CONTENT-SOURCE-DRIFT-001`, #1448). Источник правды по опубликованному
  контенту — прод; файл в репозитории, повторяющий его, протухает при следующей
  правке. Замер 08.2026: из 33 снимков `scripts/review/*.json` 30 разошлись с
  продом на 436 полей, включая подсказки, которые #1445/#1447 уже убрали как
  утечку ответа. Контроль — жизненный цикл, а не сверка: снимки живут в
  gitignored `scripts/.quest-review/`, `scripts/update-quest-content.js`
  отказывается применять git-tracked data-файл и архивирует применённый снимок в
  `scripts/.quest-review/applied/`, а `npm run guard:quest-review-snapshots`
  (входит в `check:fast`) падает, если снимок снова окажется под git. Источники
  создания новых квестов `scripts/*-quest-data.js` под это правило не попадают —
  они не снимки применённых правок.
- **pk финала резолвится по неуникальному тексту** (#1458). FK `quest -> finale`
  API не отдаёт. `scripts/update-quest-content.js` берёт pk из точного маппинга
  `questId -> finaleId` в `scripts/generate-quest-finale-videos.js` — того же,
  по которому заливаются финальные видео, — и сверяет текст записи с текущим
  финалом квеста: расхождение означает протухший маппинг и валит запуск, а не
  правит наугад. Перебор по тексту остался фолбэком для квестов вне маппинга;
  текст не ключ, поэтому диапазон сканируется целиком (граница считается от
  максимума маппинга, а не фиксированные 60 — за ними лежат 78 из 131
  известного финала), при двух и более совпадениях запуск падает, а не выбирает
  первое. Применённым финал считается только после совпавшего verify, а не по
  факту отправленного PATCH: раньше счётчик применённых рос до проверки, промах
  мимо квеста печатался в консоль при коде возврата 0 и снимок уезжал в архив.
  Ненайденная запись, оборванный не-404 ошибкой перебор и пустой текущий финал
  у квеста — тоже провал, а не пропуск: скрипт только обновляет существующие
  записи (сам финал создаётся вместе с квестом в `migrate-*`), поэтому писать
  правку некуда, и молчаливый пропуск терял бы её. Регрессия закрыта
  `__tests__/scripts/update-quest-content-finale.test.ts` — прогон настоящего
  CLI по локальному HTTP-стабу, без обращения к проду.
- **`tags` нет в детальном API.** `routeMode` до их прихода равен `undefined`, и
  это НЕ ошибка, а гейт: карта и экспорты паузятся, чтобы велоквест не построил
  пеший маршрут. Пустой набор тегов (`[]`) — тоже завершённая классификация;
  отбрасывание `[]` оставляло обычные квесты в вечном скелете карты.
- **Эхо собственного сейва.** `initialProgress` пересоздаётся в роуте на каждый
  `setProgress`, поэтому load-эффект визарда защищён `backendSeededKey` +
  отпечатком `stateFingerprint`; без них курсор и ответы откатывались к
  серверным значениям («тап по ответу иногда игнорируется»).
- **Строку прогресса создаёт первое действие, а не открытие экрана (#1803).**
  При маунте экран читает прогресс `fetchQuestProgress` (GET, `null` на 404) и
  строку не создаёт; создание живёт в очереди писателей `withQuestProgress` и
  случается только на пути отправки снапшота и на миграции гостевого прогресса
  (#1905: чтение, слияние и PATCH идут по одному писателю на квест, иначе два
  потока после логина затирают ответы друг друга полным словарём `answers`). Гейт отправки — предикат
  `hasQuestProgressStarted` (`utils/questProgressMerge.ts`): ответ (включая
  `intro` от «Начать квест»), попытка, открытая подсказка, пропуск, досрочный
  финиш, зачёт или уход с нулевого шага. `showMap` в признак НЕ входит — карта
  включена по умолчанию. До правки каждый просмотр оставлял пустую запись: 8 из
  48 строк прода были просмотрами, и воронка стартов завышалась на 17 %.
- **«Чтение идёт» и «записи нет» — РАЗНЫЕ состояния (#1803).** Роут отдаёт
  визарду `initialProgress = undefined` только пока чтение в полёте; когда оно
  закончилось без записи, он обязан отдать ПУСТОЙ снапшот
  (`normalizeQuestProgressSnapshot(null)`). На `undefined` визард засевает
  локальную копию как уже согласованную с сервером (`markSeeded=true`) и глушит
  save-эффект: квест, пройденный без сети, после этого не долился бы на сервер
  никогда — прохождение осталось бы на устройстве без «Пройден», без зачёта в
  счётчике и без первопроходца. С пустым снапшотом слияние честно поднимает
  `serverNeedsPush`, а нетронутый экран даёт `serverNeedsPush = false` и строку
  по-прежнему не создаёт. Обе половины закреплены в
  `__tests__/hooks/useQuestWizardProgress.test.tsx`.
- **Отложенный прогресс не выбрасывается до успешного ответа.** Раньше
  `pendingDataRef` обнулялся до запроса, и при офлайне на сервере оставался
  только intro. Теперь неуспех оставляет данные в очереди с бэкоффом
  2 с → 60 с, плюс флаш на возврате сети/приложения и на размонтировании.
- **Слияние вместо победителя.** `mergeQuestProgress` монотонен: `answers` —
  объединение (коллизия одного шага решается `answeredAt`), `attempts` — max,
  `hints` — ИЛИ, `unlockedIndex` — max, `currentIndex`/`showMap` —
  last-writer-wins. Единственная немонотонная операция — сброс, он чистит и
  локальные времена, иначе старые ответы «воскресали» бы.
- **Позиция возврата (#5329).** Просмотр уже отвеченной или официально
  пропущенной точки в открытом визарде сохраняет свободу навигации; при
  повторном открытии такой курсор заменяется первой доступной нерешённой
  точкой. Заблокированные точки не открываются, завершённое прохождение (включая
  финиш на месте) сохраняет позицию, серверное эхо во время просмотра не двигает курсор.
  На финале первые 10 с ожидания подтверждения показывается сохранение,
  после таймаута — предложение проверить сеть и повторить; отказ сервера
  показывает ошибку сразу.
- **`completed` наружу монотонен (#1451).** `skipped`/`earlyFinish` с #1632
  синхронизируются через серверные поля #1454, но легаси-запись или старый клиент
  всё ещё могут их не содержать. Визард помнит уже подтверждённое прохождение
  (сервер или прежняя сессия устройства) и никогда не отдаёт наружу
  `completed: false` поверх него — иначе игрок молча терял бы «Пройден» и
  единицу `completions_count`. Показ финала это НЕ включает: форсить прежнего
  финишера в финальный экран нельзя (#1431).
- **Гостевой гейт мягкий и повторяемый.** Одноразовый флаг снятия гейта давал
  гостю пройти весь квест без регистрации (завершения в аналитике без
  пользователя). Сейчас гейт всплывает на каждой неотвеченной точке сверх
  лимита, а «вернуться к пройденному» ведёт к `lastAnsweredIndex`, а не к
  `unlockedIndex` (последний указывает на следующую, ещё не отвеченную точку).
- **Битый сегмент маршрута.** `/quests/undefined/undefined` давал реальные 404 в
  проде: строка `"undefined"` — валидный с виду сегмент. `isUsableRouteSegment`
  отбивает такой id до сети (`assertUsableQuestId`), а `buildQuestPath`
  возвращает `null` и запрещает рисовать ссылку (#1185).
- **QA-прохождение и отметка первопроходца.** Сброс прогресса
  (`DELETE /api/quest-progress/<id>/`) отметку «первым прошёл» снимает или
  передаёт (#1434, бэкенд `quests/views.py` → `perform_destroy` прогресса,
  тесты `tests/quests/test_first_completer.py`). Если удалена именно та запись,
  что дала отметку, первопроходцем становится самое раннее из оставшихся
  завершений (и получает значок первопроходца), а без других завершений
  `first_completer` очищается; удаление чужого или незавершённого прогресса
  отметку не трогает. Проверено на проде 22.12.2026: квест 104 после
  «Сбросить прогресс» — `first_completer: null`, `completions_count: 0`.
  Что сброс НЕ отменяет: значки, выданные за прохождение, остаются у аккаунта
  (после приёмки #3934 у e2e-аккаунта 104 остался `quest-two-regions`), и в
  сутки после выдачи они числятся в `recently_earned`. Тестовое прохождение на
  проде планируется с этим: на квесте без завершений первопроходцем до сброса
  виден тестовый аккаунт, и игрок, прошедший квест в это окно, отметку и значок
  получит только после сброса (она перейдёт к нему как к самому раннему из
  оставшихся); на квесте, где первопроходец уже есть, тестовое прохождение и
  его сброс отметку не меняют. Сброс делать сразу после проверки.
- **Слой данных квестов в стартовом графе.** `hooks/questsListCachePolicy.ts` и
  `hooks/questsListQuery.ts` намеренно листовые: импорт констант из
  `useQuestsApi` тянул `questAdapters` → таблицу контуров стран (#1393), и она
  ехала тегом `<script>` почти на всех маршрутах.

## Открытые вопросы и долги

- `components/quests/QuestWizard.tsx` (813), `printable/styles.ts` (886) и
  `QuestsScreen.styles.ts` (1287) выше порога guard-скрипта — план распила не
  зафиксирован.
- Backend принимает `POST /api/quest-reviews/` от любого авторизованного
  пользователя и пока не проверяет `QuestProgress.completed=True`. Frontend
  показывает форму только при засчитанном прохождении (#1578), но серверный
  eligibility-gate остаётся backend-долгом и нужен до использования рейтинга
  как доверенного сигнала сортировки.
- `completions_count` считает текущие строки `QuestProgress(completed=True)`, а
  сброс прогресса удаляет строку. Это не lifetime-число прохождений: для
  сортировки «чаще проходят» нужен неизменяемый серверный факт первого
  завершения пользователя.
- UGC после финиша закрыт частично (#1486): фото игрока (до 3), модерация
  отзывов и структурная отметка «точка требует проверки» с порогом ≥2 требуют
  backend-полей и вынесены в `area=back`; контракт — в
  `openspec/changes/extend-quest-review-ugc/design.md` §5.
- `geo_verify` приходит в API и не используется фронтендом: задумывалась ли
  клиентская проверка присутствия на точке — не установлено.
- `scripts/quest-answer-insights.js` не фильтрует тестовые/QA-прохождения:
  влияние собственных прогонов на метрику трения не измерено.
- Семантические утечки подсказок и цветовые эталоны (`QUEST-CONTENT-ROT-001`)
  не имеют автоматического контроля; сплошная сверка 58 цветовых шагов не
  проводилась.
- Карта квеста дублирует с основной `/map` часть логики маркеров, resize и
  экранирования HTML (см. «Технический долг» в `docs/features/map.md`).
- Точное число опубликованных квестов в документе не фиксируется: последний
  замер в коде — 139 квестов / 1160 шагов (комментарии `api/quests.ts`,
  `questAdapters.ts`, `docs/PROBLEM_MEMORY.md`, август 2026).

## Связанные документы

- [`docs/PROBLEM_MEMORY.md`](../PROBLEM_MEMORY.md) — `QUEST-ALIAS-001`,
  `QUEST-HINT-LEAK-001`, `QUEST-CONTENT-ROT-001`,
  `QUEST-CONTENT-SOURCE-DRIFT-001`, `BUILD-CATALOG-001`, `ROUTE-BUNDLE-001`
- [`docs/QUEST_ANSWER_INSIGHTS.md`](../QUEST_ANSWER_INSIGHTS.md) — цикл
  «телеметрия → правка контента»
- [`docs/QUEST_CONTENT_PLAN.md`](../QUEST_CONTENT_PLAN.md),
  [`docs/QUEST_DEMAND_LOG.md`](../QUEST_DEMAND_LOG.md) — контентный план и спрос
- [`docs/features/map.md`](./map.md), [`docs/features/offline.md`](./offline.md),
  [`docs/features/travel.md`](./travel.md)
- [`docs/RULES.md`](../RULES.md), [`docs/TESTING.md`](../TESTING.md)
