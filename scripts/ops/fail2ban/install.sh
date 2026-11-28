#!/usr/bin/env bash
# metravel (#3502): установка автобана веб-сканеров на прод-хосте. Запуск — root,
# аргумент — текущий публичный адрес владельца (его печатает
# scripts/enable-prod-nginx-scanner-ban.sh; в репозитории адрес не хранится):
#   sudo bash ~/metravel-f2b-install/install.sh <адрес владельца>
# Идемпотентен: повторный запуск переустанавливает файлы и досеивает баны.
# Всё сначала собирается и проверяется `fail2ban-client -t` на копии
# /etc/fail2ban; в боевой каталог попадает только прошедший проверку конфиг.
set -Eeuo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
JAIL=metravel-nginx-scanner
ETC=/etc/fail2ban
OWNER_IP=${1:-}

fail() { echo "❌ $*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || fail "нужен root: sudo bash $0 <адрес владельца>"
command -v fail2ban-client >/dev/null || fail "fail2ban не установлен"
command -v python3 >/dev/null || fail "нужен python3"
[[ -n "$OWNER_IP" ]] || fail "нужен адрес владельца: sudo bash $0 <адрес>"
python3 -c 'import ipaddress, sys; ipaddress.ip_address(sys.argv[1])' "$OWNER_IP" 2>/dev/null \
  || fail "не IP-адрес: $OWNER_IP"

STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT
cp -a "$ETC/." "$STAGE/"

echo "== 1. ignoreip в [DEFAULT] jail.local: адрес владельца $OWNER_IP"
[[ -f "$STAGE/jail.local" ]] || fail "нет $ETC/jail.local"
# Правится первая строка ignoreip именно секции [DEFAULT]; адрес дописывается,
# только если его там ещё нет отдельным словом. Нет строки или в ней
# комментарий — стоп: угадывать формат чужого конфига нельзя.
awk -v ip="$OWNER_IP" '
  /^[ \t]*\[/ { sec = $0; gsub(/[ \t]/, "", sec) }
  sec == "[DEFAULT]" && !done && /^ignoreip[ \t]*=/ {
    done = 1
    if ($0 ~ /[#;]/) exit 4
    rest = $0; sub(/^ignoreip[ \t]*=/, "", rest)
    n = split(rest, w, /[ \t]+/); found = 0
    for (i = 1; i <= n; i++) if (w[i] == ip) found = 1
    if (!found) $0 = $0 " " ip
  }
  { print }
  END { if (!done) exit 3 }
' "$ETC/jail.local" > "$STAGE/jail.local" \
  || fail "в [DEFAULT] jail.local нет строки ignoreip без комментария — допиши адрес вручную"
grep -E '^ignoreip' "$STAGE/jail.local"

echo "== 2. файлы фильтра, jail и путь лога nginx (в копии конфига)"
install -m 0644 "$SRC/filter.d/$JAIL.conf" "$STAGE/filter.d/$JAIL.conf"
install -m 0644 "$SRC/jail.d/$JAIL.conf" "$STAGE/jail.d/$JAIL.conf"
rm -f "$STAGE/jail.d/$JAIL.local"
METRAVEL_F2B_LOCAL="$STAGE/jail.d/$JAIL.local" METRAVEL_F2B_NO_RELOAD=1 \
  bash "$SRC/metravel-f2b-nginx-logpath.sh"
logpath=$(sed -n 's/^logpath = //p' "$STAGE/jail.d/$JAIL.local")
[[ -n "$logpath" && -f "$logpath" ]] || fail "не найден json-лог контейнера nginx — он запущен?"

echo "== 3. проверка фильтра на текущем логе nginx"
fail2ban-regex "$logpath" "$STAGE/filter.d/$JAIL.conf" | grep -E 'Failregex:|Ignoreregex:|Lines:'

echo "== 4. проверка собранного конфига"
fail2ban-client -c "$STAGE" -t

echo "== 5. установка и перезагрузка fail2ban"
if ! cmp -s "$STAGE/jail.local" "$ETC/jail.local"; then
  cp -a "$ETC/jail.local" "$ETC/jail.local.bak-3502-$(date -u +%Y%m%dT%H%M%SZ)"
  cat "$STAGE/jail.local" > "$ETC/jail.local"
fi
install -m 0644 "$STAGE/filter.d/$JAIL.conf" "$ETC/filter.d/$JAIL.conf"
install -m 0644 "$STAGE/jail.d/$JAIL.conf" "$ETC/jail.d/$JAIL.conf"
install -m 0644 "$STAGE/jail.d/$JAIL.local" "$ETC/jail.d/$JAIL.local"
install -m 0755 "$SRC/metravel-f2b-nginx-logpath.sh" /usr/local/sbin/metravel-f2b-nginx-logpath
install -m 0644 "$SRC/systemd/metravel-f2b-nginx-logpath.service" /etc/systemd/system/
install -m 0644 "$SRC/systemd/metravel-f2b-nginx-logpath.timer" /etc/systemd/system/
install -d -m 0755 /etc/systemd/system/fail2ban.service.d
install -m 0644 "$SRC/systemd/fail2ban.service.d/$JAIL.conf" /etc/systemd/system/fail2ban.service.d/
systemctl daemon-reload
fail2ban-client reload
systemctl enable --now metravel-f2b-nginx-logpath.timer
sleep 2
fail2ban-client status "$JAIL"

echo "== 6. первичный бан: адреса с ≥3 запросами сканера за всю историю лога nginx"
# Список своих адресов — ровно тот, что действует в jail: `banip` ignoreip не
# проверяет и забанил бы и своих.
mapfile -t ignore < <(fail2ban-client get "$JAIL" ignoreip | sed -n 's/^[|`]- //p')
(( ${#ignore[@]} > 0 )) || fail "не прочитан ignoreip jail'а — первичный бан пропущен"
# Вся история, а не только текущий файл: json-file Docker ротирует лог
# (-json.log.1…), и после ротации текущий файл держит лишь последние часы —
# первая установка 28.11.2026 так увидела 39 тыс. строк из 350 тыс. `docker logs`
# отдаёт все сохранённые файлы; строки заворачиваются в формат json-file.
history=$(mktemp)
trap 'rm -rf "$STAGE"; rm -f "$history"' EXIT
# Тот же контейнер, что у jail'а: id берётся из его logpath (…/containers/<id>/<id>-json.log).
container=$(basename "$(dirname "$logpath")")
[[ -n "$container" ]] || fail "не определён контейнер nginx по logpath — первичный бан пропущен"
docker logs "$container" 2>/dev/null | python3 -c '
import json, sys
for line in sys.stdin:
    sys.stdout.write(json.dumps({"log": line, "stream": "stdout", "time": "1970-01-01T00:00:00Z"}, separators=(",", ":"), ensure_ascii=False) + "\n")
' > "$history" || fail "docker logs $container не прочитан — первичный бан пропущен (jail уже установлен)"
echo "строк в истории: $(wc -l < "$history")"
mapfile -t seed < <(fail2ban-regex -o ip "$history" "$ETC/filter.d/$JAIL.conf" \
  | sort | uniq -c | awk '$1 >= 3 {print $2}' \
  | python3 -c '
import ipaddress, sys
nets = []
for n in sys.argv[1:]:
    try:
        nets.append(ipaddress.ip_network(n, strict=False))
    except ValueError:
        pass
for line in sys.stdin:
    try:
        a = ipaddress.ip_address(line.strip())
    except ValueError:
        continue
    if not any(a.version == n.version and a in n for n in nets):
        print(a)
' "${ignore[@]}")
echo "кандидатов: ${#seed[@]}"
if (( ${#seed[@]} > 0 )); then
  fail2ban-client set "$JAIL" banip "${seed[@]}"
fi

# Самолечение: баны, попавшие в ignoreip позже (новая сеть в исключениях), снимаются.
mapfile -t banned < <(fail2ban-client get "$JAIL" banip 2>/dev/null | tr ' ' '\n' | grep -v '^$' || true)
mapfile -t unban < <(printf '%s\n' "${banned[@]}" | python3 -c '
import ipaddress, sys
nets = []
for n in sys.argv[1:]:
    try:
        nets.append(ipaddress.ip_network(n, strict=False))
    except ValueError:
        pass
for line in sys.stdin:
    try:
        a = ipaddress.ip_address(line.strip())
    except ValueError:
        continue
    if any(a.version == n.version and a in n for n in nets):
        print(a)
' "${ignore[@]}")
if (( ${#unban[@]} > 0 )); then
  echo "снимаю баны с адресов из ignoreip: ${unban[*]}"
  fail2ban-client set "$JAIL" unbanip "${unban[@]}"
fi

echo "== 7. итог"
fail2ban-client status "$JAIL"
nft list ruleset 2>/dev/null | grep -E 'addr6?-set-nginx-scanner' | head -8 || true
systemctl list-timers metravel-f2b-nginx-logpath.timer --no-pager | head -3
echo "DONE #3502"
