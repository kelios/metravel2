# Git hooks

Установка: `npm run hooks:install` — устанавливает `core.hooksPath=githooks`.
Проверить установку: `git config core.hooksPath` (должно вывести `githooks`).

## Хуки

- `pre-commit` → `npm run check:fast` (selective: lint+typecheck+tests только по изменённому scope, `scripts/run-fast-scope-checks.js`).
- `pre-push` → `npm run check:preflight -- --base-ref <upstream>` (`scripts/run-preflight-checks.js`).

## Node

Оба хука сами ставят в PATH Node 22 (`scripts/lib/select-node.sh`, выбор — `scripts/ensure-node-version.js --print-bin-dir`), поэтому коммит из неинтерактивной оболочки без nvm не падает на системном Node 20 или на сломанном Homebrew-keg. Тот же хелпер использует `scripts/use-node.sh` в `build-prod.sh`/`build-dev.sh`.

## Байпас

`SKIP_HOOKS=1 git commit ...` пока не поддерживается — если нужен байпас, используй `git commit --no-verify` только в экстренных случаях.
