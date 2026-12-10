# Правила active-platform совместимости (web ↔ Android ↔ iPhone/iPad)

Load-bearing правила для текущего Expo SDK 57 / React Native 0.86 приложения.
Общие механические нарушения ловит
`__tests__/config/native-compat-governance.test.ts`. Сгенерированный проект
Android проверяет `__tests__/config/android-native-compat-governance.test.ts`,
а семантическую/device проверку ведут Android и iOS developer/tester skills. Первый App Store release
использует universal iPhone/iPad target; iPadOS проверяется в full-screen,
resizable-window, portrait и landscape режимах.

## 0. ГЛАВНОЕ: web — прод, его не ломаем. Несовместимо → отдельные файлы

- Web — работающий продукт с трафиком; native догоняет. **Запрещено** чинить
  native ценой изменения поведения web.
- Mobile UX parity is mandatory: mobile web, Android, iPhone, and iPad must present the
  same product layout and interaction model for shared flows. Use platform files for technical
  incompatibilities, not for alternate visual hierarchy, action order, or tap
  semantics. Держится это **общими компонентами**, а не совпадением реализаций:
  расхождение лечится общим компонентом/хуком, платформенный файл меняет только
  движок/инсеты/тени. Parity — design-инвариант, а не обязательный all-device
  gate для каждой shared-правки. После code review в `testing` общий UI
  проверяется в браузере на desktop и mobile web; Android USB добавляется при
  Android-specific поведении, iPhone simulator/device — при iOS-specific
  поведении. Implementation/review только готовит exact scenario. Сквозной аудит —
  `$metravel-design-auditor`. Контракт карты/карточки места находится в
  `docs/features/map.md#pointplace-mobile-contract`; владелец домена —
  `$metravel-map-expert`.
- Если платформы несовместимы — **не перекраивать общий компонент условиями**,
  а разводить по файлам: `Component.web.tsx` + `Component.native.tsx`
  (или `.android.tsx`/`.ios.tsx`) — Metro сам выберет нужный. Примеры в репо:
  `Map.web.tsx`/`Map.android.tsx`, `usePushNotifications.web.ts`/`.native.ts`,
  `LazyYouTubeSection.web.tsx`/`.native.tsx`.
- Порог выбора: расходится **одно свойство/строка** → точечный
  `Platform.OS === 'web'`-гейт допустим; расходится **структура, поведение или
  зависимости** → отдельные платформенные файлы, общую логику — в общий хук/утиль.
- Любая правка ОБЩЕГО (не платформенного) файла ради native обязана пройти
  code-level containment до review; production build/browser/console smoke
  выполняется после pass в `testing`, а не внутри review.

## 1. Платформенные трансформы сборки — только под свою платформу

- `babel-plugin-react-native-web` применяется **только при `platform === 'web'`**
  (через `api.caller(c => c?.platform)` в `babel.config.js`). В native-бандле он
  подменяет React Native web-реализацией → `TurboModuleRegistry`/`EventEmitter`
  = undefined → рантайм мёртв.
- Любой новый babel/metro трансформ обязан отвечать на вопрос «а что он сделает
  с чужой платформой?» до включения.

## 2. Нативные модули — только из blessed-списка Expo SDK

- Каждый `expo-*` пакет обязан существовать в `expo/bundledNativeModules.json`
  текущего SDK и стоять ровно blessed-версии. «Зомби» из прошлого SDK
  (пример: `expo-av` после перехода на SDK 56) компилируются, но убивают
  регистрацию модулей при старте (`NoClassDefFoundError`).
- После любого `expo install` / миграции SDK: прогнать зомби-проверку
  (она в governance-тесте).
- Кросс-проверка совместимости анимаций: `react-native-reanimated` ↔ RN ↔
  `react-native-worklets` по `node_modules/react-native-reanimated/compatibility.json`.

## 3. Динамический `import()` — никогда не чейнить напрямую

- Metro pipeline может вернуть для синхронно-доступных модулей «голый» thenable
  (web prod: только `.then`) или сам объект модуля (native prod: вообще не
  thenable). Прямые `import(...).then/.catch/.finally` падают.
- **Правило:** `Promise.resolve(import('...'))` всегда, когда результат
  чейнится, сохраняется в Promise-переменную или возвращается из функции.
  Безопасны без обёртки: `await import(...)`, `React.lazy(() => import(...))`
  без чейнов, элементы `Promise.all([...])`.
- Нужен и синхронно отданный модуль (`_result`, #2465), и чейн — бери
  `startImport(import('...'))` из `utils/syncImport.ts`: он возвращает модуль
  и уже обёрнутое обещание; голый `import()` в переменной не храни.
- Страж — `__tests__/config/native-compat-governance.test.ts`, правило 3: разбирает
  синтаксическое дерево и ловит голый `import()`, который чейнят или сохраняют
  (переменная, присваивание, поле объекта), сквозь скобки, `as` и ветки
  тернарника (#3846).
- Функция-загрузчик, которая возвращает голый `import()` (`const load = () =>
  import('x')`), переносит опасность на свой вызов: `load().then(...)` и
  `const p = load()` — то же нарушение, что `import('x').then(...)`. Вызов
  загрузчика безопасен под `await`, в `Promise.all([...])`, в
  `Promise.resolve(load())`, в `startImport(load())` и в `React.lazy(load)`.
  Чейн нужен — оборачивай вызов (`Promise.resolve(load()).catch(...)`), а не
  сам загрузчик: `React.lazy` должен получать Metro-thenable без лишнего
  микротика. `async`-функция загрузчиком не считается: она сама возвращает
  настоящий Promise.
- Страж прослеживает загрузчики по всему дереву (#3849): функция, возвращающая
  вызов загрузчика, тоже загрузчик, а импорт по имени (`@/…` или относительный
  путь, с платформенными вариантами `.web`/`.native`) связывает вызов в другом
  модуле с объявлением. Вызовы через поле объекта (`mod.load()`) и загрузчики,
  переданные значением, страж не видит: их проверяет ревью.

## 4. Web-роли доступности не существуют на Android

- `role="listitem"` (и другие ARIA-роли без маппинга в RN) на native View →
  `JSApplicationIllegalArgumentException` при создании view → красный экран.
- **Правило:** web-роль передавать только под гейтом:
  `{...(Platform.OS === 'web' ? ({ role: 'listitem' } as any) : {})}`.
  Валидные на native значения — см. `AccessibilityRole` в типах RN.

### 4a. Роли вкладки на iOS: `tab`/`tablist` не дают трейта (#2262)

- RN 0.86 переводит строку роли в `UIAccessibilityTraits` функцией `fromString`
  (`node_modules/react-native/ReactCommon/react/renderer/components/view/accessibilityPropsConversions.h`):
  из «вкладочных» ролей там есть только `tabbar` → `UIAccessibilityTraitTabBar`,
  а `tab` и `tablist` уходят в `None`. VoiceOver на iPhone и iPad не называет
  вкладку вкладкой, не слышит ряд и не объявляет «N из M». Если у View есть и
  `role`, и `accessibilityRole`, трейт берётся из `role`
  (`AccessibilityProps.cpp`) — `role="tab"` даёт тот же `None`.
- Тот же обход стоит в expo-router (`build/react-navigation/bottom-tabs/views/BottomTabItem.js`:
  `role: Platform.select({ ios: 'button', default: 'tab' })`, FIXME
  «role: 'tab' doesn't seem to work as expected on iOS»).
- **Правило:** роль вкладки и ряда ставится только через
  `getTabA11yProps(selected)` / `getTabListA11yProps()` из
  `utils/a11yTabRoles.ts` (реэкспорт — `utils/a11y.ts`). iOS: вкладка `button`
  + `accessibilityState.selected` (`UIAccessibilityTraitButton | Selected`,
  `RCTViewComponentView.mm`), ряд — `tabbar` (UIKit называет элементы такого
  контейнера вкладками и считает «N из M»). Web и Android — прежние
  `tab`/`tablist`; на web помощник добавляет `aria-selected` (RN-web 0.21 не
  переводит `accessibilityState.selected` в DOM, прод-проба #2217), native его
  не получает. Прямую запись роли ловит
  `npm run guard:tab-roles` (цепочка `npm run lint`).
- Выбор сделан по исходникам RN; замер Accessibility Inspector (трейты вкладки
  и ряда, «выбрано», «N из M») — в native-окне поезда 4 (кейс `IOS-19` в
  `docs/MANUAL_TEST_CASES.md`). Если замер покажет иное, меняется только
  `TAB_ROLES_IOS` в `utils/a11yTabRoles.ts`.
- Вкладки без ряда-контейнера (награды, рекомендации, план поездки) на iOS
  дают «кнопка, выбрано» без «N из M»: ряда `tablist` у них нет и на web.

## 5. Постоянные патчи node_modules (postinstall) — главный подозреваемый

- Скрипты вида `fix-react-native-compat.js` переживают миграции SDK и бьют
  только по native (web их не исполняет). История: no-op подмена
  `@react-native/babel-plugin-codegen` валила New Architecture на старте.
- **Правило:** при «web работает, телефон падает» первым делом читать
  `package.json → postinstall` и каждый патч-скрипт: для какой связки версий он
  писался и что делает с native. Патчи обязаны быть минимальными и
  самодокументированными (комментарий: зачем, для какой версии, когда удалять).
- **Патч исходников `react-native` для Android не делаем (#2743).** Он
  применяется только при сборке ReactAndroid и Hermes из исходников
  (`includeBuild('../node_modules/react-native')`), а это десятки минут CPU на
  каждую сборку и ручной перенос на каждом RN-мажоре. Android и Hermes берутся
  prebuilt-артефактами Maven; поведение меняется на уровне приложения
  (config plugin, тема, `MainActivity`). Прежний патч WindowUtil (Android 15+
  без `setStatusBarColor`/`setNavigationBarColor`) снят: на API 35+ эти сеттеры
  — no-op, а их вызовы, которые перечисляет Play, всё равно остаются в androidx,
  material и expo-navigation-bar. `android-native-compat-governance` запрещает
  `patches/react-native+*.patch` и `includeBuild` RN.

## 6. Web-API только под guard (классика)

- `window`, `document`, `localStorage`, `navigator`, observers, DOM-события —
  только в `.web.tsx` или под `Platform.OS === 'web'` **на уровне эффекта или
  функции**. Систематический поиск — `$metravel-android-developer` +
  governance test.
- **`typeof window !== 'undefined'` гардом НЕ является.** RN выполняет
  `global.window = global` (`react-native/Libraries/Core/setUpGlobals.js:17`),
  поэтому проверка истинна и на телефоне. Гардить ею `window.location` — прямой
  путь к `TypeError` на native: `location` RN не полифиллит вовсе. Так были
  сломаны четыре места сразу (03.09.2026, коммит `219d00393`), и правило в этом
  файле их же и разрешало. Работают: `Platform.OS === 'web'`, суффикс `.web.tsx`
  или проверка формы объекта (`utils/hasWebLocation.ts`) там, где тянуть
  `react-native` в модуль нельзя из-за бюджета web-чанка.
- `typeof document === 'undefined'` — рабочий гард: `document` RN не объявляет.

## 7. Отладка и Android release — только локальная сборка

- Android EAS/cloud build и submit отключены проектной политикой. Не запускать
  `eas build --platform android`, `eas submit --platform android` или EAS
  `--platform all`. Production AAB собирается локально, публикация выполняется
  production-only Google Play API скриптом.
- Release automation не меняет `alpha`, `internal`, `beta`, testers, countries
  или текущую closed-testing сборку.
- Для Android-specific задачи в `testing` телефон подключён по USB, `adb devices -l` показывает
  `device`, приложение собрано локально и установлено на телефон:
  `cd android && ./gradlew :app:installDebug` или `:app:assembleDebug` +
  `adb install -r android/app/build/outputs/apk/debug/app-debug.apk`.
- Не заменять Android device verification mobile-web viewport, Expo web export,
  EAS preview/development/production build или dev-client/export flow без
  явного разрешения пользователя.
- Перед сборкой/установкой — operation gate: проверить конкурирующие
  `gradlew`, `adb install`, `eas build`, `expo run:android`, full/preflight/e2e
  процессы и lock-файлы. Для native-рисков прогнать релевантные governance/тесты
  до handoff.
- Снять причину краша: `adb logcat -d | grep -E "FATAL|ReactNativeJS"` — дословный
  стек вместо догадок. Лог EAS-сборки анализируй только когда EAS-сборка была
  явно разрешена.
- **Device-verify обязателен для Android-specific фикса только в `testing`.** Сначала проверь
  `adb devices -l`: при статусе `device` прогони сценарий на локально
  установленной сборке. Если нужен unlock/connect, останови приёмку и запроси
  это действие, затем продолжи; не сдавай отсутствие устройства как финальный
  status. Shared/web-only правка сама по себе этот gate не создаёт.
- После локальной установки делать cold launch/force-stop и убеждаться, что на
  устройстве реально установлен новый билд. Если по явному разрешению используется
  debug/dev-client + Metro, делай явный Reload и записывай этот маршрут как
  исключение, а не дефолтный Android QA.

## 8. Legacy-методы expo-модулей, которые THROW в рантайме (а не deprecation-warn)

- Текущий `expo-file-system` сохраняет legacy-методы вне главного modern entry:
  (`writeAsStringAsync`, `readAsStringAsync`, `cacheDirectory`, `documentDirectory`,
  `makeDirectoryAsync`, `deleteAsync`, `getInfoAsync`…): они помечены
  `@deprecated … will throw in runtime` и в теле делают `throw` — typecheck и web
  проходят, а native падает в `catch` (история: офлайн-точки квеста, KML-экспорт,
  GPX-скачивание маршрута — всё ловилось одним и тем же throw).
- **Правило:** импортировать ТОЛЬКО из `'expo-file-system/legacy'` (тот же API,
  рабочая нативная реализация, 0 throw) — либо перейти на новый `File`/`Paths` API
  (осторожно: его типы в .d.ts неполные, `File` шадоуит DOM `File` на web).
  Bare-импорт `from 'expo-file-system'` запрещён (governance-тест, правило 8).
- Общий принцип: при миграции SDK любой `@deprecated`-метод expo-модуля,
  у которого в теле `throw` — это не «потом починим», а native-краш СЕЙЧАС.

## 9. Web-семантика навигации/URL не работает на native

- `router.push('/x/y#anchor')` — хеш-якорь это web-only scroll-to-id. На native
  хеш игнорируется → попадаешь на КОРЕНЬ роута (история: «Посмотреть отзывы»
  открывала старт квеста вместо отзывов). То же про `<Link href="…#…">`.
- **Правило:** не навигировать к секции через `#id`. Передавать `params` и
  обрабатывать в самом экране (скролл/таб/состояние) или открывать модалку.
  Хеш в `router.push/replace/navigate` запрещён (governance-тест, правило 9).

## 10. Native-карта требует ДОСТИЖИМЫЙ origin тайлов

- WebView-Leaflet берёт tile-URL из `EXPO_PUBLIC_API_URL`
  (`config/mapWebLayers.ts` → `getOsmNativeTileUrl()` →
  `{origin}/proxy/tiles/osm/{z}/{x}/{y}.png`). В dev `EXPO_PUBLIC_API_URL` — LAN
  (`http://192.168.50.36`), у которого tile-прокси НЕТ → все тайлы 404 → серая
  карта. Прод `https://metravel.by/proxy/tiles/...` = 200 (в проде карта рабочая).
- **Правило:** для native-тайлов LAN/loopback-origin фолбэчить на прод-домен
  (`https://metravel.by`), т.к. tile-прокси живёт только на проде; гарантировать
  `https`. Серая карта в dev на устройстве ≠ прод-баг — сперва проверить tile-URL
  (`adb logcat | grep proxy/tiles` / прямой GET тайла).

## 11. Подложка-Pressable не оборачивает доступные элементы

- `Pressable`/`Touchable*` по умолчанию `accessible={true}`. Подложка модалки или
  меню, которая оборачивает пункты, на iOS склеивает всё содержимое в один
  accessibility-элемент: VoiceOver и XCTest не нажимают пункт отдельно (меню
  профиля 1.0.6 (17): один элемент «Settings, Log out of your account»). На web
  `accessible` не используется, поэтому дефект виден только на устройстве.
- **Правило:** подложка — сиблинг поверх фона (`MenuOverlay` рисует её сам, в
  `children` передаётся только поверхность меню). Если подложка оборачивает лист,
  то и она, и лист-«глушитель» тапа (`onPress={(e) => e.stopPropagation()}` /
  `() => undefined`) получают `accessible={false}`. Закрытие для скринридера —
  кнопка внутри листа или `onAccessibilityEscape`/`onRequestClose`.
  Проверяет governance-тест, правило 11.

## Где закреплено

| Слой | Файл |
|---|---|
| Общий автостраж | `__tests__/config/native-compat-governance.test.ts` |
| Автостраж сгенерированного проекта Android | `__tests__/config/android-native-compat-governance.test.ts` |
| Codex Android developer | `.codex/skills/metravel-android-developer/SKILL.md` |
| Codex mobile tester | `.codex/skills/metravel-mobile-tester/SKILL.md` |
| Codex iOS developer/test/release | `.codex/skills/metravel-ios-developer/SKILL.md`, `.codex/skills/metravel-ios-tester/SKILL.md`, `.codex/skills/metravel-ios-release-operator/SKILL.md` |
| Каноническая карта проекта | `AGENTS.md` + `docs/CODEX.md` |
