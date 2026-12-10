// #3846: готовность локального стека к первой runtime-пробе (docs/WORKFLOW_OPERATIONS.md §3.0).
// Ловит то, что «сайт открылся» скрывает: порт бэкенда занят опубликованным
// docker-контейнером вместо runserver с хоста, API отвечает 500, в общей локальной
// базе есть неприменённые миграции, checkout бэкенда отстал от origin/master.
const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const REPO_ROOT = path.resolve(__dirname, '..')
const DEFAULT_API_URL = 'http://localhost:8000'
const DEFAULT_BACKEND_DIR = path.join(REPO_ROOT, '..', 'metravel-backend')
// Опубликованный порт docker на маке слушает не python, а проброс colima/Docker Desktop.
const DOCKER_FORWARDERS = /^(?:ssh|com\.docke|vpnkit|limactl|docker-pr)/

function run(command, args, options = {}) {
  const result = (options.spawn || spawnSync)(command, args, { cwd: options.cwd, encoding: 'utf8', timeout: options.timeout || 120_000 })
  return { status: result.error ? -1 : result.status, stdout: String(result.stdout || ''), stderr: String(result.stderr || result.error?.message || '') }
}

/** Команды процессов, слушающих порт, из `lsof -Fc`. */
function parseListenerCommands(lsofOutput) {
  return [...new Set(String(lsofOutput).split('\n').filter(line => line.startsWith('c')).map(line => line.slice(1).trim()).filter(Boolean))]
}

function classifyPortOwner(commands, containers) {
  if (commands.length === 0) return { ok: false, code: 'PORT_FREE', detail: 'порт никто не слушает: бэкенд не запущен (run-backend.sh)' }
  if (containers.length > 0 || commands.some(command => DOCKER_FORWARDERS.test(command))) {
    const owner = containers.length > 0 ? `docker-контейнер ${containers.join(', ')}` : `проброс docker (${commands.join(', ')})`
    return { ok: false, code: 'PORT_DOCKER_CONTAINER', detail: `порт опубликован: ${owner}, а не runserver с хоста. Чужой контейнер не трогать без нужды — поднять бэкенд на свободном порту: bash /Users/juliasavran/Sites/metravel/run-backend.sh 127.0.0.1:8010` }
  }
  if (!commands.some(command => /^python/i.test(command))) return { ok: false, code: 'PORT_UNKNOWN_OWNER', detail: `порт слушает ${commands.join(', ')}, а не python runserver` }
  return { ok: true }
}

/** Неприменённые миграции из `showmigrations --plan`: строки `[ ]  app.0001_name`. */
function unappliedMigrations(planOutput) {
  return String(planOutput).split('\n').map(line => line.match(/^\[ \]\s+(\S+)/)?.[1]).filter(Boolean)
}

/** Текст исключения со страницы ошибки Django (DEBUG=True), без HTML. */
function djangoErrorSummary(body) {
  const text = String(body)
  const value = text.match(/class="exception_value">([^<]*)/)?.[1] || text.match(/<title>([^<]*)<\/title>/)?.[1] || ''
  return value.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/\s+/g, ' ').trim().slice(0, 200)
}

function readEnvValue(envText, key) {
  return String(envText).match(new RegExp(`^${key}=(.*)$`, 'm'))?.[1]?.trim() ?? null
}

async function inspectLocalStack(options = {}) {
  const apiUrl = options.apiUrl || DEFAULT_API_URL
  const backendDir = options.backendDir || DEFAULT_BACKEND_DIR
  const port = new URL(apiUrl).port || '80'
  const errors = []
  const notes = []

  const lsof = run('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fc'], options)
  const docker = run('docker', ['ps', '--filter', `publish=${port}`, '--format', '{{.Names}}'], options)
  const containers = docker.status === 0 ? docker.stdout.split('\n').map(line => line.trim()).filter(Boolean) : []
  const owner = classifyPortOwner(parseListenerCommands(lsof.stdout), containers)
  if (!owner.ok) errors.push({ code: owner.code, detail: `:${port} — ${owner.detail}` })

  try {
    const response = await (options.fetch || fetch)(new URL('/api/travels/', apiUrl), { signal: AbortSignal.timeout(30_000) })
    if (response.status !== 200) {
      const reason = djangoErrorSummary(await response.text())
      errors.push({ code: 'API_NOT_200', detail: `${apiUrl}/api/travels/ → ${response.status}${reason ? `: ${reason}` : ''}` })
    }
  } catch (error) {
    errors.push({ code: 'API_UNREACHABLE', detail: `${apiUrl}/api/travels/: ${error.message}` })
  }

  const plan = run('bash', ['-c', 'set -a && . ./local_env.sh >/dev/null && set +a && .venv/bin/python manage.py showmigrations --plan'], { ...options, cwd: backendDir })
  if (plan.status !== 0) {
    errors.push({ code: 'MIGRATIONS_UNKNOWN', detail: `showmigrations не выполнился в ${backendDir}: ${plan.stderr.trim().split('\n').pop()}` })
  } else {
    const pending = unappliedMigrations(plan.stdout)
    if (pending.length > 0) errors.push({ code: 'MIGRATIONS_UNAPPLIED', detail: `${pending.length} неприменённых: ${pending.join(', ')} — применить manage.py migrate (§3.0)` })
  }

  const head = run('git', ['-C', backendDir, 'rev-parse', '--short', 'HEAD'], options).stdout.trim()
  const upstream = run('git', ['-C', backendDir, 'rev-parse', '--short', 'origin/master'], options).stdout.trim()
  if (head && upstream && head !== upstream) errors.push({ code: 'BACKEND_BEHIND', detail: `бэкенд ${head}, origin/master ${upstream} (последний fetch) — обновить по §3.0` })
  notes.push(`backend ${head || '?'} / origin/master ${upstream || '?'}`)

  if (apiUrl === DEFAULT_API_URL) {
    const envPath = options.envPath || path.join(REPO_ROOT, '.env')
    const envText = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : ''
    const envApi = readEnvValue(envText, 'EXPO_PUBLIC_API_URL')
    if (envApi !== DEFAULT_API_URL) errors.push({ code: 'ENV_API_URL', detail: `.env EXPO_PUBLIC_API_URL=${envApi ?? '(нет)'}, нужен ${DEFAULT_API_URL}` })
    // С `true` web уходит в CORS-прокси Metro (§3.0): локальная проверка держит `false`.
    const envLocalApi = readEnvValue(envText, 'EXPO_PUBLIC_IS_LOCAL_API')
    if (envLocalApi !== 'false') errors.push({ code: 'ENV_IS_LOCAL_API', detail: `.env EXPO_PUBLIC_IS_LOCAL_API=${envLocalApi ?? '(нет)'}, нужен false` })
    // #3857: e2e-режим бандла (моки, e2e-ветки api/*) задаёт только окружение
    // e2e-сервера (#3849); в общем `.env` его оставляла прерванная подмена.
    if (String(readEnvValue(envText, 'EXPO_PUBLIC_E2E') ?? '').toLowerCase() === 'true') {
      errors.push({ code: 'ENV_E2E', detail: '.env включает EXPO_PUBLIC_E2E: dev-бандл соберётся в e2e-режиме; строку убрать, e2e-сервер задаёт её окружением' })
    }
  } else {
    notes.push(`.env не сверяется: проба на ${apiUrl}; e2e — E2E_API_URL=${apiUrl}, Metro — EXPO_NO_DOTENV=1 и явный EXPO_PUBLIC_API_URL`)
  }
  return { apiUrl, errors, notes }
}

module.exports = {
  DEFAULT_API_URL,
  classifyPortOwner,
  djangoErrorSummary,
  inspectLocalStack,
  parseListenerCommands,
  readEnvValue,
  unappliedMigrations,
}
