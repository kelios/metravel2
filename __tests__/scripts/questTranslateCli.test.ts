/** @jest-environment node */
// #2199: конвейер перевода квестов против локального HTTP-стаба admin-API (#2194).
//
// Запись перевода — единственное место, где конвейер меняет прод: черновик,
// публикация, перезапись уже принятого. Стаб повторяет контракт бэкенда
// (`quests/services/translation_management.py`): токен администратора, замена
// перевода целиком, отказ 400 при публикации без шага. К проду тест не ходит.
import { makeTempDir, removeDir } from './cli-test-utils'
import { GATE_ID, INTRO_ID, TOWER_ID, makeBundle, makePolishTranslation, publicBundle, staffStepsPage } from './questTranslate.fixtures'

const fs = require('fs')
const http = require('http')
const path = require('path')
const { createHash } = require('node:crypto')

const { EmptySelectionError, ExpectedFailureError, UsageError } = require('@/scripts/lib/cli-contract')
const { RETRY_DELAYS_MS, createApi, resolveToken } = require('@/scripts/lib/questTranslation/api')
const { createTokenSession, TokenError } = require('@/scripts/lib/metravel-token')
const { reviewDigest } = require('@/scripts/lib/questTranslation/checks')
const { verifyBatchReceipt, matchesPublishedDocument } = require('@/scripts/lib/questTranslation/batchPublication')
const { parseArgs, run } = require('@/scripts/quest-translate')

type Json = Record<string, any>

const TOKEN = 'stub-admin-token'
const BASE_QUESTS = [
  { id: 7, quest_id: 'demo-quest', title: 'Квест по Кракову: демо', city_id: '1', city_name: 'Краков', city_name_canonical: 'Краков', completions_count: 1 },
  { id: 9, quest_id: 'second-quest', title: 'Второй', city_id: '2', city_name: 'Минск', city_name_canonical: 'Минск', completions_count: 5 },
]

let server: any
let apiUrl = ''
let workDir = ''
let homeDir = ''
// Состояние стаба: переводы по ключу «pk:locale», названия городов, шаги источника.
let translations: Map<string, Json>
let cityNames: Map<string, string>
let sourceStepIds: number[]
let staleStepIds: number[]
let finaleStatuses: Map<string, string>
// Правка русского источника после `prepare`: поля поверх бандла демо-квеста.
let bundlePatch: Json
let staffStatus: number
let requests: string[]
let identityRequests: string[]
let beforeTranslationGet: ((count: number) => void) | null
let translationGets: number
let uploadRefusal: { status: number; raw?: string; json?: Json } | null
let batchCalls: Json[]
let beforeBatchPut: (() => void) | null
let batchReceiptRewrite: ((receipt: Json) => Json) | null
let versionHeaderOverrides: Map<string, string | null>
let freshBatchPairs: Set<string>
let cityDetailRewrite: ((value: Json, locale: string | null) => Json) | null
let catalogCityNamesOverride: Map<string, string>
let QUESTS: typeof BASE_QUESTS

const sendJson = (res: any, status: number, body: unknown, headers: Record<string, string> = {}) => {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers })
  res.end(body === undefined ? '' : JSON.stringify(body))
}

const translationDocument = (key: string) => {
  const row = translations.get(key)
  return row ? {
    ...row,
    steps: row.steps.map((step: Json) => ({ ...step, source_hash: 'a'.repeat(64),
      stale: !freshBatchPairs.has(key) && staleStepIds.includes(step.step_id) })),
    finale: row.finale ? { ...row.finale, source_hash: row.finale.source_hash || 'b'.repeat(64), stale: Boolean(row.finale.stale) } : null,
  } : null
}
const versionFor = (key: string) => createHash('sha256').update(JSON.stringify({
  key, source: { ...makeBundle(), ...bundlePatch }, sourceStepIds, current: translationDocument(key),
  cityName: cityNames.get(`1:${key.split(':')[1]}`) || 'Краков',
})).digest('hex')
const versionHeaders = (key: string): Record<string, string> => {
  const value = versionHeaderOverrides.has(key) ? versionHeaderOverrides.get(key) : versionFor(key)
  return value == null ? {} : { 'X-Quest-Translation-Version': value }
}

const statusRows = (locale: string | null) =>
  QUESTS.flatMap((quest) =>
    ['be', 'uk', 'pl', 'en']
      .filter((code) => !locale || code === locale)
      .map((code) => {
        const row = translations.get(`${quest.id}:${code}`)
        const ids = quest.id === 7 ? sourceStepIds : []
        const have = new Set((row ? row.steps : []).map((step: Json) => step.step_id))
        return {
          id: quest.id,
          quest_id: quest.quest_id,
          locale: code,
          state: row ? row.status : 'missing',
          missing_step_ids: ids.filter((id) => !have.has(id)),
          stale_step_ids: row && quest.id === 7 && !freshBatchPairs.has(`${quest.id}:${code}`) ? staleStepIds.filter((id) => have.has(id)) : [],
          updated_at: row ? '2026-10-05T10:00:00Z' : null,
          ...(finaleStatuses.has(`${quest.id}:${code}`) ? { finale: finaleStatuses.get(`${quest.id}:${code}`) } : {}),
        }
      }),
  )

const handle = (req: any, res: any, body: Json | null) => {
  const url = new URL(req.url, 'http://stub')
  if (url.pathname === '/api/user/me/') {
    identityRequests.push(url.pathname)
    return sendJson(res, req.headers.authorization === `Token ${TOKEN}` ? 200 : 401, req.headers.authorization === `Token ${TOKEN}` ? { id: 104 } : { detail: 'Unauthorized' })
  }
  requests.push(`${req.method} ${url.pathname}${url.search}`)
  const admin = req.headers.authorization === `Token ${TOKEN}`

  const bundleOf = /^\/api\/quests\/by-quest-id\/([a-z0-9-]+)\/$/.exec(url.pathname)
  const bundleQuest = bundleOf && QUESTS.find((quest) => quest.quest_id === bundleOf[1] && quest.city_id === '1')
  if (req.method === 'GET' && bundleQuest) {
    return sendJson(res, 200, publicBundle({ ...makeBundle(), ...bundlePatch, id: bundleQuest.id, quest_id: bundleQuest.quest_id }))
  }
  // Публичный источник: неизвестный квест — 404, а не отказ в доступе.
  if (req.method === 'GET' && bundleOf) return sendJson(res, 404, { detail: 'Not found.' })
  if (req.method === 'GET' && url.pathname === '/api/quests/') {
    const lang = url.searchParams.get('lang')
    return sendJson(res, 200, {
      count: QUESTS.length,
      next: null,
      results: QUESTS.map((quest) => {
        const localized = (lang && (catalogCityNamesOverride.get(`${quest.city_id}:${lang}`) ||
          cityNames.get(`${quest.city_id}:${lang}`))) || quest.city_name
        return { ...quest, city_name: localized, city_name_localized: localized }
      }),
    })
  }
  if (!admin) return sendJson(res, 401, { detail: 'Authentication credentials were not provided.' })
  if (req.method === 'GET' && url.pathname === '/api/quest-steps/' && url.searchParams.get('quest') === '7') {
    if (staffStatus !== 200) return sendJson(res, staffStatus, { detail: 'Forbidden.' })
    return sendJson(res, 200, staffStepsPage({ ...makeBundle(), ...bundlePatch }))
  }
  if (req.method === 'GET' && url.pathname === '/api/quests/translations/status/') {
    return sendJson(res, 200, statusRows(url.searchParams.get('locale')))
  }
  const cityDetail = /^\/api\/quest-cities\/(\d+)\/$/.exec(url.pathname)
  if (cityDetail && req.method === 'GET') {
    const id = Number(cityDetail[1])
    const canonical = QUESTS.find(quest => Number(quest.city_id) === id)?.city_name_canonical
    if (!canonical) return sendJson(res, 404, { detail: 'Quest city not found.' })
    const code = url.searchParams.get('lang')
    const response = { id, name_canonical: canonical, name: cityNames.get(`${id}:${code}`) || canonical }
    return sendJson(res, 200, cityDetailRewrite ? cityDetailRewrite(response, code) : response)
  }
  const city = /^\/api\/quest-cities\/(\d+)\/translations\/([a-z]+)\/$/.exec(url.pathname)
  if (city && req.method === 'PUT') {
    cityNames.set(`${city[1]}:${city[2]}`, body!.name)
    return sendJson(res, 200, { name: body!.name })
  }
  const batch = /^\/api\/quests\/(\d+)\/translation-batch\/$/.exec(url.pathname)
  if (batch && req.method === 'PUT') {
    batchCalls.push(body!)
    beforeBatchPut?.()
    if (uploadRefusal) {
      if (uploadRefusal.raw !== undefined) { res.writeHead(uploadRefusal.status, { 'Content-Type': 'text/plain' }); return res.end(uploadRefusal.raw) }
      return sendJson(res, uploadRefusal.status, uploadRefusal.json)
    }
    const pk = Number(batch[1])
    const bundle = { ...makeBundle(), ...bundlePatch }
    if (pk !== 7 || body!.expected_city_id !== bundle.city.id) {
      return sendJson(res, 409, { code: 'city_mismatch' })
    }
    const plans = body!.translations
    if (!Array.isArray(plans) || !plans.length || plans.length > 4 || body!.city_names !== undefined) {
      return sendJson(res, 400, { errors: [{ code: 'invalid' }] })
    }
    // Validate EVERY version/document before committing ANY member (stub only).
    const seen = new Set()
    for (const plan of plans) {
      const key = `${pk}:${plan.locale}`
      if (plan.expected_version !== versionFor(key)) {
        return sendJson(res, 409, { code: 'translation_version_conflict', current_version: versionFor(key), locale: plan.locale })
      }
      const missing = sourceStepIds.filter(id => !plan.document.steps.some((step: Json) => step.step_id === id))
      if (seen.has(plan.locale) || plan.document.status !== 'published' || missing.length) {
        return sendJson(res, 400, { errors: [{ code: 'missing_steps', field: 'steps' }], missing_step_ids: missing })
      }
      seen.add(plan.locale)
    }
    const receipt = { city_id: bundle.city.id, city_names: [], translations: plans.map((plan: Json) => {
      const key = `${pk}:${plan.locale}`
      translations.set(key, plan.document)
      freshBatchPairs.add(key)
      return { locale: plan.locale, changed: true, document: translationDocument(key), version: versionFor(key) }
    }) }
    return sendJson(res, 200, batchReceiptRewrite ? batchReceiptRewrite(receipt) : receipt)
  }
  const match = /^\/api\/quests\/(\d+)\/translations\/([a-z]+)\/$/.exec(url.pathname)
  if (!match) return sendJson(res, 404, { detail: 'Not found.' })
  const key = `${match[1]}:${match[2]}`
  if (req.method === 'GET') {
    beforeTranslationGet?.(++translationGets)
    const row = translationDocument(key)
    if (!row) return sendJson(res, 404, { detail: 'Translation not found.' }, versionHeaders(key))
    return sendJson(res, 200, row, versionHeaders(key))
  }
  if (uploadRefusal) {
    if (uploadRefusal.raw !== undefined) { res.writeHead(uploadRefusal.status, { 'Content-Type': 'text/plain' }); return res.end(uploadRefusal.raw) }
    return sendJson(res, uploadRefusal.status, uploadRefusal.json)
  }
  const missing = sourceStepIds.filter((id) => !body!.steps.some((step: Json) => step.step_id === id))
  if (body!.status === 'published' && missing.length) {
    return sendJson(res, 400, { errors: [{ code: 'missing_steps', field: 'steps' }], missing_step_ids: missing })
  }
  translations.set(key, body!)
  return sendJson(res, 200, body)
}

beforeAll(async () => {
  server = http.createServer((req: any, res: any) => {
    let raw = ''
    req.on('data', (chunk: Buffer) => (raw += chunk))
    req.on('end', () => handle(req, res, raw ? JSON.parse(raw) : null))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  apiUrl = `http://127.0.0.1:${server.address().port}`
})

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve))
})

let logSpy: jest.SpyInstance
let stdoutSpy: jest.SpyInstance

beforeEach(() => {
  workDir = makeTempDir('quest-translate-')
  homeDir = makeTempDir('quest-translate-home-')
  translations = new Map()
  // Демо-квест публикуется на польском: у Кракова есть польское имя (#4364).
  cityNames = new Map([['1:pl', 'Kraków']])
  sourceStepIds = [INTRO_ID, GATE_ID, TOWER_ID]
  staleStepIds = []
  finaleStatuses = new Map()
  bundlePatch = {}
  staffStatus = 200
  requests = []
  identityRequests = []
  beforeTranslationGet = null
  translationGets = 0
  uploadRefusal = null
  batchCalls = []
  beforeBatchPut = null
  batchReceiptRewrite = null
  versionHeaderOverrides = new Map()
  freshBatchPairs = new Set()
  cityDetailRewrite = null
  catalogCityNamesOverride = new Map()
  QUESTS = [...BASE_QUESTS]
  logSpy = jest.spyOn(console, 'log').mockImplementation(() => {})
  jest.spyOn(console, 'error').mockImplementation(() => {})
  stdoutSpy = jest.spyOn(process.stdout, 'write').mockImplementation(() => true)
})

afterEach(() => {
  jest.restoreAllMocks()
  removeDir(workDir)
  removeDir(homeDir)
})

// Глобальный `fetch` в jest подменён полифилом React Native — к стабу ходим через `http`.
const nodeFetch = (url: string, init: Json) =>
  new Promise((resolve, reject) => {
    const request = http.request(url, { method: init.method, headers: init.headers }, (response: any) => {
      let raw = ''
      response.on('data', (chunk: Buffer) => (raw += chunk))
      response.on('end', () => resolve({ status: response.statusCode,
        headers: { get: (name: string) => response.headers[name.toLowerCase()] ?? null },
        text: async () => raw, json: async () => JSON.parse(raw) }))
    })
    request.on('error', reject)
    if (init.body) request.write(init.body)
    request.end()
  })

const cli = (tokens: string[], { token = TOKEN as string | null } = {}) =>
  run(parseArgs([...tokens, '--api-url', apiUrl, '--work-dir', workDir, ...(token ? ['--token', token] : [])]), {
    testFixture: { origin: apiUrl, homeDir, fetchImpl: nodeFetch },
    // Токен читается из окружения и `~/.metravel_token`: тест не должен найти настоящий.
    tokenSources: { env: {}, homeDir },
  })
const artifact = (suffix: string, locale = 'pl') => path.join(workDir, locale, `demo-quest${suffix}`)
const readArtifact = (suffix: string, locale = 'pl') => JSON.parse(fs.readFileSync(artifact(suffix, locale), 'utf8'))
const writeArtifact = (suffix: string, value: unknown, locale = 'pl') => fs.writeFileSync(artifact(suffix, locale), JSON.stringify(value))
const logged = () => logSpy.mock.calls.map((call) => call.join(' ')).join('\n')
const writes = () => requests.filter((line) => line.startsWith('PUT'))
const stored = () => translations.get('7:pl')

const QUEST = ['--quest', 'demo-quest', '--locale', 'pl']
const writeReview = (translation = readArtifact('.json'), ok = true, locale = 'pl') =>
  writeArtifact('.review.json', {
    kind: 'quest-translation-review',
    translation_sha256: reviewDigest({ task: readArtifact('.task.json', locale), translation }),
    verdicts: [INTRO_ID, GATE_ID, TOWER_ID, null].map((id) => ({ step_id: id, ok, detail: ok ? '' : 'смысл искажён' })),
  }, locale)

/** prepare → файл перевода от «агента» → check: исходная точка большинства сценариев. */
const prepareAndTranslate = async (translation = makePolishTranslation()) => {
  await cli(['prepare', ...QUEST])
  writeArtifact('.json', translation)
}

describe('разбор вызова', () => {
  it.each([
    [['check', ...QUEST, '--publish'], '--publish не относится к check'],
    [['prepare', '--quest', 'demo-quest'], 'нужен --locale'],
    [['upload', '--quest', 'demo-quest', '--locale', 'ru'], 'локали перевода'],
    [['upload', '--quest', 'demo-quest', '--locale', 'de'], 'локали перевода'],
    [['next', '--count', '3', '--order', 'random'], '--order random'],
    [['translate', ...QUEST], 'нужна одна подкоманда'],
    [['next', 'status', '--count', '1'], 'нужна одна подкоманда'],
    [['check', 'demo-quest', ...QUEST], 'нужна одна подкоманда'],
    [['toString', ...QUEST], 'нужна одна подкоманда'],
    [['sweep'], 'нужен список quest_id или --from-next'],
    [['sweep', 'demo-quest', '--from-next', '2'], 'либо список quest_id, либо --from-next'],
    [['sweep', 'demo-quest', 'Demo_Quest'], '"Demo_Quest" — не quest_id'],
    [['sweep', 'demo-quest', '--order', 'catalog'], '--order имеет смысл только с --from-next'],
    [['sweep', 'demo-quest', '--publish'], '--publish не относится к sweep'],
  ])('%j — ошибка вызова', async (tokens, message) => {
    await expect(cli(tokens)).rejects.toThrow(UsageError)
    await expect(cli(tokens)).rejects.toThrow(message)
    expect(requests).toEqual([])
  })

  it('опечатка во флаге не превращается в запуск по умолчанию', () => {
    expect(() => parseArgs(['upload', ...QUEST, '--publsh'])).toThrow(UsageError)
    expect(() => parseArgs(['--count', '3'])).toThrow(UsageError)
  })

  it('без токена admin-команды не делают ни одной записи', async () => {
    await prepareAndTranslate()
    requests = []
    identityRequests = []
    await expect(cli(['upload', ...QUEST], { token: null })).rejects.toThrow(UsageError)
    await expect(cli(['status'], { token: null })).rejects.toThrow('Нужен токен администратора')
    expect(writes()).toEqual([])
  })

  it('токен: флаг, затем METRAVEL_TOKEN, затем выделенный QA104 и прежний общий кэш', () => {
    fs.writeFileSync(path.join(homeDir, '.metravel_token'), 'from-file\n')
    expect(resolveToken('flag', { env: { METRAVEL_TOKEN: 'from-env' }, homeDir })).toBe('flag')
    expect(resolveToken(null, { env: { METRAVEL_TOKEN: 'from-env' }, homeDir })).toBe('from-env')
    expect(resolveToken(null, { env: {}, homeDir })).toBe('from-file')
    fs.writeFileSync(path.join(homeDir, '.metravel_token.qa104'), 'from-qa104\n')
    expect(resolveToken('flag', { env: { METRAVEL_TOKEN: 'from-env' }, homeDir })).toBe('flag')
    expect(resolveToken(null, { env: { METRAVEL_TOKEN: 'from-env' }, homeDir })).toBe('from-env')
    expect(resolveToken(null, { env: {}, homeDir })).toBe('from-qa104')
    fs.unlinkSync(path.join(homeDir, '.metravel_token.qa104'))
    fs.writeFileSync(path.join(homeDir, '.metravel_token'), '\n')
    expect(resolveToken(null, { env: {}, homeDir })).toBeNull()
    expect(resolveToken(null, { env: {}, homeDir: workDir })).toBeNull()
  })

  it('отклонённый токен — отказ с подсказкой, а не пустой отчёт', async () => {
    await expect(cli(['status'], { token: 'expired' })).rejects.toThrow(ExpectedFailureError)
    await expect(cli(['status'], { token: 'expired' })).rejects.toThrow('get-quest-token')
  })
})

describe('prepare', () => {
  it('пишет задание на полный перевод: снимок источника, числовые id шагов, глоссарий локали, подписи кнопок', async () => {
    await cli(['prepare', ...QUEST])
    const task = readArtifact('.task.json')
    expect(task).toMatchObject({ kind: 'quest-translation-task', locale: 'pl', source_locale: 'ru', mode: 'full' })
    expect(task.translate_step_ids).toEqual([INTRO_ID, GATE_ID, TOWER_ID])
    expect(task.source.steps.map((step: Json) => step.slug)).toEqual(['intro', '1-gate', '2-tower'])
    expect(task.glossary[0]).toEqual({ ru: 'квест', pl: 'quest' })
    expect(task.ui_labels[0].source).toBe('Начать квест')
    expect(task.existing).toBeNull()
    expect(writes()).toEqual([])
  })

  it('берёт выделенный QA104 без явного токена, сохраняет снимок и публикует только в стабе', async () => {
    fs.writeFileSync(path.join(homeDir, '.metravel_token.qa104'), TOKEN + '\n', { mode: 0o600 })
    await cli(['prepare', ...QUEST], { token: null })
    const task = readArtifact('.task.json')
    expect(task.accepted_sha256).toMatch(/^[a-f0-9]{64}$/)
    expect(writes()).toEqual([])
    const translation = makePolishTranslation()
    writeArtifact('.json', translation)
    writeReview(translation)
    await cli(['upload', ...QUEST, '--publish'], { token: null })
    expect(stored()).toMatchObject({ status: 'published' })
    expect(writes()).toHaveLength(1)
  })

  it('отсутствие сессии и credentials даёт только безопасные подсказки входа', async () => {
    const fetchImpl = jest.fn(() => { throw new Error('unexpected fixture transport') })
    const testFixture = { origin: apiUrl, homeDir, fetchImpl }
    for (const [refreshPolicy, reason] of [['primary-qa', 'login/credentials'], ['never', 'verify/missing-token']]) {
      const tokenSession = createTokenSession({ origin: apiUrl, profile: 'qa104', expectedUserId: 104,
        sources: [], refreshPolicy, homeDir, fixture: testFixture })
      await expect(createApi({ apiUrl, token: null, tokenSession, testFixture }).getStatus('pl'))
        .rejects.toThrow(`${reason}; prepare session: node scripts/get-quest-token.js`)
    }
    expect(fetchImpl).not.toHaveBeenCalled()

    // The local API is never contacted. A real no-refresh session with no
    // sources must fail before transport; this spy also blocks any regression.
    const outbound = jest.spyOn(http, 'request').mockImplementation(() => { throw new Error('unexpected local transport') })
    try {
      const tokenSession = createTokenSession({ origin: 'http://localhost:8000', profile: 'qa104', expectedUserId: 104,
        sources: [], refreshPolicy: 'never', homeDir })
      await expect(createApi({ apiUrl: 'http://localhost:8000', token: null, tokenSession }).getStatus('pl'))
        .rejects.toThrow('verify/missing-token; pass the local QA104 token: --token')
      expect(outbound).not.toHaveBeenCalled()
    } finally { outbound.mockRestore() }
    expect(requests).toEqual([])
    expect(identityRequests).toEqual([])
    expect(fs.existsSync(artifact('.task.json'))).toBe(false)
  })

  it('без входа отказывает и не оставляет задания, которое нельзя опубликовать', async () => {
    await expect(cli(['prepare', ...QUEST], { token: null })).rejects.toThrow('Нужен токен администратора')
    expect(fs.existsSync(artifact('.task.json'))).toBe(false)
    expect(writes()).toEqual([])
  })

  it('staff-список шагов закрыт (403) — задание не создаётся, публичная выдача правила не заменяет', async () => {
    staffStatus = 403
    await expect(cli(['prepare', ...QUEST])).rejects.toThrow('HTTP 403')
    expect(fs.existsSync(artifact('.task.json'))).toBe(false)
    expect(writes()).toEqual([])
  })

  it('опубликованный и актуальный перевод задания не даёт', async () => {
    translations.set('7:pl', { ...makePolishTranslation(), status: 'published' })
    await cli(['prepare', ...QUEST])
    expect(fs.existsSync(artifact('.task.json'))).toBe(false)
    expect(logged()).toContain('переводить нечего')
  })

  it('опубликованный перевод с устаревшим финалом даёт задание, хотя шаги актуальны', async () => {
    const published = makePolishTranslation() as Json
    translations.set('7:pl', { ...published, status: 'published', finale: { ...published.finale, stale: true } })
    await cli(['prepare', ...QUEST])
    expect(readArtifact('.task.json')).toMatchObject({ mode: 'incremental', translate_step_ids: [] })
  })

  it('у опубликованного перевода в задание идут только устаревшие шаги', async () => {
    translations.set('7:pl', { ...makePolishTranslation(), status: 'published' })
    staleStepIds = [TOWER_ID]
    await cli(['prepare', ...QUEST])
    const task = readArtifact('.task.json')
    expect(task).toMatchObject({ mode: 'incremental', translate_step_ids: [TOWER_ID] })
    expect(task.existing.steps).toHaveLength(3)
    expect(task.existing.steps[0]).not.toHaveProperty('source_hash')
  })

  it('принятые имена — из опубликованных переводов квестов того же города', async () => {
    QUESTS.push({ ...BASE_QUESTS[0], id: 11, quest_id: 'neighbor-quest' })
    translations.set('11:pl', { ...makePolishTranslation(), status: 'published' })
    translations.set('9:pl', { status: 'published', steps: [] })
    await cli(['prepare', ...QUEST])
    expect(readArtifact('.task.json').accepted_names).toEqual(
      expect.arrayContaining([{ source: 'Флорианские ворота', target: 'Brama Floriańska', from_quest: 'neighbor-quest' }]),
    )
    expect(requests).not.toContain('GET /api/quests/by-quest-id/second-quest/')
  })
})

describe('check', () => {
  it('зелёный перевод: отчёт по каждому шагу, checks в файле, задание проверяющему', async () => {
    await prepareAndTranslate()
    await cli(['check', ...QUEST])
    expect(logged()).toMatch(/ok\s+шаг «intro»: 10\/10/)
    expect(logged()).toMatch(/ok\s+шаг «1-gate»: 10\/10/)
    expect(logged()).toContain('без её вердикта публикация закрыта')
    expect(readArtifact('.json').checks.every((entry: Json) => entry.ok)).toBe(true)
    expect(readArtifact('.review-task.json').translation_sha256).toBe(
      reviewDigest({ task: readArtifact('.task.json'), translation: makePolishTranslation() }),
    )
  })

  it('файл без шага — отказ с названием шага и ненулевой выход', async () => {
    const broken = makePolishTranslation()
    broken.steps = broken.steps.filter((step) => step.step_id !== TOWER_ID)
    await prepareAndTranslate(broken)
    await expect(cli(['check', ...QUEST])).rejects.toThrow(ExpectedFailureError)
    expect(logged()).toContain('step_set: нет перевода: шаг «2-tower» (Башня — 82 метра)')
    expect(fs.existsSync(artifact('.review-task.json'))).toBe(false)
  })

  it('кириллица в польском переводе — отказ с названием шага и правила', async () => {
    const broken = makePolishTranslation()
    broken.steps[1].hint = 'Барельеф bardzo wysoko, pod dachem bramy.'
    await prepareAndTranslate(broken)
    await expect(cli(['check', ...QUEST])).rejects.toThrow('не пройдено проверок: 1')
    expect(logged()).toMatch(/ОТКАЗ шаг «1-gate»/)
    expect(logged()).toContain('script: шаг «1-gate» (Флорианские ворота — страж на рубеже): кириллица вне цитат в полях hint')
  })

  it('без задания и без файла перевода — понятный отказ', async () => {
    await expect(cli(['check', ...QUEST])).rejects.toThrow('сначала prepare')
    await cli(['prepare', ...QUEST])
    await expect(cli(['check', ...QUEST])).rejects.toThrow('нет файла перевода')
  })

  it('отказ проверяющего делает check красным', async () => {
    await prepareAndTranslate()
    writeReview(makePolishTranslation(), false)
    await expect(cli(['check', ...QUEST])).rejects.toThrow('не пройдено проверок: 4')
    expect(logged()).toContain('semantic: смысл искажён')
  })
})

describe('upload', () => {
  it('по умолчанию пишет черновик: тело без служебных полей, статус draft', async () => {
    await prepareAndTranslate()
    await cli(['upload', ...QUEST])
    expect(stored()).toMatchObject({ title: 'Quest po Krakowie: demo', status: 'draft' })
    expect(stored()!.steps.map((step: Json) => step.step_id)).toEqual([INTRO_ID, GATE_ID, TOWER_ID])
    expect(Object.keys(stored()!).sort()).toEqual(['finale', 'status', 'steps', 'title'])
    expect(stored()!.steps[1]).not.toHaveProperty('checks')
    expect(logged()).toContain('записан как draft')
  })

  it.each(['text', 'stale', 'finale'])('--publish отказывает, если после плана изменился %s', async (change) => {
    translations.set('7:pl', { ...makePolishTranslation(), status: 'draft' })
    await prepareAndTranslate()
    writeReview(makePolishTranslation())
    translationGets = 0
    beforeTranslationGet = (count) => {
      if (count !== 2) return
      if (change === 'text') stored()!.title = 'Nowa nazwa'
      if (change === 'stale') staleStepIds = [TOWER_ID]
      if (change === 'finale') stored()!.finale.stale = true
    }
    await expect(cli(['upload', ...QUEST, '--publish'])).rejects.toThrow('перевод изменился перед записью')
    expect(writes()).toEqual([])
  })

  it.each(['text', 'step', 'finale', 'status', 'stale'])('--publish отказывает при изменении %s после prepare, даже если последующие GET совпадают', async (change) => {
    translations.set('7:pl', { ...makePolishTranslation(), status: 'draft' })
    await prepareAndTranslate()
    writeReview(makePolishTranslation())
    if (change === 'text') stored()!.title = 'Nowa nazwa'
    if (change === 'step') stored()!.steps[1].hint = 'Nowa podpowiedź'
    if (change === 'finale') stored()!.finale.text = 'Nowy finał'
    if (change === 'status') stored()!.status = 'published'
    if (change === 'stale') staleStepIds = [TOWER_ID]
    await expect(cli(['upload', ...QUEST, '--publish'])).rejects.toThrow('перевод изменился после prepare')
    expect(writes()).toEqual([])
  })

  it('--publish отказывает, если перевод появился после prepare без перевода', async () => {
    await prepareAndTranslate()
    writeReview(makePolishTranslation())
    translations.set('7:pl', { ...makePolishTranslation(), status: 'draft', title: 'Nowa nazwa' })
    await expect(cli(['upload', ...QUEST, '--publish'])).rejects.toThrow('перевод изменился после prepare')
    expect(writes()).toEqual([])
  })

  it('новый prepare после чужой правки не разрешает старому вердикту перезаписать перевод', async () => {
    translations.set('7:pl', { ...makePolishTranslation(), status: 'draft' })
    await prepareAndTranslate()
    writeReview(makePolishTranslation())
    stored()!.title = 'Nowa nazwa'
    await cli(['prepare', ...QUEST])
    await expect(cli(['upload', ...QUEST, '--publish'])).rejects.toThrow('другой версии перевода')
    expect(writes()).toEqual([])
  })

  it('--publish требует новый prepare для прежнего задания без снимка', async () => {
    await prepareAndTranslate()
    const old = readArtifact('.task.json')
    delete old.accepted_sha256
    writeArtifact('.task.json', old)
    writeReview(makePolishTranslation())
    await expect(cli(['upload', ...QUEST, '--publish'])).rejects.toThrow('в задании нет снимка перевода')
    expect(writes()).toEqual([])
  })

  it('--publish без вердикта смысловой проверки не делает запроса записи', async () => {
    await prepareAndTranslate()
    await expect(cli(['upload', ...QUEST, '--publish'])).rejects.toThrow('смысловая проверка не проведена')
    expect(writes()).toEqual([])
  })

  it('--publish при зелёных проверках публикует; правка после проверки публикацию закрывает', async () => {
    await prepareAndTranslate()
    writeReview(makePolishTranslation())
    await cli(['upload', ...QUEST, '--publish'])
    expect(stored()!.status).toBe('published')

    const edited = makePolishTranslation()
    edited.steps[1].answer_variants.push('orzełek')
    writeArtifact('.json', edited)
    requests = []
    identityRequests = []
    await expect(cli(['upload', ...QUEST, '--publish'])).rejects.toThrow('другой версии перевода')
    expect(writes()).toEqual([])
    // Задание проверяющему уже от новой версии — повторная проверка возможна без ручной чистки.
    expect(readArtifact('.review-task.json').translation_sha256).toBe(
      reviewDigest({ task: readArtifact('.task.json'), translation: edited }),
    )
  })

  it.each([
    ['range', '{"min":6,"max":8}', '{"min":6,"max":9}'],
    ['approx', '{"target":82,"tolerance":5}', '{"target":83,"tolerance":5}'],
    ['any_text', '{"min_length":3}', '{"min_length":4}'],
  ])('upload --publish не принимает старый вердикт после изменения только %s', async (type, before, after) => {
    const withPattern = (value: string) => ({ steps: makeBundle().steps.map((step) => step.id === TOWER_ID
      ? { ...step, answer_pattern: { type, value } }
      : step) })
    bundlePatch = withPattern(before)
    await prepareAndTranslate()
    writeReview(makePolishTranslation())
    bundlePatch = withPattern(after)
    requests = []
    await expect(cli(['upload', ...QUEST, '--publish'])).rejects.toThrow('задание от прежней версии источника')
    expect(writes()).toEqual([])
  })

  it('#4364: --publish закрыт, пока у города нет названия в письменности перевода; черновик пишется', async () => {
    cityNames = new Map()
    await prepareAndTranslate()
    writeReview(makePolishTranslation())
    await expect(cli(['upload', ...QUEST, '--publish'])).rejects.toThrow('city-name --city 1 --locale pl')
    expect(writes()).toEqual([])
    await cli(['upload', ...QUEST])
    expect(stored()!.status).toBe('draft')

    await cli(['city-name', '--city', '1', '--locale', 'pl', '--name', 'Kraków'])
    requests = []
    await expect(cli(['upload', ...QUEST, '--publish'])).rejects.toThrow('перевод изменился после prepare')
    expect(writes()).toEqual([])
    await cli(['prepare', ...QUEST])
    await expect(cli(['upload', ...QUEST, '--publish'])).rejects.toThrow('другой версии перевода')
    writeReview(makePolishTranslation())
    await cli(['upload', ...QUEST, '--publish'])
    expect(stored()!.status).toBe('published')
  })

  it('перевод с потерянным шагом не пишется даже черновиком', async () => {
    const broken = makePolishTranslation()
    broken.steps.pop()
    await prepareAndTranslate(broken)
    await expect(cli(['upload', ...QUEST])).rejects.toThrow('запись черновика закрыта')
    expect(writes()).toEqual([])
  })

  it('опубликованный перевод черновиком не затирается без --publish', async () => {
    await prepareAndTranslate()
    translations.set('7:pl', { ...makePolishTranslation(), status: 'published' })
    await expect(cli(['upload', ...QUEST])).rejects.toThrow('снимет его с показа')
    // --force — про ручные шаги: снять перевод с показа он не разрешает.
    await expect(cli(['upload', ...QUEST, '--force'])).rejects.toThrow('снимет его с показа')
    await expect(cli(['upload', ...QUEST, '--publish', '--unpublish'])).rejects.toThrow(UsageError)
    expect(stored()!.status).toBe('published')
    expect(writes()).toEqual([])

    await cli(['upload', ...QUEST, '--unpublish'])
    expect(stored()!.status).toBe('draft')
  })

  it('ручной перевод шага на сервере сохраняется; --force его перезаписывает', async () => {
    const human = makePolishTranslation()
    human.steps[1] = { ...human.steps[1], task: 'Ręcznie poprawione zadanie.', origin: 'human' }
    translations.set('7:pl', { ...human, status: 'draft' })
    await prepareAndTranslate()

    await cli(['upload', ...QUEST])
    expect(stored()!.steps[1]).toMatchObject({ task: 'Ręcznie poprawione zadanie.', origin: 'human' })
    expect(logged()).toContain(`ручной перевод сохранён в шагах ${GATE_ID}`)

    await cli(['upload', ...QUEST, '--force'])
    expect(stored()!.steps[1]).toMatchObject({ origin: 'machine' })
    expect(stored()!.steps[1].task).toContain('Jaki ptak')
  })

  it('отказ сервера 400 показывает причину и недостающие шаги, а не «успех»', async () => {
    await prepareAndTranslate()
    writeReview(makePolishTranslation())
    sourceStepIds = [INTRO_ID, GATE_ID, TOWER_ID, 73]
    await expect(cli(['upload', ...QUEST, '--publish'])).rejects.toThrow('сервер отклонил перевод: missing_steps (steps); missing_step_ids: 73')
    expect(stored()).toBeUndefined()
  })
})

describe('strict batch receipt document', () => {
  it('accepts DRF trimming of reviewed strings and exact origin, not missing blank fields', () => {
    const planned = { ...makePolishTranslation(), status: 'published' }
    planned.title = ` ${planned.title}\u00a0`
    planned.steps[0].hint = '  '
    const actual = { ...makePolishTranslation(), status: 'published',
      steps: makePolishTranslation().steps.map(step => ({ ...step, source_hash: 'a'.repeat(64), stale: false })),
      finale: { ...makePolishTranslation().finale, source_hash: 'b'.repeat(64), stale: false } }
    const receipt = { city_id: 1, city_names: [], translations: [{ locale: 'pl', document: actual,
      version: 'a'.repeat(64), changed: true }] }
    expect(matchesPublishedDocument(actual, planned)).toBe(true)
    expect(() => verifyBatchReceipt(receipt, 1, [{ locale: 'pl', expected_version: 'b'.repeat(64), document: planned }])).not.toThrow()
    const noOp = { ...receipt, translations: [{ ...receipt.translations[0], changed: false, version: 'b'.repeat(64) }] }
    expect(() => verifyBatchReceipt(noOp, 1, [{ locale: 'pl', expected_version: 'b'.repeat(64), document: planned }])).not.toThrow()
    expect(() => verifyBatchReceipt({ ...receipt, translations: [{ ...receipt.translations[0], changed: false }] }, 1,
      [{ locale: 'pl', expected_version: 'b'.repeat(64), document: planned }])).toThrow('результат неизвестен')
    delete (actual.steps[0] as Partial<typeof actual.steps[number]>).hint
    expect(matchesPublishedDocument(actual, planned)).toBe(false)
    expect(() => verifyBatchReceipt(receipt, 1, [{ locale: 'pl', expected_version: 'b'.repeat(64), document: planned }])).toThrow('результат неизвестен')
  })
})

describe('sweep', () => {
  const printed = () => JSON.parse(stdoutSpy.mock.calls.map((call) => call[0]).join(''))
  const pairOf = (report: Json, locale: string, questId = 'demo-quest') =>
    report.pairs.find((pair: Json) => pair.quest_id === questId && pair.locale === locale)
  const prepareLocale = async (locale: string, translation: unknown = null) => {
    await cli(['prepare', '--quest', 'demo-quest', '--locale', locale])
    if (translation) fs.writeFileSync(artifact('.json', locale), JSON.stringify(translation))
  }
  // Польский текст с английской подписью кнопки: проверка ui_labels сверяет её с интерфейсом en.
  const withEnglishButton = (translation: ReturnType<typeof makePolishTranslation>) => {
    translation.steps[0].task = translation.steps[0].task.replace('Rozpocznij quest', 'Start quest')
    return translation
  }

  const prepareTwoReady = async () => {
    await prepareAndTranslate()
    writeReview(makePolishTranslation())
    cityNames.set('1:en', 'Krakow')
    const english = withEnglishButton(makePolishTranslation())
    await prepareLocale('en', english)
    writeReview(english, true, 'en')
    requests = []
    stdoutSpy.mockClear()
  }

  it('publishes the ready reviewed locales in one conditional quest batch (#5421)', async () => {
    await prepareTwoReady()
    await cli(['sweep', 'demo-quest', '--json'])
    expect(printed()).toMatchObject({ pairs: expect.arrayContaining([
      expect.objectContaining({ locale: 'pl', status: 'published' }),
      expect.objectContaining({ locale: 'en', status: 'published' }),
    ]) })
    expect(writes()).toEqual(['PUT /api/quests/7/translation-batch/'])
    expect(batchCalls).toHaveLength(1)
    expect(batchCalls[0]).toMatchObject({
      expected_city_id: 1,
      translations: [
        { locale: 'pl', expected_version: expect.stringMatching(/^[a-f0-9]{64}$/), document: { status: 'published' } },
        { locale: 'en', expected_version: expect.stringMatching(/^[a-f0-9]{64}$/), document: { status: 'published' } },
      ],
    })
    expect(batchCalls[0]).not.toHaveProperty('city_names')
    expect(pairOf(printed(), 'pl').status).toBe('published')
    expect(pairOf(printed(), 'en').status).toBe('published')
    expect(pairOf(printed(), 'be').status).toBe('no_task')
    expect(JSON.stringify(printed())).not.toContain('expected_version')
    expect(translations.get('7:en')!.status).toBe('published')
  })

  it('accepts a complete semantic receipt independent of canonical step order', async () => {
    await prepareTwoReady()
    batchReceiptRewrite = receipt => ({ ...receipt, translations: receipt.translations.map((entry: Json) => ({
      ...entry, document: { ...entry.document, steps: [...entry.document.steps].reverse() },
    })) })
    await cli(['sweep', 'demo-quest', '--json'])
    expect(writes()).toEqual(['PUT /api/quests/7/translation-batch/'])
    expect(pairOf(printed(), 'pl').status).toBe('published')
    expect(pairOf(printed(), 'en').status).toBe('published')
  })

  it.each([null, 'not-a-version', 'a'.repeat(64) + ', ' + 'b'.repeat(64)])(
    'missing or malformed version on one ready locale blocks the entire batch (%s)', async (version) => {
      await prepareTwoReady()
      versionHeaderOverrides.set('7:en', version)
      await expect(cli(['sweep', 'demo-quest', '--json'])).rejects.toThrow('2 из 4 пар с отказом')
      expect(writes()).toEqual([])
      expect(pairOf(printed(), 'pl').status).toBe('upload_failed')
      expect(pairOf(printed(), 'en').details[0]).toContain('нет подтверждённой версии')
    },
  )

  it('changed accepted translation after prepare blocks the other ready locale without any PUT', async () => {
    await prepareTwoReady()
    translations.set('7:en', { ...withEnglishButton(makePolishTranslation()), title: 'Human edit', status: 'draft' })
    await expect(cli(['sweep', 'demo-quest', '--json'])).rejects.toThrow('2 из 4 пар с отказом')
    expect(writes()).toEqual([])
    expect(pairOf(printed(), 'en').details[0]).toContain('изменился после prepare')
    expect(pairOf(printed(), 'pl').status).toBe('upload_failed')
  })

  it('changes to the source during version reads stop the whole batch before PUT', async () => {
    await prepareTwoReady()
    beforeTranslationGet = () => { bundlePatch = { title: 'Новый русский источник' } }
    await expect(cli(['sweep', 'demo-quest', '--json'])).rejects.toThrow('2 из 4 пар с отказом')
    expect(writes()).toEqual([])
    expect(pairOf(printed(), 'pl').details[0]).toContain('источник или город изменился')
    expect(pairOf(printed(), 'en').status).toBe('upload_failed')
  })

  it('fresh city proof after the receipt refuses a stale localized catalogue name', async () => {
    await prepareTwoReady()
    // A cached catalogue would still claim that the English name exists.
    catalogCityNamesOverride.set('1:en', 'Krakow')
    cityNames.delete('1:en')
    await expect(cli(['sweep', 'demo-quest', '--json'])).rejects.toThrow('2 из 4 пар с отказом')
    expect(writes()).toEqual([])
    expect(requests).toContain('GET /api/quest-cities/1/?lang=en')
    expect(requests).not.toContain('GET /api/quests/?perPage=200&lang=en')
    expect(pairOf(printed(), 'en').details[0]).toContain('нет названия на en')
    expect(pairOf(printed(), 'pl').status).toBe('upload_failed')
  })

  it('rejects a city alias/move before batch publication', async () => {
    await prepareTwoReady()
    cityDetailRewrite = (value, locale) => locale === 'en' ? { ...value, id: 2 } : value
    await expect(cli(['sweep', 'demo-quest', '--json'])).rejects.toThrow('2 из 4 пар с отказом')
    expect(writes()).toEqual([])
    expect(pairOf(printed(), 'en').details[0]).toContain('канонический город')
  })

  it('a city-locale edit after receipts invalidates the batch token without any fallback', async () => {
    await prepareTwoReady()
    beforeBatchPut = () => { cityNames.set('1:en', 'Changed city name') }
    await expect(cli(['sweep', 'demo-quest', '--json'])).rejects.toThrow('2 из 4 пар с отказом')
    expect(writes()).toEqual(['PUT /api/quests/7/translation-batch/'])
    expect(stored()).toBeUndefined()
    expect(translations.get('7:en')).toBeUndefined()
    expect(pairOf(printed(), 'pl').details[0]).toContain('HTTP 409')
  })

  it('CAS conflict after preflight is one failed transaction, not sequential fallback', async () => {
    await prepareTwoReady()
    beforeBatchPut = () => {
      translations.set('7:en', { ...withEnglishButton(makePolishTranslation()), title: 'Concurrent edit', status: 'draft' })
    }
    await expect(cli(['sweep', 'demo-quest', '--json'])).rejects.toThrow('2 из 4 пар с отказом')
    expect(writes()).toEqual(['PUT /api/quests/7/translation-batch/'])
    expect(stored()).toBeUndefined()
    expect(translations.get('7:en')!.title).toBe('Concurrent edit')
    expect(pairOf(printed(), 'pl').details[0]).toContain('HTTP 409')
    expect(pairOf(printed(), 'en').status).toBe('upload_failed')
  })

  it.each([404, 401, 503])('batch HTTP %s has no replay or single-PUT fallback', async (status) => {
    await prepareTwoReady()
    uploadRefusal = { status }
    await expect(cli(['sweep', 'demo-quest', '--json'])).rejects.toThrow('2 из 4 пар с отказом')
    expect(writes()).toEqual(['PUT /api/quests/7/translation-batch/'])
    expect(stored()).toBeUndefined()
    expect(translations.get('7:en')).toBeUndefined()
  })

  it('does not trust stale summary when the versioned reconciliation GET is stale', async () => {
    await prepareAndTranslate()
    writeReview(makePolishTranslation())
    await cli(['sweep', 'demo-quest', '--json'])
    requests = []
    stdoutSpy.mockClear()
    beforeTranslationGet = () => { freshBatchPairs.delete('7:pl'); staleStepIds = [GATE_ID] }
    await expect(cli(['sweep', 'demo-quest', '--json'])).rejects.toThrow(ExpectedFailureError)
    expect(writes()).toEqual([])
    expect(pairOf(printed(), 'pl').status).not.toBe('published')
  })

  it('does not reconcile a human-origin reviewed step whose server origin became machine', async () => {
    const human = makePolishTranslation()
    human.steps[0].origin = 'human'
    translations.set('7:pl', { ...human, status: 'draft' })
    await prepareAndTranslate(human)
    writeReview(human)
    await cli(['sweep', 'demo-quest', '--json'])
    requests = []
    stdoutSpy.mockClear()
    beforeTranslationGet = () => { translations.get('7:pl')!.steps[0].origin = 'machine' }
    await expect(cli(['sweep', 'demo-quest', '--json'])).rejects.toThrow(ExpectedFailureError)
    expect(writes()).toEqual([])
    expect(pairOf(printed(), 'pl').status).not.toBe('published')
  })

  it('rejects a malformed versioned GET during no-op reconciliation', async () => {
    await prepareAndTranslate()
    writeReview(makePolishTranslation())
    await cli(['sweep', 'demo-quest', '--json'])
    requests = []
    stdoutSpy.mockClear()
    beforeTranslationGet = () => { delete translations.get('7:pl')!.steps[0].hint }
    await expect(cli(['sweep', 'demo-quest', '--json'])).rejects.toThrow(ExpectedFailureError)
    expect(writes()).toEqual([])
    expect(pairOf(printed(), 'pl').status).toBe('error')
  })

  it.each([
    (receipt: Json) => ({ ...receipt, translations: receipt.translations.slice(0, 1) }),
    (receipt: Json) => ({ ...receipt, city_id: 2 }),
    (receipt: Json) => ({ ...receipt, translations: [{ ...receipt.translations[0], changed: false }, receipt.translations[1]] }),
    (receipt: Json) => ({ ...receipt, translations: [receipt.translations[0], receipt.translations[0]] }),
    (receipt: Json) => ({ ...receipt, translations: [{ ...receipt.translations[0], version: 'bad' }, receipt.translations[1]] }),
    (receipt: Json) => {
      delete receipt.translations[0].document.steps[0].hint
      return receipt
    },
    (receipt: Json) => {
      delete receipt.translations[0].document.steps[0].answer_variants
      return receipt
    },
    (receipt: Json) => {
      receipt.translations[0].document.steps[0].hint = false
      return receipt
    },
    (receipt: Json) => ({ ...receipt, translations: [{ ...receipt.translations[0], document: {
      ...receipt.translations[0].document, steps: receipt.translations[0].document.steps.map(
        (step: Json) => ({ ...step, origin: 'human' })) } }, receipt.translations[1]] }),
  ])('ambiguous 200 receipt never claims success or repeats an atomic mutation', async (rewrite) => {
    await prepareTwoReady()
    batchReceiptRewrite = rewrite
    await expect(cli(['sweep', 'demo-quest', '--json'])).rejects.toThrow('2 из 4 пар с отказом')
    expect(writes()).toEqual(['PUT /api/quests/7/translation-batch/'])
    expect(pairOf(printed(), 'pl').details[0]).toContain('результат неизвестен')
    expect(pairOf(printed(), 'en').status).toBe('upload_failed')
    // Server actually committed; a subsequent operator run first reconciles data.
    expect(stored()!.status).toBe('published')
    requests = []
    stdoutSpy.mockClear()
    await cli(['sweep', 'demo-quest', '--json'])
    expect(writes()).toEqual([])
    expect(pairOf(printed(), 'pl').status).toBe('published')
    expect(pairOf(printed(), 'en').status).toBe('published')
  })

  it('одна волна: готовая пара публикуется, остальные получают состояние по месту в конвейере', async () => {
    await prepareAndTranslate()
    writeReview(makePolishTranslation())
    // Польский текст проходит структурные проверки и для en: ни кириллицы, ни потерь.
    await prepareLocale('en', withEnglishButton(makePolishTranslation()))
    await prepareLocale('be')
    requests = []
    identityRequests = []
    await cli(['sweep', 'demo-quest', '--json'])
    const report = printed()
    expect(report.quests).toEqual(['demo-quest'])
    expect(report.summary).toEqual({ no_task: 1, awaiting_translation: 1, needs_review: 1, published: 1 })
    expect(report.failed).toBe(0)
    expect(pairOf(report, 'pl')).toMatchObject({ status: 'published', details: ['опубликован, шагов 3'] })
    expect(pairOf(report, 'en')).toMatchObject({ status: 'needs_review', details: [expect.stringContaining('нет вердикта')] })
    expect(pairOf(report, 'en').details[0]).toContain('en/demo-quest.review-task.json')
    expect(pairOf(report, 'be')).toMatchObject({ status: 'awaiting_translation', details: [expect.stringContaining('be/demo-quest.json')] })
    expect(pairOf(report, 'uk')).toMatchObject({ status: 'no_task', details: [expect.stringContaining('prepare')] })
    expect(writes()).toEqual(['PUT /api/quests/7/translation-batch/'])
    expect(stored()!.status).toBe('published')
    // Задание проверяющему для en уже лежит рядом — его и отдают агенту.
    expect(fs.existsSync(artifact('.review-task.json', 'en'))).toBe(true)
  })

  it('повторная волна пропускает опубликованную пару по статусу сервера: ни проверок, ни записи', async () => {
    await prepareAndTranslate()
    writeReview(makePolishTranslation())
    await cli(['sweep', 'demo-quest', '--json'])
    fs.unlinkSync(artifact('.review-task.json'))
    requests = []
    identityRequests = []
    stdoutSpy.mockClear()
    await cli(['sweep', 'demo-quest', '--json'])
    expect(pairOf(printed(), 'pl')).toMatchObject({ status: 'published', details: ['уже опубликован на сервере'] })
    expect(requests).toContain('GET /api/quests/7/translations/pl/')
    expect(writes()).toEqual([])
    expect(fs.existsSync(artifact('.review-task.json'))).toBe(false)
  })

  it('старый вердикт после повторного перевода — needs_review, а не отказ проверяющего', async () => {
    await prepareAndTranslate()
    writeReview(makePolishTranslation())
    const retranslated = makePolishTranslation()
    retranslated.steps[1].hint = 'Płaskorzeźba jest wysoko, tuż pod dachem bramy.'
    writeArtifact('.json', retranslated)
    await cli(['sweep', 'demo-quest', '--json'])
    const report = printed()
    expect(pairOf(report, 'pl')).toMatchObject({ status: 'needs_review', details: [expect.stringContaining('другой версии')] })
    expect(report.failed).toBe(0)
    expect(writes()).toEqual([])
    expect(readArtifact('.review-task.json').translation_sha256).toBe(
      reviewDigest({ task: readArtifact('.task.json'), translation: retranslated }),
    )
  })

  it('отказ проверяющего и структурный отказ — красные строки с причиной и ненулевой выход', async () => {
    await prepareAndTranslate()
    writeReview(makePolishTranslation(), false)
    const broken = makePolishTranslation()
    broken.steps[1].hint = 'Барельеф bardzo wysoko, pod dachem bramy.'
    await prepareLocale('en', withEnglishButton(broken))
    await expect(cli(['sweep', 'demo-quest'])).rejects.toThrow('2 из 4 пар с отказом')
    expect(logged()).toMatch(/demo-quest\s+pl\s+review_refused\s+semantic: смысл искажён; semantic: смысл искажён \(и ещё 2\)/)
    expect(logged()).toMatch(/demo-quest\s+en\s+struct_fail\s+script: шаг «1-gate» \(Флорианские ворота — страж на рубеже\): кириллица/)
    expect(logged()).toContain('Итого: no_task 2, struct_fail 1, review_refused 1')
    expect(writes()).toEqual([])
  })

  it('отказ сервера при публикации — upload_failed с причиной сервера, остальные пары не теряются', async () => {
    await prepareAndTranslate()
    writeReview(makePolishTranslation())
    sourceStepIds = [INTRO_ID, GATE_ID, TOWER_ID, 73]
    await expect(cli(['sweep', 'demo-quest', '--json'])).rejects.toThrow(ExpectedFailureError)
    const report = printed()
    expect(pairOf(report, 'pl')).toMatchObject({ status: 'upload_failed', details: [expect.stringContaining('missing_step_ids: 73')] })
    expect(report.summary).toEqual({ no_task: 3, upload_failed: 1 })
    expect(stored()).toBeUndefined()
  })

  it('sweep не публикует чужую свежую редакцию между prepare и запуском', async () => {
    translations.set('7:pl', { ...makePolishTranslation(), status: 'draft' })
    await prepareAndTranslate()
    writeReview(makePolishTranslation())
    stored()!.title = 'Nowa nazwa'
    await expect(cli(['sweep', 'demo-quest', '--json'])).rejects.toThrow(ExpectedFailureError)
    expect(pairOf(printed(), 'pl')).toMatchObject({ status: 'upload_failed', details: [expect.stringContaining('перевод изменился после prepare')] })
    expect(writes()).toEqual([])
  })

  it('квест правили после prepare: задание от прежней версии — no_task, перевод прежнего текста не публикуется', async () => {
    await prepareAndTranslate()
    writeReview(makePolishTranslation())
    bundlePatch = { title: 'Квест по Кракову: демо, новая редакция' }
    requests = []
    identityRequests = []
    await cli(['sweep', 'demo-quest', '--json'])
    const report = printed()
    expect(pairOf(report, 'pl')).toMatchObject({ status: 'no_task', details: [expect.stringContaining('прежней версии источника')] })
    expect(report.failed).toBe(0)
    expect(writes()).toEqual([])
    // Источник читается один раз на квест, а не на каждую пару.
    expect(requests.filter((line) => line === 'GET /api/quests/by-quest-id/demo-quest/')).toHaveLength(1)
  })

  it('задание от прежней версии без перевода — no_task до того, как переводчик переведёт старый текст', async () => {
    await prepareLocale('en')
    bundlePatch = { title: 'Квест по Кракову: демо, новая редакция' }
    await cli(['sweep', 'demo-quest', '--json'])
    expect(pairOf(printed(), 'en')).toMatchObject({ status: 'no_task', details: [expect.stringContaining('прежней версии источника')] })
  })

  it('изменение только границы range после prepare запрещает публикацию прежнего вердикта', async () => {
    await prepareAndTranslate()
    writeReview(makePolishTranslation())
    bundlePatch = { steps: makeBundle().steps.map((step) => step.id === TOWER_ID
      ? { ...step, answer_pattern: { type: 'range', value: '{"min":6,"max":9}' } }
      : step) }
    requests = []
    await cli(['sweep', 'demo-quest', '--json'])
    expect(pairOf(printed(), 'pl')).toMatchObject({ status: 'no_task', details: [expect.stringContaining('прежней версии источника')] })
    expect(writes()).toEqual([])
  })

  it('старое задание без параметров range требует prepare вместо публикации', async () => {
    await prepareAndTranslate()
    const task = readArtifact('.task.json')
    for (const step of task.source.steps) delete step.answer_rule_parameters
    writeArtifact('.task.json', task)
    writeReview(makePolishTranslation())
    requests = []
    await cli(['sweep', 'demo-quest', '--json'])
    expect(pairOf(printed(), 'pl')).toMatchObject({ status: 'no_task', details: [expect.stringContaining('прежней версии источника')] })
    expect(writes()).toEqual([])
  })

  it('задание от прежней версии при полном опубликованном переводе — published, а не круг «prepare»', async () => {
    await prepareAndTranslate()
    translations.set('7:pl', { ...makePolishTranslation(), status: 'published' })
    bundlePatch = { title: 'Квест по Кракову: демо, новая редакция' }
    fs.unlinkSync(artifact('.json'))
    await cli(['sweep', 'demo-quest', '--json'])
    expect(pairOf(printed(), 'pl')).toMatchObject({
      status: 'published',
      details: [expect.stringMatching(/^уже опубликован на сервере; .*прежней версии источника/)],
    })
    expect(writes()).toEqual([])
  })

  it('квест, которого сервер не отдаёт, — error этой пары с причиной; отчёт и остальные пары на месте', async () => {
    await prepareAndTranslate()
    writeReview(makePolishTranslation())
    fs.mkdirSync(path.join(workDir, 'pl'), { recursive: true })
    fs.copyFileSync(artifact('.task.json'), path.join(workDir, 'pl', 'second-quest.task.json'))
    fs.copyFileSync(artifact('.json'), path.join(workDir, 'pl', 'second-quest.json'))
    await expect(cli(['sweep', 'second-quest', 'demo-quest', '--json'])).rejects.toThrow('1 из 8 пар с отказом')
    const report = printed()
    expect(pairOf(report, 'pl', 'second-quest')).toMatchObject({ status: 'error', details: ['квест second-quest не найден'] })
    expect(pairOf(report, 'pl')).toMatchObject({ status: 'published' })
    expect(report.summary).toEqual({ no_task: 6, error: 1, published: 1 })
    expect(writes()).toEqual(['PUT /api/quests/7/translation-batch/'])
    // Отказ сервера по квесту тоже один на все локали, а не повтор на каждую пару.
    expect(requests.filter((line) => line === 'GET /api/quests/by-quest-id/second-quest/')).toHaveLength(1)
  })

  it('устаревший на сервере шаг при том же тексте записывается заново: сервер узнаёт о проверке по новому источнику', async () => {
    translations.set('7:pl', { ...makePolishTranslation(), status: 'published' })
    staleStepIds = [TOWER_ID]
    await cli(['prepare', ...QUEST])
    expect(readArtifact('.task.json')).toMatchObject({ mode: 'incremental', translate_step_ids: [TOWER_ID] })
    writeArtifact('.json', makePolishTranslation())
    writeReview(makePolishTranslation())
    requests = []
    identityRequests = []
    await cli(['sweep', 'demo-quest', '--json'])
    expect(pairOf(printed(), 'pl')).toMatchObject({ status: 'published', details: ['опубликован, шагов 3'] })
    expect(writes()).toEqual(['PUT /api/quests/7/translation-batch/'])
  })

  it('ручные шаги на сервере: если документ не изменился бы, пара опубликована без записи', async () => {
    await prepareAndTranslate()
    writeReview(makePolishTranslation())
    const human = makePolishTranslation()
    human.steps[1] = { ...human.steps[1], task: 'Ręcznie poprawione zadanie.', origin: 'human' }
    translations.set('7:pl', { ...human, status: 'published' })
    await cli(['sweep', 'demo-quest', '--json'])
    expect(pairOf(printed(), 'pl')).toMatchObject({ status: 'published', details: ['уже опубликован на сервере'] })
    expect(writes()).toEqual([])
    expect(stored()!.steps[1].origin).toBe('human')
  })

  it('пара без задания: полный опубликованный перевод на сервере — published, неполный — no_task', async () => {
    // `prepare` на полном опубликованном переводе задания не создаёт — совет «prepare» был бы пустым кругом.
    translations.set('7:uk', { ...makePolishTranslation(), status: 'published' })
    const partial = makePolishTranslation()
    partial.steps = partial.steps.filter((step: Json) => step.step_id !== TOWER_ID)
    translations.set('7:en', { ...partial, status: 'published' })
    await cli(['sweep', 'demo-quest', '--json'])
    const report = printed()
    expect(pairOf(report, 'uk')).toMatchObject({ status: 'published', details: ['уже опубликован на сервере'] })
    expect(pairOf(report, 'en')).toMatchObject({ status: 'no_task', details: [expect.stringContaining('prepare')] })
    expect(report.summary).toEqual({ no_task: 3, published: 1 })
    expect(requests.filter((line) => line.includes('/translations/') && !line.includes('/status/')))
      .toEqual(['GET /api/quests/7/translations/uk/'])
  })

  it('битый вердикт проверяющего — отказ этой пары с путём файла, остальные пары в отчёте', async () => {
    await prepareAndTranslate()
    fs.writeFileSync(artifact('.review.json'), '{"verdicts": [')
    await expect(cli(['sweep', 'demo-quest', '--json'])).rejects.toThrow('1 из 4 пар с отказом')
    const report = printed()
    expect(pairOf(report, 'pl')).toMatchObject({ status: 'struct_fail', details: [expect.stringContaining('pl/demo-quest.review.json — не JSON')] })
    expect(report.summary).toEqual({ no_task: 3, struct_fail: 1 })
    expect(writes()).toEqual([])
  })

  it('--from-next берёт квесты из выборки next; пустая выборка — ненулевой выход, а не зелёный отчёт', async () => {
    await cli(['sweep', '--from-next', '1', '--order', 'catalog', '--json'])
    const report = printed()
    expect(report.quests).toEqual(['second-quest'])
    expect(report.pairs.map((pair: Json) => [pair.locale, pair.status])).toEqual([
      ['be', 'no_task'],
      ['uk', 'no_task'],
      ['pl', 'no_task'],
      ['en', 'no_task'],
    ])
    expect(requests.filter((line) => line.includes('/translations/status/'))).toHaveLength(1)

    for (const code of ['be', 'uk', 'pl', 'en']) {
      translations.set(`9:${code}`, { status: 'published', steps: [] })
      translations.set(`7:${code}`, { ...makePolishTranslation(), status: 'published' })
    }
    await expect(cli(['sweep', '--from-next', '5', '--order', 'catalog'])).rejects.toThrow(EmptySelectionError)
    expect(writes()).toEqual([])
  })
})

describe('fix-ui-labels (#3799)', () => {
  const printed = () => JSON.parse(stdoutSpy.mock.calls.map((call) => call[0]).join(''))
  const FIX = ['fix-ui-labels', '--locale', 'pl']
  const publishedWithFormerLabel = () => {
    const translation = makePolishTranslation() as Json
    translation.steps[0].task = 'Naciśnij «Rozpocznij zadanie» — trop zaczyna się przy bramie.'
    return { ...translation, status: 'published' }
  }

  it('dry-run: прежняя подпись кнопки — fixable, записи нет', async () => {
    translations.set('7:pl', publishedWithFormerLabel())
    await cli([...FIX, '--json'])
    const report = printed()
    expect(report).toMatchObject({ locale: 'pl', apply: false, summary: { fixable: 1 }, steps: { fixable: 1, manual: 0 } })
    expect(report.pairs[0]).toMatchObject({
      quest_id: 'demo-quest',
      status: 'fixable',
      replacements: [{ step_id: INTRO_ID, field: 'task', from: 'Rozpocznij zadanie', to: 'Rozpocznij quest' }],
    })
    expect(writes()).toEqual([])
  })

  it('--apply публикует только замену подписи, сверяет GET и оставляет след; повтор — clean', async () => {
    translations.set('7:pl', publishedWithFormerLabel())
    await cli([...FIX, '--apply'])
    expect(writes()).toEqual(['PUT /api/quests/7/translations/pl/'])
    const expected = makePolishTranslation()
    expect(stored()).toMatchObject({ status: 'published', title: expected.title })
    expect(stored()!.steps.map((step: Json) => step.task)).toEqual(expected.steps.map((step) => step.task))
    expect(JSON.parse(fs.readFileSync(artifact('.ui-label-fix.json'), 'utf8'))).toMatchObject({
      kind: 'quest-translation-ui-label-fix',
      replacements: [{ from: 'Rozpocznij zadanie', to: 'Rozpocznij quest' }],
    })
    requests = []
    stdoutSpy.mockClear()
    await cli([...FIX, '--apply', '--json'])
    expect(printed().summary).toEqual({ clean: 1 })
    expect(writes()).toEqual([])
  })

  it.each(['stale-before-plan', 'stale-before-put', 'text'])('fix-ui-labels отказывает при %s', async (change) => {
    translations.set('7:pl', publishedWithFormerLabel())
    beforeTranslationGet = (count) => {
      if (change === 'stale-before-plan' && count === 1) staleStepIds = [TOWER_ID]
      if (change === 'stale-before-put' && count === 2) staleStepIds = [TOWER_ID]
      if (change === 'text' && count === 2) stored()!.title = 'Nowa nazwa'
    }
    await cli([...FIX, '--apply', '--json'])
    expect(printed().pairs[0]).toMatchObject({ status: 'manual' })
    expect(writes()).toEqual([])
  })

  it('устаревшая пара и иное расхождение — manual: обычный путь, без записи', async () => {
    translations.set('7:pl', publishedWithFormerLabel())
    staleStepIds = [TOWER_ID]
    await cli([...FIX, '--apply', '--json'])
    expect(printed().pairs[0]).toMatchObject({ status: 'manual', details: [expect.stringContaining('устарела на сервере')] })

    const invented = publishedWithFormerLabel()
    invented.steps[0].task = 'Naciśnij «Zaczynamy» — trop zaczyna się przy bramie.'
    translations.set('7:pl', invented)
    staleStepIds = []
    stdoutSpy.mockClear()
    await cli([...FIX, '--apply', 'demo-quest', 'second-quest', '--json'])
    const report = printed()
    expect(report.pairs.map((pair: Json) => [pair.quest_id, pair.status])).toEqual([['demo-quest', 'manual'], ['second-quest', 'not_published']])
    expect(report.pairs[0].details[0]).toContain('«Zaczynamy»')
    expect(writes()).toEqual([])
  })

  it('prepare по устаревшей паре кладёт в existing уже исправленную подпись: шаг вне задания не держит check красным', async () => {
    translations.set('7:pl', publishedWithFormerLabel())
    staleStepIds = [TOWER_ID]
    await cli(['prepare', ...QUEST])
    const task = readArtifact('.task.json')
    expect(task.translate_step_ids).toEqual([TOWER_ID])
    expect(task.existing.steps[0].task).toBe(makePolishTranslation().steps[0].task)
    expect(task.notes.join(' ')).toContain('прежняя подпись кнопки')
  })

  it.each([
    [['fix-ui-labels', '--locale', 'pl', 'Demo_Quest'], '"Demo_Quest" — не quest_id'],
    [['fix-ui-labels'], 'нужен --locale'],
    [['check', ...QUEST, '--apply'], '--apply не относится к check'],
  ])('%j — ошибка вызова', async (tokens, message) => {
    await expect(cli(tokens)).rejects.toThrow(message)
    expect(requests).toEqual([])
  })
})

describe('next, status, city-name', () => {
  beforeEach(() => { cityNames = new Map() })

  const printed = () => JSON.parse(stdoutSpy.mock.calls.map((call) => call[0]).join(''))

  it('next возвращает квесты без полного перевода в каталожном порядке и города без названия', async () => {
    await cli(['next', '--count', '10', '--order', 'catalog', '--json'])
    const result = printed()
    expect(result).toMatchObject({ order: 'catalog', remaining: 2 })
    expect(result.quests.map((quest: Json) => quest.quest_id)).toEqual(['second-quest', 'demo-quest'])
    expect(result.quests[0].locales).toEqual({ be: 'missing', uk: 'missing', pl: 'missing', en: 'missing' })
    expect(result.cities).toEqual([
      { city_id: 1, name: 'Краков', locales: ['be', 'uk', 'pl', 'en'] },
      { city_id: 2, name: 'Минск', locales: ['be', 'uk', 'pl', 'en'] },
    ])
  })

  it('next соблюдает --count и не возвращает квест, опубликованный на всех локалях', async () => {
    for (const code of ['be', 'uk', 'pl', 'en']) translations.set(`9:${code}`, { status: 'published', steps: [] })
    cityNames.set('1:pl', 'Kraków')
    staleStepIds = [GATE_ID]
    translations.set('7:en', { ...makePolishTranslation(), status: 'published' })
    await cli(['next', '--count', '1', '--order', 'catalog', '--json'])
    const result = printed()
    expect(result.remaining).toBe(1)
    expect(result.quests).toHaveLength(1)
    expect(result.quests[0]).toMatchObject({ quest_id: 'demo-quest', locales: { be: 'missing', uk: 'missing', pl: 'missing', en: 'published, stale 1' } })
    expect(result.cities).toEqual([{ city_id: 1, name: 'Краков', locales: ['be', 'uk', 'en'] }])
  })

  it('status считает published/draft/missing/stale по квестам каталога', async () => {
    translations.set('7:pl', { ...makePolishTranslation(), status: 'published' })
    translations.set('9:pl', { status: 'draft', steps: [] })
    staleStepIds = [TOWER_ID]
    await cli(['status', '--json'])
    const summary = printed()
    expect(summary.map((row: Json) => row.locale)).toEqual(['be', 'uk', 'pl', 'en'])
    expect(summary[2]).toEqual({ locale: 'pl', quests: 2, published: 1, draft: 1, missing: 0, stale: 1, incomplete: 0, finale_missing: 0, finale_stale: 0 })
    expect(summary[0]).toMatchObject({ published: 0, draft: 0, missing: 2 })
  })

  it.each(['missing', 'stale'])('next and sweep select a published finale-only %s pair without any PUT', async (finale) => {
    QUESTS = [BASE_QUESTS[0]]
    for (const code of ['be', 'uk', 'pl', 'en']) translations.set(`7:${code}`, { ...makePolishTranslation(), status: 'published' })
    finaleStatuses.set('7:pl', finale)
    await cli(['next', '--count', '10', '--order', 'catalog', '--json'])
    expect(printed()).toMatchObject({ remaining: 1, quests: [{ locales: { pl: `published, finale ${finale}` } }] })
    expect(Object.keys(printed().quests[0].locales)).toEqual(['pl'])
    stdoutSpy.mockClear()
    await cli(['sweep', 'demo-quest', '--json'])
    expect(printed().pairs.find((pair: Json) => pair.locale === 'pl').status).toBe('no_task')
    stdoutSpy.mockClear()
    await cli(['sweep', '--from-next', '1', '--order', 'catalog', '--json'])
    expect(printed().quests).toEqual(['demo-quest'])
    expect(printed().pairs.find((pair: Json) => pair.locale === 'pl').status).toBe('no_task')
    expect(writes()).toEqual([])
  })

  it.each([undefined, 'none', 'ok'])('absent/clean finale %s preserves legacy completeness', async (finale) => {
    QUESTS = [BASE_QUESTS[0]]
    for (const code of ['be', 'uk', 'pl', 'en']) {
      translations.set(`7:${code}`, { ...makePolishTranslation(), status: 'published' })
      if (finale) finaleStatuses.set(`7:${code}`, finale)
    }
    await cli(['next', '--count', '10', '--order', 'catalog', '--json'])
    expect(printed()).toMatchObject({ remaining: 0, quests: [] })
    stdoutSpy.mockClear()
    await cli(['sweep', 'demo-quest', '--json'])
    expect(printed().summary).toEqual({ published: 4 })
    expect(writes()).toEqual([])
  })

  it('status counts finales independently, honors locale filter and leaves step/state counts intact', async () => {
    for (const quest of QUESTS) {
      for (const code of ['be', 'uk', 'pl', 'en']) translations.set(`${quest.id}:${code}`, { ...makePolishTranslation(), status: 'published' })
    }
    finaleStatuses.set('7:pl', 'missing')
    finaleStatuses.set('9:pl', 'stale')
    finaleStatuses.set('7:en', 'none')
    await cli(['status', '--locale', 'pl', '--json'])
    expect(printed()).toEqual([{ locale: 'pl', quests: 2, published: 2, draft: 0, missing: 0, stale: 0, incomplete: 0, finale_missing: 1, finale_stale: 1 }])
    stdoutSpy.mockClear()
    await cli(['status', '--locale', 'en', '--json'])
    expect(printed()[0]).toMatchObject({ finale_missing: 0, finale_stale: 0 })
    await cli(['status', '--locale', 'pl'])
    expect(logged()).toContain('finale_missing  finale_stale')
    expect(writes()).toEqual([])
  })

  it('city-name пишет название города на локали', async () => {
    await cli(['city-name', '--city', '1', '--locale', 'pl', '--name', 'Kraków'])
    expect(cityNames.get('1:pl')).toBe('Kraków')
    expect(identityRequests).toEqual(['/api/user/me/'])
    expect(writes()).toEqual(['PUT /api/quest-cities/1/translations/pl/'])
  })
})

describe('injected translation session binding (TC8)', () => {
  it.each([
    { label: 'production session with a declared local API', identity: { origin: 'https://metravel.by', profile: 'qa104', expectedUserId: 104 } },
    { label: 'local owner session', identity: { origin: 'http://localhost:8000', profile: 'owner', expectedUserId: 1 } },
    { label: 'local readonly staff session', identity: { origin: 'http://localhost:8000', profile: 'staff-readonly', expectedUserId: 104 } },
  ])('rejects $label during configuration before session or network use', ({ identity }) => {
    const tokenSession = createTokenSession({ ...identity, homeDir, sources: [{ kind: 'value', value: TOKEN }], refreshPolicy: 'never' })
    const request = jest.spyOn(tokenSession, 'request')
    const ensureToken = jest.spyOn(tokenSession, 'ensureToken')
    expect(() => createApi({ apiUrl: 'http://localhost:8000', tokenSession })).toThrow(TokenError)
    expect(() => createApi({ apiUrl: 'http://localhost:8000', tokenSession })).toThrow('configure/configuration')
    expect(request).not.toHaveBeenCalled()
    expect(ensureToken).not.toHaveBeenCalled()
    expect(requests).toEqual([])
    expect(identityRequests).toEqual([])
    expect(fs.readdirSync(homeDir)).toEqual([])
  })

  it.each([{ expectedUserId: 120 }, { expectedUserId: '104' }, { request: null }])('rejects inconsistent injected metadata or request capability %j', (override) => {
    const original = createTokenSession({ origin: 'http://localhost:8000', profile: 'qa104', homeDir,
      sources: [{ kind: 'value', value: TOKEN }], refreshPolicy: 'never' })
    const request = jest.spyOn(original, 'request')
    const tokenSession = { ...original, ...override }
    expect(() => createApi({ apiUrl: 'http://localhost:8000', tokenSession })).toThrow('configure/configuration')
    expect(request).not.toHaveBeenCalled()
    expect(requests).toEqual([])
    expect(identityRequests).toEqual([])
    expect(fs.readdirSync(homeDir)).toEqual([])
  })

  it('keeps public reads and protected writes on the same fixture target with the actual QA104 session', async () => {
    const fixture = { origin: apiUrl, homeDir }
    const tokenSession = createTokenSession({ origin: apiUrl, profile: 'qa104', homeDir,
      sources: [{ kind: 'value', value: TOKEN }], refreshPolicy: 'never', fixture })
    const api = createApi({ apiUrl: `${apiUrl}/`, tokenSession, testFixture: fixture })
    await expect(api.getBundle('demo-quest')).resolves.toMatchObject({ quest_id: 'demo-quest' })
    await api.putCityName(1, 'pl', 'Kraków')
    expect(cityNames.get('1:pl')).toBe('Kraków')
    expect(identityRequests).toEqual(['/api/user/me/'])
    expect(requests).toEqual(['GET /api/quests/by-quest-id/demo-quest/', 'PUT /api/quest-cities/1/translations/pl/'])
    expect(fs.readdirSync(homeDir)).toEqual([])
  })
})

describe('повтор запроса', () => {
  it('GET повторяет 502/503 во время выката бэка', async () => {
    const answers = [502, 503, 200]
    const fetchImpl = jest.fn(async (_url: string, _init: any) => {
      const status = answers.shift()!
      return { status, text: async () => (status === 200 ? '{"title":"ok"}' : 'Bad Gateway') }
    })
    const sleep = jest.fn(async (_ms: number) => {})
    const transport = jest.fn(async (url: string, init: any) => url.endsWith('/api/user/me/') ? { status: 200, json: async () => ({ id: 104 }) } : fetchImpl(url, init))
    const api = createApi({ apiUrl: 'https://stub.test/', token: TOKEN, testFixture: { origin: 'https://stub.test', homeDir, fetchImpl: transport }, sleep })
    await expect(api.getTranslation(7, 'pl')).resolves.toMatchObject({ title: 'ok' })
    expect(fetchImpl).toHaveBeenCalledTimes(3)
    expect(sleep.mock.calls.map((call) => call[0])).toEqual(RETRY_DELAYS_MS)
    expect(fetchImpl.mock.calls[0][0]).toBe('https://stub.test/api/quests/7/translations/pl/')
  })

  it.each(['503', 'timeout', '401'])('PUT не повторяется после %s поверх чужой свежей правки', async (scenario) => {
    const origin = 'https://stub.test'
    let puts = 0
    let current = 'Исходный перевод'
    let logins = 0
    const fetchImpl = async (url: string, init: any) => {
      if (url.endsWith('/api/user/me/')) return { status: 200, json: async () => ({ id: 104 }) }
      if (url.endsWith('/api/user/login/')) { logins++; return { status: 200, json: async () => ({ token: 'new-token' }) } }
      if (init.method === 'PUT') {
        puts++
        if (puts === 1) {
          current = 'Чужая свежая правка'
          if (scenario === 'timeout') return new Promise(() => {})
          return { status: Number(scenario), text: async () => 'refused' }
        }
        // A replay of the obsolete frozen document would overwrite this edit.
        current = JSON.parse(String(init.body)).title
        return { status: 200, text: async () => '{"title":"old"}' }
      }
      return { status: 200, text: async () => JSON.stringify({ title: current }) }
    }
    const fixture = { origin, homeDir, fetchImpl, credentials: { email: 'fixture@example.invalid', password: 'fixture-only' } }
    const tokenSession = createTokenSession({ origin, homeDir, profile: 'qa104', sources: [{ kind: 'value', value: TOKEN }],
      refreshPolicy: 'primary-qa', fixture, timeoutMs: 40 })
    const sleep = jest.fn(async (_ms: number) => {})
    const api = createApi({ apiUrl: origin, tokenSession, testFixture: fixture, sleep })
    if (scenario === '503') await expect(api.putTranslation(7, 'pl', { title: 'old' })).resolves.toMatchObject({ status: 503 })
    else await expect(api.putTranslation(7, 'pl', { title: 'old' })).rejects.toThrow(scenario === '401' ? 'HTTP 401' : 'timeout')
    expect(puts).toBe(1)
    expect(logins).toBe(0)
    expect(sleep).not.toHaveBeenCalled()
    expect(current).toBe('Чужая свежая правка')
  })

  it.each([
    { status: 404, detail: 'Translation not found.', version: 'a'.repeat(64), ok: true },
    { status: 404, detail: 'Translation not found.', version: null, ok: false },
    { status: 404, detail: 'Quest not found.', version: 'a'.repeat(64), ok: false },
    { status: 404, detail: 'Translation not found.', version: 'A'.repeat(64), ok: false },
  ])('versioned GET distinguishes a confirmed missing locale from generic 404', async ({ status, detail, version, ok }) => {
    const origin = 'https://stub.test'
    const fetchImpl = jest.fn(async (url: string) => url.endsWith('/api/user/me/')
      ? { status: 200, json: async () => ({ id: 104 }) }
      : { status, headers: { get: () => version }, text: async () => JSON.stringify({ detail }) })
    const api = createApi({ apiUrl: origin, token: TOKEN, testFixture: { origin, homeDir, fetchImpl } })
    if (ok) await expect(api.getVersionedTranslation(7, 'pl')).resolves.toEqual({ document: null, version })
    else await expect(api.getVersionedTranslation(7, 'pl')).rejects.toThrow('нет подтверждённой версии')
  })

  it('GET 200 с битым JSON не считается отсутствующим переводом (только 404)', async () => {
    const origin = 'https://stub.test'
    const fetchImpl = jest.fn(async (url: string) => url.endsWith('/api/user/me/')
      ? { status: 200, json: async () => ({ id: 104 }) }
      : { status: 200, text: async () => 'null' })
    const api = createApi({ apiUrl: origin, token: TOKEN, testFixture: { origin, homeDir, fetchImpl } })
    await expect(api.getTranslation(7, 'pl')).rejects.toThrow('HTTP 200')
  })

  it('исчерпанные повторы возвращают последний ответ как отказ, а не как успех', async () => {
    const fetchImpl = jest.fn(async (..._args: any[]) => ({ status: 503, text: async () => 'down' }))
    const transport = jest.fn(async (url: string, init: any) => url.endsWith('/api/user/me/') ? { status: 200, json: async () => ({ id: 104 }) } : fetchImpl(url, init))
    const api = createApi({ apiUrl: 'https://stub.test', token: TOKEN, testFixture: { origin: 'https://stub.test', homeDir, fetchImpl: transport }, sleep: async () => {} })
    await expect(api.getStatus('pl')).rejects.toThrow('HTTP 503')
    expect(fetchImpl).toHaveBeenCalledTimes(RETRY_DELAYS_MS.length + 1)
  })
})


describe('authenticated translation error redaction (TC5)', () => {
  const sentinel = 'AUTH_RESPONSE_SENTINEL'
  it.each([
    { status: 403, raw: sentinel }, { status: 500, raw: sentinel },
    { status: 400, raw: sentinel }, { status: 400, json: { errors: sentinel, missing_step_ids: [sentinel] } },
    { status: 400, json: { errors: [{ code: sentinel, field: sentinel, step_id: sentinel }], missing_step_ids: [sentinel] } },
  ])('actual upload/sweep masks reflected or malformed refusal %j', async (refusal) => {
    await prepareAndTranslate();writeReview(makePolishTranslation())
    uploadRefusal = refusal
    let error: any
    try { await cli(['upload', ...QUEST, '--publish']) } catch (caught) { error = caught }
    expect(error).toBeInstanceOf(ExpectedFailureError)
    expect(error.message).toContain(`HTTP ${refusal.status}`)
    expect(error.message).not.toContain(sentinel)
    expect(stored()).toBeUndefined()
    stdoutSpy.mockClear()
    await expect(cli(['sweep', 'demo-quest', '--json'])).rejects.toThrow(ExpectedFailureError)
    const output = stdoutSpy.mock.calls.map((call) => String(call[0])).join('') + logged()
    expect(output).not.toContain(sentinel)
    const report = JSON.parse(stdoutSpy.mock.calls.map((call) => String(call[0])).join(''))
    expect(report.pairs.find((pair: Json) => pair.locale === 'pl').status).toBe('upload_failed')
    expect(stored()).toBeUndefined()
  })
  it('known structural400 keeps bounded codes/fields/numeric ids but not untrusted strings', async () => {
    await prepareAndTranslate();writeReview(makePolishTranslation())
    uploadRefusal = { status: 400, json: { errors: [{ code: 'missing_steps', field: 'steps', message: sentinel }, { code: sentinel, field: sentinel }], missing_step_ids: [73, sentinel, '74', null] } }
    await expect(cli(['upload', ...QUEST, '--publish'])).rejects.toThrow('сервер отклонил перевод: missing_steps (steps); missing_step_ids: 73')
    expect(stored()).toBeUndefined()
  })
})
