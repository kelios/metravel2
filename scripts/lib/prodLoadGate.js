'use strict'

/**
 * scripts/lib/prodLoadGate.js
 * Шлюз к проду: каждый запрос скрипта к metravel.by берёт место в общем бюджете
 * машины (#5229). Скрипту достаточно подключить модуль:
 *
 *   require('./lib/prodLoadGate')            // CommonJS
 *   import './lib/prodLoadGate.js'           // ESM и TypeScript
 *
 * Подключение ставит шлюз на транспорт процесса — `http`/`https` и `fetch`,
 * поэтому HEAD-пробы, повторы и редиректы идут через тот же темп, и примитив
 * запроса в каждом скрипте переписывать не нужно. Запросы к другим хостам
 * проходят без изменений. Подключил ли модуль новый скрипт, проверяет
 * `npm run guard:prod-load-gate`.
 *
 * Фон ждёт столько, сколько нужно, и пишет в stderr, кого ждёт. Проверка выката
 * (`METRAVEL_PROD_LANE=deploy`, выставляет `deploy-prod.sh`) ждёт не дольше
 * минуты и выходит с кодом 75: «не проверено», а не «чисто».
 */

const http = require('node:http')
const https = require('node:https')
const path = require('node:path')

const { PROD_CRAWL, isProductionOrigin } = require('./prodLoadBudget')

/** EX_TEMPFAIL: бюджет занят, проверка не выполнена. */
const PROD_BUDGET_EXIT_CODE = 75
const NOTICE_AFTER_MS = 3000
const NOTICE_EVERY_MS = 60000

// Роуты, которые отдают производную и могут запустить её холодную генерацию.
const MEDIA_ROUTE_RE = /^\/(?:media-resize|travel-image|travel-description-image|gallery|address-image|avatar|uploads|quest-(?:cover|poster|step-image))\//i

const ADMITTED = Symbol.for('metravel.prodLoadGate.admitted')
const INSTALLED = Symbol.for('metravel.prodLoadGate.installed')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function requestKind(url, method = 'GET') {
  if (!/^(?:GET|HEAD)$/i.test(method)) return 'page'
  return MEDIA_ROUTE_RE.test(new URL(url).pathname) ? 'media' : 'page'
}

const currentLane = (env = process.env) => (env.METRAVEL_PROD_LANE === 'deploy' ? 'deploy' : 'background')

class ProdBudgetRefused extends Error {
  constructor(detail) {
    super(`Проверка прода не выполнена: места в общем бюджете нет — ${detail}`)
    this.code = 'PROD_BUDGET_REFUSED'
  }
}

/**
 * Очередь одного процесса к журналу. Запросы становятся в неё по одному, чтобы
 * параллельные потоки скрипта не опрашивали файл наперегонки.
 */
function createGate({
  ledger,
  pid = process.pid,
  name = path.basename(process.argv[1] || 'node'),
  lane = currentLane(),
  count: initialCount = 0,
  now = Date.now,
  wait = sleep,
  notify = (message) => process.stderr.write(`${message}\n`),
} = {}) {
  let activeLedger = ledger
  let count = initialCount
  let tail = Promise.resolve()
  let ledgerFault = null

  /**
   * Журнал не работает (нет прав, диска, мьютекса). Это сбой нашего учёта, а не
   * прода: лёгкие запросы выката проходят, иначе живая проверка откатила бы
   * исправный релиз. Тяжёлая проверка выката — «не выполнена», фон — ошибка.
   */
  function withoutLedger(error) {
    if (lane !== 'deploy') throw error
    if (!ledgerFault) notify(`⚠️  Бюджет прода: журнал недоступен — ${error.message}`)
    ledgerFault = error
    if (count >= PROD_CRAWL.heavyAfter) throw new ProdBudgetRefused(`журнал недоступен: ${error.message}`)
    count += 1
    const release = () => {}
    release.ticket = null
    return release
  }

  /** Ответ уже получен: сбой журнала не должен его испортить, место вернёт leaseMs. */
  function releaseTicket(ticket) {
    try {
      activeLedger.releaseMedia(ticket)
    } catch (error) {
      notify(`⚠️  Бюджет прода: место картинки не возвращено — ${error.message}`)
    }
  }

  async function acquire(url, method) {
    if (ledgerFault) return withoutLedger(ledgerFault)
    const kind = requestKind(url, method)
    const startedAt = now()
    let noticeAt = startedAt + NOTICE_AFTER_MS
    for (;;) {
      let answer
      try {
        activeLedger ||= require('./prodLoadLedger').createLedger()
        answer = activeLedger.reserve({ pid, name, lane, kind, count })
      } catch (error) {
        return withoutLedger(error)
      }
      if (answer.ok) {
        count += 1
        if (answer.waitMs > 0) await wait(answer.waitMs)
        let released = false
        const release = () => {
          if (released) return
          released = true
          releaseTicket(answer.ticket)
        }
        release.ticket = answer.ticket
        return release
      }
      // Занятая картинка — это секунды, а не чужой обход: её проверка выката ждёт.
      if (lane === 'deploy' && answer.reason !== 'media' && now() - startedAt >= PROD_CRAWL.deployWaitMs) {
        throw new ProdBudgetRefused(answer.detail)
      }
      if (now() >= noticeAt) {
        notify(`⏳ Бюджет прода: ${answer.detail}. ${name} ждёт (${Math.round((now() - startedAt) / 1000)} с)`)
        noticeAt = now() + NOTICE_EVERY_MS
      }
      await wait(answer.retryMs)
    }
  }

  /** Ждёт места и возвращает функцию «ответ получен». */
  function admit(url, method = 'GET') {
    const turn = tail.then(() => acquire(url, method))
    tail = turn.catch(() => {})
    return turn
  }

  return { admit }
}

/** Отказ не должен потеряться в `catch` скрипта и превратиться в «чистый» отчёт. */
function exitRefused(error) {
  if (error?.code !== 'PROD_BUDGET_REFUSED') throw error
  process.stderr.write(`❌ ${error.message}\n`)
  process.exit(PROD_BUDGET_EXIT_CODE)
}

let processGate = null

/** Явное ожидание — для транспорта, который заводит свой таймер до запроса. */
async function admitProdRequest(url, method = 'GET') {
  if (!processGate || !isProductionOrigin(url)) return () => {}
  try {
    return await processGate.admit(url, method)
  } catch (error) {
    return exitRefused(error)
  }
}

function patchAgent(prototype, protocol) {
  const original = prototype.addRequest
  prototype.addRequest = function addRequest(req, options, ...rest) {
    const host = typeof options === 'string' ? options : options?.hostname || options?.host
    const url = `${protocol}//${host}${req.path || '/'}`
    // https вызывает http-версию для того же запроса: место уже взято.
    if (req[ADMITTED] || options?.[ADMITTED] || !isProductionOrigin(url)) {
      return original.call(this, req, options, ...rest)
    }
    req[ADMITTED] = true
    admitProdRequest(url, req.method).then((release) => {
      req.once('response', release)
      req.once('close', release)
      original.call(this, req, options, ...rest)
    }).catch((error) => {
      // У запроса ещё нет сокета, и `destroy` сам `error` не испустит: скрипт
      // завершился бы с кодом 0. `onSocket` — путь, которым ошибку отдаёт агент.
      req.destroy(error)
      req.onSocket(null, error)
    })
    return undefined
  }
}

function patchFetch(target) {
  const originalFetch = target.fetch
  if (typeof originalFetch !== 'function') return
  // Срок `AbortSignal.timeout` идёт с момента создания. Очередь съела бы его, и
  // ожидание бюджета выглядело бы таймаутом прода, поэтому срок запускается
  // заново, когда место получено.
  const timeouts = new WeakMap()
  const originalTimeout = AbortSignal.timeout
  AbortSignal.timeout = function timeout(ms) {
    const signal = originalTimeout.call(AbortSignal, ms)
    timeouts.set(signal, ms)
    return signal
  }
  target.fetch = async function fetch(input, init) {
    const url = typeof input === 'string' ? input : input?.url || String(input)
    if (!isProductionOrigin(url)) return originalFetch.call(target, input, init)
    const release = await admitProdRequest(url, init?.method || input?.method || 'GET')
    try {
      const ms = timeouts.get(init?.signal)
      return await originalFetch.call(target, input, ms === undefined ? init : { ...init, signal: originalTimeout.call(AbortSignal, ms) })
    } finally {
      release()
    }
  }
}

function install({ gate = createGate() } = {}) {
  if (globalThis[INSTALLED]) {
    // Вторая копия модуля в том же процессе работает через первый шлюз.
    processGate = globalThis[INSTALLED]
    return
  }
  globalThis[INSTALLED] = gate
  processGate = gate
  patchAgent(http.Agent.prototype, 'http:')
  patchAgent(https.Agent.prototype, 'https:')
  patchFetch(globalThis)
}

// Тесты подменяют транспорт сами и в прод не ходят.
if (!process.env.JEST_WORKER_ID) install()

module.exports = {
  ADMITTED,
  PROD_BUDGET_EXIT_CODE,
  ProdBudgetRefused,
  admitProdRequest,
  createGate,
  currentLane,
  install,
  requestKind,
}
