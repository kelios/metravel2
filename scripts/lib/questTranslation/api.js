'use strict'

/**
 * scripts/lib/questTranslation/api.js
 * HTTP-клиент конвейера перевода квестов (#2199): публичное чтение источника и
 * admin-эндпоинты переводов (#2194).
 *
 * #5331: PUT заменяет документ целиком. Даже повтор того же тела может
 * затереть конкурентную правку, поэтому повторы разрешены только чтению.
 */

const { createTokenSession, qaTokenSources, readTokenCandidate, TokenError, formatTokenError } = require('../metravel-token')
const { targetPolicy, trustedRequest, snapshotBody } = require('../metravel-token-transport')

const { ExpectedFailureError, UsageError } = require('../cli-contract')
const { STEP_FIELDS } = require('./checks')
const { QUEST_PROTOCOL_HEADERS } = require('../questProtocol')
const { metadataOnly, readEditorQuestSource } = require('./editorSource')

const RETRYABLE_STATUS = new Set([429, 502, 503, 504])
const RETRY_DELAYS_MS = [2000, 12000]
const USER_AGENT = 'metravel-quest-translate/1.0 (+https://metravel.by)'
const SIGN_IN_REASONS = new Set(['authentication', 'credentials', 'missing-token'])
const isTranslationVersion = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const isRecord = value => Boolean(value && typeof value === 'object' && !Array.isArray(value))
const validMetadata = row => typeof row.source_hash === 'string' && typeof row.stale === 'boolean' &&
  (row.stale || isTranslationVersion(row.source_hash))
const isTranslationDocument = (value, { server = false } = {}) => isRecord(value) &&
  typeof value.title === 'string' && ['draft', 'published'].includes(value.status) && Array.isArray(value.steps) &&
  value.steps.every(step => isRecord(step) && Number.isSafeInteger(step.step_id) && step.step_id > 0 &&
    ['machine', 'human'].includes(step.origin) && STEP_FIELDS.every(field => typeof step[field] === 'string') &&
    Array.isArray(step.answer_variants) && step.answer_variants.every(item => typeof item === 'string') &&
    (!server || validMetadata(step))) &&
  new Set(value.steps.map(step => step.step_id)).size === value.steps.length &&
  (value.finale === null || (isRecord(value.finale) && typeof value.finale.text === 'string' &&
    (!server || validMetadata(value.finale))))


function resolveToken(explicit, options) {
  return readTokenCandidate(qaTokenSources({ explicit, ...options }))
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function createApi({ apiUrl, token, sleep = defaultSleep, tokenSession, testFixture }) {
  const target = targetPolicy(apiUrl, testFixture)
  const base = target.origin
  const signInHint = target.local ? '; pass the local QA104 token: --token' : '; prepare session: node scripts/get-quest-token.js'
  const authDiagnostic = (error) => formatTokenError(error) +
    (error instanceof TokenError && SIGN_IN_REASONS.has(error.reason) ? signInHint : '')
  // Public reads and authenticated operations must share the declared target
  // and QA104 identity, including when a caller reuses an existing session.
  if (tokenSession != null && (tokenSession.origin !== base || tokenSession.profile !== 'qa104' ||
      tokenSession.expectedUserId !== 104 || typeof tokenSession.request !== 'function')) {
    throw new TokenError('configuration', { operation: 'configure' })
  }
  let session = tokenSession
  const getSession = () => {
    if (!session) session = createTokenSession({
      origin: base, profile: 'qa104', expectedUserId: 104,
      sources: [{ kind: 'value', value: token }], refreshPolicy: target.production ? 'primary-qa' : 'never',
      ...(testFixture ? { fixture: testFixture, homeDir: testFixture.homeDir } : {}),
    })
    return session
  }

  async function request(method, endpoint, { body, admin = false, publicBundle = false } = {}) {
    if (admin && !token && testFixture && !tokenSession) {
      throw new UsageError('Нужен токен администратора: используйте общий resolver QA104')
    }
    let frozen
    try { frozen = await snapshotBody(body === undefined ? undefined : JSON.stringify(body)) }
    catch (error) { throw new ExpectedFailureError(formatTokenError(error)) }
    const headers = { Accept: 'application/json', 'User-Agent': USER_AGENT, ...(publicBundle ? QUEST_PROTOCOL_HEADERS : {}) }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    const retryRead = method === 'GET'
    for (let attempt = 0; ; attempt += 1) {
      let response
      try {
        response = admin
          ? await getSession().request(endpoint, { method, headers, body: frozen.bytes, noReplay: !retryRead })
          : await trustedRequest(base, endpoint, { method, headers, body: frozen.bytes }, { fixture: testFixture })
      } catch (error) {
        const retryNetwork = error instanceof TokenError && ['network', 'timeout'].includes(error.reason)
        if (!retryRead || !retryNetwork || attempt >= RETRY_DELAYS_MS.length) throw new ExpectedFailureError(authDiagnostic(error))
        await sleep(RETRY_DELAYS_MS[attempt])
        continue
      }
      if (retryRead && RETRYABLE_STATUS.has(response.status) && attempt < RETRY_DELAYS_MS.length) {
        await sleep(RETRY_DELAYS_MS[attempt])
        continue
      }
      let text
      try { text = await response.text() } catch { throw new ExpectedFailureError('metravel-auth: request/response') }
      let json = null
      try { json = text ? JSON.parse(text) : null } catch { json = null }
      return { status: response.status, json, text, version: response.headers?.get?.('X-Quest-Translation-Version') }
    }
  }

  async function expectOk(method, endpoint, options) {
    const result = await request(method, endpoint, options)
    if (result.status === 401 || result.status === 403) {
      throw new ExpectedFailureError(authDiagnostic(new TokenError('authentication', { status: result.status })))
    }
    if (result.status < 200 || result.status >= 300) {
      throw new ExpectedFailureError(formatTokenError(new TokenError('response', { status: result.status })))
    }
    return result.json
  }

  const langQuery = (lang) => (lang ? `&lang=${encodeURIComponent(lang)}` : '')

  /** Русский источник квеста без ключей ответа: без `lang` сервер отдаёт канонический текст. */
  async function getBundle(questId) {
    const endpoint = `/api/quests/by-quest-id/${encodeURIComponent(questId)}/`
    const result = await request('GET', endpoint, { publicBundle: true })
    if (result.status === 404) throw Object.assign(new ExpectedFailureError(`квест ${questId} не найден`), { statusCode: 404 })
    if (result.status !== 200) throw new ExpectedFailureError(`GET ${endpoint}: HTTP ${result.status}`)
    return metadataOnly(result.json)
  }

  return {
    getBundle,

    /** Бандл с правилами ответа из staff-списка шагов; без входа редактора — отказ сессии QA104. */
    getEditorBundle(questId, { confirm = true } = {}) {
      return readEditorQuestSource({
        questId, origin: base, confirm, readPublicBundle: getBundle,
        readStaffPage: (endpoint) => expectOk('GET', endpoint, { admin: true }),
      })
    },

    /** Весь публичный каталог: список пагинируется, `perPage` на сервере ограничен. */
    async getCatalog(lang) {
      const rows = []
      const seen = new Set()
      let endpoint = `/api/quests/?perPage=200${langQuery(lang)}`
      let count = null
      while (endpoint) {
        // Оборванный обход выдал бы часть каталога за весь.
        if (seen.has(endpoint)) throw new ExpectedFailureError('каталог квестов: страницы зациклены')
        seen.add(endpoint)
        const page = await expectOk('GET', endpoint)
        const entries = Array.isArray(page) ? page : page?.results || page?.data
        if (!Array.isArray(entries)) throw new ExpectedFailureError('каталог квестов: страница без списка')
        rows.push(...entries)
        count = page.count ?? count
        endpoint = Array.isArray(page) ? null : page.next || page.next_page_url || null
      }
      if (count !== null && rows.length !== count) throw new ExpectedFailureError(`каталог квестов: получено ${rows.length} из ${count}`)
      return rows
    },

    getStatus(locale) {
      const query = locale ? `?locale=${encodeURIComponent(locale)}` : ''
      return expectOk('GET', `/api/quests/translations/status/${query}`, { admin: true })
    },

    async getTranslation(questPk, locale) {
      const endpoint = `/api/quests/${questPk}/translations/${locale}/`
      const result = await request('GET', endpoint, { admin: true })
      if (result.status === 404) return null
      if (result.status !== 200 || !result.json || typeof result.json !== 'object' || Array.isArray(result.json)) {
        throw new ExpectedFailureError(formatTokenError(new TokenError('response', { status: result.status })))
      }
      return result.json
    },

    /** #5421: authoritative version of a present or known missing locale.
     * A 404 without this exact header is NOT proof that the translation is missing. */
    async getVersionedTranslation(questPk, locale) {
      const endpoint = `/api/quests/${questPk}/translations/${locale}/`
      const result = await request('GET', endpoint, { admin: true })
      const present = result.status === 200 && isTranslationDocument(result.json, { server: true })
      const missing = result.status === 404 && result.json?.detail === 'Translation not found.'
      if ((!present && !missing) || !isTranslationVersion(result.version)) {
        throw new ExpectedFailureError(`нет подтверждённой версии перевода (${locale}, HTTP ${result.status}) — batch PUT не выполнен`)
      }
      return { document: missing ? null : result.json, version: result.version }
    },

    /** Fresh canonical-city proof for a versioned batch; never use the wave's
     * cached public catalog to authorize a write after obtaining a newer token. */
    getVersionedCity(cityId, locale) {
      return expectOk('GET', `/api/quest-cities/${cityId}/?lang=${encodeURIComponent(locale)}`, { admin: true })
    },

    /** One conditional transaction for reviewed locales; no replay, including 401. */
    putTranslationBatch(questPk, body) {
      return request('PUT', `/api/quests/${questPk}/translation-batch/`, { body, admin: true })
    },

    /** Возвращает и отказ 400 как данные: вызывающий печатает перечень причин. */
    putTranslation(questPk, locale, document) {
      return request('PUT', `/api/quests/${questPk}/translations/${locale}/`, { body: document, admin: true })
    },

    putCityName(cityId, locale, name) {
      return expectOk('PUT', `/api/quest-cities/${cityId}/translations/${locale}/`, { body: { name }, admin: true })
    },
  }
}

module.exports = { RETRY_DELAYS_MS, createApi, resolveToken, isTranslationVersion, isTranslationDocument }
