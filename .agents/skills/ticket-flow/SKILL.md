---
name: ticket-flow
description: "Ведёт frontend и backend задачи MeTravel от todo до done через MCP task board. Триггеры: «возьми тикет в работу», «делай задачи из todo», «прогони задачу по пайплайну»."
---

# ticket-flow

Раннбук обработки задач `area=front` и `area=back` через общий таск-борд. Борд —
единый источник правды (Django `task_board` на metravel.by), операции с ним — только через
агента **ticket-board** (MCP `metravel-task-board`). Этот скилл оркеструет; он сам код не
пишет — он раздаёт работу профильным агентам и отражает прогресс на борде.

Аргумент `$ARGUMENTS` — id тикета на борде, либо `next` (взять верхний доступный `status=todo` в запрошенной области или в обеих),
либо свободное описание новой задачи.

До взятия карточки проверь `docs/RULES.md` → «Owned repositories only
(mandatory)». Upstream — только чтение; карточка и «делай» не разрешают
внешние репозитории, форки, коммиты, issue/PR или публикации. Такой scope
уточняется в работу и evidence внутри нашего проекта.

## ЖЕЛЕЗНОЕ ПРАВИЛО: карточку в работе ведёт ОДНА сессия

`status=in_progress` — это НЕ «работу бросили, доделывай». Это «кто-то работает прямо
сейчас». Прежде чем взять такую карточку (в том числе когда пользователь дал ссылку на
неё и сказал «доделывай»):

1. `ListAgents` — есть ли на машине другие живые сессии.
2. Есть — `SendMessage` той, что может вести карточку: что она держит, что уже применено
   наружу (прод-контент, деплой, общие файлы), кто доводит до конца. Codex, Grok и
   вторую машину `SendMessage` не достаёт — им пиши в канал агентов:
   `node scripts/agent-channel.js send --to all --message "Кто ведёт #<id>?"`.
3. `git status --short` по файлам, которые собираешься менять. Чужие несохранённые правки
   в них = карточку уже ведут, даже если claim'а нет.

Только после этого — `status=in_progress` на себя. Молчаливый параллельный прогон
13.09.2026 стоил переписанного прод-контента: две сессии вели #1923 и с разницей в
пятнадцать секунд применили РАЗНЫЙ текст одного шага квеста; последний писатель выиграл
молча, по `GET` этого не видно.

Механически это держит хук `.claude/hooks/task-claim.mjs`: чужой живой claim блокирует
переход в `in_progress`, а открытие чужой карточки в работе даёт предупреждение. Хук —
страховка, а не замена разговору: он знает только про сессии на этой машине.
Посмотреть и снять claim вручную: `node .claude/hooks/task-claim.mjs show|release --task <id>`.

## ЖЕЛЕЗНОЕ ПРАВИЛО: взял задачу → сразу `in_progress`

Как только берёшь тикет в работу (любым способом: по id, `next`, из очереди, автономно «бери из todo»)
— ПЕРВЫМ действием переведи его `status=todo → in_progress` (+ `assignee`) через `ticket-board`,
ДО чтения кода и любых правок. Это касается и одиночной задачи, взятой без пайплайна: не прыгай
`todo → done`. Порядок статусов обязателен: `todo → in_progress → (review/testing) → done`.
Причина: борд — единственный источник WIP; пропущенный `in_progress` = невидимая работа и риск,
что кто-то возьмёт тот же тикет. Если делаешь несколько задач — переводи в `in_progress` ту,
что берёшь СЕЙЧАС (не весь батч авансом сверх реального WIP-лимита).

## Роли → реальные агенты (FE)

| Роль (как на бэке) | Исполнитель в этом репо |
|---|---|
| task-watcher / manager | агент `ticket-board` (борд: create/list/update/sync) |
| refinement / BA | оркестратор: уточнить Goal/AC, при нехватке — скилл `metravel-issue` (`ticket-board`) оформит детали; для App Store scope и Apple-требований — `ios-analyst` |
| architect | `web-architect` — решение до кода для web/shared задач уровня L и задач с новым общим компонентом, хуком, стором или зависимостью; `ios-architect` — iOS/shared границы и план валидации |
| designer | `design-reviewer` — web/shared: раскладка действий до кода; на review — только если таблицы до кода не было или код от неё отступил; `ios-designer` — HIG, safe area, скриншоты стора, паритет трёх поверхностей |
| developer (FE) | `travel-expert`, `map-expert`, `profile-expert`, `quest-expert`, `achievements-expert`, `metravel-seo-expert`, `refactor-surgeon`, `dev-loop` |
| developer (мобильный) | `android-expert` (Android/native), `ios-expert` (iPhone/iOS-платформа) |
| content / SEO | `travel-writer`, `metravel-seo-expert`, `index-doctor` |
| tester | `test-author` пишет Jest unit и Playwright e2e на шаге реализации, до review; device QA в `testing` — `android-tester` (эмулятор/USB) и `ios-tester` (simulator/physical/TestFlight) |
| reviewer (гейт `review → testing`) | агент `code-review-gate` — ОБЯЗАТЕЛЕН, без его вердикта борд не пустит задачу в `testing` |
| reviewer (до формального гейта) | Для diff за пределами малого — `review-auditor` по AGENTS §4.6, первым. |
| reviewer (iOS-диффы) | `ios-reviewer` — независимый review-and-fix перед iPhone-тестированием |
| acceptance (приёмка) | `board-reviewer` / skill `/sprint-review` — единственный владелец статуса в `testing`, ведёт web-приёмку и Done gate → `done`; evidence собирают `browser-reviewer` (web), `android-tester` (Android) и `ios-tester` (iPhone): приёмщик возвращает оркестратору запрос, роль запускает оркестратор; статус они не меняют |
| releaser | `frontend-deployer` на прод — штатный шаг после push, одна команда `DEPLOY_QUIET=1 scripts/deploy-prod.sh <sha>` (изолированный worktree и общий лок внутри, ≤5 минут); сторы — `android-publisher` (Google Play) и `ios-deployer` (TestFlight/App Store), каждый по отдельной явной команде владельца |

## Маршрут `area=back`

Общий запрос на todo/спринт включает frontend и backend. Применяй
`docs/RULES.md` → «Frontend and backend task lifecycle» и
`docs/TASK_BOARD_MCP.md` → «Единый цикл для `area=front` и `area=back`».
Выбери одну связанную линию, один исполнитель на карточку; зависимости
выкатываются в порядке контракта.

Для backend делегируй реализацию `backend-expert` в режиме исполнения задачи:
канонический `../metravel-backend`, его `AGENTS.md`, `CLAUDE.md`,
`backend-change-workflow` и профильный независимый reviewer: проверки, commit gate,
post-commit review, сдача `scripts/release_queue.py submit`. Push в `master` и
`testing` ведёт релизная сессия. Затем авторизованный оператор выкатывает по backend `deploy/prod/README.md`,
приёмщик проверяет выкаченную ревизию и API/data/health, фиксирует результат
в той же карточке. Не запускай frontend commit/review gate для backend diff.
Если оператор нужен отдельно, передай ему SHA, миграции и проверки; управляй
handoff до evidence, не создавай deploy-only дубль.

Ниже — подробности общего выбора и frontend-ветки. Для backend после
`in_progress` используй его репозиторные шаги выше.

## Порядок web-фронтенда

Порядок один и описан здесь целиком; роль `frontend-deployer` ссылается сюда:

реализация вместе с тестами → `review` → `review-auditor` (diff за пределами малого) →
`code-review-gate` → вердикт `pass` → `release-queue.js submit` (здесь сессия задачи
заканчивает) → релизная сессия: commit пачки, push, `status=testing` с sha в карточке → выкат
`frontend-deployer` (`DEPLOY_QUIET=1 scripts/deploy-prod.sh <sha>`) → приёмка `board-reviewer`
на проде (sha в `.build-source.json`, Done gate) → `done`.

Шаг не начинается раньше предыдущего: без вердикта нет передачи, без запушенного sha нет
выката, без выката нет приёмки. Дефект приёмки возвращает карточку в `todo` с комментарием, и цепочка
идёт заново с ревью. Работай в своём worktree: из общего чекаута `submit` откажет. Commit в
`main`, push и выкат делает только релизная сессия (`docs/RULES.md` → «Delivery-owner handoff
across sessions»).

## Шаги

1. **Подключение к борду.** Делегируй `ticket-board`: показать доску (`metravel_task_board`)
   и проверить активный спринт. Если борд недоступен — стоп, укажи на `docs/TASK_BOARD_MCP.md`
   (проверка launcher — `sh scripts/launch-task-board-mcp.sh --check`). Не продолжай вслепую.
2. **Выбор/заведение тикета.** Карточка уже в `in_progress`/`review`/`testing` — сначала
   проверка занятости из «ЖЕЛЕЗНОГО ПРАВИЛА» выше (`ListAgents` → `SendMessage` →
   `git status`), и только потом работа. Без этого не начинай даже чтение кода под правку.
   - id → `metravel_task_get`.
   - `next` → верхний доступный `status=todo` в запрошенном срезе.
   - свободное описание → дедуп, затем `metravel_task_create`. Выбери `area` по владельцу
     изменения и префикс по источнику; в `description` запиши семь разделов, которые проверяет хук
     `.claude/hooks/task-quality-gate.mjs` (`## Простыми словами` → `## В чём проблема` →
     `## Из-за чего возникла` → `## Что должно быть сделано` → `## Что уже сделано` →
     `## Что блокирует` → `## Как протестировать`), затем `Problem History` и `Task Contract`
     из `docs/TASK_BOARD_MCP.md`. При нехватке проверяемых критериев или контракта — ОДИН
     компактный уточняющий вопрос пользователю, не выдумывай критерии.
3. **In progress.** `ticket-board`: `status=in_progress`, `assignee=<агент-исполнитель>`.
   Для `area=back` продолжи по разделу «Маршрут `area=back`». Для `area=front` делегируй реализацию профильному FE-агенту из таблицы. Соблюдай контракты
   `docs/RULES.md` (ImageCardMedia, UnifiedTravelCard, external link policy,
   React Query/Zustand, TS strict) — в `CLAUDE.md` их нет. Исполнитель до правок пишет блок
   `docs/AGENT_ROLE_CONTRACTS.md` → «Решение до кода»; задачу уровня L и задачу с новым общим
   компонентом, хуком, стором или зависимостью до кода смотрит `web-architect`, блок с двумя и
   более действиями — `design-reviewer`.
   Тесты на новое поведение (unit и e2e-спеки) пишутся здесь же — исполнителем или
   `test-author` — и входят в ревьюируемый diff.
4. **Review — обязательный гейт, запускается сам.** Как только реализация готова и тикет
   переведён в `status=review`, PostToolUse-ветка хука `.claude/hooks/review-gate.mjs` требует
   немедленно запустить ревью — не жди просьбы пользователя и не откладывай на конец сессии
   (`/review-gate <id>` нужен только для повторного прогона). Маршрут по AGENTS §4.6: diff за
   пределами малого первым проходит `review-auditor`; его возврат исполнителю отправляет тикет в
   `in_progress` до гейта. Затем — а для малого diff сразу — `code-review-gate`. Задание
   ревьюеру не содержит желаемого вердикта (`docs/AGENT_ROLE_CONTRACTS.md` → «Независимость
   рецензии»). Гейт читает diff по осям общего чек-листа: архитектура, дубли, неоптимальный
   код, противоречия правилам и контрактам, регрессии. Вердикт:
   - `changes_requested` (любой P1/P2) → агент сам возвращает тикет в `in_progress` с findings в
     `description`; чинит исполнитель, затем ревью прогоняется заново;
   - `pass` (чисто или только P3) → агент записывает вердикт и сдаёт diff в очередь релиза,
     имя передачи дописывает в карточку. Тикет остаётся в `review`; sha и `testing` ставит
     релизная сессия после push. Команды и порядок — `docs/TASK_BOARD_MCP.md` → «Коммит и
     пуш — часть перехода `review → testing`».

   Гейт принудительный и в обратную сторону: PreToolUse-ветка того же хука блокирует
   `metravel_task_update(status="testing")`, пока для тикета нет свежего вердикта `pass`; вердикт
   протухает, если код доправили после ревью.
5. **Test / QA — ведёт одна сессия приёмки** (`docs/RULES.md` → «Delivery-owner handoff across
   sessions»); её очередь — колонка `testing`. Сессия задачи этот шаг не выполняет:
   - сначала релизная сессия выкатывает запушенный код на прод: `frontend-deployer` с коротким промптом — одна
     команда `DEPLOY_QUIET=1 scripts/deploy-prod.sh <sha коммита тикета>` (изолированный
     worktree, общий лок и проверка параллельного выката внутри скрипта —
     `docs/WORKFLOW_OPERATIONS.md` §3.5; без ручного preflight, бюджет ≤5 минут). Отдельной команды владельца не нужно (правило
     20.09.2026); EAS и публикацию в стор без явной команды не запускай, dev-стенд — только по
     явному запросу;
   - новых тестов здесь не пишут: это был бы diff после вердикта и push; не хватает теста —
     карточка возвращается в `todo`. Прогоняются тесты, написанные до review (e2e и
     runtime); видимые/web-изменения — ОБЯЗАТЕЛЬНО браузерная проверка (Playwright/preview),
     как требует AGENTS §4 → «UI/layout/interaction»; шаги, где нужен
     вход, проверяются сессией e2e-аккаунта 104 через `e2e/prod-probe`
     (`docs/WORKFLOW_OPERATIONS.md` §3.3.2), а не откладываются владельцу;
   - вызови `board-reviewer` с id тикета — он единственный владелец статуса в `testing`;
     субагентов он не запускает — на его запрос `browser-reviewer`, `android-tester` или
     `ios-tester` запускает сессия приёмки и передаёт ему evidence. Он сверяет, что выкаченный sha (`.build-source.json`)
     содержит коммит тикета, гоняет Done gate реальными пробами на проде и при завершении
     закрывает current acceptance в `done`. Подтверждённый отдельный дефект → `problem-memory`
     + create/reuse связанной bug/task через `ticket-board`; current acceptance не парковать.
     `testing` между turns допустим только для конкретного повторного замера с exact параметром,
     threshold/trigger и временем. Результат занятой проверки или файлы другой сессии
     запроси через `docs/WORKFLOW_OPERATIONS.md` → «3.4.2 Канал агентов». Проси владельца
     только о действии, доступном ему одному. После разблокировки продолжи ту же приёмку.
   Назад в `review` из `testing` не возвращай: это заново поднимет код-ревью того же diff'а.
6. **Release — часть той же задачи.** Выкат на прод делает релизная сессия в шаге 5 до приёмки; отдельной
   release-задачи и отдельной команды владельца нет, `done` ставится только после приёмки на проде.
   Сторы (`android-publisher`, `ios-deployer`) — по-прежнему по отдельной явной команде на каждый stage.
7. **Закрытие.** `ticket-board` дописывает в `description`: changed files, validation, reviewer,
   release-note. Если задача порождает новую (бэкенд-правка) — заведи её на борде `area=back`.
   Перед `done` сверяй `Done gate` из `Task Contract`: FE-задача с BE-зависимостью закрывается
   только после browser/API evidence против target env; BE-задача, разблокирующая FE, закрывается
   только после deploy-target smoke-пробы контрактного endpoint/field/event.

## Правила

- Каждый переход статуса отражается на борде — борд не должен отставать от реальности.
  Профильные FE-агенты (`travel-expert`, `map-expert`, `quest-expert`, `profile-expert`,
  `achievements-expert`, `android-expert`, `ios-expert`, `ios-designer`, `refactor-surgeon`,
  `test-author`) теперь САМИ
  держат WIP-статус своего тикета (`in_progress` в начале → `review` с evidence в конце) —
  у них есть board-инструменты `metravel_task_get/update/tasks_list/task_board` и протокол
  «Статус на борде». Оркестратор это подстраховывает: при batch/параллельной раздаче СНАЧАЛА
  переведи раздаваемые тикеты в `in_progress` (одним вызовом `ticket-board`), затем дай работу —
  чтобы WIP был виден, даже если агент не успел сам. Создание/структура новых тикетов и
  спринтов — по-прежнему ТОЛЬКО через `ticket-board`.
- **Для frontend `review → testing` только через `code-review-gate`.** Ни оркестратор, ни исполнитель, ни
  `ticket-board` не ставят `testing` руками: хук `.claude/hooks/review-gate.mjs` откажет, и это
  правильно — сначала вердикт ревью. Аварийный обход `REVIEW_GATE_BYPASS=1` применим только по
  явной просьбе пользователя и фиксируется в `description` тикета.
- **В `testing` уходит только запушенный код.** Commit и push релизная сессия выполняет
  ПОСЛЕ вердикта `pass` и ДО смены статуса: приёмка, прод-деплой и любая последующая проба
  берут код из `main`, а не из общего рабочего дерева; вердикт они не ломают. Протокол
  (`PREFLIGHT_SKIP_E2E=1`, запрет `git add -A`, чужой набор в preflight) —
  `docs/TASK_BOARD_MCP.md` → «Коммит и пуш — часть перехода `review → testing`».
- **Ревью и приёмка — не «по требованию».** Их поднимает статус на борде: `review` → `review-auditor` (вне малого diff) и `code-review-gate`,
  `testing` → `board-reviewer`. Оба субагента запускаются автоматически board pipeline;
  «пользователь не просил ревью» не основание оставить тикет висеть в `review`/`testing`.
- `todo`/`in_progress` означают реальную оставшуюся implementation/refinement/ops работу;
  `testing` — только активную проверку или exact timed recheck, не парковку.
- Статус другой задачи на борде не является доказательством сам по себе. Если BE помечен `done`,
  но FE runtime-проба получает 404/не тот field/event, оформи отдельный linked defect через
  `problem-memory`/`ticket-board`; current acceptance не возвращай и не паркуй.
- Один тикет — один активный исполнитель. Не запускай конфликтующие правки одного файла.
- Не печатай секреты/токены. Прод-деплой web — штатный шаг после `testing`; dev-стенд и сторы —
  только по явному запросу.

## Выход

Сводка: id тикета, путь по статусам (todo→…→done), кто что сделал (агенты), changed files,
результаты тестов/ревью/деплоя, ссылка на `/board`, и оставшиеся блокеры/порождённые задачи.

## Проверка по platform impact (обязательное правило)

Общее правило — `docs/AGENT_ROLE_CONTRACTS.md` → «Проверка по platform impact»; прочитай
раздел до первой правки или проверки.
