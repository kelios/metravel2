/**
 * Провайдер `ask` (#2884): экран ассистента ходит в серверный `POST /ai/ask`
 * службы metravel-assist (#2713), а не в `llama-server` напрямую. Сервер сам
 * фильтрует темы, считает лимит и блок на IP, подбирает карточки по индексу и
 * держит страж ссылок; клиент только показывает поток `sources → text* → done`.
 *
 * Контракт ответа (`scripts/ai-assist/ask.ts`):
 * - отказы ДО потока — JSON `{error, detail, retry_after_sec?, strikes?, strikes_to_block?}`
 *   с кодами `429 limit | offtopic_blocked | busy`, `503 generator_unavailable | busy`
 *   и заголовком `Retry-After`;
 * - поток — SSE с именованными событиями: `sources {sources, degraded, remaining}`,
 *   `text {text}` (накопленный текст после стража, не дельта), `done {status, …}`.
 *
 * Стрим читается общим `consumeSseResponse` из `sse.ts`: `ReadableStream` на
 * web, целиком из `text()` на native — контракт тот же.
 */

import { GENERATION_TIMEOUT_MS, consumeSseResponse } from './sse'
import { AI_MAX_RECOMMENDATIONS, ASK_NO_MATERIAL_REASON } from './policy'
import type { AiSourceRef } from './sourceRef'
import { type AiWorldTrail, isWorldUrl, parseWorldTrail } from './trailFacts'
import { AI_SOURCE_DISPLAY_FIELDS, AI_SOURCE_GROUPS, type AiHistoryItem, type AiSource, type AiSourceGroup, type AiUsage } from './types'

const DEFAULT_RETRY_AFTER_SEC = 30
/**
 * Потолок текста одного сообщения истории — `MAX_HISTORY_TEXT_LENGTH` сервера
 * (`scripts/ai-assist/ask.ts`): длиннее сервер отвечает 400, и уточнение после
 * длинного ответа модели (400 токенов) не уходило бы никогда. Промпт и так режет
 * историю до той же длины (`prompt.ts`), поэтому обрезка смысла не меняет.
 */
export const ASK_HISTORY_TEXT_LIMIT = 1200

export type AskErrorKind = 'limit' | 'offtopic_blocked' | 'busy' | 'unavailable' | 'aborted' | 'bad_response'

export class AskError extends Error {
  readonly kind: AskErrorKind
  readonly status: number | null
  readonly retryAfterSec: number | null
  /** Вопросов не по теме за день (только у `offtopic_blocked`). */
  readonly strikes: number | null
  /** Порог блокировки службы (`strikes_to_block`, #3479): он настраивается, экран своей константой его не заменяет. */
  readonly strikesToBlock: number | null

  constructor(
    kind: AskErrorKind,
    message: string,
    options: { status?: number | null; retryAfterSec?: number | null; strikes?: number | null; strikesToBlock?: number | null } = {},
  ) {
    super(message)
    this.name = 'AskError'
    this.kind = kind
    this.status = options.status ?? null
    this.retryAfterSec = options.retryAfterSec ?? null
    this.strikes = options.strikes ?? null
    this.strikesToBlock = options.strikesToBlock ?? null
  }
}

export const isAskError = (error: unknown): error is AskError =>
  error instanceof AskError || (typeof error === 'object' && error !== null && (error as { name?: string }).name === 'AskError')

export type AskDoneStatus = 'done' | 'off_topic' | 'no_sources' | 'unavailable' | 'error'

export type AskDoneEvent = {
  status: AskDoneStatus
  /**
   * `offtopic_warning` — 1-й/2-й вопрос не по теме (со `strikes`); `model_refusal` — отказ модели, без счётчика;
   * `no_material` (#3345) — у хода `done` с `fallback`: подсказка пуста, модель не вызывалась — экран показывает
   * «материала нет», а не запасную фразу стража.
   */
  reason: 'offtopic_warning' | 'model_refusal' | typeof ASK_NO_MATERIAL_REASON | null
  strikes: number | null
  strikesToBlock: number | null
  removedLinks: number
  /** Страж содержания (#3291): ответ пустой — экран показывает запасную фразу вместо текста. */
  fallback: boolean
  /** Счётчики стража содержания (#3291): заменённые подписи, убранные пояснения, фразы с числом без опоры. */
  relabeled: number
  droppedDescriptions: number
  ungroundedNumbers: number
  usage: AiUsage | null
  remaining: number | null
  /** Идентификатор хода для оценки ответа (#3296); `null` — служба оценку не ведёт либо ход до ответа не дошёл. */
  turnId: string | null
  /** Сколько внешних адресов страж вырезал из ответа (#3357); поля нет — ни одного. */
  removedWorldLinks?: number
  /**
   * Личный контекст (#3354): служба узнала посетителя по его сессии и учла в этом ходе его статьи и
   * сохранённое. Поля нет — ход шёл как у гостя (не вошёл, служба не подтвердила сессию или блок выключен).
   */
  profile?: true
}

/** Оценка ответа (#3296): голос посетителя и необязательная причина у «Не помогло». */
export type AskFeedbackVote = 'up' | 'down'
export type AskFeedbackReason = 'place' | 'facts' | 'no_answer'
export const ASK_FEEDBACK_REASONS: readonly AskFeedbackReason[] = ['place', 'facts', 'no_answer']

export type AskFeedback = {
  turnId: string
  vote: AskFeedbackVote
  reason?: AskFeedbackReason | null
}

export type AskSourcesEvent = {
  sources: AiSource[]
  /** Лексика бэкенда не ответила: подбор только векторный. */
  degraded: boolean
  /** Остаток дневного лимита после списания этого вопроса. */
  remaining: number | null
  /**
   * Маршруты мира (#3357) — второй ярус ответа, блок «Ещё в мире»: карточки вида `trail` с группой `world`
   * из того же списка `sources`. Поля нет — служба их не прислала.
   */
  world?: AiWorldTrail[]
  /** Адрес файла слоя OpenStreetMap под ODbL (#3357); есть — под блоком стоит ссылка на него. */
  worldLayerUrl?: string
}

export type AskRequest = {
  question: string
  locale: string
  history: AiHistoryItem[]
  /** Страница, с которой открыт ассистент (#2897): сервер ставит её карточку первой. */
  source?: AiSourceRef | null
  signal?: AbortSignal
  onSources?: (event: AskSourcesEvent) => void
  /** Накопленный текст после серверного стража (не дельта). */
  onText?: (text: string) => void
}

export type AskResult = {
  sources: AiSource[]
  text: string
  done: AskDoneEvent
  /** Маршруты мира этого ответа (#3357); поля нет — блока «Ещё в мире» нет. */
  world?: AiWorldTrail[]
  worldLayerUrl?: string
}

export interface AskClient {
  ask(request: AskRequest): Promise<AskResult>
  /**
   * Голос за ответ (#3296): `POST /ai/feedback`. `true` — служба приняла голос. Отказ (ход неизвестен,
   * лимит, сеть) — `false`: оценка необязательна, ошибку посетителю не показываем.
   */
  feedback?(feedback: AskFeedback): Promise<boolean>
}

const toInt = (value: unknown): number | null => {
  const parsed = typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10)
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null
}

const toRetryAfter = (header: string | null, body: Record<string, unknown> | null): number => {
  const fromBody = toInt(body?.retry_after_sec)
  if (fromBody !== null && fromBody > 0) return fromBody
  const fromHeader = toInt(header)
  return fromHeader !== null && fromHeader > 0 ? fromHeader : DEFAULT_RETRY_AFTER_SEC
}

const toUsage = (value: unknown): AiUsage | null => {
  if (!value || typeof value !== 'object') return null
  const usage = value as Partial<AiUsage>
  return {
    prompt_tokens: typeof usage.prompt_tokens === 'number' ? usage.prompt_tokens : null,
    completion_tokens: typeof usage.completion_tokens === 'number' ? usage.completion_tokens : null,
    ttft_ms: typeof usage.ttft_ms === 'number' ? usage.ttft_ms : 0,
    tokens_per_s: typeof usage.tokens_per_s === 'number' ? usage.tokens_per_s : null,
  }
}

const toSource = (value: unknown): AiSource | null => {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  // `help` (#3293) — справка о сайте: карточка службы наравне со статьёй и квестом.
  const type = raw.type === 'quest' ? 'quest' : raw.type === 'travel' ? 'travel' : raw.type === 'help' ? 'help' : null
  const url = typeof raw.url === 'string' ? raw.url.trim() : ''
  if (!type || !url) return null
  let path = typeof raw.path === 'string' ? raw.path : ''
  if (!path) {
    try {
      path = new URL(url).pathname
    } catch {
      return null
    }
  }
  return {
    type,
    source_id: String(raw.source_id ?? ''),
    title: typeof raw.title === 'string' ? raw.title : '',
    url,
    path,
    snippet: typeof raw.snippet === 'string' ? raw.snippet : '',
    score: typeof raw.score === 'number' ? raw.score : 0,
    // Группа карточки (#3290, #3289): страница, «ещё по теме»; незнакомое значение — обычная карточка.
    ...(AI_SOURCE_GROUPS.includes(raw.group as AiSourceGroup) ? { group: raw.group as AiSourceGroup } : {}),
    ...toDisplayFields(raw),
  }
}

const textOrNull = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null)
const coordOrNull = (value: unknown, limit: number): number | null => (typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit ? value : null)

/**
 * Поля показа карточки (#3295): обложка, место, координаты. Старая служба их не отдаёт — тогда полей нет
 * вовсе, и экран рисует источник прежней строкой. Обложка — только абсолютный http(s)-адрес; координаты —
 * только парой.
 */
const toDisplayFields = (raw: Record<string, unknown>): Pick<AiSource, 'cover' | 'city' | 'country' | 'lat' | 'lng'> | Record<string, never> => {
  if (!AI_SOURCE_DISPLAY_FIELDS.some((field) => field in raw)) return {}
  const cover = textOrNull(raw.cover)
  const lat = coordOrNull(raw.lat, 90)
  const lng = coordOrNull(raw.lng, 180)
  const located = lat !== null && lng !== null
  return {
    cover: cover && /^https?:\/\//i.test(cover) ? cover : null,
    city: textOrNull(raw.city),
    country: textOrNull(raw.country),
    lat: located ? lat : null,
    lng: located ? lng : null,
  }
}

export type ParsedAskEvent =
  | { name: 'sources'; data: AskSourcesEvent }
  | { name: 'text'; data: { text: string } }
  | { name: 'done'; data: AskDoneEvent }

/** Одно событие SSE `/ai/ask` → типизированное событие; чужие имена и битый JSON — `null`. */
export const parseAskSseEvent = (event: string): ParsedAskEvent | null => {
  let name = ''
  const dataLines: string[] = []
  for (const line of event.split('\n')) {
    if (line.startsWith('event:')) name = line.slice(6).trim()
    else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
  }
  if (!name || !dataLines.length) return null
  let payload: Record<string, unknown>
  try {
    payload = JSON.parse(dataLines.join('\n'))
  } catch {
    return null
  }
  if (!payload || typeof payload !== 'object') return null
  if (name === 'sources') {
    const list = Array.isArray(payload.sources) ? payload.sources : []
    // Маршруты мира (#3357) стоят в том же списке: `toSource` их не узнаёт (вид `trail`), разбор у них свой.
    const world = list.map(parseWorldTrail).filter((trail): trail is AiWorldTrail => trail !== null).slice(0, AI_MAX_RECOMMENDATIONS)
    return {
      name,
      data: {
        sources: list.map(toSource).filter((source): source is AiSource => source !== null),
        degraded: payload.degraded === true,
        remaining: toInt(payload.remaining),
        ...(world.length ? { world } : {}),
        ...(world.length && typeof payload.world_layer_url === 'string' && isWorldUrl(payload.world_layer_url) ? { worldLayerUrl: payload.world_layer_url } : {}),
      },
    }
  }
  if (name === 'text') return { name, data: { text: typeof payload.text === 'string' ? payload.text : '' } }
  if (name === 'done') {
    const status = payload.status
    const known: AskDoneStatus[] = ['done', 'off_topic', 'no_sources', 'unavailable', 'error']
    const reason = payload.reason === 'offtopic_warning' || payload.reason === 'model_refusal' || payload.reason === ASK_NO_MATERIAL_REASON ? payload.reason : null
    return {
      name,
      data: {
        status: known.includes(status as AskDoneStatus) ? (status as AskDoneStatus) : 'error',
        reason,
        strikes: toInt(payload.strikes),
        strikesToBlock: toInt(payload.strikes_to_block),
        removedLinks: toInt(payload.removed_links) ?? 0,
        fallback: payload.fallback === true,
        relabeled: toInt(payload.relabeled) ?? 0,
        droppedDescriptions: toInt(payload.dropped_descriptions) ?? 0,
        ungroundedNumbers: toInt(payload.ungrounded_numbers) ?? 0,
        usage: toUsage(payload.usage),
        remaining: toInt(payload.remaining),
        turnId: typeof payload.turn_id === 'string' && payload.turn_id ? payload.turn_id : null,
        ...(toInt(payload.removed_world_links) ? { removedWorldLinks: toInt(payload.removed_world_links) ?? 0 } : {}),
        ...(payload.profile === true ? { profile: true as const } : {}),
      },
    }
  }
  return null
}

const isAbortError = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && (error as { name?: string }).name === 'AbortError'

/** Отказ до потока: код и `error` тела → вид ошибки для экрана. */
export const askErrorFromResponse = (status: number, body: Record<string, unknown> | null, retryAfterHeader: string | null): AskError => {
  const code = typeof body?.error === 'string' ? body.error : ''
  const detail = typeof body?.detail === 'string' ? body.detail : `ask responded ${status}`
  const retryAfterSec = toRetryAfter(retryAfterHeader, body)
  if (status === 429) {
    if (code === 'limit') return new AskError('limit', detail, { status, retryAfterSec })
    if (code === 'offtopic_blocked') return new AskError('offtopic_blocked', detail, { status, retryAfterSec, strikes: toInt(body?.strikes), strikesToBlock: toInt(body?.strikes_to_block) })
    return new AskError('busy', detail, { status, retryAfterSec })
  }
  if (status === 503 && code === 'busy') return new AskError('busy', detail, { status, retryAfterSec })
  return new AskError('unavailable', detail, { status, retryAfterSec })
}

/** Голос — необязательное действие: дольше ждать ответ службы незачем. */
export const FEEDBACK_TIMEOUT_MS = 10_000

/**
 * Чем вопрос подтверждает личность посетителя (#3354): заголовки (`Authorization` приложения) и режим cookie
 * (web: токен сессии лежит в HttpOnly-cookie и уходит с запросом того же origin). Идентификатора пользователя
 * здесь нет и быть не должно — кто спрашивает, служба узнаёт сама у API сайта.
 */
export type AskAuth = { headers?: Record<string, string>; credentials?: RequestCredentials }

export type HttpAskClientOptions = {
  fetchImpl?: typeof fetch
  timeoutMs?: number
  /**
   * Подтверждение личности для `POST /ai/ask` (#3354); `null` — вопрос уходит как у гостя. Остальные запросы
   * клиента (оценка ответа) его не получают. Не задано — запрос прежний.
   */
  auth?: () => Promise<AskAuth | null> | AskAuth | null
}

export class HttpAskClient implements AskClient {
  private readonly baseUrl: string
  private readonly fetchImpl: typeof fetch
  private readonly timeoutMs: number
  private readonly auth: HttpAskClientOptions['auth']

  /** `baseUrl` — origin службы без слэша; пустая строка — same-origin (web за Metro/nginx). */
  constructor(baseUrl: string, options: HttpAskClientOptions = {}) {
    this.baseUrl = String(baseUrl ?? '').trim().replace(/\/+$/, '')
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init))
    this.timeoutMs = options.timeoutMs ?? GENERATION_TIMEOUT_MS
    this.auth = options.auth
  }

  /** Подтверждение личности для этого вопроса; сбой чтения токена — вопрос гостя, а не ошибка хода. */
  private async resolveAuth(): Promise<AskAuth | null> {
    if (!this.auth) return null
    try {
      return (await this.auth()) ?? null
    } catch {
      return null
    }
  }

  async ask({ question, locale, history, source, signal, onSources, onText }: AskRequest): Promise<AskResult> {
    const controller = new AbortController()
    // Таймаут — не отмена посетителем: иначе экран молча показывал бы «ответ
    // остановлен» там, где служба не ответила за две минуты.
    let timedOut = false
    const timeout = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, this.timeoutMs)
    const forwardAbort = () => controller.abort()
    if (signal) {
      if (signal.aborted) controller.abort()
      else signal.addEventListener('abort', forwardAbort, { once: true })
    }

    let sources: AiSource[] = []
    let world: AiWorldTrail[] = []
    let worldLayerUrl: string | undefined
    let text = ''
    let done: AskDoneEvent | null = null

    const consumeEvent = (event: string) => {
      if (done) return
      const parsed = parseAskSseEvent(event)
      if (!parsed) return
      if (parsed.name === 'sources') {
        sources = parsed.data.sources
        world = parsed.data.world ?? []
        worldLayerUrl = parsed.data.worldLayerUrl
        onSources?.(parsed.data)
      } else if (parsed.name === 'text') {
        text = parsed.data.text
        onText?.(text)
      } else {
        done = parsed.data
      }
    }

    const failure = (error: unknown, fallback: string): AskError => {
      if (isAskError(error)) return error
      if (signal?.aborted) return new AskError('aborted', 'ask aborted')
      if (timedOut) return new AskError('unavailable', `ask timed out after ${this.timeoutMs} ms`)
      if (isAbortError(error)) return new AskError('aborted', 'ask aborted')
      return new AskError('unavailable', fallback)
    }

    try {
      // Без подтверждения личности запрос уходит в том же такте, что и раньше.
      const auth = this.auth ? await this.resolveAuth() : null
      // Пока читался токен, вопрос могли отменить: запрос не начинается.
      if (controller.signal.aborted) throw failure(Object.assign(new Error('aborted'), { name: 'AbortError' }), 'ask aborted')
      let response: Response
      try {
        response = await this.fetchImpl(`${this.baseUrl}/ai/ask`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', ...auth?.headers },
          ...(auth?.credentials ? { credentials: auth.credentials } : {}),
          body: JSON.stringify({
            q: question,
            locale,
            history: history.map(({ role, text }) => ({ role, text: text.slice(0, ASK_HISTORY_TEXT_LIMIT) })),
            // Поле уходит только с источником: тело без него — прежний контракт `/ai/ask`.
            ...(source ? { source: { type: source.type, id: source.id } } : {}),
          }),
          signal: controller.signal,
        })
      } catch (error) {
        throw failure(error, 'ask service unreachable')
      }

      if (!response.ok) {
        let body: Record<string, unknown> | null = null
        try {
          const raw = await response.text()
          body = raw ? (JSON.parse(raw) as Record<string, unknown>) : null
        } catch {
          body = null
        }
        throw askErrorFromResponse(response.status, body, response.headers?.get?.('Retry-After') ?? null)
      }

      await consumeSseResponse(response, { consume: consumeEvent, isFinished: () => done !== null })

      // Поток закрылся без `done` — служба или прокси оборвали ответ: честный «недоступен».
      const finished: AskDoneEvent = done ?? {
        status: 'unavailable',
        reason: null,
        strikes: null,
        strikesToBlock: null,
        removedLinks: 0,
        fallback: false,
        relabeled: 0,
        droppedDescriptions: 0,
        ungroundedNumbers: 0,
        usage: null,
        remaining: null,
        turnId: null,
      }
      return { sources, text, done: finished, ...(world.length ? { world } : {}), ...(world.length && worldLayerUrl ? { worldLayerUrl } : {}) }
    } catch (error) {
      throw failure(error, 'ask stream failed')
    } finally {
      clearTimeout(timeout)
      signal?.removeEventListener('abort', forwardAbort)
    }
  }

  async feedback({ turnId, vote, reason }: AskFeedback): Promise<boolean> {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), FEEDBACK_TIMEOUT_MS)
    try {
      const response = await this.fetchImpl(`${this.baseUrl}/ai/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Причина есть только у «Не помогло».
        body: JSON.stringify({ turn_id: turnId, vote, ...(vote === 'down' && reason ? { reason } : {}) }),
        signal: controller.signal,
      })
      return response.ok
    } catch {
      return false
    } finally {
      clearTimeout(timeout)
    }
  }
}

export const createAskClient = (baseUrl: string, options?: HttpAskClientOptions): AskClient => new HttpAskClient(baseUrl, options)
