# Фича: offline-first access

**Последняя актуализация:** 2026-09-25  
**Ответственный:** frontend/app

## TL;DR

Android-приложение сохраняет выбранные пользователем маршруты, статьи, квесты и
области карты как управляемые offline-пакеты, а общий app shell и вкладки остаются
доступными без сети. Последние открытые публичные материалы служат ограниченным
автоматическим fallback, но не подменяют явное действие «Сохранить офлайн».

**Статус:** MVP реализован локально 2026-07-28; задачи спринта переданы в
`review/testing` до независимой приёмки и релиза.

## Проблема и продуктовый контракт

Исходный baseline, который устраняет эта реализация:

- `utils/queryPersist.ts` сохраняет только favorites, recommendations,
  view-history и travel-status, причём restore стартует из `useEffect` и не
  блокирует первый запрос экрана;
- `utils/publicStaleCache.ts` восстанавливает public travel list/detail только
  для unauthenticated public GET; авторизованный пользователь может получить
  hard error на тех же публичных экранах;
- `hooks/useOfflineTravelCache.ts` записывает до 20 просмотренных travel, но
  production-код не читает этот кэш при открытии detail;
- quest bundle/list уже имеют AsyncStorage fallback, а кнопка квеста прогревает
  изображения;
- Android-карта сохраняет тайлы в `documentDirectory` и умеет управлять
  регионами, но `GET /api/map/points_bulk/` ещё не подключён к локальным
  маркерам и поиску;
- article detail не имеет offline snapshot.

Из-за этого наличие кэша не означает доступность приложения: cold start или
переход на новый экран всё равно может закончиться полноэкранной ошибкой сети.

## Web: ложный `navigator.onLine` (#2111)

На сайте отрицательный `navigator.onLine` — только предварительный сигнал.
`utils/webNetworkStatus.ts` в этом случае один раз проверяет same-origin
`HEAD /favicon.ico` (без тела, `cache: 'no-store'`, предел 5 секунд) и отдаёт
один результат и React Query, и `hooks/useNetworkStatus.ts`. Пока проверка не
подтвердила сеть, запросы не стартуют. Настоящая сетевая ошибка оставляет
offline. Повторы идут при `online` / фокусе / видимости вкладки и с паузой
2→60 секунд, не больше 10 раз за эпизод. Native NetInfo этот модуль не заменяет.

Целевой инвариант:

1. Отсутствие сети не блокирует навигационный shell, вкладки и Back.
2. Сохранённый offline-пакет открывается после Android force-stop/cold start без
   API-запроса и без бесконечного skeleton.
3. Несохранённый экран показывает локальный empty/offline state и путь к
   сохранённым материалам, а не блокирует всё приложение.
4. Пользователь видит, что сохранено, сколько места занято, когда данные
   обновлялись, и может удалить пакет.
5. Возврат сети обновляет активный экран в фоне, не выбрасывая уже показанный
   локальный контент.
6. Живой Android-процесс, которому система на время закрыла фоновую сеть по uid
   (netpolicy), после снятия блокировки сам выходит из «Нет сети» без
   перезапуска. Это не cold start: сценарий и ожидаемый лог `NET-DIAG` —
   `docs/MANUAL_TEST_CASES.md`, кейс AND-USB-16b. Проверка делается на сборке с
   `EXPO_PUBLIC_NETWORK_DIAGNOSTICS=1`, когда устройство свободно.

## Scope MVP

Входит:

- Android cold start и навигация без сети;
- одинаковый mobile UX для Android и mobile web: offline banner, библиотека,
  save/remove actions и состояния карточек;
- явное сохранение маршрута/статьи/квеста/области карты;
- два варианта content package: «текст и маршрут» и «с фото»;
- автоматический recent fallback для последних 20 публичных материалов;
- локальные маркеры и поиск по сохранённой области карты;
- storage usage, update, cancel, retry и delete;
- RU/BE/UK/PL/EN через отдельный namespace `offline`.

Не входит в MVP:

- offline login, profile refresh, messages, weather, recommendations или другой
  private server state;
- универсальная очередь comments/ratings/uploads/publish mutations;
- сохранение полного travel gallery/video в первом релизе: режим «с фото» берёт
  cover и thumbnails, нужные для steps/route points;
- автоматическая загрузка «всего сайта»;
- Service Worker или runtime/static web caching. Это запрещено web cache policy.

Mobile web сохраняет тот же control/state contract и умеет читать выбранные
данные из IndexedDB, пока доступен app shell. Гарантия Android cold start не
переносится на web reload без сети: Service Worker не вводится.

## Точки входа

| Путь / действие | Назначение |
|---|---|
| `/offline` | библиотека сохранённых и последних доступных материалов |
| Profile/Settings → «Офлайн» | стабильный вход в библиотеку |
| offline banner → «Открыть сохранённое» | быстрый вход без блокировки текущего экрана |
| travel/article/quest detail → «Сохранить офлайн» | создать или обновить content package |
| map → «Скачать область» | сохранить тайлы и плоский point index региона — только native; на web входа больше нет (см. «Что уже есть») |

Нижний dock не меняет набор вкладок и не отключает переходы при offline.

## UX states и Design evidence

Нормативны порядок блоков, подписи действий, empty/error/progress states,
touch-targets 44/48dp и одинаковая иерархия на mobile web/Android/iPhone. Это
design-инвариант; iPhone runtime evidence появляется только при реализации или
изменении iOS-specific offline adapter/lifecycle.

```text
┌─────────────────────────────────────┐
│ ←  Офлайн                           │
│ 4 объекта · 128 МБ       Управление │
│ [Все] [Маршруты] [Квесты] [Карты]  │
├─────────────────────────────────────┤
│ Сохранено                           │
│ [cover] Название             24 МБ  │
│         Обновлено 27 июля     [⋯]   │
│         Доступно офлайн              │
├─────────────────────────────────────┤
│ Недавно открывали                   │
│ [thumb] Название   временная копия  │
│         [Сохранить офлайн]           │
└─────────────────────────────────────┘
```

Save sheet:

```text
Что сохранить офлайн?
[Текст, точки и маршрут]
[Текст, маршрут и фото]
[Отмена]
```

Обязательные состояния:

- `online + not saved`: действие «Сохранить офлайн»;
- `downloading`: progress `done/total`, cancel, без ложного ready-state;
- `ready`: размер, saved/updated timestamp, update/remove;
- `offline + ready`: локальный контент и мягкая плашка «Офлайн»;
- `offline + recent`: stale/recent marker и действие закрепить после возврата сети;
- `offline + missing`: объяснение «Этот материал не сохранён» + переход в
  `/offline`; навигация остаётся доступной;
- `failed/partial`: retry/remove partial; старый ready package остаётся рабочим;
- `storage full`: сохранённые пользователем пакеты не удаляются автоматически;
  показывается управление хранилищем.

### Сохранённое путешествие в браузере (#3066)

На mobile 390×844 и desktop 1280×800 библиотека готовит модуль travel-маршрута,
офлайн-адаптер и компактный reader до включения «Открыть». Пока модули грузятся,
действие занято; при ошибке доступен «Повторить», статус сохранённого пакета
не меняется. Reader показывает по порядку: статус копии, заголовок, сохранённый
текст, точки в существующем `PointList`. Общие HTML-стили и карточки точек
сохраняются; сетевые квесты, комментарии, погода и карта в reader не входят.
При возврате сети данные обновляются в том же reader без сброса чтения.
Несохранённый материал использует существующее объяснение и вход в библиотеку.
Ошибка JS при явном browser-offline не перезагружает доступный app shell;
онлайн-восстановление устаревшей сборки сохраняет общий одноразовый guard.

### Квест в браузере: предупреждение при сохранении (#3063)

На mobile web (390×844) и desktop web (1280×800) до сохранения открывается
диалог: текст и точки доступны без сети в уже открытой вкладке; после закрытия
или перезагрузки страницы офлайн повторное открытие не гарантируется. Подложка
карты без сети не гарантируется. Действия диалога доступны с клавиатуры и имеют
обычные размеры касания. После успешного сохранения сообщение подтверждает копию,
а под ним остаётся объяснение об открытой вкладке и подложке карты; FAQ повторяет оба ограничения. При
отмене запись не начинается, ошибка остаётся отдельным состоянием. Native
использует прежний сценарий и его гарантии хранения.

## Архитектура

### Слои

```mermaid
flowchart TD
  UI["Screens / Offline Library"] --> Policy["Offline source policy"]
  Policy --> Net["NetInfo → React Query onlineManager"]
  Policy --> Query["Online API / React Query"]
  Policy --> Catalog["OfflineCatalog"]
  Catalog --> Manifest["Versioned manifest"]
  Catalog --> Package["Offline package store"]
  Package --> Native["Android/iOS: documentDirectory"]
  Package --> Web["Web: IndexedDB, no Service Worker"]
  Catalog --> Adapters["travel · game · article · quest · map adapters"]
  Adapters --> Assets["thumbnails / game PDFs and JSON / quest images / map tiles"]
```

`OfflineCatalog` — единственный публичный контракт фичи. Экраны не читают
AsyncStorage/FileSystem напрямую и не знают, где лежит конкретный package.

```ts
type OfflineContentType = 'travel' | 'article' | 'quest' | 'game' | 'map-region'

type OfflinePackageManifest = {
  schemaVersion: 1
  key: string
  type: OfflineContentType
  sourceId: string
  authScope: 'public' | `user:${string}`
  route: string
  title: string
  status: 'downloading' | 'ready' | 'failed'
  pinned: boolean
  includePhotos: boolean
  savedAt: number
  updatedAt: number | null
  lastOpenedAt: number
  etag: string | null
  bytes: number
  assetCount: number
  gameAssetCount?: number
  activityIds?: string[]
}
```

Manifest остаётся маленьким и хранится в AsyncStorage. Android и iOS хранят snapshot
JSON в `documentDirectory/offline-content/v1/<key>.json`, а durable assets — в
`documentDirectory/offline-content/v1/assets/<key>/<version>/`; map tiles
продолжают использовать существующий `map-tiles/`. Web adapter использует
IndexedDB и не кэширует JS/HTML shell.

### Игры в дорогу на Android и iOS (#4290)

При явном сохранении маршрута оба варианта загрузки включают блок «В дорогу».
Адаптер отбирает занятия по тем же правилам языка, места и тихого режима,
что и статья. Просмотр страницы сам по себе игры не загружает. Для старого
пакета без игр нужно обновить копию с подключением к сети.

- В снимке маршрута поле `activities` содержит список `GameActivity`.
  Данные раунда приходят из детали каталога либо из проверенного JSON
  выпуска. Исходный `payloadUrl` остаётся ключом редакции прогресса.
  В игре читается уже сохранённое `payload`. Ссылки на обложки и PDF ведут
  к файлам пакета. Задания раскрываются в статье у сохранённых точек.
- На экране «Игры» можно сохранить викторины и колоды отдельным пакетом
  `game:road`. Он открывается из фильтра «Игры» в библиотеке по пути
  `/games`. Без сети приложение ищет игры по `activityIds` в готовых пакетах.
  Для несохранённого занятия показывается «Нужен интернет».
- Передача в меню «Поделиться» и печать используют локальный PDF.
  После закрытия меню файл остаётся в пакете. Его удаляет библиотека
  вместе с пакетом либо при успешной замене версии.
- `bytes` складывается из размера JSON-снимка и размеров файлов на диске.
  `assetCount` включает все вложения, `gameAssetCount` исключается при
  подсчёте фотографий маршрута. Для закреплённых пакетов действует
  ограничение свободного места на устройстве.

### Транзакция download/update

1. Создать staging entry со статусом `downloading`.
2. Получить typed snapshot через content adapter.
3. Скачать выбранные durable assets; обычного Expo Image disk cache
   недостаточно для обещания пользователю.
4. Проверить schema version, required fields, asset results и фактический размер.
5. Атомарно заменить ready package; при update старый ready package удаляется
   только после успешной фиксации нового.
6. Cancel/error удаляет staging и сохраняет прежнюю готовую версию.

User-pinned packages не удаляются автоматически. Recent fallback ограничен
20 объектами, 30 днями и суммарно 100 МБ; eviction — LRU только для `pinned=false`.
Лимит map tiles остаётся 500 МБ. Ошибка записи/нехватка места ведёт в явный
storage state, а не в silent success.

### Source policy

```text
ready package exists → render local immediately
  └─ online → background version check/update offer
no ready package → hydrated recent/stale cache
  └─ online → fetch and refresh cache
no local data + offline → local missing state, shell remains interactive
```

NetInfo подключается к `@tanstack/react-query` `onlineManager`. Restore
persisted state завершается до первого offline-sensitive query, чтобы cold start
не успевал показать hard error раньше локальных данных. Публичные travel/article/
quest adapters используют public request policy независимо от наличия auth token;
private payload не должен случайно попадать в public package.

Живой native-процесс может пропустить событие возврата сети (Android per-uid
background firewall, #603). Поэтому `utils/nativeQueryOnlineListener.native.ts`
вызывает `NetInfo.refresh()` при каждом переходе `AppState` → `active`, а пока
приложение офлайн и на переднем плане — повторяет его с backoff 2 → 60 с, не
больше 10 раз за эпизод; в background перепроверка останавливается. Онлайн
решает только ответ NetInfo, явный `isConnected=false` оставляет запросы на
паузе. Диагностический trace `[NET-DIAG]` включается только сборочным флагом
`EXPO_PUBLIC_NETWORK_DIAGNOSTICS=1` (release: `logcat` уровня `E`, тег
`ReactNativeJS`); без флага прод-сборка молчит. Web этот слой не грузит.

Приёмка AND-USB-16b (#2110, 08.10.2026) прошла на физическом Pixel 10 Pro,
Android 17, диагностическом APK из `main a72dee47e`, гость, production API.
При metered Wi-Fi и фоновом UID 10746 система показала
`effective=APP_BACKGROUND|METERED_USER_RESTRICTED`, сеть оставалась `VALIDATED`.
После восстановления исходного override и возврата в foreground —
`effective=NONE`, `refresh-result isConnected:true`, каталог с карточками без
баннера; PID 7362 сохранился. `online:true` пришёл ещё в background до снятия
блока (16:16:53.996, время устройства), поэтому этот переход не доказывает
разблокировку; её подтверждают системные readback и foreground refresh
(16:17:00.056). Повторный `online-manager` после refresh не требуется: listener
не логирует одинаковое online-состояние. Исходные сетевые политики восстановлены;
залипание `false` после разблокировки не воспроизвелось. Цикл подтверждает
снятие реального блока и исправный foreground refresh, но не восстановление
из принудительно сохранённого stale-NetInfo `false`. Команды, временные метки
и доказательства — в приёмке карточки #2110.

### Content adapters

| Тип | Snapshot/API | Durable assets | Особенности |
|---|---|---|---|
| Travel | `/travels/{id}/`, `/travels/by-slug/{slug}/` | cover + route-point thumbnails | использовать один canonical id/slug key; читать package в detail hook |
| Article | `/articles/{id|slug}/` | cover + inline thumbnail set MVP | rich text проходит существующий sanitizer pipeline |
| Quest | `/quests/by-quest-id/{questId}/` | cover, step images, finale poster | мигрировать существующий quest bundle cache без потери progress |
| Map region | `/map/points_bulk/?bbox=...` + tile proxy | existing persistent tiles | хранить ETag, point index и локальный title/address search |

## Privacy и account lifecycle

- Public package не содержит token/header и доступен независимо от сессии.
- Auth-only/private response нельзя сохранять как public package.
- User-scoped package получает `authScope=user:<id>` и не показывается другому
  пользователю; logout не обязан удалять его без отдельного подтверждения, но
  скрывает до возврата той же identity.
- Tokens, request headers и raw errors не входят в manifest или snapshots.

## Localization impact

Все app-owned copy, accessibility labels, dates, sizes, pluralization и storage
states покрываются RU/BE/UK/PL/EN. Новый namespace `offline` регистрируется в
`i18n/resources.ts`; форматирование идёт через `i18n/format.ts`. Editorial/API
content не переводится на клиенте.

## Validation contract

Automated:

- manifest migrations, atomic update/cancel/rollback, LRU only for recent;
- identity isolation и запрет private→public persistence;
- persisted restore before offline query, NetInfo reconnect and no hard shell gate;
- adapter round-trip for travel/article/quest/map;
- package size/asset counts are measured, not inferred;
- `npm run test:i18n`, native governance and scope quality gate.

Runtime matrix:

- desktop web regression smoke;
- mobile web: save/list/open/delete, offline transition in loaded app, reconnect;
- Android local USB build (Android cold-start/storage входят в scope этой
  фичи): `AND-USB-04`, `AND-USB-13`, `AND-USB-15`, expanded
  `AND-USB-16`, map `AND-USB-08/27` and quest `AND-USB-11`;
- Android must cover online save → force-stop → network disabled → cold launch →
  tab switching → open every saved type → restore network → refresh;
- evidence records package count, bytes, assets, cache source and recovery time;
  «страница открылась» без этих values не закрывает Done gate.

Evidence 2026-07-28:

- полный Jest: 900 suites / 7 247 tests, затем scoped regression и
  `npm run check:fast` после финальных Android/browser fixes;
- browser: desktop 1280×800 и mobile 390×844, `/offline`, фильтры, локализация,
  без horizontal overflow;
- Pixel 10 Pro USB: `:app:installDebug`, online save travel `91 КБ` → отключение
  сети → force-stop/cold launch → banner/library → local travel → map/quests/
  guest profile → reconnect; runtime/fatal crash отсутствует;
- ожидаемые native network failures пишутся как warning и больше не открывают
  debug LogBox поверх рабочего offline UI.

## Связанные текущие контракты

- active sprint `#23` — `Offline-first MVP — Android & mobile web`,
  2026-07-28 → 2026-08-10;
- epic `#2` — shell, library and content packages;
- board `#1122` — OfflineCatalog/package storage core;
- board `#1123` — `/offline` library and storage-management UI;
- board `#1124` — travel/article packages and recent fallback;
- board `#1125` — quest package migration and durable images;
- board `#1126` — map tiles + points_bulk + local search;
- board `#1121` — final cold-start/reconnect acceptance matrix;
- board `#603` — public last-success cache; recurrence owner для hard offline
  errors;
- board `#1015/#994` — React Query persistence foundation;
- board `#908` — deployed map `points_bulk` + ETag;
- board `#909` — tile proxy rate contract;
- `utils/publicStaleCache.ts`, `utils/queryPersist.ts`;
- `api/questBundleCache.ts`, `hooks/useOfflineTravelCache.ts`;
- web-кнопка «Скачать область» на карте (`MapOfflineDownloadControl.web.tsx`,
  вместе с e2e `offline-loaded-shell.spec.ts`) удалена 2026-08-19: без service
  worker (его целенаправленно снимает `WebServiceWorkerCleanup`) и без тайлов
  (см. пункт ниже) она сохраняла только индекс точек и работала лишь в уже
  загруженной вкладке, то есть обещала офлайн-карту, которой на web нет. Сервисный
  слой (`api/mapOffline.ts`, `services/offline/mapOfflineAdapter.ts`,
  `utils/mapTileCache.ts`) оставлен: подготовка скачивания и удаление региона
  в адаптере отделены от активного чтения индекса (`hooks/map/useOfflineMapIndex.ts`),
  `/offline` по-прежнему управляет
  сохранённым, а native-тайлы кэшируются по мере просмотра;
- bulk/prefetch стандартных тайлов OpenStreetMap удалён 2026-08-13: публичная
  OSM Tile Usage Policy запрещает offline download с `tile.openstreetmap.org`,
  в том числе через caching proxy. Законная замена описана как
  licensed/self-hosted PMTiles в ADR 0004, но #1307/#1315/#1316/#1317 остаются
  `wont_do`: первый релиз не обещает офлайн-подложку, пока владелец отдельно не
  утвердит лицензию и бюджет;
- `docs/NATIVE_COMPAT_RULES.md` and `docs/MANUAL_TEST_CASES.md`.
