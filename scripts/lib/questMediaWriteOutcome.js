'use strict'

/**
 * scripts/lib/questMediaWriteOutcome.js
 * Фактический исход записи файла квеста, а не исход ожидания ответа (#5266).
 *
 * Обложка и финальное видео уходят одним multipart-запросом на 2–3 МБ. Таймер
 * клиента рвёт соединение по своим часам, а сервер к этому моменту мог уже
 * принять тело: 22.12.2026 загрузчик вывел `request/timeout`, хотя и видео, и
 * постер, и обложка были записаны. Оператор, поверив сообщению, грузит файл
 * повторно и плодит копии в хранилище.
 *
 * Правило одно для всех загрузчиков медиа квестов: до записи читаются адреса
 * файлов, запись отправляется РОВНО один раз, после неё адреса читаются снова.
 * Сменился адрес — записано; прежний — не записано; чтение не удалось — исход
 * неизвестен. Наличие какого-то адреса ничего не доказывает: старый файл тоже
 * даёт адрес.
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

const filled = (value) => typeof value === 'string' && value.trim() !== ''

/** Какие адреса сменились после записи. Пустой адрес записью не считается. */
function compareMediaState(before, after, fields) {
  const changed = fields.filter((field) => filled(after[field]) && after[field] !== before[field])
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
 * Отправляет запись один раз и возвращает её исход по контрольному чтению.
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
async function writeMediaWithOutcome({
  readState, write, fields, before: knownBefore, confirmReads = 3, confirmDelayMs = defaultConfirmDelayMs(), sleep = wait,
}) {
  const before = knownBefore && typeof knownBefore === 'object' ? knownBefore : await readOrNull(readState)
  const unknown = (extra) => ({ outcome: 'unknown', changed: [], unchanged: [...fields], ...extra })

  let result
  let timedOut = false
  try {
    result = await write()
  } catch (error) {
    if (!isWriteTimeout(error)) throw error
    timedOut = true
  }
  if (!before) return unknown({ timedOut, reads: 0, result })

  // Ответ пришёл — одного чтения достаточно. После таймаута сервер мог ещё
  // сохранять файл, поэтому «не записано» говорится только после паузы.
  const maxReads = timedOut ? Math.max(1, confirmReads) : 1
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
  if (!diff) return unknown({ timedOut, reads, result })
  return { outcome: outcomeOf(diff), timedOut, reads, result, ...diff }
}

/** Строка для оператора: что произошло и что делать дальше. */
function describeWriteOutcome({ outcome, timedOut, changed, unchanged, reads }) {
  const waited = timedOut ? 'ответ не получен, ' : ''
  switch (outcome) {
    case 'written':
      return timedOut
        ? `${waited}но запись прошла: адреса файлов сменились (${changed.join(', ')}). Повторно не загружать`
        : 'записано'
    case 'partial':
      return `${waited}записано частично: сменились ${changed.join(', ')}, прежние ${unchanged.join(', ')}`
    case 'not_written':
      return timedOut
        ? `${waited}запись не прошла: адреса файлов прежние (${unchanged.join(', ')}), контрольных чтений: ${reads}. Загрузку можно повторить`
        : `не записано: сервер ответил, но адреса файлов прежние (${unchanged.join(', ')})`
    default:
      return `${waited}исход неизвестен: контрольное чтение не удалось. До повтора загрузки проверьте адреса файлов вручную`
  }
}

module.exports = { compareMediaState, defaultConfirmDelayMs, describeWriteOutcome, isWriteTimeout, writeMediaWithOutcome }
