# shellcheck shell=sh
# Кто сейчас ведёт релиз. Подключается хуками githooks/* и scripts/deploy-prod.sh.
#
# Владелец — ref `refs/release/owner` на origin, поэтому его видят обе машины.
# Тот же sha релизный worktree хранит в `refs/worktree/release-owner`: ref'ы
# `refs/worktree/*` принадлежат одному рабочему дереву, соседнее их не видит.
# Ставит и снимает оба — `node scripts/release-queue.js claim|release`.
#
# metravel_release_owner_state <remote> [<каталог>] печатает:
#   free     владельца нет — действует прежний порядок, запрет выключен
#   mine     владелец — это рабочее дерево
#   other    владелец — другое рабочее дерево
#   unknown  origin не ответил, владелец неизвестен
metravel_release_owner_state() {
  _mro_dir="${2:-.}"
  if ! _mro_line=$(git -C "$_mro_dir" ls-remote "$1" refs/release/owner 2>/dev/null); then
    echo unknown
    return 0
  fi
  _mro_remote=$(printf '%s\n' "$_mro_line" | cut -f1)
  if [ -z "$_mro_remote" ]; then
    echo free
    return 0
  fi
  _mro_local=$(git -C "$_mro_dir" rev-parse --verify --quiet refs/worktree/release-owner 2>/dev/null || :)
  if [ "$_mro_local" = "$_mro_remote" ]; then echo mine; else echo other; fi
}

# metravel_require_release_owner <remote> <каталог> <что делаем> — 0, если можно.
metravel_require_release_owner() {
  case "$(metravel_release_owner_state "$1" "$2")" in
    free | mine) return 0 ;;
    unknown)
      echo "❌ $3: origin не ответил, владелец релиза неизвестен. Проверь сеть и повтори." >&2
      ;;
    *)
      echo "❌ $3 делает только релизная сессия (docs/RULES.md → «Delivery-owner handoff across sessions»)." >&2
      echo "   Сдай работу из worktree задачи: node scripts/release-queue.js submit <имя> --tasks <id> --message \"<сообщение коммита>\"" >&2
      echo "   Очередь и текущий владелец: node scripts/release-queue.js list" >&2
      ;;
  esac
  return 1
}
