/** @jest-environment node */
// #5265: редакторские сканы на HTTP-заглушке прода после защиты ответов (#4318).
// Публичный бандл правил не даёт. Скан, который не получил их из staff-списка,
// обязан упасть, а не отчитаться «нарушений нет», и не печатает ответы.
import fs from 'fs'
import http from 'http'
import path from 'path'
import type { AddressInfo } from 'net'
import { makeTempDir, removeDir } from './cli-test-utils'
import { publicBundle, staffStepsPage } from './questTranslate.fixtures'

const mockAccess: Record<string, any> = {}
jest.mock('@/scripts/lib/questEditorBundles', () => {
  const actual = jest.requireActual('@/scripts/lib/questEditorBundles')
  return {
    ...actual,
    fetchEditorQuestBundles: (_url: string, questId: string | null, access: object = {}) =>
      actual.fetchEditorQuestBundles(mockAccess.origin, questId, { ...access, ...mockAccess.credentials }),
  }
})

const { fetchEditorQuestBundles: guarded } = jest.requireActual('@/scripts/lib/questEditorBundles')
const { syncFile } = require('@/scripts/sync-quest-data-from-prod')
const { scanFile } = require('@/scripts/scan-quest-prod-drift')

type Json = Record<string, any>
type Mode = 'editor' | 'reader' | 'denied' | 'forbidden' | 'broken'

const ANSWER = 'василиск'
const TOKEN = 'synthetic-editor-token'
const step = (id: number, over: Json = {}): Json => ({
  id, step_id: `p-${id}`, order: id, is_intro: false, point_role: 'required', title: `Точка ${id}`, location: 'Площадь',
  story: 'Старая история.', task: 'Кто изображён над входом? Назови одним словом.', hint: `Над входом сидит ${ANSWER}.`,
  input_type: 'text', lat: 52.1, lng: 26.1, poi_info: null, answer_pattern: { type: 'exact_any', value: JSON.stringify([ANSWER]) }, ...over,
})
const QUEST: Json = { id: 7, quest_id: 'demo-quest', title: 'Демо', intro: null, finale: { text: 'Финал.' }, steps: [] }

let server: http.Server
let mode: Mode
let quest: Json
let requests: { path: string; auth: string | null; protocol: string | null }[]
let homeDir: string
let output: string[]

const respond = (res: http.ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(body))
}

beforeAll(async () => {
  homeDir = makeTempDir('quest-editor-home-')
  server = http.createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://localhost')
    const auth = req.headers.authorization ?? null
    requests.push({ path: `${req.method} ${url.pathname}`, auth, protocol: (req.headers['x-metravel-quest-protocol'] as string) ?? null })
    if (url.pathname === '/api/user/me/') return respond(res, mode === 'denied' ? 401 : 200, { id: 104 })
    if (url.pathname === '/api/quests/') return respond(res, 200, { count: 1, next: null, results: [{ id: 7, quest_id: 'demo-quest' }] })
    if (url.pathname === '/api/quests/by-quest-id/demo-quest/') return respond(res, 200, publicBundle(quest))
    if (url.pathname !== '/api/quest-steps/') return respond(res, 404, {})
    if (mode === 'forbidden') return respond(res, 403, { detail: ANSWER })
    const page = staffStepsPage(quest)
    if (mode === 'reader') page.results = page.results.map(({ answer_pattern: _rule, ...row }: Json) => row)
    if (mode === 'broken') page.results[0] = { ...page.results[0], answer_pattern: { type: 'exact_any', value: `[${ANSWER}` } }
    return respond(res, 200, page)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  mockAccess.origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  mockAccess.credentials = { token: TOKEN, testFixture: { origin: mockAccess.origin, homeDir } }
})
afterAll(async () => {
  await new Promise((resolve) => server.close(resolve))
  removeDir(homeDir)
})

const originalArgv = process.argv
beforeEach(() => {
  mode = 'editor'
  quest = { ...QUEST, steps: [step(1), step(2, { hint: 'Смотри выше двери.' })] }
  requests = []
  output = []
  jest.spyOn(console, 'log').mockImplementation((...args: unknown[]) => { output.push(args.join(' ')) })
  jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => { output.push(args.join(' ')) })
})
afterEach(() => {
  process.argv = originalArgv
  jest.restoreAllMocks()
})

const SCANS = [
  'anytext-minlen', 'answer-reachability', 'hint-leak', 'surface-answer', 'compound-spelling-gap',
  'skip-promise', 'button-labels', 'count-steps', 'city-walk', 'point-roles',
]
const run = async (name: string, ...args: string[]) => {
  process.argv = ['node', `scripts/scan-quest-${name}.js`, '--quest-id=demo-quest', ...args]
  let error: Error | null = null
  try { await require(`@/scripts/scan-quest-${name}`).main() } catch (caught) { error = caught as Error }
  return { error, text: [...output, error?.message ?? ''].join('\n') }
}

describe.each(SCANS)('scan-quest-%s', (name) => {
  it.each<[Mode, string]>([
    ['reader', 'нужна учётная запись редактора'],
    ['denied', 'authentication'],
    ['forbidden', '403'],
    ['broken', 'invalid_staff_rule step 1'],
  ])('правила недоступны (%s) — отказ без отчёта', async (denial, reason) => {
    mode = denial
    const { error, text } = await run(name)
    expect(error?.message).toContain(reason)
    expect(output).toEqual([])
    expect(text).not.toContain(ANSWER)
    expect(text).not.toContain(TOKEN)
  })

  it('с правами редактора проверяет шаги; правила и токен — только у staff-ручки', async () => {
    const { text } = await run(name)
    expect(text).toMatch(/1 квест|квестов: 1/)
    const [bundle] = requests.filter(({ path: line }) => line.includes('by-quest-id'))
    expect(bundle).toMatchObject({ auth: null, protocol: '2' })
    expect(requests.filter(({ path: line }) => line.includes('quest-steps'))).toEqual([expect.objectContaining({ auth: `Token ${TOKEN}` })])
  })
})

describe('находка по staff-источнику не раскрывает ответ', () => {
  it.each([[[]], [['--json']]])('hint-leak %j', async (flags) => {
    const { error, text } = await run('hint-leak', ...flags)
    expect(error?.message).toContain('утечек: 1')
    expect(text).toContain('p-1')
    expect(text).toContain('[скрыто]')
    expect(text).not.toContain(ANSWER)
  })

  it('count-steps --json прячет диапазон', async () => {
    quest.steps = [step(1, { task: 'Сосчитай колонны на фасаде. Сколько их?', hint: 'Считай слева.', answer_pattern: { type: 'range', value: '{"min":7391,"max":7395}' } })]
    const { text } = await run('count-steps', '--json', '--no-allow-file')
    expect(text).toContain('p-1')
    expect(text).not.toContain('7391')
  })
})

describe('сверка и синхронизация локальных файлов', () => {
  let directory: string
  let file: string
  let before: string
  beforeEach(() => {
    directory = makeTempDir('quest-editor-sync-')
    file = path.join(directory, 'demo-quest-data.js')
    before = `module.exports = ${JSON.stringify([{ ...quest, steps: quest.steps.map((row: Json) => ({ ...row, task: `Прежнее задание ${row.id}.` })) }], null, 2)}\n`
    fs.writeFileSync(file, before)
  })
  afterEach(() => removeDir(directory))

  it.each<Mode>(['reader', 'denied', 'forbidden', 'broken'])('%s: файл не меняется, сверка не зелёная', async (denial) => {
    mode = denial
    await expect(syncFile(file, { apiUrl: 'https://metravel.by', dryRun: false })).rejects.toThrow()
    expect(fs.readFileSync(file, 'utf8')).toBe(before)
    await expect(scanFile(file, 'https://metravel.by')).rejects.toThrow()
  })

  it('с правами редактора переносит правку и перед записью читает источник дважды', async () => {
    const result = await syncFile(file, { apiUrl: 'https://metravel.by', dryRun: false })
    expect(result.applied.map((row: Json) => row.field)).toEqual(['task', 'task'])
    expect(fs.readFileSync(file, 'utf8')).toContain(quest.steps[0].task)
    expect(requests.filter(({ path: line }) => line.includes('quest-steps'))).toHaveLength(2)
  })
})

it('в тестах без заглушки источник отказывает, а не идёт на прод с токеном машины', async () => {
  await expect(guarded('https://metravel.by', 'demo-quest')).rejects.toThrow('только с testFixture')
})

it('скрипт, читающий правила с сервера, не берёт бандл публичным загрузчиком', () => {
  const directory = path.join(process.cwd(), 'scripts')
  const offenders = fs.readdirSync(directory).filter((name) => name.endsWith('.js')).filter((name) => {
    const code = fs.readFileSync(path.join(directory, name), 'utf8')
    return /\banswer_pattern\b/.test(code.replace(/\/\*[^]*?\*\/|\/\/.*$/gm, '')) && /\bfetchQuestBundles\(/.test(code)
  })
  expect(offenders).toEqual([])
})
