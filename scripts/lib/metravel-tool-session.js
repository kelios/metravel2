'use strict'

const { createTokenSession, toolTokenSources, TokenError, formatTokenError, readTokenCandidate } = require('./metravel-token')
const { targetPolicy, trustedRequest } = require('./metravel-token-transport')
const { LinkSafetyError, assertSafeArticleWrite } = require('./articleLinkSafety')

const ARTICLE_WRITE = /\/api\/travels\/upsert\/?(?:\?|$)/

function articlePayload(init) {
  if (init.json !== undefined) return init.json
  const { body } = init
  if (typeof body === 'string' || ArrayBuffer.isView(body)) {
    try { return JSON.parse(typeof body === 'string' ? body : Buffer.from(body).toString('utf8')) } catch { /* отказ ниже */ }
  }
  // Непрочитанную запись нельзя выпустить непроверенной.
  throw new LinkSafetyError('статья не записана: тело запроса не прочитать, ссылки не проверены')
}

/**
 * Единственная точка, через которую JS-инструменты пишут статьи, поэтому новые
 * внешние ссылки проверяются здесь, а не в каждом скрипте. `known` помнит статью,
 * какой она была до первой записи этого процесса: автооткат к прежнему тексту
 * проходит, даже если правка как раз убирала плохую ссылку. Память общая на
 * процесс, потому что скрипты создают сессию заново на каждый запрос.
 * Возврат из копии идёт новым процессом и помечает запись `restoring: true`.
 */
const articlesBeforeFirstWrite = new Map()

function createLinkGuard(request, { check = assertSafeArticleWrite, known = articlesBeforeFirstWrite } = {}) {
  return async (endpoint, init = {}) => {
    if (!ARTICLE_WRITE.test(endpoint) || /^(?:GET|HEAD)$/i.test(init.method || 'GET')) return
    const after = articlePayload(init)
    const id = Number(after && after.id) || null
    const read = async () => {
      const response = await request(`/api/travels/${id}/`, { method: 'GET' })
      if (response.status !== 200) throw new TokenError('response', { status: response.status })
      return parseResponseJson(await response.text())
    }
    let current = null
    if (id) {
      // Сбой чтения не должен сорвать автооткат статьи, которую процесс уже знает.
      try { current = await read() } catch (error) { if (!known.has(id)) throw error }
    }
    if (id && !known.has(id)) known.set(id, current)
    const checked = await check({ before: known.get(id) || null, after, restoring: init.restoring === true })
    // Сайты открываются до минуты: чужую правку, сохранённую за это время, не затираем.
    if (id && checked && checked.length) {
      if (!current) throw new LinkSafetyError(`статья ${id} не записана: её не удалось прочитать до проверки ссылок. Повторите`)
      const now = await read()
      const changed = Object.keys(after).filter((key) => JSON.stringify(current[key]) !== JSON.stringify(now[key]))
      if (changed.length) throw new LinkSafetyError(`статья ${id} не записана: пока проверялись ссылки, её изменили (${changed.join(', ')}). Возьмите свежую версию и повторите`)
    }
  }
}

// All consumers declare an identity; there is no inferred owner -> QA fallback.
// Creation is lazy so --help and offline content dry-runs never read secrets.
function createToolSession({ origin = 'https://metravel.by', profile = 'qa104', expectedUserId = 104, explicit, order, ...options } = {}) {
  const target = targetPolicy(origin.replace(/\/api\/?$/, ''), options.fixture)
  let session
  const get = () => {
    if (!session) {
      session = createTokenSession({
        ...options, origin: target.origin, profile, expectedUserId,
        sources: options.sources || (target.local ? [{ kind: 'value', value: explicit }] : toolTokenSources({ explicit, order, profile, expectedUserId, ...options })),
        refreshPolicy: profile === 'qa104' && target.production ? 'primary-qa' : 'never',
      })
    }
    return session
  }
  const request = (endpoint, init) => get().request(endpoint, init)
  // Локальный стенд и тестовые подмены статей на сайте не меняют.
  const guard = target.production ? createLinkGuard(request) : null
  return {
    ensureToken: () => get().ensureToken(),
    request: async (endpoint, init) => {
      if (guard) await guard(endpoint, init)
      const sent = { ...init }
      delete sent.restoring
      return request(endpoint, sent)
    },
  }
}

function bodyMaintenanceSession(options = {}) {
  const id = Number(process.env.METRAVEL_ACTOR_ID || 1)
  if (![1, 104].includes(id)) throw new TokenError('configuration')
  return createToolSession({ ...options, profile: id === 104 ? 'qa104' : 'owner', expectedUserId: id })
}

async function publicRequest(origin, endpoint, init) {
  return trustedRequest(targetPolicy(origin.replace(/\/api\/?$/, '')).origin, endpoint, init, { allowRedirectStatus: true })
}

async function requestText(session, method, url, body, headers = {}) {
  const response = await session.request(url, { method, body, headers })
  return { status: response.status, body: await response.text() }
}

function assertOk(response) {
  if (!response.ok) throw new TokenError('response', { status: response.status })
  return response
}

function parseResponseJson(text) {
  try { return JSON.parse(text) } catch { throw new TokenError('response') }
}

function rethrowTerminalAuthError(error) {
  if (error instanceof TokenError && ['authentication', 'identity'].includes(error.reason)) throw error
}

module.exports = { createLinkGuard, rethrowTerminalAuthError, createToolSession, bodyMaintenanceSession, publicRequest, requestText, assertOk, parseResponseJson, TokenError, formatTokenError, readTokenCandidate, toolTokenSources }
