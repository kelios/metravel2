#!/usr/bin/env bash
# Migrate only the verified daily IndexNow job. Keep its original script intact.
set -euo pipefail
case "${1:-}" in
  install|check|rollback) ;;
  *) echo 'Usage: enable-prod-indexnow.sh install|check|rollback' >&2; exit 2 ;;
esac
dir="$(cd "$(dirname "$0")" && pwd)"
source "$dir/deploy-target.sh"
require_deploy_target >/dev/null
source64="$(base64 < "$dir/indexnow_daily.py" | tr -d '\n')"
[[ -n "$source64" ]]
{
  printf 'mode=%q\nrepo=%q\n' "$1" "$PROD_REMOTE_DIR"
  printf 'source64=%q\n' "$source64"
  cat <<'REMOTE'
set -euo pipefail
umask 077
cd "$HOME"
state="$HOME/.metravel-indexnow"
old="30 9 * * * /usr/bin/python3 $HOME/indexnow_daily.py >> $HOME/indexnow_daily.log 2>&1"
new="*/10 * * * * /usr/bin/python3 $state/indexnow_daily.py run >> $HOME/indexnow_daily.log 2>&1"
[[ "$(realpath "$repo")" == "$HOME/metravel" && ! -L "$state" && ! -L indexnow_daily.log ]]
status="$(git -C "$repo" status --short)"
[[ -z "$status" || "$status" == '?? dump.sql' ]]
if git -C "$repo" ls-files --error-unmatch -- .metravel-indexnow >/dev/null 2>&1; then exit 1; fi
[[ -f indexnow_daily.py && ! -L indexnow_daily.py ]]
before="$(crontab -l)"
[[ "$(grep -ic indexnow <<<"$before")" == 1 ]]
if [[ "$mode" == install ]]; then
  grep -Fxq "$old" <<<"$before"
  mkdir "$state"
  printf '%s\n' "$old" > "$state/previous.cron"
  cp indexnow_daily.py "$state/previous.py"
  sed -nE "s/^KEY *= *['\"]([a-zA-Z0-9-]{8,128})['\"]$/\\1/p" indexnow_daily.py > "$state/key"
  printf %s "$source64" | base64 -d > "$state/indexnow_daily.py"
  /usr/bin/python3 "$state/indexnow_daily.py" init
  [[ -s "$state/snapshot.json" ]]
  /usr/bin/python3 "$state/indexnow_daily.py" check
  from="$old"; to="$new"
else
  grep -Fxq "$new" <<<"$before"
  if [[ "$mode" == check ]]; then
    printf %s "$source64" | base64 -d | cmp - "$state/indexnow_daily.py"
    /usr/bin/python3 "$state/indexnow_daily.py" check
    exit
  fi
  cmp "$state/previous.py" indexnow_daily.py
  grep -Fxq "$old" "$state/previous.cron"
  from="$new"; to="$old"
fi
after="$(awk -v from="$from" -v to="$to" '$0 == from {$0 = to} {print}' <<<"$before")"
[[ "$before" != "$after" && "$(crontab -l)" == "$before" ]]
crontab - <<<"$after"
[[ "$(crontab -l)" == "$after" ]]
echo "IndexNow $mode verified"
REMOTE
} | ssh -o BatchMode=yes -o ConnectTimeout=15 "$PROD_SSH_TARGET" bash -s
