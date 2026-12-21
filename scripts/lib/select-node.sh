# shellcheck shell=sh
# Ставит в начало PATH тот Node, который требует проект (>=22.13.1 <23).
#
# Общий для git-хуков (`/bin/sh`) и `scripts/use-node.sh` (bash), поэтому только
# POSIX. Подключение:
#
#     . "<repo>/scripts/lib/select-node.sh"
#     metravel_select_node "<repo>" || exit 1
#
# Зачем: хук наследует PATH той оболочки, из которой запущен `git commit`. В
# неинтерактивной оболочке агента или GUI nvm не подгружен, и первым находится
# системный Node 20 (или сломанный Homebrew-keg, который падает на dyld). Тогда
# `check:fast` останавливается на `ensure-node-version.js`, хотя Node 22 на
# машине есть.
#
# Поиск версии не дублируется: подходящий каталог выбирает
# `ensure-node-version.js --print-bin-dir`, проверяя реальным `node -v`. Здесь
# только находим, чем этот скрипт запустить, если `node` из PATH не стартует.

_metravel_prepend_path() {
  case ":$PATH:" in
    *":$1:"*) PATH="$(printf '%s' "$PATH" | tr ':' '\n' | grep -vxF "$1" | paste -sd: -)" ;;
  esac
  PATH="$1:$PATH"
  export PATH
}

metravel_select_node() {
  _msn_check="$1/scripts/ensure-node-version.js"

  # В подоболочке: иначе шелл сам печатает «Abort trap» упавшего на dyld Node.
  if (node "$_msn_check"; exit $?) >/dev/null 2>&1; then
    unset _msn_check
    return 0
  fi

  # Любой запускающийся Node подходит, чтобы выполнить сам скрипт проверки.
  _msn_runner=""
  if (node -v; exit $?) >/dev/null 2>&1; then
    _msn_runner=node
  else
    for _msn_candidate in \
      "${NVM_DIR:-$HOME/.nvm}"/versions/node/*/bin/node \
      /opt/homebrew/opt/node*/bin/node \
      /usr/local/opt/node*/bin/node \
      /usr/local/bin/node \
      /opt/homebrew/bin/node; do
      if [ -x "$_msn_candidate" ] && ("$_msn_candidate" -v; exit $?) >/dev/null 2>&1; then
        _msn_runner=$_msn_candidate
        break
      fi
    done
  fi

  _msn_bin=""
  if [ -n "$_msn_runner" ]; then
    _msn_bin=$("$_msn_runner" "$_msn_check" --print-bin-dir 2>/dev/null) || _msn_bin=""
  fi

  if [ -n "$_msn_bin" ] && [ -x "$_msn_bin/node" ]; then
    _metravel_prepend_path "$_msn_bin"
    echo "select-node: Node $(node -v) из $_msn_bin"
    unset _msn_check _msn_runner _msn_candidate _msn_bin
    return 0
  fi

  if [ -n "$_msn_runner" ]; then
    "$_msn_runner" "$_msn_check" >&2 || true
  else
    echo "select-node: ни один Node не запускается; поставь Node 22 (nvm install)" >&2
  fi
  unset _msn_check _msn_runner _msn_candidate _msn_bin
  return 1
}
