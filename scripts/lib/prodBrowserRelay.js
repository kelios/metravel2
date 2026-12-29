'use strict'

/**
 * scripts/lib/prodBrowserRelay.js
 * Единственный путь пробного браузера к проду (#5278).
 *
 * Chromium запускается с картой адресов: metravel.by указывает на локальный
 * ретранслятор в процессе пробы, а он один ходит на сервер. Поэтому правила
 * действуют на все запросы вкладок, редиректов, всплывающих окон и воркеров, и
 * `page.route` пробы их не отменяет. Перехват внутри Playwright этого не даёт:
 * его пропускают редиректы, а CDP-сессия не видит первых запросов нового окна.
 *
 * Ретранслятор:
 *   - хэшированную статику `/_expo/static/**` и шрифты отдаёт из дискового кэша
 *     машины, общего для процессов и worktree;
 *   - на `POST /api/travels/<id>/view/` отвечает 204 сам;
 *   - остальное передаёт на прод и записывает в часовой счёт машины. Темп общего
 *     бюджета на браузер не действует: ожидание исказило бы загрузку страницы.
 *     При исчерпанном часе запрос получает 503, а проба завершается отказом.
 *
 * Другие хосты браузер открывает напрямую. Сертификат ретранслятора живёт один
 * запуск; Chromium доверяет только его ключу, проверка остальных не меняется.
 */

const { execFileSync } = require('node:child_process')
const crypto = require('node:crypto')
const fs = require('node:fs')
const http2 = require('node:http2')
const https = require('node:https')
const os = require('node:os')
const path = require('node:path')

const { isProductionOrigin } = require('./prodLoadBudget')
const { ADMITTED, PROD_BUDGET_EXIT_CODE, ProdBudgetRefused, currentLane } = require('./prodLoadGate')

const HOSTS = ['metravel.by', 'www.metravel.by']
const DEFAULT_HOST = HOSTS[0]
const VIEW_WRITE_RE = /^\/api\/travels\/\d+\/view\/?$/
const HASHED_STATIC_RE = /^\/_expo\/static\/.+[.-][0-9a-f]{8,}[^/]*\.(?:js|css)$/i
const FONT_RE = /^\/.+\.(?:woff2?|ttf|otf)$/i
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000
const CACHE_MAX_FILE_BYTES = 8 * 1024 * 1024
const CACHED_HEADERS = ['content-type', 'content-encoding', 'cache-control', 'vary', 'etag', 'last-modified', 'access-control-allow-origin']
// Заголовки соединения: в HTTP/2 запрещены, а каждое плечо ретранслятора ставит свои.
const HOP_HEADERS = new Set(['connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade', 'te', 'http2-settings', 'alt-svc'])

const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex')

function forwardedHeaders(headers) {
  return Object.fromEntries(Object.entries(headers).filter(([name]) => !name.startsWith(':') && !HOP_HEADERS.has(name)))
}

const isCacheablePath = (pathname) => HASHED_STATIC_RE.test(pathname) || FONT_RE.test(pathname)

/** Ответ годен для кэша, только если сервер сам назвал файл общим и неизменяемым. */
function isCacheableResponse(status, headers) {
  const control = String(headers['cache-control'] || '').toLowerCase()
  const varies = String(headers.vary || '').toLowerCase().split(',').map((item) => item.trim()).filter(Boolean)
  return status === 200
    && /\bpublic\b/.test(control) && /\bimmutable\b/.test(control) && /\bmax-age=[1-9]/.test(control)
    && !/\b(?:no-store|no-cache|private)\b/.test(control)
    && !headers['set-cookie'] && !headers['content-range']
    && varies.every((item) => item === 'accept-encoding')
}

/** Каталог кэша: общий для всех worktree, как журнал бюджета. */
function defaultCacheDir() {
  const { resolveLockRoot } = require('../build-lock')
  return path.join(resolveLockRoot(), '.codex-temp', 'prod-probe', 'static-cache')
}

/** Файл кэша: строка JSON {sha256, headers}, перевод строки, тело как пришло. */
function createStaticCache({ dir = defaultCacheDir(), now = Date.now } = {}) {
  const fileFor = (url, encoding) => path.join(dir, sha256(`${url}\n${encoding || ''}`))

  /** Возвращает запись или null. Просроченный и повреждённый файл равен промаху. */
  function read(url, encoding) {
    const file = fileFor(url, encoding)
    try {
      if (now() - fs.statSync(file).mtimeMs > CACHE_TTL_MS) return null
      const bytes = fs.readFileSync(file)
      const end = bytes.indexOf(10)
      const meta = JSON.parse(bytes.subarray(0, end).toString('utf8'))
      const body = bytes.subarray(end + 1)
      return meta.sha256 === sha256(body) ? { headers: meta.headers, body } : null
    } catch {
      return null
    }
  }

  function write(url, encoding, headers, body) {
    const file = fileFor(url, encoding)
    const temporary = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`
    const kept = Object.fromEntries(CACHED_HEADERS.filter((name) => headers[name]).map((name) => [name, headers[name]]))
    try {
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(temporary, Buffer.concat([Buffer.from(`${JSON.stringify({ sha256: sha256(body), headers: kept })}\n`), body]))
      fs.renameSync(temporary, file)
    } catch {
      // Кэш — удобство: без него следующий запрос снова пойдёт в сеть.
      fs.rmSync(temporary, { force: true })
    }
  }

  function prune() {
    try {
      for (const name of fs.readdirSync(dir)) {
        const file = path.join(dir, name)
        if (now() - fs.statSync(file).mtimeMs > CACHE_TTL_MS) fs.rmSync(file, { force: true })
      }
    } catch {
      // Каталога ещё нет, или файл уже убрал соседний процесс.
    }
  }

  return { read, write, prune }
}

/** Ключ и сертификат одного запуска: на диске остаются только на время вызова openssl. */
function createCertificate() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prod-relay-'))
  try {
    const keyFile = path.join(dir, 'key.pem')
    const certFile = path.join(dir, 'cert.pem')
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-keyout', keyFile, '-out', certFile,
      '-subj', `/CN=${DEFAULT_HOST}`, '-addext', `subjectAltName=${HOSTS.map((host) => `DNS:${host}`).join(',')}`], { stdio: 'pipe' })
    const cert = fs.readFileSync(certFile)
    const spki = new crypto.X509Certificate(cert).publicKey.export({ type: 'spki', format: 'der' })
    return { key: fs.readFileSync(keyFile), cert, spki: crypto.createHash('sha256').update(spki).digest('base64') }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

/**
 * @param {object} [options]
 * @param {boolean} [options.coldCache] — не читать дисковый кэш: замер холодной загрузки
 * @param {boolean} [options.recordViews] — пропускать запись просмотра на прод: проверка самого счётчика
 */
async function startProdBrowserRelay({
  coldCache = false,
  recordViews = false,
  cache = createStaticCache(),
  ledger,
  lane = currentLane(),
  upstream = {},
  notify = (message) => process.stderr.write(`${message}\n`),
} = {}) {
  const { key, cert, spki } = createCertificate()
  const agent = new https.Agent({ keepAlive: true, maxSockets: 16 })
  const stats = { forwarded: 0, fromCache: 0, viewsIntercepted: 0 }
  let refusal = null
  let refusalReported = false
  let activeLedger = ledger

  /** Место в часовом счёте. Недоступный журнал — тоже отказ, а не запрос без учёта. */
  function admit() {
    try {
      activeLedger ||= require('./prodLoadLedger').createLedger()
      const answer = activeLedger.countBrowserRequest({ lane })
      if (answer.ok) return true
      refusal ||= new ProdBudgetRefused(answer.detail)
    } catch (error) {
      refusal ||= new ProdBudgetRefused(`журнал недоступен: ${error.message}`)
    }
    if (!refusalReported) {
      refusalReported = true
      notify(`❌ ${refusal.message}`)
      process.exitCode = PROD_BUDGET_EXIT_CODE
      // Скрипт пробы ставит свой код (обычно 1) в catch: «не проверено» не должно стать дефектом.
      process.once('exit', () => { process.exitCode = PROD_BUDGET_EXIT_CODE })
    }
    return false
  }

  function handle(req, res) {
    const host = String(req.headers[':authority'] || req.headers.host || '').split(':')[0].toLowerCase()
    const reply = (status, headers = {}, body) => {
      if (res.destroyed) return
      res.writeHead(status, headers)
      res.end(body)
    }
    if (!isProductionOrigin(`https://${host}`)) return reply(421)
    // Склейка, а не new URL(path, base): путь `//…` база приняла бы за имя хоста.
    const url = new URL(`https://${host}${req.url}`)

    if (req.method === 'POST' && VIEW_WRITE_RE.test(url.pathname) && !recordViews) {
      stats.viewsIntercepted += 1
      req.resume()
      return reply(204)
    }

    const encoding = req.headers['accept-encoding']
    const cacheable = req.method === 'GET' && !req.headers.range && isCacheablePath(url.pathname)
    const hit = cacheable && !coldCache ? cache.read(url.href, encoding) : null
    if (hit) {
      stats.fromCache += 1
      return reply(200, { ...hit.headers, 'content-length': hit.body.length }, hit.body)
    }

    if (!admit()) {
      req.resume()
      return reply(503, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }, refusal.message)
    }
    stats.forwarded += 1
    const outgoing = https.request({
      host, port: 443, servername: host, agent, ...upstream,
      path: req.url, method: req.method, headers: { ...forwardedHeaders(req.headers), host }, [ADMITTED]: true,
    }, (incoming) => {
      if (res.destroyed) return incoming.destroy()
      res.writeHead(incoming.statusCode, forwardedHeaders(incoming.headers))
      if (cacheable && isCacheableResponse(incoming.statusCode, incoming.headers)) {
        const chunks = []
        let size = 0
        incoming.on('data', (chunk) => {
          size += chunk.length
          if (size <= CACHE_MAX_FILE_BYTES) chunks.push(chunk)
        })
        incoming.on('end', () => {
          if (incoming.complete && size <= CACHE_MAX_FILE_BYTES) cache.write(url.href, encoding, incoming.headers, Buffer.concat(chunks))
        })
      }
      // Обрыв на сервере должен остаться обрывом, а не коротким «успешным» ответом.
      incoming.on('error', () => res.stream ? res.stream.close(http2.constants.NGHTTP2_INTERNAL_ERROR) : res.destroy())
      incoming.pipe(res)
    })
    // Текст ошибки наружу не идёт: в нём могут быть заголовки запроса с cookie.
    outgoing.on('error', (error) => {
      if (res.headersSent) return
      reply(502, { 'content-type': 'text/plain; charset=utf-8' }, `prod relay: ${error.code || 'upstream error'}`)
    })
    res.on('close', () => {
      if (!res.writableFinished) outgoing.destroy()
    })
    req.pipe(outgoing)
    // Сервер ответил и закрылся, не дочитав тело: остаток вычитывается, иначе поток не
    // закроется. Строго после `pipe`: его обработчик `close` ставит чтение на паузу.
    outgoing.on('close', () => req.resume())
  }

  cache.prune()
  const server = http2.createSecureServer({ key, cert, allowHTTP1: true }, handle)
  const sessions = new Set()
  server.on('session', (session) => {
    sessions.add(session)
    session.on('close', () => sessions.delete(session))
    session.on('error', () => {})
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  server.unref()
  const { port } = server.address()

  return {
    port,
    stats,
    /** Отказ бюджета за время пробы или null. */
    refusal: () => refusal,
    launchArgs: [
      `--host-resolver-rules=${HOSTS.map((host) => `MAP ${host} 127.0.0.1:${port}`).join(', ')}`,
      `--ignore-certificate-errors-spki-list=${spki}`,
      '--disable-quic',
    ],
    close() {
      server.close()
      for (const session of sessions) session.destroy()
      agent.destroy()
    },
  }
}

/**
 * Запускает Chromium, который ходит на прод через ретранслятор.
 * Собственный `chromium.launch` на прод отклоняют `guard:prod-load-gate` и хук запуска проб.
 */
async function launchProdBrowser({ headless = true, coldCache, recordViews } = {}) {
  const { chromium } = require('playwright')
  const relay = await startProdBrowserRelay({ coldCache, recordViews })
  try {
    const browser = await chromium.launch({ headless, args: relay.launchArgs })
    browser.on('disconnected', () => relay.close())
    return { browser, relay }
  } catch (error) {
    relay.close()
    throw error
  }
}

module.exports = {
  createStaticCache,
  isCacheablePath,
  isCacheableResponse,
  launchProdBrowser,
  startProdBrowserRelay,
}
