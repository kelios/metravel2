---
name: metravel-screen-redesign
description: "Редизайн одного экрана по правилам проекта (фото-доминанта, шапка ≤20%, токены) с проверкой в браузере mobile + desktop. Триггеры: «переделай дизайн экрана», «сделай экран красивее»."
---

# metravel-screen-redesign

Раннбук редизайна **одного** экрана/страницы под существующую дизайн-систему MeTravel —
не изобретая новую. Цель: лучше иерархия/композиция/адаптив при строгом соблюдении
load-bearing правил проекта. Перед работой открой `docs/RULES.md` → «UI rules» и нужные
разделы `docs/DESIGN_SYSTEM.md`.

`$ARGUMENTS` — какой экран/страница (роут или фича).

## Источники правды (импорты)

- Цвета/тема: `useThemedColors()` из `@/hooks/useTheme`; токены `DESIGN_TOKENS`
  (`@/constants/designSystem`), палитра `@/constants/modernMattePalette`.
- Адаптив: `useResponsive()` (`@/hooks/useResponsive`) → `isMobile`, breakpoints; spacing
  `METRICS` (`@/constants/layout`).
- Типографика: `<Heading level=…>` (`@/components/ui/Typography`).
- Изображения: только `@/components/ui/ImageCardMedia` (прямой `expo-image` запрещён гардом).
- Travel-карточки: только `@/components/ui/UnifiedTravelCard`.
- Внешние ссылки: только `@/utils/externalLinks.openExternalUrl`.

## Load-bearing правила (нарушать нельзя)

1. **Фото — доминанта** полноразмерной карточки (travel/место/статья/hero): ~70% высоты;
   оверлеи (♥/＋/развернуть/закрыть/бейджи/scrim) — только в углах/узкой зоной, кадр не
   затемнять. Увеличивай высоту фото-блока с сохранением `contain`.
   Исключения — компактные mini/utility/list-итемы.
2. **Шапка ≤20% вьюпорта на мобильном** (web+native, `isMobile`): фикс/sticky тулбар,
   степпер, заголовок, табы фильтров не занимают >~20% высоты. Кнопки тулбара на узком
   экране — icon-only в один ряд (подпись в `accessibilityLabel`), не вертикальным столбцом;
   убирать дублирующий заголовок, ужимать вертикальные паддинги. Полный текст — только desktop.
3. **Изображения** — `fit=contain`; на web поля заполняет `dominant_color`, на native — blur-слой Expo Image.
   Правила загрузки — `docs/RULES.md`, «Images and placeholders».
4. **backdrop-blur на fixed/sticky**: на мобильном — статичный фрост `colors.surfaceMuted`
   (`rgba(255,255,255,0.75)` / dark `rgba(42,42,42,0.75)`); живой `backdrop-filter` — только
   desktop.
5. **Без хардкод-цветов** (`#fff`/`#000`/hex) — только токены/`useThemedColors`.
6. **RN Web + native совместимость** — Platform-ветвление по `docs/NATIVE_COMPAT_RULES.md`
   для всего, что попадает в native-бандл.
7. **UI-тексты через `i18n`** (RU/BE/UK/PL/EN, fallback RU); русский текст — без
   англицизмов. Длину подписи проверяй на самой длинной локали, а не только на RU.
8. **Действия в теле экрана — ряд, а не столбик.** Две и более кнопок с подписью стоят в
   один ряд через `ui/ButtonGroup`; залитая кнопка в группе одна; четвёртое и редкие
   действия уходят в «⋯». Столбик кнопок во всю ширину, `fullWidth` у соседних кнопок и
   переключатель направления по `isMobile` запрещены. Кратко —
   `docs/AGENT_ROLE_CONTRACTS.md` → «Раскладка действий на телефоне», целиком —
   `docs/DESIGN_SYSTEM.md` → «Группа действий».

## Шаги

1. **Зафиксируй базу.** Запусти preview, сними экран в **320×568**, **360×740**,
   **390×844** и **1280×800** (screenshot + snapshot + console_logs). Опиши проблемы
   композиции/иерархии/адаптива. На 320 ломается то, что на 390 выглядит целым: ряд
   кнопок, длинная подпись, шапка.
2. **План редизайна** (2–5 пунктов): что меняем и под какое правило/цель. Без переизобретения
   дизайн-системы — переиспользуй существующие UI-компоненты и токены. Для каждого
   состояния экрана с двумя и более действиями план содержит таблицу «действие → ранг →
   примитив и вариант → вид на 320 / 360 / 390»; до кода её смотрит роль
   `design-reviewer`, её `revise` возвращает план на доработку.
3. **Делегируй правки профильному агенту** по зоне: `components/travel/**`,
   `app/(tabs)/trips*`/`index.tsx` → `travel-expert`; `components/MapPage|map/**`, `app/map*`
   → `map-expert`; `app/(tabs)/profile|settings`, `components/profile/**` → `profile-expert`;
   `components/quests/**`, `app/(tabs)/quests/**` → `quest-expert`. Достижения → `achievements-expert`.
   Нарушения гардов → `guard-enforcer`.
4. **Реализуй** через токены/хуки/компоненты выше; соблюдай 8 правил.
5. **Верифицируй сам в браузере** (mobile 320, 360, 390 + desktop 1280): screenshot
   до/после, snapshot, console — нет ошибок, нет горизонтального скролла на mobile, шапка
   ≤20%, фото-доминанта на месте, таргеты ≥44px, кнопки действий стоят в ряд и подписи
   не обрезаны. Браузер-проверку НЕ перекладывать на пользователя;
   если дефолтное превью не раскладывает цель — исчерпать альтернативу (Prod Static / Playwright)
   до объявления блокера. По карточке борда эта проверка идёт на стадии `testing` после review (AGENTS §4.6), без карточки — после собственного ревью diff; до ревью — static/unit/guard checks.
6. **Гарды и качество:** `npm run check:image-architecture`, `npm run guard:external-links`,
   `npm run guard:button-groups`, `npm run guard:touch-targets`,
   `node scripts/verify-design-system.js`, плюс lint/typecheck/Jest затронутого scope
   (`/check-fast`).
7. **Отчёт:** что изменено (пути:line), скрин до/после mobile+desktop, какие правила соблюдены.

## Границы

- Один вызов = один экран. Не трогать SEO-разметку/контент статей (контентные скиллы).
- Не переделывать дизайн-систему — это `/metravel-design-system`.
- Сквозной аудит многих экранов — `/metravel-design-audit`.

## Паритет и выбор проверочного слоя

Responsive-редизайн проверяется сначала на mobile web 320 / 360 / 390, затем desktop 1280.
Native-эмулятор/симулятор добавляется только для изменённой отдельной реализации
или platform-specific поведения; physical — для его capabilities/release gate.
Матрица и reuse evidence — `docs/TESTING.md` → «Risk-based validation and evidence
reuse». Не вводить в редизайн web-only
визуальные ветвления для мобильного: serif — только desktop (`!isMobile`), hover-reveal —
только desktop, контент (чипы/кнопки/бейджи) не скрывать `Platform.OS === 'web'`,
тематические поверхности — только `useThemedColors()`, не `DESIGN_TOKENS.colors.*`
(`docs/RULES.md` → «UI rules»). В отчёт входят только назначенные слои и причины их выбора.

## Проверка по platform impact (обязательное правило)

Общее правило — `docs/AGENT_ROLE_CONTRACTS.md` → «Проверка по platform impact»; прочитай
раздел до первой правки или проверки.
