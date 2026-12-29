// One serial wave. Admission through the shared production gate consumes the
// same time budget as reading the body. The gate restarts AbortSignal.timeout,
// so pass an independent controller that remains aborted after a late admit.
require('./prodLoadGate')
const { performance } = require('node:perf_hooks')
const { setTimeout: sleep } = require('node:timers/promises')
const { LIMITS } = require('./questDistance')

const MiB = 1024 * 1024
const SERIES_MS = 15 * 60 * 1000
const REQUEST_MS = 30_000
const options = { redirect: 'error', credentials: 'omit' }

function createQuestAuditTransport(origin, { fetchImpl = fetch, now = () => performance.now(), wait } = {}) {
  const end = now() + SERIES_MS
  let bytesLeft = 64 * MiB
  let detailsLeft = 800
  let stopped = false

  function checkTime(until = end) {
    if (stopped || now() >= until) throw new Error('истёк срок проверки маршрутов')
  }

  async function bounded(run, duration = REQUEST_MS) {
    const until = Math.min(now() + duration, end)
    checkTime(until)
    const controller = new AbortController()
    const expired = new Error('истёк срок проверки маршрутов')
    let timer
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort(expired)
        reject(expired)
      }, Math.ceil(until - now()))
    })
    try {
      const value = await Promise.race([run(controller.signal), timeout])
      checkTime(until)
      return value
    } catch (error) {
      stopped = true
      controller.abort()
      throw error
    } finally {
      clearTimeout(timer)
    }
  }

  async function read(url, init, maxSize, label) {
    return bounded(async signal => {
      const response = await fetchImpl(url, { ...options, ...init, signal })
      if (signal.aborted) throw signal.reason
      checkTime()
      if (response.status !== 200) throw new Error(label + ' HTTP ' + response.status)
      const chunks = []
      let size = 0
      for await (const chunk of response.body) {
        if (signal.aborted) throw signal.reason
        checkTime()
        size += chunk.byteLength
        if (!Number.isSafeInteger(size) || size > maxSize) throw new Error('слишком большой ответ ' + label)
        chunks.push(chunk)
      }
      const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)))
      return { data, size, status: response.status }
    })
  }

  async function readJson(url, { userAgent, headers }) {
    const target = new URL(url)
    if (target.origin !== origin || target.username || target.password) throw new Error('сменился адрес каталога')
    if (target.pathname !== '/api/quests/' && detailsLeft-- <= 0) throw new Error('исчерпан лимит чтения квестов')
    if (!bytesLeft) throw new Error('исчерпан лимит объёма чтения квестов')
    const { data, size } = await read(url, { headers: { 'User-Agent': userAgent, ...headers } },
      Math.min(bytesLeft, 4 * MiB), 'каталога или бандла')
    bytesLeft -= size
    return data
  }

  async function route(points, userAgent, delayed) {
    if (delayed) {
      checkTime()
      if (end - now() <= 6100) throw new Error('недостаточно времени до конца серии')
      await bounded(signal => wait ? wait(6100) : sleep(6100, undefined, { signal }))
    }
    return read(new URL('/api/routing/route/', origin).href, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': userAgent },
      body: JSON.stringify({ points, transport_mode: 'foot' }),
    }, LIMITS.maxReceiptBytes, 'маршрутизатора')
  }

  return { readJson, route }
}

module.exports = { createQuestAuditTransport }
