#!/bin/bash
# Автобан веб-сканеров на прод-хосте (борд #3502): fail2ban-jail metravel-nginx-scanner
# по json-логу контейнера nginx, бан навсегда (3 запроса путей сканера за сутки).
#
#     bash scripts/enable-prod-nginx-scanner-ban.sh          # залить файлы и показать команду установки
#     bash scripts/enable-prod-nginx-scanner-ban.sh --test   # залить и прогнать фильтр по текущему логу (без root)
#
# Установка требует root: файлы кладутся в ~/metravel-f2b-install/, команду
# `ssh -t <host> 'sudo bash ~/metravel-f2b-install/install.sh'` выполняет владелец
# (пароль sudo вводится в его терминале). Источник файлов — scripts/ops/fail2ban/.
# Документация: docs/ops/security-report.md → «Автобан веб-сканеров».

set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=./deploy-target.sh
source "${SCRIPT_DIR}/deploy-target.sh"
require_deploy_target >/dev/null

SRC="${SCRIPT_DIR}/ops/fail2ban"
REMOTE_DIR='metravel-f2b-install'

ssh "$PROD_SSH_TARGET" "rm -rf ~/${REMOTE_DIR} && mkdir -p ~/${REMOTE_DIR}" </dev/null
scp -q -r "$SRC/." "$PROD_SSH_TARGET:${REMOTE_DIR}/"
echo "Файлы залиты в ~/${REMOTE_DIR} на ${PROD_SSH_TARGET}"

if [[ "${1:-}" == "--test" ]]; then
  ssh "$PROD_SSH_TARGET" bash -s <<REMOTE
set -e
docker logs metravel-nginx-1 2>/dev/null | python3 -c '
import sys, json
for line in sys.stdin:
    sys.stdout.write(json.dumps({"log": line, "stream": "stdout", "time": "1970-01-01T00:00:00Z"}, separators=(",", ":"), ensure_ascii=False) + "\n")
' > /tmp/metravel-f2b-sample.log
fail2ban-regex /tmp/metravel-f2b-sample.log ~/${REMOTE_DIR}/filter.d/metravel-nginx-scanner.conf | grep -E 'Failregex:|Ignoreregex:|Lines:'
rm -f /tmp/metravel-f2b-sample.log
REMOTE
fi

echo
echo "Установка (root, пароль sudo вводит владелец):"
echo "  ssh -t ${PROD_SSH_TARGET} 'sudo bash ~/${REMOTE_DIR}/install.sh'"
