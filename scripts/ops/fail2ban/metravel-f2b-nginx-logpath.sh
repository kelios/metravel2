#!/usr/bin/env bash
# metravel (#3502): держит logpath jail'а metravel-nginx-scanner на текущем
# json-логе контейнера nginx. Контейнер при пересоздании получает новый id —
# без этой сверки jail молча перестал бы видеть логи.
set -euo pipefail

JAIL=metravel-nginx-scanner
LOCAL=/etc/fail2ban/jail.d/${JAIL}.local
CONTAINER_RE='^metravel[-_]nginx[-_]1$'

name=$(docker ps --format '{{.Names}}' | grep -E "$CONTAINER_RE" | head -1 || true)
if [[ -z "$name" ]]; then
  echo "metravel-f2b-nginx-logpath: контейнер nginx не запущен, пропуск" >&2
  exit 0
fi
logpath=$(docker inspect -f '{{.LogPath}}' "$name")
if [[ -z "$logpath" || ! -f "$logpath" ]]; then
  echo "metravel-f2b-nginx-logpath: нет файла лога у $name ($logpath)" >&2
  exit 1
fi

want="[${JAIL}]
logpath = ${logpath}"
if [[ -f "$LOCAL" ]] && [[ "$(cat "$LOCAL")" == "$want" ]]; then
  exit 0
fi

printf '%s\n' "$want" > "$LOCAL.tmp"
mv "$LOCAL.tmp" "$LOCAL"
if [[ "${METRAVEL_F2B_NO_RELOAD:-0}" == "1" ]]; then
  echo "metravel-f2b-nginx-logpath: $JAIL → $logpath (без reload)"
  exit 0
fi
if fail2ban-client ping >/dev/null 2>&1; then
  if fail2ban-client status "$JAIL" >/dev/null 2>&1; then
    fail2ban-client reload "$JAIL"
  else
    fail2ban-client reload
  fi
fi
echo "metravel-f2b-nginx-logpath: $JAIL → $logpath"
