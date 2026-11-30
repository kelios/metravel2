# App Store — карточка MeTravel (`by.metravel.app`)

**Статус: опубликовано.** 1.0.5 (14) одобрена App Review 17–19.10.2026 и
выпущена 19.10.2026 вручную («Осуществить релиз») в 175 странах и регионах,
общедоступное распространение; Apple ID приложения `6801264369`, публичная
ссылка `https://apps.apple.com/app/id6801264369` (без кода витрины —
App Store сам откроет страну пользователя). На сайте ссылка живёт только в
`constants/appStore.ts` (#2655). Журнал выпуска — #1940.

**Следующая версия — кандидат 1.0.7 (17)** (#3532). Решение владельца 30.11.2026:
вместо 1.0.6 (17) выпускается 1.0.7 (17) из `main` — образ EAS `xcode-27.2` (#3542,
`e7560cb61`) совпадает с Xcode 27.2 локальных Release-сборок, на которых шёл
предсборочный прогон. Версия 1.0.6 в ASC не отправлялась и переименовывается в 1.0.7;
сборки 15 и 16 (1.0.6) остаются неиспользованными (`expo.version` 1.0.7,
`expo.ios.buildNumber` 17). В 1.0.7 сверх 1.0.6: тост жалобы
на комментарий места поверх листа (#3545), Meta SDK только по нажатию входа через
Facebook (#3543), меню профиля доступно VoiceOver по пунктам, правки фильтров,
квестов и iPad (#3535–#3538, #3540, #3524, #3546).
Сборка 17: source `bd3254327` (origin/main; сайт выкачен на `9146cdbf1`, отличие —
только iOS `CFBundleName` и инструменты выката), EAS `ddcd499c-e695-4343-9fcf-1fabc4454aad`
(образ `macos-tahoe-26.6-xcode-27.2`), `ios:artifact:audit` OK, загружена в Apple
30.11.2026 (submission `ea9d6ec6-c14c-48cd-bfd3-421c0c26f37c`). Перед EAS прошёл
предсборочный прогон локальной Release 1.0.7 (17) на iPhone 13 mini и iPad mini
(iOS/iPadOS 27.2.1): `.codex-temp/app-review-1.0.7-17/prerelease/`. В ASC версия
1.0.6 переименована в 1.0.7, Review Notes обновлены под 1.0.7 (17).

**30.11.2026 ~19:10 CET 1.0.7 (17) отправлена на App Review**, статус ASC «Ожидание
проверки». Выпуск — **автоматически после одобрения, сразу всем** (решение владельца
30.11.2026). Вложение — один ролик `MeTravel-AppReview-1.0.7-17.mp4` (83 с) с пятью
новыми сценами на физических iPhone 13 mini и iPad mini 6 из TestFlight-сборки 17:
окно согласия на телеметрию при первом запуске (русский по продуктовому решению,
английский подстрочник), гостевой «Privacy and data» на iPad, Settings с
«1.0.7 · build 17», жалоба на комментарий места и на план поездки с «Report sent».
Неизменные сцены — видео одобренной 1.0.5 (14); в Notes добавлен п. 7 о видео
(3828/4000). Аттестации по IPA сборки 17 (Sign in with Apple, `NSPrivacyTracking=false`,
без ATT, `FacebookAutoInitEnabled=false`) — `.codex-temp/app-review-1.0.7-17/selective/`.
IPv6: AAAA у metravel.by в 1.1.1.1/8.8.8.8/9.9.9.9, nginx слушает `[::]:443`, API по
IPv6-адресу отдаёт 200, в приложении нет IPv4-литералов; ATS без исключений.

Сборка 16 (1.0.6) загружена, но не отправляется: выборочная запись сцен App Review
нашла, что после жалобы на комментарий места тост «Report sent» скрыт под листом
обсуждения (#3545).

История сборки 16: сборка 15 загружена, но не
отправляется: QA на устройстве нашёл F-01 — гость не попадал в Настройки и не мог
отозвать согласие (#3530); исправление и `expo.ios.buildNumber` 16 — следующий кандидат.
Сборка 16: source `284978f37a06d5f65fe324781604a46e2c7ad074` (origin/main, сайт выкачен
на нём же), EAS `727310e5-9823-4631-b4c0-8dfedc485cea`, `ios:artifact:audit` OK, загружена
в Apple 29.11.2026 (submission `d957cb56-9539-423d-9189-7f1ddcb63cbf`).

История сборки 15: (#3532; `app.json` → `expo.version`
1.0.6, `expo.ios.buildNumber` 15). Source `12d91ead9fb478cb02965574bd06b98ac274930b`
(origin/main, сайт выкачен на этом же sha 29.11.2026). Signed IPA собран в EAS
`d6911ea7-999b-4372-9adb-5aa0c90bd094` (production, SDK 58), прошёл
`ios:artifact:audit` и загружен в Apple 29.11.2026 (submission
`e24e29e2-5031-46e5-b605-67f7bc58aed2`). Дальше — processing, QA точного
TestFlight-билда, сцены App Review нового манифеста, затем submit. До одобрения
Apple в витрине остаётся 1.0.5 (14).

Что нового в 1.0.6 для карточки ASC: согласие на телеметрию при первом запуске
(#3530; до ответа ничего не отправляется), privacy manifest 14 типов (#3529,
в форме App Privacy ASC не хватает только Other Diagnostic Data), обсуждение
мест и жалоба на комментарий, адвент-календарь, квесты по возрасту и длине
маршрута, «Открыть в навигаторе» / GPX. Черновики release notes RU/UK/PL/EN-US —
в разборе `ios-analyst` (`.codex-temp/ios-release-1.0.6/analyst.md`, не в Git);
пункт про переключатель согласия включать — он реализован.

Пакет карточки готовился для [#1424](https://metravel.by/board#task-1424).
Владелец сверяет поля в App Store Connect с этим файлом. Секреты, Team ID,
demo-пароль и UDID сюда не кладутся.

Выпущенный source-кандидат: `app.json` → `expo.version` 1.0.5,
`expo.ios.buildNumber` 14, source `d561a59233a0a30b3bcda5b7a1ce5c9679b3cd59`.
Signed IPA14 прошёл canonical audit и загружен в Apple 15.10.2026,23:26:59UTC
(EAS `518e7243-af3f-4985-ac35-af288d28bdfd`, submission
`6d18333d-4e20-4729-bed9-876e368d88d9` FINISHED), подан на App Review
17.10.2026, одобрен и выпущен 19.10.2026. Исторические записи 13.10.2026
сняты на 1.0.5 (12), source `4b7166e61`. Перед заполнением ASC сверить
фактический processed build и source revision. Build 13 остаётся историческим
артефактом: не отправлять из-за затронутой Hermes memory regression; кандидат 14
использует исправленную SDK 57 / RN 0.86.3 семью.

Лимиты Apple (2026): name 30, subtitle 30, description 4000, keywords 100,
promotional text 170. Основная локаль карточки — RU.

## RU

**Name (≤30):** `MeTravel`

**Subtitle (≤30):** `Маршруты и городские квесты`

**Promotional text (≤170):**

```
Реальные путешествия с картой, фото и городскими квестами. Планируйте поездку, сохраняйте места и гуляйте по городам с заданиями на точках.
```

**Description:**

```
MeTravel — путеводитель по реальным путешествиям. Внутри рассказы о поездках с точками на карте, городские квесты-прогулки и идеи, куда поехать на выходные.

ЧТО ВНУТРИ

• Путешествия с картой. Каждый маршрут — история с фотографиями, координатами и практическими деталями: как добраться, что посмотреть, сколько времени заложить.

• Интерактивная карта. Точки маршрутов на одной карте: стройте свой план и смотрите, что есть рядом.

• Городские квесты. Пешие маршруты-головоломки: на каждой точке — история места и задание, которое выполняют, стоя перед объектом.

• Поиск мест. Достопримечательности и природные локации по названию и на карте.

• Избранное. Сохраняйте маршруты и места, чтобы вернуться к ним перед поездкой.

• Планировщик поездок. Собирайте маршрут, отмечайте ночёвки и снаряжение.

• Вход через Apple или Google. Данные аккаунта можно удалить из настроек приложения.

ДЛЯ КОГО

Для самостоятельной поездки без турагентства: Беларусь, ближнее зарубежье и популярные направления — с практической информацией от путешественников.

Сайт: https://metravel.by
Политика конфиденциальности: https://metravel.by/privacy
Поддержка: https://metravel.by/contact

Приложение бесплатное. Часть ссылок на бронирование отелей и туров — партнёрские. Покупок внутри приложения нет.
```

**Keywords (≤100):** `путешествия,карта,квесты,маршруты,туризм,беларусь,поездки,гид`

## BE — только справка, не локаль App Store Connect

Apple не поддерживает белорусскую локаль карточки App Store. Текст ниже нужен
только как ориентир для локализованного интерфейса приложения; эти поля не
создавать и не вставлять в App Store Connect.

**Name:** `MeTravel`

**Subtitle:** `Маршруты і гарадскія квесты`

**Description:** той жа сэнс, што RU: рэальныя падарожжы з картай, гарадскія квесты, абранае, планавальнік. Сайт metravel.by. Бясплатна, без унутраных пакупак.

**Keywords:** `падарожжы,карта,квесты,маршруты,турызм,беларусь`

## UK

**Name:** `MeTravel`

**Subtitle:** `Маршрути та міські квести`

**Promotional text:**

```
Справжні подорожі з картою, фото та міськими квестами. Плануйте поїздку, зберігайте місця й досліджуйте міста, виконуючи завдання на кожній точці.
```

**Description:**

```
MeTravel — путівник, створений на основі справжніх подорожей. Тут є розповіді про поїздки з точками на карті, міські квести-прогулянки та ідеї, куди поїхати на вихідні.

ЩО Є В ЗАСТОСУНКУ

• Подорожі з картою. Кожен маршрут — це історія з фотографіями, координатами та практичними подробицями: як дістатися, що подивитися й скільки часу запланувати.

• Інтерактивна карта. Точки маршрутів на одній карті: складайте власний план і дивіться, що є поруч.

• Міські квести. Піші маршрути-головоломки: на кожній точці є історія місця та завдання, яке виконують, стоячи перед об’єктом.

• Пошук місць. Пам’ятки та природні локації можна шукати за назвою й на карті.

• Обране. Зберігайте маршрути та місця, щоб повернутися до них перед поїздкою.

• Планувальник подорожей. Складайте маршрут, позначайте ночівлі та спорядження.

• Вхід через Apple або Google. Обліковий запис можна видалити в налаштуваннях застосунку.

ДЛЯ КОГО

Для самостійних подорожей без турагентства: Білорусь, сусідні країни та популярні напрямки — із практичною інформацією від мандрівників.

Сайт: https://metravel.by
Політика конфіденційності: https://metravel.by/privacy
Підтримка: https://metravel.by/contact

Застосунок безкоштовний. Деякі посилання на бронювання готелів і турів є партнерськими. Покупок у застосунку немає.
```

**Keywords:** `подорожі,карта,квести,маршрути,туризм`

## PL

**Name:** `MeTravel: Trasy i Questy`

**Subtitle:** `Trasy i miejskie questy`

**Promotional text:**

```
Prawdziwe podróże z mapami i zdjęciami oraz miejskie questy. Planuj trasę, zapisuj miejsca i odkrywaj miasta, wykonując zadania w kolejnych punktach.
```

**Description:**

```
MeTravel to przewodnik oparty na prawdziwych podróżach. Znajdziesz tu relacje z wypraw z punktami na mapie, miejskie questy spacerowe i pomysły na weekendowy wyjazd.

CO ZNAJDZIESZ W APLIKACJI

• Podróże z mapą. Każda trasa to opowieść ze zdjęciami, współrzędnymi i praktycznymi informacjami: jak dotrzeć na miejsce, co zobaczyć i ile czasu zaplanować.

• Interaktywna mapa. Punkty tras na jednej mapie ułatwiają planowanie i sprawdzanie, co znajduje się w pobliżu.

• Miejskie questy. Piesze trasy z zagadkami: w każdym punkcie czeka historia miejsca i zadanie do wykonania przed danym obiektem.

• Wyszukiwanie miejsc. Atrakcje turystyczne i miejsca na łonie natury można wyszukiwać według nazwy oraz na mapie.

• Ulubione. Zapisuj trasy i miejsca, aby wrócić do nich przed podróżą.

• Planer podróży. Układaj trasę, zaznaczaj noclegi i potrzebny ekwipunek.

• Logowanie przez Apple lub Google. Konto można usunąć w ustawieniach aplikacji.

DLA KOGO

Dla osób, które samodzielnie planują podróże bez biura podróży: Białoruś, pobliskie kraje i popularne kierunki — z praktycznymi informacjami od podróżników.

Strona: https://metravel.by
Polityka prywatności: https://metravel.by/privacy
Pomoc: https://metravel.by/contact

Aplikacja jest bezpłatna. Niektóre linki do rezerwacji hoteli i wycieczek są partnerskie. Aplikacja nie oferuje zakupów w aplikacji.
```

**Keywords:** `podróże,mapa,questy,trasy,turystyka`

## EN

**Name:** `MeTravel: Routes & Quests`

**Subtitle:** `Routes and city quests`

**Promotional text:**

```
Real trips with maps and photos, plus city walking quests. Plan a route, save places, and explore with tasks at each stop.
```

**Description:**

```
MeTravel is a guide to real trips: mapped travel stories, city walking quests, and ideas for a weekend away.

INSIDE THE APP

• Travel stories with maps. Each route has photos, coordinates and practical notes: how to get there, what to see, how long to allow.

• An interactive map of route points so you can plan and see what is nearby.

• City quests. Walking puzzle routes: each stop has a local story and a task you do standing in front of the place.

• Place search by name and on the map.

• Favorites for routes and places.

• A trip planner for the route, overnights and packing.

• Sign in with Apple or Google. You can delete your account from Settings.

WHO IT IS FOR

Independent travellers who plan their own trips. Belarus, nearby countries and popular destinations, with practical notes from people who went.

Website: https://metravel.by
Privacy: https://metravel.by/privacy
Support: https://metravel.by/contact

The app is free. Some hotel and tour links are affiliate. There are no in-app purchases.
```

**Keywords:** `travel,map,quests,routes,tourism,belarus,hiking`

## Категория и служебные поля

- Category: Travel
- Copyright: текущий год, MeTravel
- Support URL: `https://metravel.by/contact`
- Privacy URL: `https://metravel.by/privacy`
- Marketing URL: `https://metravel.by`
- Age rating: сверка с решением #1420 (без шокирующего контента, без UGC-модерации как соцсети)
- Price: Free, нет IAP
- Availability: сверка с #1420. Решение владельца 29.11.2026: континентальный
  Китай снят из доступности (Apple требует для него оценку безопасности и
  декларацию AIGC с 31.01.2027); в ASC после подтверждения — 172 страны и
  региона, Китай в статусе «Обработка до статуса „Недоступно“» (до 24 ч).
- Encryption: `ITSAppUsesNonExemptEncryption: false` в `app.json`

## Скриншоты (owner / device)

Обязательный набор App Store Connect для версии 1:

| Набор | Принимаемые размеры (портрет) | Обязателен |
| --- | --- | --- |
| iPhone 6.9" | 1290×2796, 1320×2868 | да |
| iPhone 6.5" | 1242×2688, 1284×2778 | нет, необязательный слот ASC |
| iPad 13" | 2064×2752, 2048×2732 | да, пока `expo.ios.supportsTablet: true` |

Остальные размеры Apple масштабирует сама, отдельно снимать их не нужно.
Кадр с экрана, размер которого в таблицу не попал (например 1206×2622 у
iPhone 16 Pro или 1179×2556 у iPhone 15), ASC на загрузке отклонит — гуард
называет такой файл до попытки выгрузки. Минимум на обязательный набор —
3 кадра (`MIN_SCREENSHOTS_PER_FAMILY`); кадры 6.5" гуард принимает, но в
обязательный набор не засчитывает.

У отправленного кандидата build 9 compiled `UIDeviceFamily=[1,2]`; исходник
также задаёт `expo.ios.supportsTablet=true`. Это universal-приложение, поэтому
карточка без набора iPad в ASC не заполняется; убрать
iPad из требований можно только отключением `supportsTablet`, а это новая сборка
и новый TestFlight-кандидат, не правка карточки.

Ограничение железа на 2026-09-09: спаренный iPhone 13 mini (1080×2340) и
подключённый iPad mini 6 (`iPad14,1`, 1488×2266) не дают ни одного принимаемого
App Store размера, поэтому снять загружаемые кадры с отправленного кандидата на них
нельзя.

Решение владельца от 2026-09-09: снимать на симуляторах. Набор снят с
Release-сборки iPhone/iPad из того же исходника, что и обработанный TestFlight
build 9 (`8ae84cb56`; `git diff 8ae84cb56 HEAD` по существующим app-каталогам
пуст), с `CFBundleShortVersionString 1.0.5` / `CFBundleVersion 9` и прод-API
`https://metravel.by` — контент в кадрах настоящий:

| Кадр | iPhone 17 Pro Max, 1320×2868 | iPad Pro 13", 2064×2752 |
| --- | --- | --- |
| 1 | главная «Куда поехать» | главная «Куда поехать» |
| 2 | список квестов | список квестов |
| 3 | каталог путешествий | каталог путешествий |
| 4 | статья с фото и картой маршрута | статья с фото и картой маршрута |

Экран карты в набор не вошёл: на симуляторе RN-слой считает себя офлайн и
отдаёт пустые тайлы (`components/MapPage/Map.ios.tsx:463`), маркеры при этом
рисуются, а URL подложки абсолютный и прод-корректный
(`config/mapWebLayers.ts:661`). На устройстве это не проверялось, дефектом
билда не считается. Кадр карты доснимается на живом iPhone.

Апскейл кадров с mini до 1290×2796 запрещён: это подделка материала карточки.

Проверка готового набора (каталог с PNG, в репозиторий не коммитится):

```bash
npm run ios:store:guard -- --screenshots .codex-temp/appstore-shots
```

## Автопроверка карточки

`npm run ios:store:guard` (`scripts/ios-store-listing-guard.js`) проверяет этот
файл: наличие локалей ASC RU/UK/PL/EN, лимиты Apple по name/subtitle/promotional/
description/keywords, формат keywords, служебные поля, отсутствие заглушек и
утечек пароля, совпадение version/buildNumber с `app.json`. С `--screenshots`
добавляется проверка размеров PNG и полноты обязательных наборов.
Регрессия закрыта `__tests__/config/ios-store-listing.test.ts`.

## App Review notes (без секретов)

Черновик для ASC. Демо-логин и пароль вводятся только в защищённые поля
App Review Information, в Git и на борд не попадают.

Проверено по исходнику отправленного кандидата build 9 (`8ae84cb56`; diff с `HEAD` по путям
приложения из раздела «Скриншоты» пуст):

- Что это: путеводитель по путешествиям — статьи с точками на карте
  (`app/(tabs)/article`), общая карта (`app/(tabs)/map.tsx`), городские квесты
  (`app/(tabs)/quests/`), поиск мест, избранное (`app/(tabs)/favorites.tsx`) и
  планировщик поездок с ночёвками и снаряжением
  (`components/trips/planning/RouteOvernightFields.tsx`,
  `components/trips/planning/TripGearChecklist.tsx`).
- Вход: Sign in with Apple (`app.json` → `expo.ios.usesAppleSignIn: true`,
  entitlement `com.apple.developer.applesignin`,
  `components/auth/AppleSignInButton.native.tsx`), Google
  (`components/auth/GoogleSignInButton.native.tsx`) и Facebook
  (`components/auth/LoginForm.tsx:341` → `FacebookAuthFlow.native.tsx` →
  `components/auth/FacebookSignInButton.native.tsx`; одноимённый файл без
  суффикса `.native` — веб-only заглушка, на iOS Metro её не выбирает).
  С #1918 iOS-ветка кнопки работает в режиме Meta Limited Login: ATT не
  запрашивается, сервер получает OIDC-токен и nonce вместо access token.
  На уровне исходника Apple присутствует наравне со сторонними провайдерами;
  это не заменяет проверку доступности входа в точном бинарнике.
  Уточнение по exact IPA от 12.09: compiled Facebook feature flag равен false,
  поэтому Facebook login UI в build 9 скрыт, хотя native SDK включён в бинарник.
  Google config непустая; успешный вход проверяется отдельно. Обещание Facebook
  убрано из локального пакета и сохранено в ASC четырёх локалей 12.09.2026.
  Обновление 24.09.2026: приложение Meta опубликовано 23.09 (#1917), флаг
  `EXPO_PUBLIC_FACEBOOK_LOGIN_ENABLED=true` в EAS production/preview — следующая
  сборка покажет кнопку. В выпущенной 1.0.5 (14) кнопка есть, но вход через
  Facebook на устройстве не проверен (#1940), а описание выпущенной версии в
  ASC не редактируется. Формулировку «Apple, Google или Facebook» (таблица замен
  ниже, обратным направлением) возвращать в метаданных следующей версии после
  проверки входа на устройстве — отдельным операторским шагом.
- Удаление аккаунта (Guideline 5.1.1(v)): вкладка «Настройки» → карточка
  аккаунта → «Удалить аккаунт»; маршрут `app/(tabs)/settings.tsx` →
  `components/screens/settings/SettingsScreen.tsx:34` →
  `components/settings/AccountSection.tsx:51`.
- Разрешения ровно те, что объявлены в `ios/metravel/Info.plist` (пять ключей):
  геолокация When In Use, motion, чтение фотобиблиотеки, камера, Face ID.
  Все запрашиваются по действию пользователя; фоновой геолокации нет —
  `UIBackgroundModes` в Info.plist отсутствует, `app.json` →
  `isIosBackgroundLocationEnabled: false`. Push — стандартный системный запрос
  APNs (`aps-environment: production`, `services/notifications.ts`).
- ATT не показывается: ключа `NSUserTrackingUsageDescription` нет ни в
  `ios/metravel/Info.plist`, ни в `app.json` → `expo.ios.infoPlist`, поэтому
  системный запрос трекинга приложению недоступен.
- Universal links: `applinks:metravel.by`, входная точка — ссылки на статьи и
  квесты с сайта.
- Export compliance: `ITSAppUsesNonExemptEncryption: false` в
  `app.json` → `expo.ios.infoPlist` и в собранном Info.plist — exempt.

## Privacy

Исходниковая сверка с #1416, дополненная проверкой IPA 12.09.2026:

- В compiled Info.plist кандидата для Facebook SDK (`react-native-fbsdk-next`):
  `FacebookAdvertiserIDCollectionEnabled = false`,
  `FacebookAutoLogAppEventsEnabled = false`, `FacebookAutoInitEnabled = true`.
  Эти настройки не доказывают отсутствие всех форм tracking или ненужность ATT.
  Для следующего кандидата (#1918) третий флаг тоже переведён в `false`:
  SDK инициализирует кнопка входа при монтировании, а не запуск приложения.
- Native utility GA4/Яндекс не отправляет web-события; это не проверка собственных
  событий квестов, SDK-аналитики и сторонних страниц внутри WebView.
- Location / Photos / Camera / Account — по фактическому flow бинарника, список
  разрешений выше.
- Первичный manifest **отправленного build 9** объявляет ровно 10 типов данных
  (Coarse/Precise Location, DeviceID, EmailAddress, EmailsOrTextMessages, Name,
  OtherUserContactInfo, OtherUserContent, PhotosOrVideos, UserID),
  `NSPrivacyTracking = false`, `NSPrivacyTrackingDomains` пуст. Это также
  подтверждено для **первичного** манифеста скачанного IPA build 9 от 12.09;
  опубликованные ответы анкеты App Privacy сверяются в ASC отдельно.
- В том же IPA присутствуют 28 встроенных SDK privacy manifests. FBSDKCoreKit,
  LoginKit и ShareKit декларируют `tracking=true` и tracking domain; Google
  Sign-In — 8 типов данных. Есть категории сверх первичных 10. Это декларации
  SDK, не доказательство фактического сбора или нарушения. Нужна сверка с
  реально включёнными режимами SDK и поведением WebView перед итоговым privacy
  verdict. Обезличенная инвентаризация:
  `.codex-temp/app-review-2026-09-12/artifact/identity-config.json`.

Дополнение 12.09.2026: опубликованная форма App Privacy повторно прочитана в live
ASC — те же 10 типов данных, все linked to identity. Это подтверждает состояние
формы; полнота классификации фактической телеметрии и партнёрских WebView
проверяется отдельно в #1890. Из этой сверки не следует отсутствие tracking у
всех внешних поставщиков.

Последующая проверка 12.09 подтвердила сохраняемые iOS-события квестов,
в том числе привязанные к пользователю. Подготовлена source-правка
`ios/metravel/PrivacyInfo.xcprivacy`: Product Interaction (Analytics), Gameplay
Content (App Functionality + Analytics), а также Analytics для существующих
User ID и Device ID. Последний охватывает сохраняемый UUID установки в
`quest_attempts_session_v1`, отправляемый с попытками. Все четыре linked,
без tracking; остальные восемь типов сохранены.
В source теперь 12 типов, **в build 9 и live ASC всё ещё 10**. Основания,
точный delta анкеты и граница новой сборки описаны в
[пакете ответа Apple](IOS_APP_REVIEW_RESPONSE_20260910.md#подтверждённая-корректировка-app-privacy-и-первого-manifest).
Source-правка не изменяет уже подписанный IPA; обновление App Privacy,
новый signed build/upload и повторный submit — отдельные операции.

Кандидат 1.0.6 (15), 29.11.2026: телеметрия приложения (#2840/#2841) идёт
только после «Да» на запрос при первом запуске (`utils/appTelemetry.ts`).
В манифест добавлены Crash Data и Other Diagnostic Data (модель устройства,
версия ОС): linked, без tracking, App Functionality + Analytics. В source
теперь **14 типов**. Форму App Privacy в ASC владелец обновляет до submit
теми же двумя типами (Diagnostics), иначе снова `IOS-PRIVACY-ASC-FORM-DRIFT-001`.

## Что уже в App Store Connect (2026-09-09)

Повторный `eas metadata:pull` после заполнения владельцем:

- Версия `1.0.5`, copyright `2026 MeTravel`, категории Travel + Social Networking,
  релиз ручной (`automaticRelease: false`).
- Локали карточки: RU / UK / PL / EN-US. У всех заполнены name, subtitle,
  description, promotional text, keywords, support/marketing/privacy URL.
- Скриншоты во всех четырёх локалях: 4 кадра `APP_IPHONE_67` (1320×2868) и
  4 кадра `APP_IPAD_PRO_3GEN_129` (2064×2752). Исходники — `.codex-temp/appstore-shots/`.
- App Review contact, demo-аккаунт (`demoAccountRequired: true`) и notes заполнены
  в защищённых полях Connect. Значения в Git и на борд не копируются.
- На момент этого снимка submit не выполнялся; последующая отправка отражена ниже.

## Дополнение после запроса Apple (2026-09-12)

Первый submit выполнен 09.09.2026 в #1426. При повторном чтении ASC 12.09
выбрана версия `1.0.5 (9)`, состояние «Отклонено», одно сообщение Apple от 10.09:
`2.1 Information Needed — New App Submission`. Apple просит физическое видео и
шесть ответов в Reply и Notes; письмо не устанавливает конкретный дефект кода.

Единый рабочий пакет — [ответ Apple от 10.09](IOS_APP_REVIEW_RESPONSE_20260910.md)
(#1890), физическая проверка и видео — #1889. Пакет пока не готов к отправке:
TestFlight-происхождение обоих устройств, reviewer-вход на iPad, основные
сценарии и личный план/календарь подтверждены. Остались отдельные сценарии
регистрации/report/block/delete, итоговая обработка видео и включение
подтверждённой privacy-корректировки в точный release-пакет. Исторические source-заметки выше не являются
новой физической приёмкой build 9. 12.09.2026: Reply с видео отправлен (23:12), Notes
заменены полным текстом ответа и дополнены вложением, build 9 повторно отправлен (23:31) —
статус «Ожидание проверки»; журнал — #1892.

13.09.2026: демо-аккаунт reviewer наполнен (6 избранных статей, приватная поездка
«Weekend at Braslav Lakes» 19–20.09 с ночёвкой и чеклистом, квест «Цмок» с двумя
пройденными шагами); подготовлен англоязычный гид для рецензента —
`docs/IOS_APP_REVIEW_GUIDE.md` (PDF собирается из него, 5 страниц). В статусе
«Ожидание проверки» ASC закрывает и переписку (кнопки «Ответ» нет), и правки App
Review Information (Save молча откатывается), поэтому гид и строка про модерацию
(жалобы разбираются за 24–48 ч, контакт metraveldev@gmail.com) отправляются при
следующем сообщении Apple или включаются в Notes следующей версии.

Фактическая правка описаний карточки **сохранена в ASC 12.09.2026** после команды
владельца продолжить задачи и отправку. До этой правки Description всех четырёх
локалей обещали Facebook. После сохранения все четыре описания перечитаны;
Save disabled. Выполнены следующие замены:

| Локаль ASC | Было | Сохранено |
| --- | --- | --- |
| RU | Вход через Apple, Google или Facebook. | Вход через Apple или Google. |
| UK | Вхід через Apple, Google або Facebook. | Вхід через Apple або Google. |
| PL | Logowanie przez Apple, Google lub Facebook. | Logowanie przez Apple lub Google. |
| EN-US | Sign in with Apple, Google or Facebook. | Sign in with Apple or Google. |

Остальной текст описаний сохранён. Локали интерфейса приложения не меняются;
перед записью в ASC сверить текущую строку каждой локали и применить только эту
замену в рамках разрешённого операторского действия.

### Уточнение языка контента — предложение к пакету 12.09.2026

В exact IPA `1.0.5 (9)` проверены `CFBundleDevelopmentRegion=ru` и директории
локализаций `be/en/pl/ru/uk`. Это языки интерфейса, а не обещание перевода
авторских статей и квестов. Владелец 12.09 уточнила, что контент преимущественно
русскоязычный. Языки карточки магазина и локализации бинарника — разные свойства:
[Apple: Localize app information](https://developer.apple.com/help/app-store-connect/manage-app-information/localize-app-information).

Предлагаемые добавления после первого абзаца Description; в ASC не сохранены,
языки сборки и карточки не удалялись:

| Локаль ASC | Предлагаемое уточнение |
| --- | --- |
| RU | Статьи и квесты преимущественно на русском языке. Язык интерфейса можно изменить; это не переводит авторский контент. |
| UK | Статті та квести переважно російською мовою. Мову інтерфейсу можна змінити; це не перекладає авторський контент. |
| PL | Artykuły i questy są głównie w języku rosyjskim. Można zmienić język interfejsu, ale nie tłumaczy to treści autorów. |
| EN-US | Articles and quests are mainly in Russian. You can change the interface language; this does not translate authors' content. |
