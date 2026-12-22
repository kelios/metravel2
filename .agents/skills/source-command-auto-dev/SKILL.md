---
name: "source-command-auto-dev"
description: "Одна итерация code-level разработка → проверка → фикс"
---

# source-command-auto-dev

Use this skill when the user asks to run the migrated source command `auto-dev`.

## Command Template

Выполни ОДНУ итерацию цикла разработка→тест→багфикс. Команда рассчитана на запуск через `/loop /auto-dev` — каждая итерация должна оставлять проект в чуть более зелёном состоянии и быть самодостаточной.

## Предусловия (стоп при нарушении)

1. `git branch --show-current` обязан быть `main`. Если нет — остановись и сообщи, ничего не меняй.
2. Прочитай `git status --short` и `git diff --stat`; выдели task-owned paths по
   текущему запросу. Dirty status сам по себе не передаёт владение файлами:
   чужие незавершённые изменения не исправляй и не включай в scope.
3. Перед проверками примени operation gate `docs/WORKFLOW_OPERATIONS.md` →
   «3.4 Координация долгих операций».

## Выбор работы (в порядке приоритета)

1. **Красный baseline в затронутом scope** — если `npm run check:fast` падает, чинить это первым.
2. **Подтверждённый баг** — если есть Bug Report или явный запрос пользователя, бери один баг.
3. **Собственный незавершённый diff текущей задачи** — доведи его до зелёного и
   консистентного состояния. Чужой diff требует передачи scope владельцем.
4. **Гигиена scope** — dead imports, нарушенные guard-ы, broken UI states в уже изменённых файлах.

Если работы нет (scope чистый, проверки зелёные) — сообщи «нет открытой работы» и заверши итерацию без правок.

## Маршрутизация по доменам (обязательно)

- `components/travel/**`, `components/listTravel/**`, `hooks/useTravel*` → агент `travel-expert`
- `components/MapPage/**`, `components/map/**`, `app/map*`, `hooks/useMap*` → агент `map-expert`
- профиль, квесты, достижения, Android, iOS → `profile-expert`, `quest-expert`, `achievements-expert`, `android-expert`, `ios-expert`
- guard-нарушения → агент `guard-enforcer`
- запрошенный распил файла >800 LOC → агент `refactor-surgeon`; само превышение
  лимита не расширяет задачу до рефакторинга
- тесты → агент `test-author`

## Цикл

1. Назови механизм по `path:line` и запиши блок `docs/AGENT_ROLE_CONTRACTS.md` → «Решение до кода». Внеси минимальный diff, решающий ровно одну проблему: «минимальный» — без лишних изменений, а не самое дешёвое решение (`AGENTS.md` §4). Без побочных рефакторингов.
2. Соблюдай правила: изображения через `components/ui/ImageCardMedia` (`contain`, заполнение по «Images and placeholders» в `docs/RULES.md`), внешние ссылки через `@/utils/externalLinks.openExternalUrl`, серверный стейт — React Query, клиентский — Zustand.
3. `npm run check:fast` — прогон по изменённому scope.
4. Упало → прочитай вывод, найди виновные файлы, почини root cause (не глуши warning'и, не добавляй eslint-disable). Повтори до зелёного.
5. Передай полный diff на независимое ревью по AGENTS §4.6. Для малого diff достаточно
   `code-review-gate`; для остального — `review-auditor`, затем `code-review-gate`. После
   исправлений повтори затронутые static/unit/guard checks и гейт.
6. Затронул web UI → после review и перехода в `testing` передай профильному
   tester минимальный сценарий по `docs/TESTING.md` → «Risk-based validation and
   evidence reuse»: responsive — mobile first + desktop; shared-логика — один
   обоснованный target, с reused evidence и console без новых ошибок.
   Переход и commit/push — `docs/TASK_BOARD_MCP.md`; запуск проверок и локальный
   QA-таргет с обновлением бэкенда — `docs/WORKFLOW_OPERATIONS.md`.

## Завершение итерации

Итерация готова, когда механизм взятой проблемы назван и проверки зелёные; зелёный прогон без названного механизма — не готово.

Короткий отчёт: что взято в работу → механизм → изменённые файлы → выполненные проверки → остаточные риски/блокеры. Если упёрся в недоступный сервер, секреты или рискованную миграцию — явно зафиксируй блокер и нужную следующую проверку, не имитируй прогресс.
