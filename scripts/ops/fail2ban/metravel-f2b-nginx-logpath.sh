#!/usr/bin/env bash
# metravel (#3502): держит logpath jail'а metravel-nginx-scanner на текущем
# json-логе контейнера nginx. Контейнер при пересоздании получает новый id —
# без этой сверки jail молча перестал бы видеть логи.
#
# .local включает jail только вместе с существующим файлом лога. Если файла
# больше нет (контейнер удалён) и нового не найти, jail выключается: logpath
# без файла в fail2ban 1.0.2 валит разбор всего конфига, и при старте сервиса
# не поднялись бы и sshd-jail'ы.
#
#   metravel-f2b-nginx-logpath            # таймер: сверка с docker и reload
#   metravel-f2b-nginx-logpath --offline  # ExecStartPre fail2ban: без docker и reload
# METRAVEL_F2B_NO_RELOAD=1 — записать без reload; METRAVEL_F2B_LOCAL — другой путь .local.
set -euo pipefail

JAIL=metravel-nginx-scanner
LOCAL=${METRAVEL_F2B_LOCAL:-/etc/fail2ban/jail.d/${JAIL}.local}
CONTAINER_RE='^metravel[-_]nginx[-_]1$'
OFFLINE=0
[[ "${1:-}" == "--offline" ]] && OFFLINE=1
NO_RELOAD=${METRAVEL_F2B_NO_RELOAD:-0}
(( OFFLINE )) && NO_RELOAD=1

current=""
if [[ -f "$LOCAL" ]]; then
  current=$(sed -n 's/^logpath = //p' "$LOCAL")
fi

logpath=""
if (( ! OFFLINE )); then
  name=$(docker ps --format '{{.Names}}' 2>/dev/null | grep -E "$CONTAINER_RE" | head -1 || true)
  if [[ -n "$name" ]]; then
    logpath=$(docker inspect -f '{{.LogPath}}' "$name" 2>/dev/null || true)
  fi
fi

if [[ -n "$logpath" && -f "$logpath" ]]; then
  want="[${JAIL}]
enabled = true
logpath = ${logpath}"
elif [[ -n "$current" && -f "$current" ]]; then
  # Контейнер остановлен или docker недоступен, но прежний лог на месте — не трогаем.
  exit 0
else
  # Лога нет — jail выключен до появления контейнера.
  logpath=""
  want="[${JAIL}]
enabled = false"
fi

if [[ -f "$LOCAL" ]] && [[ "$(cat "$LOCAL")" == "$want" ]]; then
  exit 0
fi

printf '%s\n' "$want" > "$LOCAL.tmp"
mv "$LOCAL.tmp" "$LOCAL"
echo "metravel-f2b-nginx-logpath: $JAIL → ${logpath:-выключен, лог nginx не найден}"
if [[ "$NO_RELOAD" == "1" ]]; then
  exit 0
fi
if fail2ban-client ping >/dev/null 2>&1; then
  if [[ -n "$logpath" ]] && fail2ban-client status "$JAIL" >/dev/null 2>&1; then
    fail2ban-client reload "$JAIL"
  else
    # Полный reload и поднимает впервые включённый jail, и останавливает выключенный.
    fail2ban-client reload
  fi
fi
