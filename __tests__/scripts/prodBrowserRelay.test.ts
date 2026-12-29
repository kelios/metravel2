/** @jest-environment node */
// #5278: ретранслятор пробного браузера. В прод тесты не ходят: вместо сервера —
// локальный HTTPS, журнал и кэш лежат во временном каталоге, браузер заменяет HTTP/2-клиент.
const fs = require('fs')
const http2 = require('http2')
const https = require('https')
const path = require('path')
const { makeTempDir, removeDir, runCli } = require('./cli-test-utils')
const { PROD_LOAD_HOURLY } = require('@/scripts/lib/prodLoadBudget')
const { createLedger } = require('@/scripts/lib/prodLoadLedger')
const { createStaticCache, isCacheablePath, isCacheableResponse, startProdBrowserRelay } = require('@/scripts/lib/prodBrowserRelay')

const ENTRY = '/_expo/static/js/web/entry-0123456789abcdef0123456789abcdef.js'
const IMMUTABLE = { 'cache-control': 'public, max-age=31536000, immutable' }
const VIEW = '/api/travels/12/view/'

let dir: string
let upstream: any
let seen: string[]
let relays: any[]
let staticHeaders: Record<string, unknown>
const exitCode = process.exitCode

beforeAll(async () => {
  dir = makeTempDir('prod-relay-')
  const [key, cert] = ['key.pem', 'cert.pem'].map((name) => path.join(dir, name))
  const issued = runCli('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-keyout', key, '-out', cert, '-subj', '/CN=upstream.test'])
  if (issued.status !== 0) throw new Error(`openssl: ${issued.stderr}`)
  upstream = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (req: any, res: any) => {
    seen.push(`${req.method} ${req.url}`)
    if (req.url === '/broken') {
      res.writeHead(200, { 'content-length': 100 })
      res.write('half')
      setTimeout(() => res.destroy(), 20)
      return
    }
    if (req.url === '/early') return res.writeHead(413, { connection: 'close' }).end()
    if (req.url.startsWith('/_expo/')) return res.writeHead(200, { 'content-type': 'text/javascript', ...staticHeaders }).end('entry()')
    let size = 0
    req.on('data', (chunk: Buffer) => { size += chunk.length })
    req.on('end', () => res.writeHead(200, { 'set-cookie': ['a=1; HttpOnly', 'b=2'], connection: 'keep-alive', 'x-host': req.headers.host })
      .end(JSON.stringify({ size, cookie: req.headers.cookie || '' })))
  })
  await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', () => resolve()))
})
afterAll(async () => {
  upstream.closeAllConnections()
  await new Promise((resolve) => upstream.close(resolve))
  removeDir(dir)
})
beforeEach(() => {
  seen = []
  relays = []
  staticHeaders = IMMUTABLE
  fs.rmSync(path.join(dir, 'cache'), { recursive: true, force: true })
  fs.rmSync(path.join(dir, 'ledger'), { recursive: true, force: true })
})
afterEach(() => {
  relays.forEach((relay) => relay.close())
  process.exitCode = exitCode
})

const ledger = () => createLedger({ dir: path.join(dir, 'ledger') })
async function relay(options: Record<string, unknown> = {}) {
  const started = await startProdBrowserRelay({
    cache: createStaticCache({ dir: path.join(dir, 'cache') }), ledger: ledger(), lane: 'background', notify: () => {},
    upstream: { host: '127.0.0.1', port: upstream.address().port, rejectUnauthorized: false }, ...options,
  })
  relays.push(started)
  return started
}
function ask(started: any, url: string, { method = 'GET', body = '', host = 'metravel.by', headers = {} }: any = {}): Promise<any> {
  return new Promise((resolve, reject) => {
    const client = http2.connect(`https://127.0.0.1:${started.port}`, { rejectUnauthorized: false })
    client.on('error', reject)
    const req = client.request({ ':method': method, ':path': url, ':authority': host, ...headers })
    let answer: any
    let text = ''
    req.on('response', (value: any) => { answer = value })
    req.on('data', (chunk: Buffer) => { text += chunk })
    req.on('error', (error: Error) => { client.destroy(); reject(error) })
    req.on('end', () => { client.close(); resolve({ status: answer[':status'], headers: answer, text }) })
    // У GET клиент HTTP/2 закрывает поток сам.
    if (method !== 'GET') req.end(body)
  })
}

describe('кэш статики', () => {
  it('вторая проба отдельным процессом берёт хэшированный файл с диска, HTML и API — нет', async () => {
    const first = await relay()
    await ask(first, ENTRY)
    await ask(first, '/travels/x')
    const second = await relay()
    const hit = await ask(second, ENTRY)
    await ask(second, '/travels/x')
    expect(hit).toMatchObject({ status: 200, text: 'entry()' })
    expect(hit.headers['content-type']).toBe('text/javascript')
    expect(seen).toEqual([`GET ${ENTRY}`, 'GET /travels/x', 'GET /travels/x'])
    expect(second.stats).toEqual({ forwarded: 1, fromCache: 1, viewsIntercepted: 0 })
    expect(ledger().status().hour.background).toBe(3)
  })

  it('coldCache идёт в сеть, хотя файл уже на диске', async () => {
    await ask(await relay(), ENTRY)
    await ask(await relay({ coldCache: true }), ENTRY)
    expect(seen).toHaveLength(2)
  })

  it('повреждённый и просроченный файл равен промаху', async () => {
    const cacheDir = path.join(dir, 'cache')
    await ask(await relay(), ENTRY)
    const [name] = fs.readdirSync(cacheDir)
    const file = path.join(cacheDir, name)
    fs.appendFileSync(file, 'x')
    expect((await ask(await relay(), ENTRY)).text).toBe('entry()')
    expect(seen).toHaveLength(2)
    const old = Date.now() / 1000 - 8 * 24 * 3600
    fs.utimesSync(file, old, old)
    await relay()
    expect(fs.readdirSync(cacheDir)).toEqual([])
  })

  it.each([
    [{ 'cache-control': 'public, max-age=600' }],
    [{ 'cache-control': 'private, max-age=600, immutable' }],
    [{ 'cache-control': 'public, max-age=0, immutable' }],
    [{ ...IMMUTABLE, vary: 'Accept-Encoding, Cookie' }],
    [{ ...IMMUTABLE, 'set-cookie': 'a=1' }],
  ])('не сохраняет ответ с заголовками %j', async (headers) => {
    staticHeaders = headers
    await ask(await relay(), ENTRY)
    await ask(await relay(), ENTRY)
    expect(seen).toHaveLength(2)
  })

  it('кэширует только хэшированную статику и шрифты', () => {
    expect([ENTRY, '/_expo/static/css/app-0123456789abcdef.css', '/assets/Feather.0123456789abcdef.ttf', '/fonts/a.woff2'].every(isCacheablePath)).toBe(true)
    expect(['/', '/_expo/static/js/web/entry.js', '/api/travels/12/', '/_expo/loaders/x', '/gallery/a.webp'].some(isCacheablePath)).toBe(false)
    expect(isCacheableResponse(206, IMMUTABLE)).toBe(false)
    expect(isCacheableResponse(200, { ...IMMUTABLE, vary: 'accept-encoding' })).toBe(true)
  })
})

describe('запись просмотра', () => {
  it('получает 204 без похода на сервер; остальные POST проходят с телом', async () => {
    const started = await relay()
    expect((await ask(started, VIEW, { method: 'POST', body: '{}' })).status).toBe(204)
    expect(JSON.parse((await ask(started, '/api/other/', { method: 'POST', body: 'x'.repeat(100_000) })).text).size).toBe(100_000)
    expect((await ask(started, VIEW)).status).toBe(200)
    expect(seen).toEqual(['POST /api/other/', `GET ${VIEW}`])
    expect(started.stats.viewsIntercepted).toBe(1)
  })

  it('уходит на сервер только по явному recordViews', async () => {
    await ask(await relay({ recordViews: true }), VIEW, { method: 'POST', body: '{}' })
    expect(seen).toEqual([`POST ${VIEW}`])
  })
})

describe('передача на прод', () => {
  it('сохраняет cookie, Set-Cookie и имя хоста, чужой хост не обслуживает', async () => {
    const started = await relay()
    const answer = await ask(started, '/api/x/', { headers: { cookie: 'authToken=t' }, host: 'www.metravel.by' })
    expect(JSON.parse(answer.text).cookie).toBe('authToken=t')
    expect(answer.headers['set-cookie']).toEqual(['a=1; HttpOnly', 'b=2'])
    expect(answer.headers['x-host']).toBe('www.metravel.by')
    expect((await ask(started, '/', { host: 'example.com' })).status).toBe(421)
    expect(seen).toHaveLength(1)
  })

  it('путь из двух косых черт не роняет пробу', async () => {
    expect((await ask(await relay(), '//')).status).toBe(200)
    expect(seen).toEqual(['GET //'])
  })

  it('ответ раньше конца тела запроса не оставляет поток открытым', async () => {
    const started = await relay()
    const client = http2.connect(`https://127.0.0.1:${started.port}`, { rejectUnauthorized: false })
    const req = client.request({ ':method': 'POST', ':path': '/early', ':authority': 'metravel.by' })
    await new Promise((resolve) => {
      req.on('close', resolve)
      req.resume()
      req.end(Buffer.alloc(5_000_000))
    })
    client.close()
  })

  it('обрыв на сервере остаётся ошибкой, а не коротким ответом', async () => {
    await expect(ask(await relay(), '/broken')).rejects.toThrow()
  })

  it('недоступный сервер — 502 без подробностей запроса', async () => {
    const answer = await ask(await relay({ upstream: { host: '127.0.0.1', port: 1 } }), '/', { headers: { cookie: 'authToken=t' } })
    expect(answer).toMatchObject({ status: 502, text: 'prod relay: ECONNREFUSED' })
  })
})

describe('бюджет', () => {
  it('исчерпанный час и недоступный журнал останавливают запрос и делают пробу невыполненной', async () => {
    fs.mkdirSync(path.join(dir, 'ledger'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'ledger/prod-load.json'), JSON.stringify({ v: 1, hits: { [Math.floor(Date.now() / 60000)]: { background: PROD_LOAD_HOURLY.background } } }))
    const full = await relay()
    expect((await ask(full, '/')).status).toBe(503)
    expect(full.refusal()).toMatchObject({ code: 'PROD_BUDGET_REFUSED' })
    expect(process.exitCode).toBe(75)
    const broken = await relay({ ledger: { countBrowserRequest: () => { throw new Error('нет диска') } } })
    expect((await ask(broken, '/')).status).toBe(503)
    expect(broken.refusal().message).toContain('нет диска')
    expect(seen).toEqual([])
  })

  it('код 75 остаётся, даже если проба в catch ставит свой', () => {
    const probe = `
      const { startProdBrowserRelay } = require('./scripts/lib/prodBrowserRelay')
      const http2 = require('node:http2')
      startProdBrowserRelay({ cache: { prune() {} }, ledger: { countBrowserRequest: () => ({ ok: false, detail: 'час исчерпан' }) } }).then((relay) => {
        const client = http2.connect('https://127.0.0.1:' + relay.port, { rejectUnauthorized: false })
        const req = client.request({ ':path': '/', ':authority': 'metravel.by' })
        req.resume().on('close', () => { client.close(); relay.close(); process.exitCode = 1 })
      })`
    const run = runCli(process.execPath, ['-e', probe], { cwd: process.cwd(), timeoutMs: 20_000 })
    expect(run.stderr).toContain('час исчерпан')
    expect(run.status).toBe(75)
  })
})
