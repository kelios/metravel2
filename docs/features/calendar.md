# Travel-status calendar feature map

Актуализировано: 2026-08-01.

`/calendar` объединяет explicit статусы пользователя и его авторские
travels, включая доступные черновики:

- `visited` — «Был»;
- `planned` — «Планирую», с датой;
- `wishlist` — «Хочу».

Authored travel без explicit статуса получает derived-статус по календарной
дате: прошедшая дата — `visited`, текущая/будущая или неопределённая —
`planned`. Explicit status всегда имеет приоритет.

## Ownership

| Слой | Файлы |
| --- | --- |
| Route | `app/(tabs)/calendar.tsx` |
| Calendar UI | `components/calendar/**` |
| Status action | `components/travel/TravelStatusButton.tsx` |
| Client/API merge | `stores/travelStatusStore.ts` |
| API DTO/requests | `api/user.ts` |
| Profile entry | `components/screens/profile/ProfileScreen.tsx` |

`components/layout/AppProvidersDeferredRuntime.tsx` инициирует загрузку status
store в общем runtime.

## Data model

Основная client entry содержит travel id, title/media/URL metadata, status,
optional `plannedDate`/`visitedDate` и `addedAt`.

Store:

- загружает user-scoped local cache;
- получает explicit server statuses;
- получает авторские travels и выводит их derived-статус из даты;
- нормализует id/date/media metadata;
- дедуплицирует travel;
- применяет правило explicit status > authored derived status;
- синхронизирует create/update/delete с API;
- очищает user-scoped state при смене auth identity.

Local storage — cache/recovery layer, не доказательство server success.

## API contract

User status family:

```text
GET    /api/user/{id}/travel-statuses/
POST   /api/user/{id}/travel-statuses/
PATCH  /api/user/{id}/travel-statuses/{travel_id}/
DELETE /api/user/{id}/travel-statuses/{travel_id}/
```

Payload использует `travel_id`, status и optional ISO dates
`planned_date`/`visited_date`. Adapter поддерживает paginated/enveloped
responses и query filters из `UserTravelStatusesQuery`.

Frontend не предполагает bulk-sync или embedded `user_status` в travel detail,
пока такой contract не подтверждён. Если endpoint unavailable, UI показывает
recoverable state; fake-success запрещён.

## Date rules

- `planned` использует explicit `planned_date`.
- `visited` предпочитает explicit `visited_date`.
- Если точной visited date нет, authored travel может получить
  детерминированный fallback из year/month metadata.
- `wishlist` не требует даты.
- Date parsing/formatting идёт через общий locale layer; business logic не
  сравнивает переведённые labels.

## UI contracts

- Три статуса подписаны текстом, а не представлены только иконкой.
- Planned tab связывает month grid и список выбранного дня/месяца.
- Раздел, открытый месяц и выбранный день хранятся в query адреса
  (`/calendar?status=visited&month=2027-01&date=2027-01-15`, #4100): F5,
  «Назад» и ссылка восстанавливают тот же вид. Адрес — единственный источник
  правды: экран пишет его через `router.setParams` (на web — replace записи
  истории). Раздел `planned` по умолчанию в адрес не пишется; смена раздела
  снимает `month` и `date`. Сетка открывается на `month`, иначе на месяце
  `date`, иначе на ближайшей записи раздела (чистый вход). Некорректное
  значение параметра молча игнорируется. На web параметры применяются после
  гидратации. Canonical остаётся `/calendar` без query, маршрут `noindex`, так
  что индексируемых дублей query не создаёт. Парсинг и сборка — в
  `calendarScreen.helpers.ts` (`parseCalendarUrlState`,
  `buildCalendarUrlParams`, `resolveCalendarFocusDate`).
- Empty/loading/error/auth states видимы.
- Personal route имеет `noindex,nofollow`.
- Status action требует auth и не сообщает success до завершения mutation.
- Авторский маршрут остаётся источником календарной записи даже без
  explicit server status. Поэтому «Убрать из планов/Хочу» создаёт explicit
  `visited`, а полное удаление из календаря доступно только для неавторской
  explicit status-записи.
- Mobile web, Android и iPhone сохраняют один UX как design-инвариант; platform
  date input может отличаться технической реализацией. Общий UI принимается в
  desktop/mobile web, а device evidence требуется только для затронутого
  Android/iOS date input, storage или lifecycle behavior.

## Validation

- store/API merge: tests для `travelStatusStore` и `api/user.ts`;
- calendar UI: ближайшие `MiniCalendar`, `CalendarScreen`,
  `TravelStatusButton` tests;
- visible web flow: browser + console/network;
- Android-specific status/date flow: installed Android build и relevant
  `AND-USB-*`; iOS-specific flow — соответствующий iPhone layer;
- finished block: `npm run check:fast`.

Fresh runtime evidence требуется для server synchronization; существующий local
cache или unit test не подтверждает production endpoint.
