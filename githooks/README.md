# Git hooks

Установка: `npm run hooks:install` — устанавливает `core.hooksPath=githooks`.
Проверить установку: `git config core.hooksPath` (должно вывести `githooks`).

## Хуки

- `pre-commit` → `npm run check:fast` (selective: lint+typecheck+tests только по изменённому scope, `scripts/run-fast-scope-checks.js`).
- `pre-push` → `npm run check:preflight -- --base-ref <upstream>` (`scripts/run-preflight-checks.js`).

## Релизная сессия

Пока на origin есть `refs/release/owner`, push в `main` и commit на ветке `main` проходят только из релизного worktree (`scripts/lib/release-owner.sh`, правило — `docs/RULES.md` → «Delivery-owner handoff across sessions»). Проверка стоит до передачи запуска хуку worktree и берётся из основного чекаута, поэтому старые worktree её не обходят. Push в `refs/handoff/*` и `refs/release/*` preflight не запускает. Тест — `__tests__/scripts/release-queue.test.ts`.

## Worktree

Хук исполняется из того дерева, где вызван git, а не из каталога `core.hooksPath`. Claude Desktop пишет в `config.worktree` каждого harness-worktree абсолютный `core.hooksPath` основного чекаута (относительный резолвит от корня базового репозитория) и восстанавливает его, поэтому настройкой это не лечится. Каждый хук первым делом передаёт запуск через `sh` своей копии из `$(git rev-parse --show-toplevel)/githooks/`, если та лежит в другом каталоге; stdin и код выхода сохраняются, в логе — строка `githook(<хук>): running <путь>`. Сам блок передачи берётся из основного чекаута: его правка начинает действовать в worktree только после обновления основного чекаута. Тест — `__tests__/scripts/install-git-hooks.test.ts` → «hook of the worktree git runs in».

## Node

Оба хука сами ставят в PATH Node 22 (`scripts/lib/select-node.sh`, выбор — `scripts/ensure-node-version.js --print-bin-dir`), поэтому коммит из неинтерактивной оболочки без nvm не падает на системном Node 20 или на сломанном Homebrew-keg. Тот же хелпер использует `scripts/use-node.sh` в `build-prod.sh`/`build-dev.sh`.

## Байпас

`SKIP_HOOKS=1 git commit ...` пока не поддерживается — если нужен байпас, используй `git commit --no-verify` только в экстренных случаях.
