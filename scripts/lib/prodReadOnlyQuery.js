'use strict'
// Read-only SQL на прод-базе по ssh — общий путь отчётов, которым мало
// staff-агрегатов API (#2061 воронка, #3834 атрибуция попыток к версии шага).
// Адрес сервера и резолв контейнера — scripts/deploy-target.sh; сессия psql
// переведена в READ ONLY до первого запроса.

const path = require('path')
const { spawnSyncWithStdin } = require('./runSyncWithStdin')

const ROOT = path.resolve(__dirname, '..', '..')
const DB_SERVICE = 'metravel-gis'
const SSH_TIMEOUT_MS = 120000

/**
 * Тело удалённого скрипта для `ssh … bash -s`: резолв контейнера базы и psql с
 * SQL в собственном heredoc. docker читает heredoc, а не stdin ssh, поэтому
 * остаток скрипта не проглатывается (правило scripts/deploy-target.sh).
 */
function buildRemoteScript(sql, { heredoc }) {
  if (sql.split('\n').some((line) => line.trim() === heredoc)) {
    throw new Error(
      `buildRemoteScript: SQL содержит строку-ограничитель ${heredoc}`,
    )
  }
  return `db="$(metravel_resolve_container ${DB_SERVICE})" || exit 1
docker exec -i "$db" sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -X -q -tA -v ON_ERROR_STOP=1' <<'${heredoc}'
SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY;
${sql}
${heredoc}
`
}

/** Выполняет SQL на проде и возвращает разобранный JSON-документ (одна строка psql). */
function runProdQuery(sql, { heredoc }) {
  const result = spawnSyncWithStdin(
    'bash',
    [
      '-c',
      'source scripts/deploy-target.sh && require_deploy_target >/dev/null && ' +
        '{ metravel_container_remote_snippet; cat; } | ' +
        'ssh -o ConnectTimeout=20 -o BatchMode=yes "$PROD_SSH_TARGET" bash -s',
    ],
    {
      cwd: ROOT,
      input: buildRemoteScript(sql, { heredoc }),
      encoding: 'utf8',
      timeout: SSH_TIMEOUT_MS,
    },
  )
  if (result.error) throw new Error(`ssh не отработал: ${result.error.message}`)
  if (result.status !== 0) {
    throw new Error(
      `прод-база недоступна (exit ${result.status}): ${String(result.stderr).trim()}`,
    )
  }
  const text = String(result.stdout).trim()
  try {
    return JSON.parse(text)
  } catch {
    throw new Error(`база ответила не JSON-документом: ${text.slice(0, 200)}`)
  }
}

module.exports = { buildRemoteScript, runProdQuery }
