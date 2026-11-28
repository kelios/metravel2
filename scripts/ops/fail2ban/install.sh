#!/usr/bin/env bash
# metravel (#3502): установка автобана веб-сканеров на прод-хосте. Запуск — root:
#   sudo bash ~/metravel-f2b-install/install.sh
# Идемпотентен: повторный запуск переустанавливает файлы и досеивает баны.
set -euo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
JAIL=metravel-nginx-scanner
OWNER_IPS=(31.182.203.53 2a0a:7d80:3:2::186)
STAMP=$(date -u +%Y%m%dT%H%M%SZ)

[[ $EUID -eq 0 ]] || { echo "нужен root: sudo bash $0" >&2; exit 1; }
command -v fail2ban-client >/dev/null || { echo "fail2ban не установлен" >&2; exit 1; }

echo "== 1. ignoreip в [DEFAULT] jail.local: текущий адрес владельца и IPv6 хоста"
if [[ -f /etc/fail2ban/jail.local ]]; then
  cp -a /etc/fail2ban/jail.local "/etc/fail2ban/jail.local.bak-3502-$STAMP"
  for ip in "${OWNER_IPS[@]}"; do
    if ! grep -Eq "^ignoreip\s*=.*(^|\s)${ip//./\\.}(\s|$)" /etc/fail2ban/jail.local; then
      sed -i -E "0,/^ignoreip\s*=/{s|^(ignoreip\s*=.*)$|\1 ${ip}|}" /etc/fail2ban/jail.local
    fi
  done
  grep -E '^ignoreip' /etc/fail2ban/jail.local
fi

echo "== 2. файлы фильтра, jail, синхронизатора и таймера"
install -m 0644 "$SRC/filter.d/$JAIL.conf" "/etc/fail2ban/filter.d/$JAIL.conf"
install -m 0644 "$SRC/jail.d/$JAIL.conf" "/etc/fail2ban/jail.d/$JAIL.conf"
install -m 0755 "$SRC/metravel-f2b-nginx-logpath.sh" /usr/local/sbin/metravel-f2b-nginx-logpath
install -m 0644 "$SRC/systemd/metravel-f2b-nginx-logpath.service" /etc/systemd/system/
install -m 0644 "$SRC/systemd/metravel-f2b-nginx-logpath.timer" /etc/systemd/system/
METRAVEL_F2B_NO_RELOAD=1 /usr/local/sbin/metravel-f2b-nginx-logpath
logpath=$(sed -n 's/^logpath = //p' "/etc/fail2ban/jail.d/$JAIL.local")

echo "== 3. проверка фильтра на текущем логе nginx"
fail2ban-regex "$logpath" "/etc/fail2ban/filter.d/$JAIL.conf" | grep -E 'Failregex:|Ignoreregex:|Lines:'

echo "== 4. проверка конфигурации и перезагрузка fail2ban"
fail2ban-client -t
fail2ban-client reload
systemctl daemon-reload
systemctl enable --now metravel-f2b-nginx-logpath.timer
sleep 2
fail2ban-client status "$JAIL"

echo "== 5. первичный бан: адреса с ≥3 запросами сканера в текущем логе"
ignore_re='^(127\.|172\.(1[6-9]|2[0-9]|3[01])\.|192\.168\.|::1$|31\.182\.203\.53$|31\.182\.200\.176$|2a0a:7d80:3:2::186$)'
mapfile -t seed < <(fail2ban-regex -o '<ip>' "$logpath" "/etc/fail2ban/filter.d/$JAIL.conf" 2>/dev/null \
  | sort | uniq -c | awk '$1 >= 3 {print $2}' | grep -Ev "$ignore_re" || true)
echo "кандидатов: ${#seed[@]}"
if (( ${#seed[@]} > 0 )); then
  fail2ban-client set "$JAIL" banip "${seed[@]}"
fi

echo "== 6. итог"
fail2ban-client status "$JAIL"
nft list ruleset | grep -E 'f2b-nginx-scanner|addr-set-nginx-scanner' | head -6 || true
systemctl list-timers metravel-f2b-nginx-logpath.timer --no-pager | head -3
echo "DONE #3502"
