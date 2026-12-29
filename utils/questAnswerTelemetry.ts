// Очередь попыток ответа в квестах (#1276, клиентская половина #1275).
//
// Зачем очередь, а не отправка на месте: квест проходят на улице, часто без
// сети, и гость пишет ровно так же, как залогиненный. Событие копится в
// AsyncStorage до успешной доставки — mock-фолбэка в рантайме нет, потерять
// попытку молча нельзя.
//
// Приватность: сырой ввод не кладётся в событие для свободных ответов
// (`any_text`/`any`). Это второй эшелон к серверному правилу #1275 —
// свободная рефлексия не покидает устройство вообще.
//
// Согласие (native, 29.11.2026): до ответа на «Помогать улучшать приложение?»
// попытки копятся только в этой очереди; «Нет» стирает очередь, сессию и
// карантин; «Да» досылает. Гейт внедряет native-модуль
// utils/questAnswerTelemetryConsent.native.ts при старте приложения. Здесь —
// только точка внедрения без новых импортов: web-граф модулей не меняется, на
// web гейт синхронно пропускает всё, как раньше.

import AsyncStorage from '@react-native-async-storage/async-storage'
import { Platform } from 'react-native'

import { sendQuestAnswerAttempts, type QuestAnswerAttemptPayload } from '@/api/quests'
import { ApiError } from '@/api/client'
import { getActiveLocale } from '@/i18n'
import { queueAnalyticsEvent } from '@/utils/analytics'
import { isWebAutomation } from '@/utils/isWebAutomation'
import { devWarn } from '@/utils/logger'
import { createUuidV4 } from '@/utils/uuid'

export const QUEST_ATTEMPTS_QUEUE_KEY = 'quest_attempts_queue_v1'
export const QUEST_ATTEMPTS_SESSION_KEY = 'quest_attempts_session_v1'
/**
 * Карантин отвергнутых событий (#1719). До него отказ сервера был виден только
 * в `devWarn`, который в проде никуда не пишется, и прохождение без единой
 * строки телеметрии было неотличимо от «игрок молчал».
 */
export const QUEST_ATTEMPTS_REJECTED_KEY = 'quest_attempts_rejected_v1'

export type QuestAttemptConsent = 'unknown' | 'granted' | 'denied'

/** Гейт согласия: native-модуль внедряет его через installQuestAttemptConsentGate. */
export type QuestAttemptConsentGate = {
  /** Синхронно, если ответ известен; иначе промис чтения хранилища. */
  read: () => QuestAttemptConsent | Promise<QuestAttemptConsent>
  /** Последняя проверка перед запросом. */
  isSendAllowed: () => boolean
  isDenied: () => boolean
}

// Web: прежний контракт, синхронный проход без await.
const WEB_PASS_GATE: QuestAttemptConsentGate = {
  read: () => 'granted',
  isSendAllowed: () => true,
  isDenied: () => false,
}
// Native до установки гейта — fail-closed: копим локально, не отправляем.
const NATIVE_LOCKED_GATE: QuestAttemptConsentGate = {
  read: () => 'unknown',
  isSendAllowed: () => false,
  isDenied: () => false,
}

let installedConsentGate: QuestAttemptConsentGate | null = null

const consentGate = (): QuestAttemptConsentGate =>
  installedConsentGate ?? (Platform.OS === 'web' ? WEB_PASS_GATE : NATIVE_LOCKED_GATE)

/** Native: гейт согласия приложения. На web не вызывается. */
export function installQuestAttemptConsentGate(gate: QuestAttemptConsentGate): void {
  installedConsentGate = gate
}

/** Потолок очереди: переполнение дропает самые старые события. */
export const QUEUE_MAX_EVENTS = 500
/** Размер батча доставки. */
export const FLUSH_BATCH_SIZE = 10

const RETRY_BASE_MS = 2000
const RETRY_MAX_MS = 60 * 1000

type QueuedQuestAttempt = QuestAnswerAttemptPayload & { quest_id: number }

export type RecordQuestAttemptInput = {
  questNumericId: number | undefined
  stepId: string
  verdict: 'accepted' | 'rejected'
  /** Нормализованный ввод. Для свободного ответа уйдёт только его длина. */
  normalized: string
  /** Свободный ответ (`any_text`/`any`) — сырой текст не отправляется. */
  isFreeText: boolean
  attemptNo: number
  hintShown: boolean
  elapsedMs?: number
  /** Язык, на котором игрок читал задание (`step.contentLocale`, #2197). */
  contentLocale?: string
}

// Состояние модульное, а не хуковое: флаш обязан пережить размонтирование
// экрана квеста и вызываться из cleanup-эффекта без стейта.
let queue: QueuedQuestAttempt[] | null = null
let queueLoadPromise: Promise<QueuedQuestAttempt[]> | null = null
let sessionKey: string | null = null
let sessionKeyPromise: Promise<string> | null = null
let flushChain: Promise<void> | null = null
let retryAttempt = 0
let retryTimer: ReturnType<typeof setTimeout> | null = null

export const createClientAttemptId = createUuidV4

const resolvePlatform = (): string => (Platform.OS === 'web' ? 'web' : String(Platform.OS))

/**
 * Ключ сессии прохождения — общий для гостя и залогиненного, чтобы логин
 * посреди квеста не разрывал прохождение на две несвязанные сессии.
 */
export async function getQuestAttemptSessionKey(): Promise<string> {
  if (sessionKey) return sessionKey
  if (!sessionKeyPromise) {
    sessionKeyPromise = (async () => {
      try {
        const stored = await AsyncStorage.getItem(QUEST_ATTEMPTS_SESSION_KEY)
        if (stored) return stored
      } catch {
        // Приватный режим браузера: работаем с сессией только в памяти.
      }
      const created = createClientAttemptId()
      try {
        await AsyncStorage.setItem(QUEST_ATTEMPTS_SESSION_KEY, created)
      } catch {
        // noop — ключ живёт до перезагрузки страницы.
      }
      return created
    })()
      .then((value) => {
        sessionKey = value
        return value
      })
      .catch(() => {
        sessionKey = createClientAttemptId()
        return sessionKey
      })
      .finally(() => {
        sessionKeyPromise = null
      })
  }
  return sessionKeyPromise
}

const isQueuedAttempt = (value: unknown): value is QueuedQuestAttempt => {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return (
    typeof record.client_attempt_id === 'string' &&
    typeof record.step_id === 'string' &&
    Number.isFinite(record.quest_id) &&
    (record.verdict === 'accepted' || record.verdict === 'rejected')
  )
}

const loadQueue = async (): Promise<QueuedQuestAttempt[]> => {
  if (queue) return queue
  if (!queueLoadPromise) {
    queueLoadPromise = (async () => {
      try {
        const raw = await AsyncStorage.getItem(QUEST_ATTEMPTS_QUEUE_KEY)
        const parsed = raw ? JSON.parse(raw) : []
        return Array.isArray(parsed) ? parsed.filter(isQueuedAttempt) : []
      } catch {
        // Повреждённый JSON или недоступное хранилище — начинаем с пустой очереди.
        return []
      }
    })()
      .then((loaded) => {
        queue = loaded
        return loaded
      })
      .finally(() => {
        queueLoadPromise = null
      })
  }
  return queueLoadPromise
}

const persistQueue = async (): Promise<void> => {
  try {
    await AsyncStorage.setItem(QUEST_ATTEMPTS_QUEUE_KEY, JSON.stringify(queue ?? []))
  } catch {
    // Best effort: недоступное хранилище не должно ронять прохождение квеста.
  }
}

const clearRetryTimer = () => {
  if (retryTimer) {
    clearTimeout(retryTimer)
    retryTimer = null
  }
}

const scheduleRetry = () => {
  clearRetryTimer()
  const delay = Math.min(RETRY_BASE_MS * 2 ** retryAttempt, RETRY_MAX_MS)
  retryAttempt += 1
  retryTimer = setTimeout(() => {
    retryTimer = null
    void flushQuestAnswerAttempts()
  }, delay)
}

const dropDelivered = (delivered: QueuedQuestAttempt[]) => {
  if (!queue || !delivered.length) return
  const deliveredIds = new Set(delivered.map((event) => event.client_attempt_id))
  queue = queue.filter((event) => !deliveredIds.has(event.client_attempt_id))
}

/** Первый батч очереди: события одного квеста, не больше FLUSH_BATCH_SIZE. */
const takeBatch = (events: QueuedQuestAttempt[]): QueuedQuestAttempt[] => {
  const head = events[0]
  if (!head) return []
  return events
    .filter((event) => event.quest_id === head.quest_id)
    .slice(0, FLUSH_BATCH_SIZE)
}

/**
 * Кладёт попытку в очередь. Событие получает `client_attempt_id` один раз и
 * переживает с ним все ретраи — повторная доставка на сервере схлопывается в
 * `duplicates`, а не создаёт вторую строку.
 */
export async function recordQuestAnswerAttempt(input: RecordQuestAttemptInput): Promise<void> {
  // Без числового id квеста событие некуда адресовать: bulk-приём принимает
  // батч на конкретный quest_id. Молча копить неадресуемые события хуже, чем
  // не собирать их вовсе.
  if (!Number.isFinite(input.questNumericId)) return
  // Браузер под автоматизацией — наш приёмочный прогон, а не игрок: его ответы
  // попадали в прод-таблицу и засоряли воронку квестов (#2182). Тот же признак
  // отключает GA4/Метрику в utils/analyticsInlineScript.ts.
  if (isWebAutomation) return
  // Native «Нет» — попытка не копится. На web гейт синхронный и всегда пропускает.
  const consentRead = consentGate().read()
  const consent = typeof consentRead === 'string' ? consentRead : await consentRead
  if (consent === 'denied') return

  const event: QueuedQuestAttempt = {
    quest_id: Number(input.questNumericId),
    client_attempt_id: createClientAttemptId(),
    step_id: input.stepId,
    verdict: input.verdict,
    // Сырой ввод — только для закрытых типов ответа (см. правило приватности).
    ...(input.isFreeText ? {} : { raw_answer: input.normalized }),
    answer_length: input.normalized.length,
    attempt_no: input.attemptNo,
    hint_shown: input.hintShown,
    ...(Number.isFinite(input.elapsedMs) ? { elapsed_ms: Math.max(0, Math.round(input.elapsedMs as number)) } : {}),
    platform: resolvePlatform(),
    // Ответ сверяется с текстом задания, а не с языком интерфейса (#2197).
    locale: input.contentLocale ?? getActiveLocale(),
    occurred_at: new Date().toISOString(),
  }

  await loadQueue()
  // Читаем ссылку ПОСЛЕ await: параллельный флаш пересобирает `queue` новым
  // массивом, и push в захваченный до await — это потерянное событие.
  const events = queue ?? (queue = [])
  events.push(event)
  if (events.length > QUEUE_MAX_EVENTS) events.splice(0, events.length - QUEUE_MAX_EVENTS)
  await persistQueue()
  // «Нет» пришло, пока запись ждала диск.
  if (consentGate().isDenied()) {
    await clearQuestAnswerTelemetry()
    return
  }

  // Батч собрался — отдаём. Но если ретрай уже запланирован, значит сервер
  // недоступен: не сбиваем бэкофф новым запросом на каждый ответ игрока.
  if (events.length >= FLUSH_BATCH_SIZE && !retryTimer) void flushQuestAnswerAttempts()
}

/** Потолок карантина: он диагностика, а не вторая очередь доставки. */
export const REJECTED_MAX_EVENTS = 50

export type QuestAttemptRejectionLog = {
  /** Сколько событий сервер отверг за всё время жизни установки. */
  total: number
  lastAt: string | null
  lastStatus: number | null
  /** Имя поля → сколько раз оно было причиной отказа. */
  reasons: Record<string, number>
  events: QueuedQuestAttempt[]
}

const emptyRejectionLog = (): QuestAttemptRejectionLog => ({
  total: 0,
  lastAt: null,
  lastStatus: null,
  reasons: {},
  events: [],
})

/** Карантин читается «по требованию» — в горячем пути доставки его нет. */
export async function readQuestAttemptRejections(): Promise<QuestAttemptRejectionLog> {
  try {
    const raw = await AsyncStorage.getItem(QUEST_ATTEMPTS_REJECTED_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    if (!parsed || typeof parsed !== 'object') return emptyRejectionLog()
    const log = parsed as Partial<QuestAttemptRejectionLog>
    return {
      total: Number.isFinite(log.total) ? Number(log.total) : 0,
      lastAt: typeof log.lastAt === 'string' ? log.lastAt : null,
      lastStatus: Number.isFinite(log.lastStatus) ? Number(log.lastStatus) : null,
      reasons: log.reasons && typeof log.reasons === 'object' ? { ...log.reasons } : {},
      events: Array.isArray(log.events) ? log.events.filter(isQueuedAttempt) : [],
    }
  } catch {
    return emptyRejectionLog()
  }
}

/**
 * DRF отдаёт ошибки списка ПОЗИЦИОННО: `{"attempts": [{}, {"platform": [...]}, {}]}`.
 * Непустой элемент — отвергнутое событие, пустой — принятое бы. Это позволяет
 * снять с очереди ровно виновные события, а не весь батч: до #1719 одно
 * негодное поле уносило с собой девять исправных.
 */
const readRejectedIndexes = (data: unknown, batchSize: number): number[] | null => {
  if (!data || typeof data !== 'object') return null
  const attempts = (data as { attempts?: unknown }).attempts
  if (!Array.isArray(attempts) || attempts.length !== batchSize) return null

  const rejected: number[] = []
  attempts.forEach((item, index) => {
    const hasError = Array.isArray(item)
      ? item.length > 0
      : !!item && typeof item === 'object' && Object.keys(item).length > 0
    if (hasError) rejected.push(index)
  })
  return rejected.length ? rejected : null
}

/** Имена полей, из-за которых сервер отверг событие, — без значений ввода. */
const readRejectionReasons = (data: unknown): string[] => {
  if (!data || typeof data !== 'object') return []
  const attempts = (data as { attempts?: unknown }).attempts
  const source = Array.isArray(attempts) ? attempts : [data]
  const fields = new Set<string>()
  source.forEach((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return
    Object.keys(item as Record<string, unknown>).forEach((key) => fields.add(key))
  })
  return [...fields].sort()
}

/**
 * Снимает события с очереди в карантин и оставляет след, который переживает
 * закрытие приложения. Аналитика тут — второй эшелон: на native
 * `sendAnalyticsEvent` намеренно no-op, поэтому единственный след, доступный на
 * телефоне, — сам карантин.
 */
const quarantineRejected = async (
  events: QueuedQuestAttempt[],
  status: number,
  data: unknown,
): Promise<void> => {
  if (!events.length) return

  const reasons = readRejectionReasons(data)
  const log = await readQuestAttemptRejections()
  log.total += events.length
  log.lastAt = new Date().toISOString()
  log.lastStatus = status
  reasons.forEach((field) => {
    log.reasons[field] = (log.reasons[field] ?? 0) + 1
  })
  log.events = [...log.events, ...events].slice(-REJECTED_MAX_EVENTS)

  try {
    await AsyncStorage.setItem(QUEST_ATTEMPTS_REJECTED_KEY, JSON.stringify(log))
  } catch {
    // Хранилище недоступно — остаётся аналитика и devWarn.
  }

  queueAnalyticsEvent('quest_attempt_batch_rejected', {
    status,
    dropped: events.length,
    quest_id: events[0].quest_id,
    platform: events[0].platform,
    reasons: reasons.join(','),
  })
  devWarn('Quest attempt batch rejected, quarantined:', status, reasons.join(','))
}

const drainQueue = async (): Promise<void> => {
  // Native: до «Да» не шлём и не ретраим; «Нет» стирает накопленное.
  const consentRead = consentGate().read()
  const consent = typeof consentRead === 'string' ? consentRead : await consentRead
  if (consent === 'denied') {
    await clearQuestAnswerTelemetry()
    return
  }
  if (consent !== 'granted') return
  await loadQueue()
  if (!queue?.length) return

  clearRetryTimer()
  const session = await getQuestAttemptSessionKey()

  // За один заход отдаём столько батчей, сколько уходит без ошибки: первый
  // неуспех останавливает цикл, чтобы не долбить недоступный сервер.
  for (;;) {
    const batch = takeBatch(queue ?? [])
    if (!batch.length) break
    // Ответ мог смениться посреди досылки.
    if (!consentGate().isSendAllowed()) return

    try {
      await sendQuestAnswerAttempts({
        quest_id: batch[0].quest_id,
        session_key: session,
        attempts: batch.map(({ quest_id: _questId, ...attempt }) => attempt),
      })
      dropDelivered(batch)
      await persistQueue()
      retryAttempt = 0
    } catch (error) {
      const status = error instanceof ApiError ? error.status : undefined
      // 4xx кроме 429 — событие серверу не подходит и не подойдёт никогда;
      // оставить его в очереди значит навсегда заткнуть ею доставку. Но снимаем
      // РОВНО виновные события, а не весь батч (#1719), и кладём их в карантин,
      // а не выбрасываем молча.
      if (typeof status === 'number' && status >= 400 && status < 500 && status !== 429) {
        const data = error instanceof ApiError ? error.data : undefined
        const rejectedIndexes = readRejectedIndexes(data, batch.length)
        const doomed = rejectedIndexes ? rejectedIndexes.map((index) => batch[index]) : batch
        await quarantineRejected(doomed, status, data)
        dropDelivered(doomed)
        await persistQueue()
        continue
      }
      devWarn('Could not deliver quest attempts, will retry:', error)
      scheduleRetry()
      break
    }
  }
}

/**
 * Отправляет накопленные события батчами. Неуспех оставляет батч в очереди и
 * планирует ретрай с бэкоффом; офлайн просто копит события до следующего
 * открытия квеста.
 *
 * Вызовы сериализуются в одну цепочку: параллельный флаш не шлёт дубль батча,
 * а `await` дожидается именно доставки, а не постановки в очередь.
 */
export function flushQuestAnswerAttempts(): Promise<void> {
  const next = (flushChain ?? Promise.resolve()).then(drainQueue, drainQueue)
  // Цепочка не должна оставаться отклонённой: следующий вызов встанет за ней.
  flushChain = next.catch(() => {})
  return flushChain
}

/**
 * Native «Нет»: стирает очередь, ключ сессии прохождения и карантин. Следующий
 * вызов getQuestAttemptSessionKey (перенос гостевого прогресса) создаст новый ключ.
 */
export async function clearQuestAnswerTelemetry(): Promise<void> {
  clearRetryTimer()
  retryAttempt = 0
  // Дожидаемся чтения диска, иначе оно вернуло бы стёртые элементы.
  await loadQueue()
  queue = []
  if (sessionKeyPromise) await sessionKeyPromise
  sessionKey = null
  try {
    await AsyncStorage.multiRemove([
      QUEST_ATTEMPTS_QUEUE_KEY,
      QUEST_ATTEMPTS_SESSION_KEY,
      QUEST_ATTEMPTS_REJECTED_KEY,
    ])
  } catch {
    // Хранилище недоступно: очередь в памяти уже пуста, отправки нет.
  }
}

/** Только для тестов: сбрасывает модульное состояние очереди. */
export function __resetQuestAnswerTelemetry(): void {
  if (process.env.NODE_ENV !== 'test') return
  clearRetryTimer()
  queue = null
  queueLoadPromise = null
  sessionKey = null
  sessionKeyPromise = null
  flushChain = null
  retryAttempt = 0
  installedConsentGate = null
}
