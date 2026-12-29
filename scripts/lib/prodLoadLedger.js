'use strict'

/**
 * scripts/lib/prodLoadLedger.js
 * Журнал нагрузки собственных скриптов на прод: один на машину (#5229).
 *
 * Лежит в `.codex-temp/ops/` ОСНОВНОГО чекаута, как лок сборки (#2013): у
 * каждого worktree свой `.codex-temp`, и журнал в нём соседи не увидели бы.
 * Один файл хранит почасовой счёт, следующий свободный старт, место тяжёлого
 * обходчика и картинки в полёте. Запись — под коротким файловым мьютексом и
 * через `rename`, поэтому оборванный процесс не оставляет половину файла.
 *
 * Вызовы синхронные и решают только «можно ли сейчас»; ждёт вызывающий
 * (`prodLoadGate.js`). Умерший процесс место не держит: живость владельца
 * проверяется при каждом обращении.
 */

const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const {
  PROD_COLD_MEDIA,
  PROD_CRAWL,
  PROD_LOAD_HOURLY,
  PROD_LOAD_INTERVAL_MS,
} = require('./prodLoadBudget')

const MINUTE_MS = 60000
const HOUR_MINUTES = 60
const POLL_MS = 1000
const COLD_POLL_MS = 50
const CAP_POLL_MS = 15000
const MUTEX_STALE_MS = 10000
const MUTEX_WAIT_MS = 20000

const pauseCell = new Int32Array(new SharedArrayBuffer(4))
const pauseSync = (ms) => Atomics.wait(pauseCell, 0, 0, ms)

function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error?.code === 'EPERM'
  }
}

/** Каталог журнала: общий для всех worktree. Git спрашивается при первом запросе, а не при загрузке. */
function defaultLedgerDir() {
  const { resolveLockRoot } = require('../build-lock')
  return path.join(resolveLockRoot(), '.codex-temp', 'ops')
}

const emptyState = () => ({
  v: 1,
  nextStart: { deploy: 0, background: 0 },
  hits: {},
  crawler: null,
  media: [],
  mediaPausedUntil: 0,
})

function createLedger({ dir = defaultLedgerDir(), now = Date.now, isAlive = isProcessAlive } = {}) {
  const statePath = path.join(dir, 'prod-load.json')
  const mutexPath = path.join(dir, 'prod-load.lock')

  function readMutex() {
    try {
      return { owner: fs.readFileSync(mutexPath, 'utf8'), age: Date.now() - fs.statSync(mutexPath).mtimeMs }
    } catch {
      return null
    }
  }

  /** Мьютекс держится доли миллисекунды: владелец старше порога или мёртвый — это SIGKILL. */
  function breakStaleMutex() {
    const seen = readMutex()
    if (!seen) return
    const pid = Number(seen.owner.split(':')[0])
    // Пустой файл — владелец между созданием и записью; судим только по возрасту.
    if (Math.abs(seen.age) < MUTEX_STALE_MS && (!pid || isProcessAlive(pid))) return
    const aside = `${mutexPath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}`
    try {
      fs.renameSync(mutexPath, aside)
      // Между чтением и переносом мьютекс мог взять живой процесс — вернуть ему.
      if (fs.readFileSync(aside, 'utf8') !== seen.owner) fs.linkSync(aside, mutexPath)
    } catch {
      // другой процесс снял мьютекс раньше
    } finally {
      fs.rmSync(aside, { force: true })
    }
  }

  function withMutex(run) {
    fs.mkdirSync(dir, { recursive: true })
    const owner = `${process.pid}:${crypto.randomBytes(8).toString('hex')}`
    const deadline = Date.now() + MUTEX_WAIT_MS
    for (;;) {
      try {
        fs.writeFileSync(mutexPath, owner, { flag: 'wx' })
        break
      } catch (error) {
        if (error?.code !== 'EEXIST') throw error
        if (Date.now() > deadline) throw new Error(`Бюджет прода: журнал занят дольше ${MUTEX_WAIT_MS / 1000} с (${mutexPath})`)
        breakStaleMutex()
        pauseSync(2 + Math.floor(Math.random() * 6))
      }
    }
    try {
      return run()
    } finally {
      if (readMutex()?.owner === owner) fs.rmSync(mutexPath, { force: true })
    }
  }

  function readState() {
    try {
      const state = JSON.parse(fs.readFileSync(statePath, 'utf8'))
      if (state?.v === 1) {
        const full = { ...emptyState(), ...state }
        if (full.hits && full.nextStart && Array.isArray(full.media)) return full
      }
    } catch {
      // журнала нет или он повреждён — счёт начинается заново
    }
    return emptyState()
  }

  function writeState(state) {
    const temporary = `${statePath}.${process.pid}`
    fs.writeFileSync(temporary, JSON.stringify(state))
    fs.renameSync(temporary, statePath)
  }

  function prune(state, at) {
    // Часы машины могли перевести назад: записи из «будущего» остановили бы всех.
    const current = Math.floor(at / MINUTE_MS)
    const oldest = current - HOUR_MINUTES
    for (const minute of Object.keys(state.hits)) {
      if (Number(minute) <= oldest || Number(minute) > current + 1) delete state.hits[minute]
    }
    state.media = state.media.filter((item) => isAlive(item.pid) && Math.abs(at - item.since) < PROD_COLD_MEDIA.leaseMs)
    const { crawler } = state
    if (crawler && (!isAlive(crawler.pid) || Math.abs(at - crawler.lastAt) > PROD_CRAWL.idleMs)) state.crawler = null
    for (const lane of Object.keys(state.nextStart)) {
      if (state.nextStart[lane] > at + MINUTE_MS) state.nextStart[lane] = 0
    }
    if (state.mediaPausedUntil > at + PROD_COLD_MEDIA.pauseMs) state.mediaPausedUntil = 0
  }

  function hourUsage(state) {
    const used = { deploy: 0, background: 0 }
    for (const minute of Object.values(state.hits)) {
      used.deploy += minute.deploy || 0
      used.background += minute.background || 0
    }
    return { ...used, total: used.deploy + used.background }
  }

  /** Почему в этом часе места нет, или null. */
  function hourRefusal(used, lane) {
    if (used.total < PROD_LOAD_HOURLY.total && (lane === 'deploy' || used.background < PROD_LOAD_HOURLY.background)) return null
    return `за последний час ${used.total} запросов (фон ${used.background}), предел ${PROD_LOAD_HOURLY.total} (фон ${PROD_LOAD_HOURLY.background})`
  }

  function countHit(state, at, lane) {
    const minute = String(Math.floor(at / MINUTE_MS))
    state.hits[minute] ||= {}
    state.hits[minute][lane] = (state.hits[minute][lane] || 0) + 1
  }

  /**
   * Разрешение на один запрос.
   *
   * @param {{ pid: number, name: string, lane: 'deploy' | 'background', kind: 'page' | 'media', count: number }} request
   *   `count` — сколько запросов процесс уже сделал.
   * @returns {{ ok: true, waitMs: number, ticket: string | null }
   *   | { ok: false, reason: 'crawler' | 'hour' | 'media', retryMs: number, detail: string }}
   */
  function reserve({ pid, name, lane, kind, count }) {
    return withMutex(() => {
      const at = now()
      const state = readState()
      prune(state, at)
      const heavy = count >= PROD_CRAWL.heavyAfter

      // Лёгкие запросы выката (готовность релиза, 5 с на ответ) не отклоняются:
      // остановить их значит откатить исправный релиз. Они считаются, и их мало.
      const refused = lane === 'deploy' && !heavy ? null : hourRefusal(hourUsage(state), lane)
      if (refused) return { ok: false, reason: 'hour', retryMs: CAP_POLL_MS, detail: refused }

      if (heavy && state.crawler?.pid !== pid) {
        const holder = state.crawler
        // Проверка выката забирает место у фона; фон продолжит, когда она закончит.
        if (holder && !(lane === 'deploy' && holder.lane !== 'deploy')) {
          return {
            ok: false,
            reason: 'crawler',
            retryMs: POLL_MS,
            detail: `идёт другой обход прода: ${holder.name} (pid ${holder.pid}, ${holder.lane === 'deploy' ? 'выкат' : 'фон'})`,
          }
        }
        state.crawler = { pid, name, lane, since: at, lastAt: at }
      }

      if (kind === 'media') {
        const paused = state.mediaPausedUntil - at
        if (paused > 0 || state.media.length >= PROD_COLD_MEDIA.maxInFlight) {
          // Место уже могло перейти к этому процессу — его надо сохранить.
          writeState(state)
          return {
            ok: false,
            reason: 'media',
            retryMs: Math.max(COLD_POLL_MS, Math.min(paused, PROD_COLD_MEDIA.pauseMs)),
            detail: `картинок в полёте ${state.media.length} из ${PROD_COLD_MEDIA.maxInFlight}`,
          }
        }
      }

      const startAt = Math.max(at, state.nextStart[lane])
      state.nextStart[lane] = startAt + PROD_LOAD_INTERVAL_MS[lane][kind]
      countHit(state, at, lane)
      if (state.crawler?.pid === pid) state.crawler.lastAt = startAt
      let ticket = null
      if (kind === 'media') {
        ticket = crypto.randomBytes(8).toString('hex')
        state.media.push({ ticket, pid, since: startAt })
      }
      writeState(state)
      return { ok: true, waitMs: startAt - at, ticket }
    })
  }

  /**
   * Запрос браузера пробы (#5278). Входит в тот же часовой счёт, но не ждёт темпа и
   * не занимает место обходчика: очередь исказила бы загрузку страницы.
   *
   * @returns {{ ok: true } | { ok: false, detail: string }}
   */
  function countBrowserRequest({ lane }) {
    return withMutex(() => {
      const at = now()
      const state = readState()
      prune(state, at)
      const refused = hourRefusal(hourUsage(state), lane)
      if (refused) return { ok: false, detail: refused }
      countHit(state, at, lane)
      writeState(state)
      return { ok: true }
    })
  }

  /** Картинка ответила: место свободно, долгий ответ ставит паузу. */
  function releaseMedia(ticket) {
    if (!ticket) return
    withMutex(() => {
      const at = now()
      const state = readState()
      const item = state.media.find((entry) => entry.ticket === ticket)
      if (!item) return
      state.media = state.media.filter((entry) => entry !== item)
      if (at - item.since >= PROD_COLD_MEDIA.slowMs) state.mediaPausedUntil = at + PROD_COLD_MEDIA.pauseMs
      writeState(state)
    })
  }

  function status() {
    return withMutex(() => {
      const state = readState()
      prune(state, now())
      return { hour: hourUsage(state), limits: PROD_LOAD_HOURLY, crawler: state.crawler, mediaInFlight: state.media.length, statePath }
    })
  }

  return { reserve, countBrowserRequest, releaseMedia, status }
}

module.exports = { createLedger, isProcessAlive }
