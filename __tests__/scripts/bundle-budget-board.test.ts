import fs from 'node:fs'
import path from 'node:path'
import { validateBoardTask } from '../../scripts/lib/boardTaskContract.mjs'
import { makeTempDir } from './cli-test-utils'

const { notifyBudgetBoard } = require('../../scripts/lib/bundleBudgetBoard')

const report = (digit = '1', variant = 'assistant-off') => ({
  sha: 'a'.repeat(40),
  build_run_id: digit.repeat(32),
  generated_at: '2026-12-30T15:00:00.000Z',
  growth: { variant },
  warnings: [
    { label: 'GROWTH total.gzip', actual: 1234, limit: 1000, unit: 'bytes' },
    { label: 'EAGER (requests, search/index.html)', actual: 18, limit: 15, unit: 'count' },
  ],
  internal: 'not-for-sharing',
})
const env = { METRAVEL_TASK_BOARD_API_TOKEN: 'test-only' }
const board = () => {
  const tasks: Array<Record<string, unknown>> = []
  const sprints = [
    { id: 8, status: 'active', title: 'Backend' },
    { id: 11, status: 'active', title: 'Frontend' },
    { id: 12, status: 'closed', title: 'Frontend' },
  ]
  const response = (data: unknown) => ({ ok: true, json: async () => data })
  const fetchImpl = jest.fn(async (url: string, init: RequestInit) => {
    const { pathname, searchParams } = new URL(url)
    if (pathname === '/api/sprints/' && searchParams.get('status') === 'active') return response(sprints)
    if (pathname === '/api/tasks/' && init.method === 'GET') {
      expect(searchParams.get('query')).toBe('[FE-BUNDLE-SIZE]')
      return response(tasks.map(({ description: _description, ...rest }) => rest))
    }
    const change = init.body ? JSON.parse(String(init.body)) : null
    if (pathname === '/api/tasks/' && init.method === 'POST') {
      const row = { ...change, id: tasks.length + 1 }
      tasks.push(row)
      return response(row)
    }
    const task = tasks.find(t => pathname === '/api/tasks/' + t.id + '/')
    if (!task) throw new Error('unexpected path')
    if (init.method === 'PATCH') Object.assign(task, change)
    return response(task)
  })
  return { tasks, sprints, fetchImpl }
}

let mainRoot: string
const notify = (fetchImpl: unknown, data: unknown, overrides = {}) =>
  notifyBudgetBoard({ mainRoot, fetchImpl, env, report: data, validate: validateBoardTask, ...overrides })
const outbox = () => path.join(mainRoot, '.codex-temp/deploy/bundle-size-outbox')
beforeEach(() => {
  mainRoot = makeTempDir('budget-board-', { root: path.resolve('.codex-temp') })
  jest.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  fs.rmSync(mainRoot, { recursive: true, force: true })
  jest.restoreAllMocks()
})

it('creates one contract-valid optimization task across variants and preserves existing work', async () => {
  const { tasks, fetchImpl } = board()
  expect(await notify(fetchImpl, { warnings: [] })).toEqual({ action: 'none' })
  expect(fetchImpl).not.toHaveBeenCalled()
  expect(await notify(fetchImpl, report())).toEqual({ action: 'created', id: 1 })
  expect(tasks[0]).toMatchObject({ sprint: 11, status: 'todo', kind: 'task', area: 'front' })
  expect(validateBoardTask(tasks[0], { creating: true }).errors).toEqual([])
  expect(tasks[0].description).toContain('1234 при ориентире 1000 (+234 байт)')
  expect(tasks[0].description).toContain('18 при ориентире 15 (+3 шт.)')
  expect(tasks[0].description).not.toContain('not-for-sharing')
  tasks[0].status = 'in_progress'
  tasks[0].description = String(tasks[0].description) + '\nЗаметка исполнителя'
  expect(await notify(fetchImpl, report('2', 'assistant-on'))).toEqual({ action: 'appended', id: 1 })
  expect(await notify(fetchImpl, report('2', 'assistant-on'))).toEqual({ action: 'duplicate', id: 1 })
  expect(tasks).toHaveLength(1)
  expect(tasks[0].status).toBe('in_progress')
  expect(tasks[0].description).toContain('Заметка исполнителя')
  expect(tasks[0].description).toContain('assistant-off')
  expect(tasks[0].description).toContain('assistant-on')
  const writes = fetchImpl.mock.calls.filter(([, init]) => init.method !== 'GET')
  expect(writes.map(([, init]) => init.method)).toEqual(['POST', 'PATCH'])
  expect(Object.keys(JSON.parse(String(writes[1][1].body)))).toEqual(['description'])
  tasks[0].status = 'done'
  expect(await notify(fetchImpl, report('3'))).toEqual({ action: 'created', id: 2 })
})

it('keeps unsent records private and delivers them even on a later green build', async () => {
  const { fetchImpl, tasks } = board()
  const failed = jest.fn().mockRejectedValue(new Error('not-for-sharing'))
  const sample = report()
  sample.warnings[0].label = 'https://unsafe.example/?token=not-for-sharing'
  expect(await notify(failed, sample)).toEqual({ action: 'pending' })
  const file = path.join(outbox(), sample.build_run_id + '.json')
  expect(fs.readFileSync(file, 'utf8')).not.toContain('not-for-sharing')
  expect(JSON.stringify(jest.mocked(console.warn).mock.calls)).not.toContain('not-for-sharing')
  expect(await notify(fetchImpl, report('2'), { env: {} })).toEqual({ action: 'pending' })
  expect(fetchImpl).not.toHaveBeenCalled()
  expect(await notify(fetchImpl, null)).toEqual({ action: 'created', id: 1 })
  expect(tasks[0].description).toContain(sample.build_run_id)
  expect(tasks[0].description).toContain(report('2').build_run_id)
  expect(fs.readdirSync(outbox())).toEqual([])
})

it('preserves an unreadable record without blocking the next report', async () => {
  const { fetchImpl, tasks } = board()
  const file = '0'.repeat(32) + '.json'
  fs.mkdirSync(outbox(), { recursive: true })
  fs.writeFileSync(path.join(outbox(), file), '{')
  expect(await notify(fetchImpl, report())).toEqual({ action: 'created', id: 1 })
  expect(tasks[0].description).toContain(report().build_run_id)
  expect(fs.readdirSync(outbox())).toEqual([file])
  fetchImpl.mockClear()
  expect(await notify(fetchImpl, null)).toEqual({ action: 'pending' })
  expect(fetchImpl).not.toHaveBeenCalled()
})

it.each(['todo', 'done'])('recovers a lost POST acknowledgement even when the task is now %s', async status => {
  const { fetchImpl, tasks } = board()
  const uncertain = async (url: string, init: RequestInit) => {
    const r = await fetchImpl(url, init)
    if (init.method === 'POST') throw new Error('connection reset')
    return r
  }
  expect(await notify(uncertain, report())).toEqual({ action: 'pending' })
  tasks[0].status = status
  expect(await notify(fetchImpl, null)).toEqual({ action: 'duplicate', id: 1 })
  expect(tasks).toHaveLength(1)
  expect(tasks[0].status).toBe(status)
  expect(fs.readdirSync(outbox())).toEqual([])
  if (status === 'done') expect(await notify(fetchImpl, report('2'))).toEqual({ action: 'created', id: 2 })
})

it('does not send an invalid contract or guess an inactive sprint', async () => {
  const { fetchImpl, tasks, sprints } = board()
  expect(await notify(fetchImpl, report(), { validate: () => ({ errors: ['incomplete'] }) })).toEqual({ action: 'pending' })
  sprints.splice(0, 2)
  expect(await notify(fetchImpl, null)).toEqual({ action: 'pending' })
  expect(tasks).toHaveLength(0)
})

it('bounds a slow API request and never treats a timeout as success', async () => {
  const stalled = (_url: string, { signal }: RequestInit) =>
    new Promise((_resolve, reject) => signal!.addEventListener('abort', () => reject(new Error('timeout'))))
  expect(await notify(stalled, report(), { timeoutMs: 5 })).toEqual({ action: 'pending' })
  expect(fs.readdirSync(outbox())).toHaveLength(1)
})

it('never sends outside the canonical board and returns safely on a local disk failure', async () => {
  const { fetchImpl } = board()
  const bad = { ...env, METRAVEL_TASK_BOARD_BASE_URL: 'https://wrong.example' }
  expect(await notify(fetchImpl, report(), { env: bad })).toEqual({ action: 'pending' })
  expect(await notify(fetchImpl, { ...report(), build_run_id: '../../bad' })).toEqual({ action: 'unavailable' })
  expect(fetchImpl).not.toHaveBeenCalled()
})

it('routes web cost to the active quality sprint alongside editorial and LLM work', async () => {
  const { fetchImpl, tasks, sprints } = board()
  sprints.splice(0, sprints.length,
    { id: 29, status: 'active', title: 'LLM и AI-слой сайта' },
    { id: 37, status: 'active', title: 'Польша — поездки и статьи' },
    { id: 39, status: 'active', title: 'Квесты — новые маршруты' },
    { id: 49, status: 'active', title: 'Рост и качество MeTravel — поиск, UX, конкуренты' })
  expect(await notify(fetchImpl, report())).toEqual({ action: 'created', id: 1 })
  expect(tasks[0].sprint).toBe(49)
})

it.each(['POST', 'PATCH'])('deduplicates a lost %s even after multiple later investigations', async method => {
  const { fetchImpl, tasks } = board()
  if (method === 'PATCH') await notify(fetchImpl, report('a'))
  const uncertain = async (url: string, init: RequestInit) => {
    const response = await fetchImpl(url, init)
    if (init.method === method) throw new Error('lost acknowledgement')
    return response
  }
  expect(await notify(uncertain, report())).toEqual({ action: 'pending' })
  tasks[0].status = 'done'
  const later = { ...tasks[0], description: 'other build', created_at: '2025-01-01' }
  tasks.push({ ...later, id: 2 }, { ...later, id: 3, status: 'todo' })
  fetchImpl.mockClear()
  expect(await notify(fetchImpl, null)).toEqual({ action: 'duplicate', id: 1 })
  expect(fetchImpl.mock.calls.every(([, options]) => options.method === 'GET')).toBe(true)
  expect(tasks[2].description).toBe('other build')
  expect(fs.readdirSync(outbox())).toEqual([])
})

it('preserves pending work on incomplete listings, unknown statuses and competing owners', async () => {
  const { fetchImpl, tasks } = board()
  const pending = { action: 'pending' }
  const short = async () => ({ ok: true, status: 206, json: async () => [] })
  expect(await notify(short, report())).toEqual(pending)
  tasks.push({ id: 1, title: '[FE-BUNDLE-SIZE] sample', area: 'front', status: 'unknown', description: '' })
  expect(await notify(fetchImpl, null)).toEqual(pending)
  tasks[0].status = 'todo'
  tasks.push({ ...tasks[0], id: 2, status: 'review' })
  expect(await notify(fetchImpl, null)).toEqual(pending)
  expect(fetchImpl.mock.calls.every(([, options]) => options.method === 'GET')).toBe(true)
  expect(fs.readdirSync(outbox())).toEqual([report().build_run_id + '.json'])
})

it('requires the six-argument locked production archive, including default DEPLOY', () => {
  const { releaseArchive } = require('../../scripts/lib/productionBundleEvidence')
  const script = fs.readFileSync(path.resolve('scripts/deploy-prod.sh'), 'utf8')
  expect(script).toContain('archive "$WT" "$MT" "$SHA" "$LOG" "$status" "$BUILD_STARTED_AT";')
  expect(script).not.toContain('METRAVEL_BUNDLE_BOARD_ROOT')
  const args = ['/work', '/main', report().sha, 'log', '0', 'start']
  const locked = { MT_BUILD_LOCK_OWNED: '1', MT_DEPLOY_WORKTREE_LOCK: '/work', METRAVEL_PROD_LANE: 'deploy',
    MT_RELEASE_OWNER_CHECKED: '1', BUNDLE_BUDGET_REPORT_DIR: '/main/.codex-temp/deploy' }
  expect(releaseArchive(args, locked)).toBe(true)
  expect(releaseArchive(args, { ...locked, DEPLOY: '1' })).toBe(true)
  for (const DEPLOY of ['0', '', 'true']) expect(releaseArchive(args, { ...locked, DEPLOY })).toBe(false)
  for (const key of Object.keys(locked)) expect(releaseArchive(args, { ...locked, [key]: 'other' })).toBe(false)
  for (const rest of [['1'], ['1', '/checkout']]) expect(releaseArchive([...args, ...rest], locked)).toBe(false)
  expect(releaseArchive(args.slice(1), locked)).toBe(false)
})

it('uses only the verified checkout in the sender worker and never falls back to ambient access', async () => {
  const { Worker } = require('node:worker_threads')
  const root = path.join(mainRoot, 'checkout')
  fs.mkdirSync(path.join(root, '.git'), { recursive: true })
  fs.writeFileSync(path.join(root, '.git', 'config'), '')
  const folder = path.join(root, '.secrets')
  fs.mkdirSync(folder)
  const file = path.join(folder, 'metravel-task-board.env')
  const alias = path.join(mainRoot, 'alias')
  fs.symlinkSync(root, alias)
  const fixture = `
    const { workerData } = require('node:worker_threads')
    require('node:child_process').execFileSync = () => workerData.origin
    globalThis.fetch = async (url, init) => {
      if (init.headers.Authorization !== 'Token test-only' || init.method !== 'GET') throw new Error('unexpected request')
      const row = { id: 7, area: 'front', title: '[FE-BUNDLE-SIZE] fixture', status: 'done' }
      const result = url.includes('?') ? [row] : { ...row, description: String.fromCharCode(96) + '1'.repeat(32) + String.fromCharCode(96) }
      return { ok: true, json: async () => result }
    }
    require(workerData.entry)
  `
  const send = (boardRoot: string, origin = 'https://github.com/kelios/metravel2.git') =>
    new Promise((resolve, reject) => {
      const worker = new Worker(fixture, { eval: true,
        workerData: { entry: require.resolve('../../scripts/lib/bundleBudgetBoard'), origin,
          budgetBoard: { mainRoot: boardRoot, sourceSha: 'b'.repeat(40), entries: [report()] } },
        env: { JEST_WORKER_ID: 'fixture', METRAVEL_TASK_BOARD_API_TOKEN: 'wrong' } })
      worker.once('message', resolve)
      worker.once('error', reject)
      worker.once('exit', () => reject(new Error('missing delivery result')))
    })
  const pending = { action: 'pending' }
  expect(await send(root)).toEqual(pending)
  fs.writeFileSync(file, 'METRAVEL_TASK_BOARD_API_TOKEN=test-only\n')
  expect(await send(root)).toEqual({ action: 'duplicate', id: 7 })
  expect(await send(alias)).toEqual(pending)
  expect(await send(root, 'https://example.com/other.git')).toEqual(pending)
  expect(await send('relative')).toEqual(pending)
  // The pending row is from a previous SHA. The binding is for this release.
  const source = 'b'.repeat(40)
  const binding = path.join(mainRoot, '.codex-temp', 'deploy', 'bundle-board-' + source + '.json')
  fs.mkdirSync(path.dirname(binding), { recursive: true })
  const bind = (sha = source, target = root) => fs.writeFileSync(binding,
    JSON.stringify({ source_sha: sha, board_root: target }), { mode: 0o600 })
  bind()
  expect(await send(mainRoot)).toEqual({ action: 'duplicate', id: 7 })
  bind(report().sha)
  expect(await send(mainRoot)).toEqual(pending)
  bind(source, alias)
  expect(await send(mainRoot)).toEqual(pending)
  bind()
  fs.chmodSync(binding, 0o644)
  expect(await send(mainRoot)).toEqual(pending)
  fs.chmodSync(binding, 0o600)
  fs.renameSync(binding, binding + '.old')
  fs.symlinkSync(binding + '.old', binding)
  expect(await send(mainRoot)).toEqual(pending)
  fs.renameSync(file, file + '.old')
  fs.symlinkSync(file + '.old', file)
  expect(await send(root)).toEqual(pending)
})
