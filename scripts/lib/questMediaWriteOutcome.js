'use strict'

/**
 * scripts/lib/questMediaWriteOutcome.js
 * Наблюдение исхода записи файла квеста (#5266, #5302).
 *
 * Обложка и финальное видео уходят одним multipart-запросом на 2–3 МБ. Таймер
 * клиента рвёт соединение по своим часам, а сервер к этому моменту мог уже
 * принять тело: 22.12.2026 загрузчик вывел `request/timeout`, хотя и видео, и
 * постер, и обложка были записаны. Оператор, поверив сообщению, грузит файл
 * повторно и плодит копии в хранилище.
 *
 * Правило одно для всех загрузчиков медиа квестов: до записи читаются адреса
 * файлов, запись отправляется РОВНО один раз, после неё адреса читаются снова.
 * Для двух старых prod CLI даже при 2xx можно констатировать только изменение
 * адресов. Нельзя приписывать его нашей записи без серверной квитанции.
 */

const TIMEOUT_CODES = new Set(['ETIMEDOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT', 'UND_ERR_CONNECT_TIMEOUT'])
// Соединение оборвалось: по самой ошибке не видно, до отправки тела или после.
const DROPPED_CODES = new Set(['ECONNRESET', 'EPIPE', 'UND_ERR_SOCKET'])
// nginx и gunicorn прода обрывают обработку на 60 секундах — раньше клиентского
// предела загрузки: ответ отдаёт прокси, а приложение файл могло уже принять.
const GATEWAY_STATUSES = new Set([502, 504])

/**
 * Ответа не дождались: тело могло уйти, исход записи по самой ошибке не виден.
 * Сюда же относится обрыв соединения: общий клиент называет его `network` и не
 * различает отказ до отправки и сброс после неё, а сервер во втором случае файл
 * уже принял. Лишнее контрольное чтение дешевле повторной загрузки копии.
 */
function isWriteTimeout(error) {
  if (!error || typeof error !== 'object') return false
  // `TokenError('timeout' | 'network')` общего клиента авторизации (`metravel-token.js`).
  if (error.reason === 'timeout' || error.reason === 'network' || GATEWAY_STATUSES.has(error.status)) return true
  if (error.name === 'TimeoutError' || error.name === 'AbortError') return true
  const code = error.code || (error.cause && error.cause.code)
  return TIMEOUT_CODES.has(code) || DROPPED_CODES.has(code)
}

const mediaUrl = (value) => typeof value === 'string' ? value.trim() : ''

function hasRealCover(value) {
  const url = mediaUrl(value)
  return Boolean(url) && !/\/quest-default-cover\.svg(?:$|[?#])/i.test(url)
}

/** Как в questGaps: ссылка на штатную заглушку не подтверждает загрузку обложки. */
function compareMediaState(before, after, fields) {
  const changed = fields.filter((field) => {
    const url = mediaUrl(after[field])
    if (!url || url === mediaUrl(before[field])) return false
    return field !== 'cover_url' || hasRealCover(url)
  })
  return { changed, unchanged: fields.filter((field) => !changed.includes(field)) }
}

const outcomeOf = ({ changed, unchanged }) => (!unchanged.length ? 'written' : changed.length ? 'partial' : 'not_written')

async function readOrNull(readState) {
  try {
    const state = await readState()
    return state && typeof state === 'object' ? state : null
  } catch {
    return null
  }
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Пауза между контрольными чтениями после таймаута. Оператор на плохом канале
// может её увеличить: `QUEST_MEDIA_CONFIRM_DELAY_MS=15000 node scripts/…`.
function defaultConfirmDelayMs(env = process.env) {
  const value = Number(env.QUEST_MEDIA_CONFIRM_DELAY_MS)
  return Number.isFinite(value) && value >= 0 ? value : 5000
}

/**
 * Отправляет запись один раз. После неоднозначной ошибки чтения — только наблюдения.
 *
 * @param {object} options
 * @param {() => Promise<object|null>} options.readState  адреса файлов сейчас; `null` или отказ — чтение не удалось
 * @param {object} [options.before]  адреса до записи, если вызывающий их уже прочитал (лишний запрос не нужен)
 * @param {() => Promise<unknown>} options.write          сама запись; ошибка, кроме таймаута, обрыва соединения и 502/504 прокси, пробрасывается
 * @param {string[]} options.fields                       поля состояния, которые запись обязана сменить
 * @param {number} [options.confirmReads]  сколько раз читать после таймаута: сервер мог ещё дописывать файл
 * @param {number} [options.confirmDelayMs] пауза между такими чтениями
 * @returns {Promise<{ outcome: 'written'|'partial'|'not_written'|'unknown', timedOut: boolean, changed: string[], unchanged: string[], reads: number, result?: unknown }>}
 */
async function writeMediaWithOutcome(options) {
  return runMediaWrite(options, false)
}

// В этих CLI write возвращает статус HTTP, а не идентификатор операции.
async function observeMediaWrite(options) {
  return runMediaWrite(options, true)
}

async function runMediaWrite({
  readState, write, fields, before: knownBefore, confirmReads = 3, confirmDelayMs = defaultConfirmDelayMs(), sleep = wait,
}, observeOnly) {
  const before = knownBefore && typeof knownBefore === 'object' ? knownBefore : await readOrNull(readState)
  const unknown = (extra) => ({ outcome: 'unknown', changed: [], unchanged: [...fields], ...extra })

  let result
  let httpError
  let timedOut = false
  try {
    result = await write()
  } catch (error) {
    if (observeOnly && Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599) {
      httpError = error.status
    } else {
      if (!isWriteTimeout(error)) throw error
      timedOut = true
    }
  }
  const status = httpError ?? result
  const ambiguous = timedOut || httpError >= 500 || httpError === 408
  if (observeOnly && (!before || (httpError && !ambiguous))) return unknown({ timedOut, reads: 0, status })
  if (!before) return unknown({ timedOut, reads: 0, result })

  // Сохраняем существующий ограниченный объём контрольных чтений. Без ответа
  // ни смена адреса, ни его стабильность не подтверждают исход нашей записи.
  const maxReads = ambiguous ? Math.max(1, confirmReads) : 1
  let diff = null
  let reads = 0
  for (let attempt = 0; attempt < maxReads; attempt++) {
    if (attempt) await sleep(confirmDelayMs)
    const after = await readOrNull(readState)
    reads += 1
    if (!after) continue
    diff = compareMediaState(before, after, fields)
    if (!diff.unchanged.length) break
  }
  if (observeOnly) {
    const observed = !ambiguous && Number.isInteger(status) && status >= 200 && status < 300 && diff && !diff.unchanged.length
    return { ...unknown({ timedOut, reads, status, ...diff }), outcome: observed ? 'observed' : 'unknown' }
  }
  if (!diff) return unknown({ timedOut, reads, result })
  if (timedOut) return unknown({ timedOut, reads, result, ...diff })
  return { outcome: outcomeOf(diff), timedOut, reads, result, ...diff }
}

/** Строка для оператора: что произошло и что делать дальше. */
function describeWriteOutcome({ outcome, timedOut, changed, unchanged, reads }) {
  // Даже старые записи с timedOut:true нельзя представлять как доказанный
  // успех или разрешение повторить загрузку. Исторический объект не меняем.
  if (timedOut) {
    const observation = changed.length
      ? `наблюдалась смена адресов (${changed.join(', ')}); `
      : ''
    return `ответ не получен, исход неизвестен: ${observation}контрольных чтений: ${reads}. Адреса не доказывают исход нашей записи. Повторно не загружать без независимого подтверждения результата`
  }
  switch (outcome) {
    case 'written':
      return 'записано'
    case 'partial':
      return `результат не подтверждён полностью: сменились ${changed.join(', ')}, прежние ${unchanged.join(', ')}. Повторно не загружать без независимого подтверждения результата`
    case 'not_written':
      if (unchanged.includes('cover_url')) {
        return 'результат не подтверждён. При контрольном чтении новая обложка не найдена. Повторно не загружать без независимого подтверждения результата'
      }
      return `результат не подтверждён: сервер ответил, но адреса файлов прежние (${unchanged.join(', ')}). Повторно не загружать без независимого подтверждения результата`
    default:
      return 'исход неизвестен: недостаточно данных контрольного чтения. Повторно не загружать без независимого подтверждения результата'
  }
}

function describeMediaObservation({ outcome, status, changed, unchanged, reads }) {
  const response = Number.isInteger(status) ? `HTTP ${status}` : 'нет ответа'
  const detail = changed.length ? `наблюдалась смена адресов (${changed.join(', ')})`
    : reads && unchanged.includes('cover_url') ? 'при проверке новая обложка не найдена или недоступна'
      : 'смена адреса не установлена'
  return `${outcome}, ${response}, исход неизвестен. ${detail}. Всего контрольных чтений: ${reads}. Повторно не загружать без независимого подтверждения результата`
}

module.exports = { observeMediaWrite, describeMediaObservation, compareMediaState, defaultConfirmDelayMs, describeWriteOutcome, hasRealCover, isWriteTimeout, writeMediaWithOutcome }
