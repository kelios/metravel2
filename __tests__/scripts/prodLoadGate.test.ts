/** @jest-environment node */
// #5229: общий бюджет запросов собственных скриптов к проду. Ни один тест не
// ходит в прод: журнал лежит во временном каталоге, сервер — локальный.
const fs = require('fs')
const http = require('http')
const path = require('path')
const { spawn } = require('child_process')
const { makeTempDir, removeDir, runCli, runNodeCli } = require('./cli-test-utils')
const {
  PROD_COLD_MEDIA,
  PROD_CRAWL,
  PROD_LOAD_HOURLY,
  PROD_LOAD_INTERVAL_MS,
} = require('@/scripts/lib/prodLoadBudget')
const { createLedger } = require('@/scripts/lib/prodLoadLedger')
const { createGate, currentLane, requestKind } = require('@/scripts/lib/prodLoadGate')
const { WIDTHS_BY_FAMILY } = require('@/scripts/post-deploy-media-check')

const ROOT = process.cwd()
const PAGE = 'https://metravel.by/travels/x'
const IMAGE = 'https://metravel.by/gallery/1/a.webp?w=480'
const START = 1_800_000_000_000

let dir: string
let clock: number
let dead: Set<number>
beforeEach(() => {
  dir = makeTempDir('prod-load-')
  clock = START
  dead = new Set()
})
afterEach(() => removeDir(dir))

// Каждый вызов — отдельный экземпляр над одним файлом, как у разных процессов.
const ledger = () => createLedger({ dir, now: () => clock, isAlive: (pid: number) => !dead.has(pid) })
const ask = (over: Record<string, unknown> = {}) =>
  ledger().reserve({ pid: 1, name: 'a.js', lane: 'background', kind: 'page', count: 0, ...over })
const heavy = { count: PROD_CRAWL.heavyAfter }
const seedHour = (background: number, deploy = 0) =>
  fs.writeFileSync(path.join(dir, 'prod-load.json'), JSON.stringify({ v: 1, hits: { [Math.floor(START / 60000)]: { background, deploy } } }))

describe('журнал: темп и часовой предел', () => {
  it('темп общий для разных процессов, а не на каждый', () => {
    const waits = [1, 2, 3, 4].map((pid) => ask({ pid }).waitMs)
    expect(waits).toEqual([0, 1, 2, 3].map((n) => n * PROD_LOAD_INTERVAL_MS.background.page))
  })

  it('выкат не стоит в очереди фона', () => {
    for (let pid = 1; pid <= 20; pid += 1) ask({ pid })
    expect(ask({ pid: 99, lane: 'deploy' })).toMatchObject({ ok: true, waitMs: 0 })
  })

  it('фон останавливается на своей доле, выкату остаётся запас', () => {
    seedHour(PROD_LOAD_HOURLY.background)
    expect(ask()).toMatchObject({ ok: false, reason: 'hour' })
    expect(ask({ lane: 'deploy', ...heavy })).toMatchObject({ ok: true })
    clock += 61 * 60000
    expect(ask()).toMatchObject({ ok: true })
  })

  it('на полном пределе тяжёлая проверка выката отклоняется, лёгкая живая проба — нет', () => {
    seedHour(0, PROD_LOAD_HOURLY.total)
    expect(ask({ lane: 'deploy', ...heavy })).toMatchObject({ ok: false, reason: 'hour' })
    expect(ask({ lane: 'deploy' })).toMatchObject({ ok: true })
    expect(ask()).toMatchObject({ ok: false, reason: 'hour' })
  })

  it('целевые числа: 10 000 в час и запас выката не меньше трёх комплектов проверок', () => {
    expect(PROD_LOAD_HOURLY.total).toBeLessThanOrEqual(10000)
    expect(PROD_LOAD_HOURLY.total - PROD_LOAD_HOURLY.background).toBeGreaterThanOrEqual(3 * 1050)
  })
})

describe('журнал: один тяжёлый обход', () => {
  it('второй фоновый обход ждёт первого, лёгкие запросы проходят', () => {
    expect(ask({ pid: 1, ...heavy })).toMatchObject({ ok: true })
    expect(ask({ pid: 2, ...heavy })).toMatchObject({ ok: false, reason: 'crawler', detail: expect.stringContaining('a.js') })
    expect(ask({ pid: 2 })).toMatchObject({ ok: true })
  })

  it('выкат забирает место у фона, фон продолжает после него', () => {
    ask({ pid: 1, ...heavy })
    expect(ask({ pid: 7, lane: 'deploy', name: 'audit', ...heavy })).toMatchObject({ ok: true })
    expect(ask({ pid: 1, ...heavy })).toMatchObject({ ok: false, reason: 'crawler' })
    dead.add(7)
    expect(ask({ pid: 1, ...heavy })).toMatchObject({ ok: true })
  })

  it('фон не забирает место у выката', () => {
    ask({ pid: 7, lane: 'deploy', ...heavy })
    expect(ask({ pid: 1, ...heavy })).toMatchObject({ ok: false, reason: 'crawler' })
  })

  it('умерший процесс место не держит', () => {
    ask({ pid: 1, ...heavy })
    dead.add(1)
    expect(ask({ pid: 2, ...heavy })).toMatchObject({ ok: true })
  })

  it('живой, но замолчавший процесс теряет место', () => {
    ask({ pid: 1, ...heavy })
    clock += PROD_CRAWL.idleMs + 1
    expect(ask({ pid: 2, ...heavy })).toMatchObject({ ok: true })
  })
})

describe('журнал: картинки', () => {
  const image = { kind: 'media' }

  it('в полёте не больше двух на всю машину', () => {
    const first = ask({ pid: 1, ...image })
    ask({ pid: 2, ...image })
    expect(ask({ pid: 3, ...image })).toMatchObject({ ok: false, reason: 'media' })
    expect(ask({ pid: 3 })).toMatchObject({ ok: true })
    ledger().releaseMedia(first.ticket)
    expect(ask({ pid: 3, ...image })).toMatchObject({ ok: true })
  })

  it('долгий ответ ставит паузу, быстрый — нет', () => {
    const quick = ask(image)
    clock += 100
    ledger().releaseMedia(quick.ticket)
    const cold = ask(image)
    expect(cold.ok).toBe(true)
    clock += cold.waitMs + PROD_COLD_MEDIA.slowMs
    ledger().releaseMedia(cold.ticket)
    expect(ask(image)).toMatchObject({ ok: false, reason: 'media' })
    clock += PROD_COLD_MEDIA.pauseMs
    expect(ask(image)).toMatchObject({ ok: true })
  })

  it('картинки умершего процесса не занимают места', () => {
    ask({ pid: 1, ...image })
    ask({ pid: 1, ...image })
    dead.add(1)
    expect(ask({ pid: 2, ...image })).toMatchObject({ ok: true })
  })

  it('картинками считаются GET и HEAD всех семейств медиа-контракта', () => {
    for (const family of WIDTHS_BY_FAMILY.keys()) {
      const route = family.replace(/^media-resize-/, 'media-resize/')
      expect([family, requestKind(`https://metravel.by/${route}/1/a.webp`, 'HEAD')]).toEqual([family, 'media'])
    }
    expect(requestKind(PAGE)).toBe('page')
    expect(requestKind(IMAGE, 'POST')).toBe('page')
  })
})

describe('журнал: файл', () => {
  it('снимает мьютекс умершего процесса и переживает повреждённый файл', () => {
    const gone = runNodeCli(['-p', 'process.pid']).stdout.trim()
    fs.writeFileSync(path.join(dir, 'prod-load.lock'), `${gone}:dead`)
    fs.writeFileSync(path.join(dir, 'prod-load.json'), '{"v":1,"hits"')
    expect(ask()).toMatchObject({ ok: true })
    expect(fs.existsSync(path.join(dir, 'prod-load.lock'))).toBe(false)
  })

  it('журнал с чужой структурой начинается заново', () => {
    fs.writeFileSync(path.join(dir, 'prod-load.json'), '{"v":1,"hits":null,"media":7}')
    expect(ask()).toMatchObject({ ok: true })
  })

  it('часы, переведённые назад, никого не останавливают', () => {
    ask({ pid: 1, ...heavy })
    ask({ pid: 1, kind: 'media' })
    ask({ pid: 1, kind: 'media' })
    const state = JSON.parse(fs.readFileSync(path.join(dir, 'prod-load.json'), 'utf8'))
    state.mediaPausedUntil = START
    state.hits[Math.floor(START / 60000)].background = PROD_LOAD_HOURLY.total
    fs.writeFileSync(path.join(dir, 'prod-load.json'), JSON.stringify(state))
    clock -= 24 * 60 * 60000
    expect(ask({ pid: 2, kind: 'media', ...heavy })).toMatchObject({ ok: true, waitMs: 0 })
  })

  it('не теряет запросы при одновременной записи из процессов', async () => {
    const script = `const l=require(${JSON.stringify(path.join(ROOT, 'scripts/lib/prodLoadLedger.js'))}).createLedger({dir:${JSON.stringify(dir)}});
      for(let i=0;i<40;i++)l.reserve({pid:process.pid,name:'w',lane:'background',kind:'page',count:0})`
    const codes = await Promise.all(Array.from({ length: 5 }, () => new Promise((resolve) => {
      spawn(process.execPath, ['-e', script], { stdio: 'inherit' }).on('close', resolve)
    })))
    expect(codes).toEqual([0, 0, 0, 0, 0])
    expect(createLedger({ dir }).status().hour.background).toBe(200)
  }, 30000)
})

describe('ожидание', () => {
  const gate = (over: Record<string, unknown>, notices: string[] = []) => createGate({
    ledger: ledger(), pid: 2, name: 'b.js', now: () => clock, notify: (m: string) => notices.push(m),
    wait: async (ms: number) => { clock += ms }, count: PROD_CRAWL.heavyAfter, ...over,
  })

  it('фон дожидается конца чужого обхода', async () => {
    ask({ pid: 1, name: 'audit.js', ...heavy })
    let polls = 0
    await gate({ lane: 'background', wait: async (ms: number) => { clock += ms; polls += 1; if (polls === 3) dead.add(1) } }).admit(PAGE)
    expect(polls).toBe(3)
  })

  it('сообщение появляется, пока место занято', async () => {
    const notices: string[] = []
    ask({ pid: 1, name: 'audit.js', ...heavy })
    await gate({ lane: 'background' }, notices).admit(PAGE)
    expect(notices[0]).toContain('audit.js')
    expect(notices[0]).toContain('b.js ждёт')
  })

  it('проверка выката отказывается через минуту', async () => {
    seedHour(0, PROD_LOAD_HOURLY.total)
    await expect(gate({ lane: 'deploy' }).admit(PAGE)).rejects.toMatchObject({ code: 'PROD_BUDGET_REFUSED' })
    expect(clock - START).toBeGreaterThanOrEqual(PROD_CRAWL.deployWaitMs)
    expect(clock - START).toBeLessThan(PROD_CRAWL.deployWaitMs + 20000)
  })

  it('сбой журнала: лёгкая проба выката проходит, тяжёлая не выполнена, фон получает ошибку', async () => {
    const notices: string[] = []
    let calls = 0
    const broken = { reserve: () => { calls += 1; throw new Error('EACCES') }, releaseMedia: () => {} }
    const deploy = gate({ lane: 'deploy', ledger: broken, count: PROD_CRAWL.heavyAfter - 2 }, notices)
    ;(await deploy.admit(PAGE))()
    ;(await deploy.admit(PAGE))()
    await expect(deploy.admit(PAGE)).rejects.toMatchObject({ code: 'PROD_BUDGET_REFUSED' })
    expect(calls).toBe(1)
    expect(notices).toHaveLength(1)
    await expect(gate({ lane: 'background', ledger: broken, count: 0 }).admit(PAGE)).rejects.toThrow('EACCES')
  })

  it('сбой журнала после ответа не портит ответ', async () => {
    const notices: string[] = []
    const ledgerWithBadRelease = { reserve: () => ({ ok: true, waitMs: 0, ticket: 't' }), releaseMedia: () => { throw new Error('ENOSPC') } }
    const release = await gate({ lane: 'background', ledger: ledgerWithBadRelease }, notices).admit(IMAGE)
    expect(release).not.toThrow()
    expect(notices[0]).toContain('ENOSPC')
  })

  it('полосу выката задаёт только переменная выката', () => {
    expect(currentLane({})).toBe('background')
    expect(currentLane({ METRAVEL_PROD_LANE: 'deploy' })).toBe('deploy')
  })
})

describe('шлюз на транспорте процесса', () => {
  let server: any
  let port: number
  const seen: Array<{ method: string; url: string }> = []
  beforeAll(async () => {
    server = http.createServer((req: any, res: any) => {
      seen.push({ method: req.method, url: req.url })
      res.end('ok')
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    port = server.address().port
  })
  afterAll(() => new Promise((resolve) => server.close(resolve)))
  beforeEach(() => { seen.length = 0 })

  // metravel.by в дочернем процессе указывает на локальный сервер.
  const run = (body: string, env: Record<string, string> = {}) => new Promise<{ code: number; out: string; err: string }>((resolve) => {
    const { JEST_WORKER_ID: _worker, METRAVEL_PROD_LANE: _lane, ...clean } = process.env
    const child = spawn(process.execPath, ['-e', `
      const Module = require('module')
      const ledgerPath = ${JSON.stringify(path.join(ROOT, 'scripts/lib/prodLoadLedger.js'))}
      const real = require(ledgerPath)
      require.cache[ledgerPath].exports = { ...real, createLedger: () => real.createLedger({ dir: ${JSON.stringify(dir)} }) }
      const http = require('http')
      const fetchCalls = []
      globalThis.fetch = async (url, init) => { fetchCalls.push({ aborted: Boolean(init?.signal?.aborted) }); return { status: 200 } }
      const gate = require(${JSON.stringify(path.join(ROOT, 'scripts/lib/prodLoadGate.js'))})
      const lookup = (h, o, cb) => o.all ? cb(null, [{ address: '127.0.0.1', family: 4 }]) : cb(null, '127.0.0.1', 4)
      const send = (host, url, options = {}) => new Promise((resolve, reject) => {
        const req = http.request({ host, port: ${port}, path: url, lookup, ...options }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)) })
        req.on('error', reject); req.on('timeout', () => reject(new Error('timeout'))); req.end()
      })
      const status = () => real.createLedger({ dir: ${JSON.stringify(dir)} }).status()
      ;(async () => { ${body} })().catch((e) => { console.error(e.message); process.exit(9) })
    `], { env: { ...clean, ...env } })
    let out = ''
    let err = ''
    child.stdout.on('data', (chunk: Buffer) => { out += chunk })
    child.stderr.on('data', (chunk: Buffer) => { err += chunk })
    child.on('close', (code: number) => resolve({ code, out, err }))
  })

  it('считает GET, HEAD и запросы без агента к проду; чужие хосты не трогает', async () => {
    const result = await run(`
      await send('metravel.by', '/a'); await send('metravel.by', '/gallery/1/a.webp', { method: 'HEAD' })
      await send('metravel.by', '/b', { agent: false }); await send('127.0.0.1', '/local')
      await fetch('https://metravel.by/c'); await fetch('https://example.com/d')
      console.log(JSON.stringify(status()))`)
    expect(result).toMatchObject({ code: 0, err: '' })
    expect(JSON.parse(result.out)).toMatchObject({ hour: { background: 4, deploy: 0 }, mediaInFlight: 0 })
    expect(seen.map((item) => item.method)).toEqual(['GET', 'HEAD', 'GET', 'GET'])
  })

  it('очередь не съедает таймаут запроса', async () => {
    const result = await run(`
      const sent = []
      for (let i = 0; i < 4; i++) sent.push(send('metravel.by', '/' + i, { timeout: 200 }), fetch('https://metravel.by/' + i, { signal: AbortSignal.timeout(200) }))
      await Promise.all(sent)
      console.log(JSON.stringify(fetchCalls))`)
    expect(result).toMatchObject({ code: 0, err: '' })
    expect(JSON.parse(result.out)).toEqual(Array(4).fill({ aborted: false }))
  })

  it('запрос с уже взятым местом второй раз не считается', async () => {
    const result = await run(`
      const release = await gate.admitProdRequest('http://metravel.by/a')
      await send('metravel.by', '/a', { agent: false, [gate.ADMITTED]: true }); release()
      console.log(status().hour.total)`)
    expect(result).toMatchObject({ code: 0, out: '1\n' })
  })

  it('сбой журнала в фоне приходит событием error, а не тихим кодом 0', async () => {
    fs.rmSync(dir, { recursive: true, force: true })
    fs.writeFileSync(dir, 'файл вместо каталога')
    const failed = await run(`await send('metravel.by', '/a'); console.log('чисто')`)
    expect(failed).toMatchObject({ code: 9, out: '' })
    expect(failed.err).not.toBe('')
    expect(seen).toEqual([])
    const deploy = await run(`await send('metravel.by', '/a'); await fetch('https://metravel.by/b'); console.log('ответ')`, { METRAVEL_PROD_LANE: 'deploy' })
    expect(deploy).toMatchObject({ code: 0, out: 'ответ\n', err: expect.stringContaining('журнал недоступен') })
  })

  it('отказ бюджета выката — код 75, даже если скрипт ловит ошибки', async () => {
    fs.writeFileSync(path.join(dir, 'prod-load.json'), JSON.stringify({
      v: 1, hits: { [Math.floor(Date.now() / 60000)]: { deploy: PROD_LOAD_HOURLY.total } },
    }))
    const result = await run(`
      // Часы шлюза ускорены, чтобы не ждать минуту.
      const g = gate.createGate({ ledger: real.createLedger({ dir: ${JSON.stringify(dir)} }), count: ${PROD_CRAWL.heavyAfter}, lane: 'deploy',
        now: (() => { let t = 0; return () => (t += 30000) })(), wait: async () => {}, notify: () => {} })
      delete globalThis[Symbol.for('metravel.prodLoadGate.installed')]
      gate.install({ gate: g })
      try { await send('metravel.by', '/a') } catch {}
      console.log('чисто')`)
    expect(result.code).toBe(75)
    expect(result.out).toBe('')
    expect(result.err).toContain('не выполнена')
    expect(seen).toEqual([])
  })
})

describe('Python', () => {
  it('urllib берёт место через тот же журнал, чужой хост — нет', () => {
    const result = runCli('python3', ['-c', `
import sys, urllib.request
sys.path.insert(0, ${JSON.stringify(path.join(ROOT, 'scripts/lib'))})
calls = []
urllib.request.OpenerDirector.open = lambda self, url, *a, **k: calls.append('open')
import prod_load_gate as gate
gate._run = lambda *a: (calls.append(a[0]), '{"ticket": "t"}')[1]
urllib.request.urlopen('https://metravel.by/gallery/1/a.webp')
urllib.request.urlopen('https://example.com/x')
print(calls)
`])
    expect(result.stderr).toBe('')
    expect(result.stdout.trim()).toBe("['--reserve', 'open', '--release', 'open']")
  })

  it('сбой возврата места не портит полученный ответ', () => {
    const result = runCli('python3', ['-c', `
import sys, urllib.request
sys.path.insert(0, ${JSON.stringify(path.join(ROOT, 'scripts/lib'))})
urllib.request.OpenerDirector.open = lambda self, url, *a, **k: 'ответ'
import prod_load_gate as gate
def run(*a):
    if a[0] == '--release':
        raise RuntimeError('нет журнала')
    return '{"ticket": "t"}'
gate._run = run
print(urllib.request.urlopen('https://metravel.by/gallery/1/a.webp'))
`])
    expect(result.stdout.trim()).toBe('ответ')
    expect(result.stderr).toContain('нет журнала')
  })

  it('отказ бюджета не ловится повтором скрипта', () => {
    const result = runCli('python3', ['-c', `
import subprocess, sys, types
sys.path.insert(0, ${JSON.stringify(path.join(ROOT, 'scripts/lib'))})
import prod_load_gate as gate
gate.subprocess = types.SimpleNamespace(run=lambda *a, **k: types.SimpleNamespace(returncode=75, stdout=''), PIPE=-1)
try:
    gate.reserve('https://metravel.by/x')
except Exception:
    print('повтор')
`])
    expect(result.status).toBe(75)
    expect(result.stdout).toBe('')
  })
})
