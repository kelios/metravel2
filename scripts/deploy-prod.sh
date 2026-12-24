#!/bin/bash
# Штатный прод-выкат web-фронтенда одной командой (#2013).
#
# Рецепт изолированного worktree (docs/WORKFLOW_OPERATIONS.md §3.5) агент
# выполнял по шагам — проверка процессов и лока, fetch, worktree, симлинки,
# сборка, сверка прода, уборка, — и каждый шаг был отдельным ходом LLM: около
# шести минут до старта сборки из ~15 минут выката #2008. Здесь те же шаги
# идут детерминированно.
#
#   scripts/deploy-prod.sh [<commit>]   выкат коммита (по умолчанию origin/main)
#   DEPLOY=0 scripts/deploy-prod.sh     тот же production SSR export без публикации
#   DEPLOY_QUIET=1 …                    в консоль — только этапы, итоги и ошибки;
#                                       полный лог всегда в .codex-temp/deploy/
#   ALLOW_DOWNGRADE=1 …                 явный откат: выкатить ревизию, которая не
#                                       содержит живую (#3207); без флага такой
#                                       выкат отклоняется до сборки
#
# Коды выхода: 0 — выкачено и сверено, либо ревизия уже на проде; 75 — «нас
# обогнали» (#3307): пока шёл выкат, прод сменил ревизию или эту же ревизию
# переключила другая сессия. Наш релиз не опубликован, ничего не возвращалось:
# сверить /.build-source.json и решить, нужен ли повтор. С тем же кодом выходит
# выкат, чью публикацию этой ревизии сервер отнёс к другой сессии
# (publication_mismatch, #3334): чужая публикация не принята и не возвращена.
# 130/143/129 — сигнал; остальное — отказ или сбой, причина в отчёте.
set -Eeuo pipefail
IFS=$'\n\t'

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# Основной чекаут, даже если скрипт позвали из worktree: общий `.git` у них один.
MT="$(cd "$SCRIPT_DIR" && cd "$(git rev-parse --git-common-dir)/.." && pwd -P)"
# The wrapper and its EXIT archive must use the same verified Node as the
# build. Promoting a Homebrew rsync directory can otherwise shadow Node 22
# with Node 20 after the compiler context is captured.
source "$SCRIPT_DIR/lib/select-node.sh"
metravel_select_node "$(dirname "$SCRIPT_DIR")" || exit 1
DEPLOY_NODE="$(command -v node)"
[[ "$DEPLOY_NODE" == /* && -x "$DEPLOY_NODE" ]] || exit 1

# Этот фиксированный путь входит в контракт калибровки Metro и архива бандла.
WT="$(dirname "$MT")/worktrees/deploy-prod"
# Лок чекаута защищает сборки из одного репозитория, включая прямой build-prod.
if [[ "${MT_BUILD_LOCK_OWNED:-0}" != "1" ]]; then
  exec "$DEPLOY_NODE" "$MT/scripts/run-with-build-lock.js" -- "$SCRIPT_DIR/deploy-prod.sh" "$@"
fi
# У соседних клонов разные локи сборки и общий WT с кэшем (#3539).
if [[ "${MT_DEPLOY_WORKTREE_LOCK:-}" != "$WT" ]]; then
  exec python3 "$SCRIPT_DIR/run-with-deploy-worktree-lock.py" "$WT" "$SCRIPT_DIR/deploy-prod.sh" "$@"
fi

TARGET="${1:-origin/main}"
DEPLOY="${DEPLOY:-1}"
if [[ -n "${BUNDLE_PACKING_REPLAY_DRY:-}" && ( "${BUNDLE_PACKING_REPLAY_DRY}" != "1" || "$DEPLOY" != "0" ) ]]; then
  echo "❌ Stable packing replay is permitted only for DEPLOY=0" >&2
  exit 1
fi
if [[ -n "${BUNDLE_NUMERIC_ID_REPLAY_DRY:-}" && ( "${BUNDLE_NUMERIC_ID_REPLAY_DRY}" != "1" || "${DEPLOY:-1}" != "0" || -n "${BUNDLE_PACKING_REPLAY_DRY:-}" ) ]]; then
  echo "❌ Stable numeric ID replay is permitted only for DEPLOY=0 without packing replay" >&2
  exit 1
fi
# Кэш трансформов Metro переживает worktree (#2982): путь проекта у выката
# всегда один и тот же, ключ кэша покрывает каждый вход трансформа
# (scripts/lib/metroCacheInputs.js), а build-prod.sh сам чистит каталог при
# смене lockfile. Холодный экспорт под нагрузкой стоил 100–800 с.
export METRAVEL_METRO_CACHE_DIR="$(dirname "$MT")/worktrees/deploy-prod-metro-cache"
LOG_DIR="$MT/.codex-temp/deploy"
# Reports must outlive the isolated worktree, on both green and red guards.
export BUNDLE_BUDGET_REPORT_DIR="$LOG_DIR"
# Строки сводки этапов build-prod.sh (`   65 с  экспорт Metro`) начинаются с
# пробелов — без своей ветки тихий режим оставил бы от таблицы один заголовок.
QUIET_PATTERN='^(▶|⏱|🎉|❌|⚠️|✅|📊|🔖)|^(🧊|🧹|♨️) +Metro:|^ +[0-9]+ с  |Error|ERROR|^(Number of regular files transferred|Total transferred file size|Literal data|Matched data):'
LOG=''
STARTED_AT=$SECONDS
BUILD_STARTED_AT=''
WORKTREE_CLEANUP=0
PROD_BUSY=0

remove_worktree() {
  local listing registered=0 owner='' common
  listing="$(git -C "$MT" worktree list --porcelain)" || return 1
  if grep -Fx -- "worktree $WT" <<<"$listing" >/dev/null; then
    registered=1
  fi
  if [[ -e "$WT" || -L "$WT" ]]; then
    if [[ ! -L "$WT" && -e "$WT/.git" ]]; then
      owner="$(git -C "$WT" rev-parse --path-format=absolute --git-common-dir 2>/dev/null || true)"
    fi
    common="$(git -C "$MT" rev-parse --absolute-git-dir)" || return 1
    if [[ "$registered" != "1" || "$owner" != "$common" ]]; then
      echo "❌ Не могу подтвердить владельца worktree $WT для $MT (Git: ${owner:-не определён}). Каталог оставлен на месте." >&2
      return 1
    fi
  fi
  if [[ "$registered" == "1" ]]; then
    git -C "$MT" worktree remove --force "$WT"
  fi
}

# Выкат пишет в прод-чекаут бэкенда (staging `dist/`, `static/`), а его
# Git-tracked пути неизменяемы: любое чужое отклонение — стоп до сборки и задача
# area=back (docs/RULES.md). Штатно там лежат только дамп и сертификаты nginx;
# `dist/` — собственный staging прерванного выката, его перезальёт rsync.
check_prod_checkout_clean() {
  local status_lines line path unexpected=''
  # shellcheck source=scripts/deploy-target.sh
  source "$WT/scripts/deploy-target.sh"
  require_deploy_target >/dev/null
  status_lines="$(ssh -o BatchMode=yes -o ConnectTimeout=15 "$PROD_SSH_TARGET" \
    "cd '$PROD_REMOTE_DIR' && git status --porcelain 2>/dev/null")"
  while IFS= read -r line; do
    [[ -n "$line" ]] || continue
    path="${line:3}"
    case "$path" in
      dump.sql | deploy/prod/nginx/ssl/* | dist/ | dist/*) ;;
      *) unexpected+="   $line"$'\n' ;;
    esac
  done <<<"$status_lines"
  if [[ -n "$unexpected" ]]; then
    echo "❌ Прод-чекаут бэкенда грязный — выкат остановлен до сборки, нужна задача area=back:"
    printf '%s' "$unexpected"
    return 1
  fi
  echo "✅ Прод-чекаут бэкенда чистый"
}

# #3416: стадия `stage` заливает кандидата командой `rsync --mkpath`
# (scripts/web-ssr-publication.sh), а ключ знает только GNU rsync 3.2.3+. На
# macOS `/usr/bin/rsync` — openrsync без него: выкат собирался несколько минут и
# падал на `rsync: unrecognized option --mkpath`, когда `/usr/bin` стоял в PATH
# раньше `/opt/homebrew/bin`. Проверка локальная и идёт до worktree и сборки.
# #4378: поиск пригодного rsync — общий с scripts/use-node.sh
# (scripts/lib/mkpath-rsync.sh). Найденный не первым в PATH ставится первым в
# PATH выката: сборка и `stage` наследуют.
# shellcheck source=scripts/lib/mkpath-rsync.sh
source "$SCRIPT_DIR/lib/mkpath-rsync.sh"

# Вызывается в основной оболочке (не в конвейере), чтобы правка PATH дошла до
# сборки и `stage`. Пишет в консоль и в журнал выката.
check_rsync_mkpath() {
  local first chosen
  first="$(command -v rsync || true)"
  if ! chosen="$(find_mkpath_rsync)"; then
    {
      echo "❌ rsync без ключа --mkpath: ${first:-не найден в PATH}. Выкату нужен GNU rsync 3.2.3+ — сборка не начата, прод не менялся."
      echo "   Искали: ${first:-rsync в PATH} и $(mkpath_rsync_candidates) — пригодного нет."
      echo "   macOS: brew install rsync — скрипт сам возьмёт /opt/homebrew/bin/rsync (docs/WORKFLOW_OPERATIONS.md §3.5)."
    } | tee -a "$LOG"
    return 1
  fi
  if [[ "$chosen" != "$first" ]]; then
    PATH="$(dirname "$chosen"):$PATH"
    export PATH
    # Keep the selected Node first even when GNU rsync shares a different
    # Node installation. The compiler's own use-node.sh handles rsync pins.
    _metravel_prepend_path "$(dirname "$DEPLOY_NODE")"
    [[ "$(command -v node)" == "$DEPLOY_NODE" ]] || return 1
    echo "ℹ️  rsync: $chosen (в PATH первым был ${first:-никакой} без --mkpath)" | tee -a "$LOG"
  fi
}

on_exit() {
  local status=$?
  trap - EXIT
  trap '' INT TERM HUP
  # Preserve only public client evidence, before the fixed worktree disappears.
  # A diagnostic archive failure must never rewrite the build/publication result.
  if [[ -n "$BUILD_STARTED_AT" && ( "$status" != "0" || "${RETAIN_BUNDLE_EVIDENCE:-0}" == "1" || -f "$WT/config/granular-numeric-policy.json" ) ]]; then
    if ! "$DEPLOY_NODE" "$SCRIPT_DIR/lib/productionBundleEvidence.js" archive "$WT" "$MT" "$SHA" "$LOG" "$status" "$BUILD_STARTED_AT"; then
      echo '⚠️ Public bundle evidence unavailable; this attempt cannot establish new byte pins'
    fi
  fi
  if [[ "$WORKTREE_CLEANUP" == "1" ]]; then
    remove_worktree 2>&1 | tee -a "$LOG" || true
  fi
  if [[ "$PROD_BUSY" == "1" ]]; then
    (cd "$SCRIPT_DIR" && node release-queue.js idle) 2>&1 | tee -a "$LOG" ||
      echo '⚠️ Занятость прода не снята, проверь: node scripts/release-queue.js list'
  fi
  # Итог — и в консоль, и последней строкой лога: падение до сборки, после неё
  # или по сигналу (130/143/129) иначе по логам не отличить (#2942). Лог без
  # этой строки значит SIGKILL.
  local summary="⏱  Выкат целиком: $((SECONDS - STARTED_AT)) с, код выхода $status"
  echo "$summary${LOG:+ (полный лог: ${LOG#"$MT/"})}"
  if [[ -n "$LOG" ]]; then
    echo "$summary" >>"$LOG" || true
  fi
  exit "$status"
}
trap on_exit EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP

git -C "$MT" fetch --quiet origin main
SHA="$(git -C "$MT" rev-parse --verify "${TARGET}^{commit}")"
SHORT="${SHA:0:9}"
mkdir -p "$LOG_DIR"
LOG="$LOG_DIR/prod-$SHORT-$(date -u +%Y%m%dT%H%M%SZ).log"

# Проверки до сборки и финальная сверка пишутся в тот же лог, что и сборка:
# раньше отказ грязного чекаута или capability оставлял только консоль (#2942).
echo "🚀 Прод-выкат $SHORT из ${WT} (DEPLOY=$DEPLOY)" | tee "$LOG"

# #3207: выкат обязан содержать живую ревизию. Сессия, дождавшаяся лока после
# чужого выката потомка, иначе тихо возвращала прод на своего предка, а итоговая
# сверка печатала успех — она сверяет прод с тем, что просили, а не с тем, что
# было. Сверка идёт до worktree и SSH: отказ и «уже выкачено» ничего не стоят.
# Ту же проверку повторяет гейт build-prod.sh — для его прямого запуска.
if [[ "$DEPLOY" == "1" ]]; then
  # Публикует только релизная сессия, пока у релиза есть владелец. Смотрим дерево,
  # из которого позвали скрипт: $MT — общий чекаут, метки владельца там нет.
  # shellcheck source=scripts/lib/release-owner.sh
  source "$SCRIPT_DIR/lib/release-owner.sh"
  if ! metravel_require_release_owner origin "$SCRIPT_DIR" "выкат на прод" 2>&1 | tee -a "$LOG"; then
    exit 1
  fi
  export MT_RELEASE_OWNER_CHECKED=1
  # Одна занятость прода на обе машины: второй выкат и операции на сервере ждут.
  # Берём до сверки с живой ревизией: пока ждали, она могла смениться. Флаг — до
  # вызова: сигнал во время ожидания bash обработает после него, метка уже стоит.
  PROD_BUSY=1
  if ! (cd "$SCRIPT_DIR" && node release-queue.js busy --wait --message "выкат web $SHORT") 2>&1 | tee -a "$LOG"; then
    PROD_BUSY=0
    echo "❌ Выкат $SHORT отклонён до сборки — прод не менялся" | tee -a "$LOG"
    exit 1
  fi
  live_status=0
  node "$SCRIPT_DIR/assert-deployable-source.js" --live-check-only "$SHA" --cwd "$MT" 2>&1 | tee -a "$LOG" || live_status=$?
  if [[ "$live_status" == "3" ]]; then
    exit 0
  fi
  if [[ "$live_status" != "0" ]]; then
    echo "❌ Выкат $SHORT отклонён до сборки — прод не менялся" | tee -a "$LOG"
    exit 1
  fi
fi

# #5375: committed binding is independent of the dirty operator checkout and
# can be checked before worktree setup or Metro. A green check is not release
# acceptance: the canonical allocator/archive/context/budget gates still run.
if ! node -e 'try { require(process.argv[1]).validateCommittedReleasePreflight(process.argv[2], process.argv[3]) } catch (error) { if (/^Unverified stable numeric release policy(?: \[([A-Z_]+) [a-f0-9]{9}(?: assistant-(?:off|on))?\])?$/.test(error?.message)) console.error(error.message); process.exitCode = 1 }' \
  "$SCRIPT_DIR/lib/granularNumericReleasePolicy.js" "$MT" "$SHA" 2>&1 | tee -a "$LOG"; then
  echo "❌ Unverified stable numeric release policy: $SHORT — отказ до сборки, прод не менялся. Передайте точный SHA владельцу линии #5353 на канонической машине для независимой проверки предыдущего опубликованного релиза и перепривязки политики; инструкция docs/GRANULAR_NUMERIC_RELEASE.md, #5375. Не удаляйте политику и не обходите гейты." | tee -a "$LOG"
  exit 1
fi
if [[ "$DEPLOY" == "1" ]]; then
  check_rsync_mkpath
fi

# Остаток предыдущего выката убираем только после проверки Git.
if [[ -L "$METRAVEL_METRO_CACHE_DIR" || ( -e "$METRAVEL_METRO_CACHE_DIR" && ! -d "$METRAVEL_METRO_CACHE_DIR" ) ]]; then
  echo "❌ Кэш Metro должен быть обычным каталогом: $METRAVEL_METRO_CACHE_DIR" | tee -a "$LOG"
  exit 1
fi
remove_worktree 2>&1 | tee -a "$LOG"
# Даже при ошибке post-checkout Git может оставить зарегистрированный worktree.
WORKTREE_CLEANUP=1
git -C "$MT" worktree add --detach --quiet "$WT" "$SHA"
# node_modules общий со всеми worktree репозитория; .env.* в git не лежат, а без
# них apply_env и адрес прод-хоста не найдутся. Симлинк, а не копия: секреты не
# размножаются по дереву.
ln -sfn "$MT/node_modules" "$WT/node_modules"
# Проверяем патчи целевой ревизии текущим инструментом, включая выкат старых SHA.
node "$SCRIPT_DIR/lib/installedPatches.js" "$WT" "$MT" "$SHA" 2>&1 | tee -a "$LOG"
for env_file in .env.prod .env.deploy; do
  ln -sfn "$MT/$env_file" "$WT/$env_file"
done

# #3292: слепок «похожих» лежит в репозитории и устаревает молча. Напоминание
# выкатывающему — строка ⚠️ проходит и тихий режим; выкат оно не останавливает,
# в сеть не ходит, а у коммита без проверки (откат на старую ревизию) молчит.
if [[ -f "$WT/scripts/ai-similar-age-warning.js" ]]; then
  node "$WT/scripts/ai-similar-age-warning.js" "$WT/public/assets/data/ai-similar.json" 2>&1 | tee -a "$LOG" || true
fi

if [[ "$DEPLOY" == "1" ]]; then
  check_prod_checkout_clean 2>&1 | tee -a "$LOG"
fi
# #3433: both wrapper modes measure the production SSR artifact. Missing,
# malformed or disabled capability refuses either mode before the build;
# build-only must never silently compare a static entry with the SSR byte pin.
if ! SSR_CAPABILITY="$(bash "$WT/scripts/web-ssr-publication.sh" capability 2> >(tee -a "$LOG" >&2))"; then
  echo '❌ Backend SSR: capability недоступна — сборка не начата' | tee -a "$LOG"
  exit 1
fi
echo "SSR capability: $SSR_CAPABILITY" >>"$LOG"
if ! node -e 'require(process.argv[1]).resolveDeployWebOutput(JSON.parse(process.argv[2]))' "$WT/scripts/lib/webOutput.js" "$SSR_CAPABILITY" 2>&1 | tee -a "$LOG"; then
  echo '❌ Backend SSR: capability не разрешает production SSR — сборка не начата' | tee -a "$LOG"
  exit 1
fi
# #5229: сборка, живые проверки и сторож выката идут впереди фоновых обходов прода.
export METRAVEL_PROD_LANE=deploy
export METRAVEL_WEB_OUTPUT=server EXPO_PUBLIC_WEB_RUNTIME_SSR=true EXPO_PUBLIC_QUEST_WEB_RUNTIME_SSR=true
echo "✅ Backend SSR готов: одинаковые входы production export (DEPLOY=$DEPLOY)" | tee -a "$LOG"
BUILD_STARTED_AT="$(date +%s)"
set +e
if [[ "${DEPLOY_QUIET:-0}" == "1" ]]; then
  (cd "$WT" && DEPLOY="$DEPLOY" ./build-prod.sh prod) 2>&1 | tee -a "$LOG" | grep --line-buffered -E "$QUIET_PATTERN"
  status=${PIPESTATUS[0]}
else
  (cd "$WT" && DEPLOY="$DEPLOY" ./build-prod.sh prod) 2>&1 | tee -a "$LOG"
  status=${PIPESTATUS[0]}
fi
set -e

if [[ "$status" != "0" && "${DEPLOY_QUIET:-0}" == "1" ]]; then
  echo "❌ build-prod.sh завершился с кодом $status — хвост лога:"
  tail -n 40 "$LOG"
fi

if [[ "$status" == "0" && "$DEPLOY" == "1" ]]; then
  # Ограниченный повтор и раздельный диагноз «не опубликован» / «хост не
  # ответил» — scripts/verify-live-release.sh (#2448).
  if ! bash "$SCRIPT_DIR/verify-live-release.sh" "$SHA" 2>&1 | tee -a "$LOG"; then
    status=1
  fi
fi

if [[ "$status" == "0" && "$DEPLOY" == "1" && -f "$WT/scripts/site-watch.js" ]]; then
  # Сторож сайта (#3249): быстрый прогон связности после выката. Только отчёт —
  # итог не меняет код выхода: живость релиза уже доказал verify-live-release.
  (cd "$MT" && node "$WT/scripts/site-watch.js" --post-deploy --sha "$SHA") 2>&1 | tee -a "$LOG" | grep --line-buffered -E '🛰|❌' || true
fi

exit "$status"
