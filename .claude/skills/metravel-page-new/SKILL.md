---
name: metravel-page-new
description: "Создание новой страницы/лендинга: роут Expo Router, секции, компоненты дизайн-системы, SEO-мета и браузер-проверка. Триггеры: «сделай новую страницу X», «лендинг для фичи», «добавь экран с нуля»."
---

# metravel-page-new

Раннбук создания **новой** страницы/лендинга на существующей дизайн-системе MeTravel.
Не изобретать новую визуалку — собирать из канонических компонентов и токенов. Перед
работой открой `docs/RULES.md` → «UI rules» и нужные разделы `docs/DESIGN_SYSTEM.md`.

`$ARGUMENTS` — что за страница (назначение, контент, есть ли макет/референс).

## Источники правды (импорты)

- Роутинг: Expo Router, файловый — экран кладётся в `app/` (`app/(tabs)/…` для таба).
  Web/native варианты — `*.web.tsx` / `*.native.tsx` при расхождении.
- Контейнеры/раскладка: `components/layout/ResponsiveContainer`, `ResponsiveStack`.
- Цвета/тема: `useThemedColors()` (`@/hooks/useTheme`); токены `DESIGN_TOKENS`.
- Адаптив: `useResponsive()` → `isMobile`/breakpoints; spacing `METRICS` (`@/constants/layout`).
- Типографика: `<Heading level=…>` (`@/components/ui/Typography`).
- Изображения: только `ImageCardMedia`; travel-карточки: только `UnifiedTravelCard`;
  внешние ссылки: только `externalLinks.openExternalUrl`.

## Шаги

1. **Бриф → структура.** Сформулируй цель страницы и сетку секций (hero → блоки →
   CTA → футер). Каждая секция = существующий компонент/паттерн, а не новый с нуля.
2. **Создай роут** в `app/…`. Если страница встраивается в фичу — делегируй профильному
   агенту (travel/map/quest/profile-expert); самостоятельная посадочная — собери из
   `components/ui` + `components/layout`.
3. **Hero и карточки** — соблюдай фото-доминанту (~70% высоты в полноразмерной карточке,
   `contain`, на web — `dominant_color`, на native — blur, оверлеи в углах), шапку ≤20% вьюпорта на мобильном (icon-only ряд),
   статичный frost вместо живого backdrop-blur на мобильном.
4. **Адаптив:** один источник — `useResponsive`; spacing/радиусы из `METRICS`; число колонок
   считай из его брейкпоинтов. Проверь 320 / 360 / 390 / 768 / 1280.
   CTA и любой блок с двумя и более действиями — `ui/ButtonGroup`: ряд, одна залитая
   кнопка, остальное в «⋯»; столбик кнопок во всю ширину запрещён
   (`docs/AGENT_ROLE_CONTRACTS.md` → «Раскладка действий на телефоне»). Таблицу действий
   новой страницы до кода смотрит `design-reviewer`.
5. **Тема:** все цвета через `useThemedColors` (light+dark), без хардкода.
6. **SEO-мета** (если страница публичная web): title/description/og по образцу существующих
   страниц; per-page мета на билде. Не выдумывать данные — реальный контент.
7. **RN Web + native:** Platform-ветвление по `docs/NATIVE_COMPAT_RULES.md`; без web-only
   API без гейта в общем бандле.
8. **Верифицируй сам** в браузере (mobile 390 + desktop 1280): screenshot, snapshot,
   console — нет ошибок, нет горизонтального скролла, таргеты ≥44px. Не перекладывать
   проверку на пользователя; не раскладывается дефолтное превью — исчерпать альтернативу
   (Prod Static / Playwright). По карточке борда эта проверка идёт на стадии `testing` после review (AGENTS §4.6), без карточки — после собственного ревью diff; до ревью — static/unit/guard checks.
9. **Гарды/качество:** `npm run check:image-architecture`, `guard:external-links`,
   `node scripts/verify-design-system.js`, lint/typecheck/Jest scope.
10. **Отчёт:** роут, секции, скрин mobile+desktop, какие компоненты переиспользованы.

## Границы

- UI-тексты на русском (аудитория RU/BY).
- Не дублировать существующие экраны — сначала проверь, нет ли готового паттерна.
- Изменение существующего экрана — `/metravel-screen-redesign`; токены/каталог —
  `/metravel-design-system`.
- Контент-страница из фото-архива (статья-путешествие) — это `/metravel-travel-article`.

## Проверка по platform impact (обязательное правило)

Общее правило — `docs/AGENT_ROLE_CONTRACTS.md` → «Проверка по platform impact»; прочитай
раздел до первой правки или проверки.
