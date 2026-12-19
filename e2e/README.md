# Playwright E2E

`e2e/` содержит browser smoke, regression и performance сценарии. Общие правила,
quality-gate lock и troubleshooting находятся в `docs/TESTING.md`.

## Запуск

Полный поддерживаемый entrypoint:

```bash
yarn e2e
```

Проверка изменившегося scope:

```bash
yarn check:e2e:changed:dry
yarn check:e2e:changed
```

Не запускайте второй Playwright/full gate, если в workspace уже идёт такая
операция. Прямой `playwright test` допустим только через согласованный
quality-gate wrapper или repository script, который уже владеет lock.

## Авторизация

- credentials берутся только из `.env.e2e`;
- session создаёт `e2e/global-setup.ts` и переиспользуют fixtures;
- значения email/password/token не печатаются, не попадают в screenshots,
  traces или committed files;
- authenticated QA выполняется только обратимыми действиями тестового аккаунта.

## Структура

- `fixtures.ts` — общий test fixture и auth/session wiring;
- `global-setup.ts` — программный login/storage state;
- `helpers/` — navigation/API/diagnostic helpers;
- `*.spec.ts` — feature/browser contracts;
- `maestro/` — отдельные device flows, см. `e2e/maestro/README.md`.

Точные spec-файлы и проекты меняются; не поддерживайте вручную список «всех
существующих тестов» в этом README. Для поиска используйте `rg --files e2e`.

## Артефакты

Screenshots, traces, videos и reports должны оставаться в ignored папках
`test-results/`, `playwright-report/`, `.codex-temp/` или `.codex-debug/`.
После фикса перезапустите затронутый сценарий и не оставляйте `.skip`.

## #4310: измерение CLS на «Родниках Беларуси»

Отдельный opt-in Chromium-прогон, не часть nightly, обычной regression или
production-smoke. Укажите точный SHA чистого **уже запущенного** артефакта:
для локальной проверки нужен loopback-сервер с тем же origin для приложения,
комментариев и медиа, а не dev server без build marker. Для публичной
проверки допустим только `https://metravel.by` с явным разрешением ниже.

```bash
TRAVEL_COMMENTS_CLS_ORIGIN=https://metravel.by \
TRAVEL_COMMENTS_CLS_SHA=FULL_40_HEX_SHA \
E2E_ALLOW_PRODUCTION_API=1 \
node scripts/run-with-quality-gate-lock.js e2e:travel-comments-cls -- \
  node node_modules/playwright/cli.js test -c e2e-opt-in/playwright.travel-comments-cls.config.ts
```

Замените `FULL_40_HEX_SHA` на SHA проверяемой сборки.
Для локального запуска замените origin на `http://127.0.0.1:PORT` и уберите
`E2E_ALLOW_PRODUCTION_API`. Сценарий не читает auth storage, не запускает
global setup и не меняет данные. Только исходные same-origin GET/HEAD
ответы; запросы записи, авторизации, аналитики, WebSocket и внешние
ресурсы блокируются. В каждом образце проверяются build marker до/после,
открытие статьи #998, успешная загрузка реального ответа «Рядом» и появление
навигации (после комментариев и футера на телефоне, в боковом блоке на
десктопе). Состояние комментариев, заполненное или пустое, должно совпадать
с их реальным ответом.

Без ретраев: 20 независимых гостевых контекстов при 390×844 с mobile/touch
и 5 при 1440×844. Это эмуляция viewport в Chromium, не реальные устройства.
На каждом образце 20 wheel-событий по 1200 px, 500 мс на шаг; измеряем
с инициализации документа, без предварительного прогрева и ожидания
комментариев. Пороги CLS session window: ≤0,05 на телефоне и ≤0,004 на десктопе. Каждый raw shift
без recent input с источником внутри комментариев <0,05. Полные сырые
записи (без текста комментариев) и фактические интервалы wheel приложены к
HTML-отчёту `playwright-report/travel-comments-cls/`. Один полный проход
занимает минимум 4 минуты 10 секунд плюс загрузки.
