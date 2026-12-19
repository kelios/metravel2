# shellcheck shell=bash
# Один поиск rsync с ключом --mkpath для выката (scripts/deploy-prod.sh) и
# окружения сборок (scripts/use-node.sh), #4378.
#
# Стадия `stage` заливает кандидата командой `rsync --mkpath`
# (scripts/web-ssr-publication.sh), а ключ знает только GNU rsync 3.2.3+. На
# macOS `/usr/bin/rsync` — openrsync без него, а неинтерактивная оболочка агента
# ставит `/usr/bin` раньше Homebrew. Пригодность проверяется по `--help`, а не по
# имени каталога или строке версии.
#
# Места после PATH задаёт DEPLOY_RSYNC_CANDIDATES (через пробел; так их
# подменяют тесты), по умолчанию — Homebrew на Apple Silicon и на Intel.

mkpath_rsync_candidates() {
  printf '%s' "${DEPLOY_RSYNC_CANDIDATES:-/opt/homebrew/bin/rsync /usr/local/bin/rsync}"
}

rsync_has_mkpath() {
  local help
  # Вывод в переменную, а не в `grep -q`: при pipefail ранний выход grep дал бы
  # ложный отказ по SIGPIPE.
  help="$("$1" --help 2>&1 || true)"
  [[ "$help" == *"--mkpath"* ]]
}

# Печатает путь к первому rsync с --mkpath: сначала тот, что в PATH, затем
# mkpath_rsync_candidates. Код 1 — пригодного нет. IFS вызывающего скрипта не
# важен: список делится по пробелу здесь же.
find_mkpath_rsync() {
  local candidate
  local -a candidates=()
  IFS=' ' read -r -a candidates <<< "$(mkpath_rsync_candidates)"
  for candidate in "$(command -v rsync || true)" ${candidates[@]+"${candidates[@]}"}; do
    [[ -n "$candidate" && -x "$candidate" ]] || continue
    if rsync_has_mkpath "$candidate"; then
      printf '%s\n' "$candidate"
      return 0
    fi
  done
  return 1
}
