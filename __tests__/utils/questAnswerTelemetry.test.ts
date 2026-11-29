// #1276: очередь попыток ответа. Квест проходят на улице, часто без сети, и
// гость пишет так же, как залогиненный — событие не имеет права пропасть между
// вводом и доставкой. Проверяем ровно три инварианта: приватность свободного
// ответа, переживание офлайна и идемпотентность повторного флеша.
import AsyncStorage from '@react-native-async-storage/async-storage'

const mockSendQuestAnswerAttempts = jest.fn()

jest.mock('@/api/quests', () => ({
  sendQuestAnswerAttempts: (...args: any[]) => mockSendQuestAnswerAttempts(...args),
}))

import { ApiError } from '@/api/clientErrors'
import { getActiveLocale } from '@/i18n'
import { APP_TELEMETRY_CONSENT_KEY, __resetAppTelemetry } from '@/utils/appTelemetry'
import { installQuestAnswerTelemetryConsent } from '@/utils/questAnswerTelemetryConsent.native'
import {
  FLUSH_BATCH_SIZE,
  QUEST_ATTEMPTS_QUEUE_KEY,
  __resetQuestAnswerTelemetry,
  createClientAttemptId,
  flushQuestAnswerAttempts,
  readQuestAttemptRejections,
  recordQuestAnswerAttempt,
} from '@/utils/questAnswerTelemetry'

const readQueue = async (): Promise<any[]> => {
  const raw = await AsyncStorage.getItem(QUEST_ATTEMPTS_QUEUE_KEY)
  return raw ? JSON.parse(raw) : []
}

const attempt = (overrides: Record<string, unknown> = {}) => ({
  questNumericId: 32,
  stepId: '3-pobeda',
  verdict: 'rejected' as const,
  normalized: '33',
  isFreeText: false,
  attemptNo: 1,
  hintShown: false,
  elapsedMs: 45231,
  ...overrides,
})

beforeEach(async () => {
  __resetQuestAnswerTelemetry()
  __resetAppTelemetry()
  await AsyncStorage.clear()
  // Jest работает как iOS: гейт согласия ставит native-модуль, доставка
  // проверяется после «Да» (без ответа — questAnswerTelemetry.consent.test.ts).
  await AsyncStorage.setItem(APP_TELEMETRY_CONSENT_KEY, 'granted')
  await installQuestAnswerTelemetryConsent()
  mockSendQuestAnswerAttempts.mockReset()
  mockSendQuestAnswerAttempts.mockResolvedValue({ accepted: 1, duplicates: 0, rejected: 0 })
})

afterEach(() => {
  __resetQuestAnswerTelemetry()
})

describe('createClientAttemptId', () => {
  it('выдаёт uuid4 и не повторяется', () => {
    const ids = new Set(Array.from({ length: 200 }, () => createClientAttemptId()))
    expect(ids.size).toBe(200)
    for (const id of ids) {
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    }
  })
})

describe('приватность свободного ответа', () => {
  it('any_text уходит без raw_answer, но с длиной ответа', async () => {
    await recordQuestAnswerAttempt(
      attempt({
        stepId: '7-naberezhnaya-piny',
        isFreeText: true,
        normalized: 'тут тихо и пахнет рекой',
        verdict: 'accepted',
      }),
    )

    const [event] = await readQueue()
    expect(event.raw_answer).toBeUndefined()
    expect(event.answer_length).toBeGreaterThan(0)
    expect(event.verdict).toBe('accepted')
  })

  it('закрытый тип ответа сохраняет сырой ввод — из него пополняется словарь', async () => {
    await recordQuestAnswerAttempt(attempt())

    const [event] = await readQueue()
    expect(event.raw_answer).toBe('33')
    expect(event.answer_length).toBe(2)
  })

  it('событие без числового id квеста не копится: его некуда доставить', async () => {
    await recordQuestAnswerAttempt(attempt({ questNumericId: undefined }))
    expect(await readQueue()).toHaveLength(0)
  })
})

// #2197: ответ сверяется с текстом задания, поэтому в событии — язык контента
// шага, а не интерфейса; без него (старый вызов) — язык интерфейса.
describe('локаль события', () => {
  it('берёт язык контента шага', async () => {
    await recordQuestAnswerAttempt(attempt({ contentLocale: 'pl' }))
    const [event] = await readQueue()
    expect(event.locale).toBe('pl')
  })

  it('без языка контента падает на язык интерфейса', async () => {
    await recordQuestAnswerAttempt(attempt())
    const [event] = await readQueue()
    expect(event.locale).toBe(getActiveLocale())
  })
})

describe('очередь переживает офлайн', () => {
  it('три события остаются в хранилище, после сети уходят одним батчем и не дублируются', async () => {
    mockSendQuestAnswerAttempts.mockRejectedValue(new Error('Network request failed'))

    await recordQuestAnswerAttempt(attempt({ normalized: '33', attemptNo: 1 }))
    await recordQuestAnswerAttempt(attempt({ normalized: '9', attemptNo: 2 }))
    await recordQuestAnswerAttempt(attempt({ normalized: '1945', attemptNo: 3 }))
    await flushQuestAnswerAttempts()

    const offlineQueue = await readQueue()
    expect(offlineQueue).toHaveLength(3)
    const offlineIds = offlineQueue.map((event) => event.client_attempt_id)

    mockSendQuestAnswerAttempts.mockReset()
    mockSendQuestAnswerAttempts.mockResolvedValue({ accepted: 3, duplicates: 0, rejected: 0 })
    await flushQuestAnswerAttempts()

    expect(mockSendQuestAnswerAttempts).toHaveBeenCalledTimes(1)
    const payload = mockSendQuestAnswerAttempts.mock.calls[0][0]
    expect(payload.quest_id).toBe(32)
    expect(payload.session_key).toEqual(expect.any(String))
    expect(payload.attempts).toHaveLength(3)
    // Ключ идемпотентности пережил неуспешную попытку: повторная доставка
    // схлопнется на сервере в duplicates, а не создаст вторую строку.
    expect(payload.attempts.map((a: any) => a.client_attempt_id)).toEqual(offlineIds)
    // Внутреннее поле адресации в тело события не протекает.
    expect(payload.attempts[0].quest_id).toBeUndefined()

    expect(await readQueue()).toHaveLength(0)
    await flushQuestAnswerAttempts()
    expect(mockSendQuestAnswerAttempts).toHaveBeenCalledTimes(1)
  })

  it('батч не превышает 10 событий и не смешивает квесты', async () => {
    for (let i = 0; i < 12; i += 1) {
      await recordQuestAnswerAttempt(attempt({ attemptNo: i + 1 }))
    }
    await recordQuestAnswerAttempt(attempt({ questNumericId: 37, stepId: '4-pinchuk' }))
    await flushQuestAnswerAttempts()

    const payloads = mockSendQuestAnswerAttempts.mock.calls.map((call) => call[0])
    for (const payload of payloads) {
      expect(payload.attempts.length).toBeLessThanOrEqual(FLUSH_BATCH_SIZE)
      expect(payload.attempts.length).toBeGreaterThan(0)
    }
    const delivered = payloads.flatMap((payload) =>
      payload.attempts.map((a: any) => `${payload.quest_id}:${a.client_attempt_id}`),
    )
    expect(new Set(delivered).size).toBe(13)
    expect(delivered.filter((key) => key.startsWith('37:'))).toHaveLength(1)
    expect(await readQueue()).toHaveLength(0)
  })

  it('4xx кроме 429 снимает батч с очереди — иначе он затыкает доставку навсегда', async () => {
    mockSendQuestAnswerAttempts.mockRejectedValueOnce(new ApiError(400, 'bad payload'))
    mockSendQuestAnswerAttempts.mockResolvedValueOnce({ accepted: 1, duplicates: 0, rejected: 0 })

    await recordQuestAnswerAttempt(attempt())
    await recordQuestAnswerAttempt(attempt({ questNumericId: 37, stepId: '4-pinchuk' }))
    await flushQuestAnswerAttempts()

    expect(await readQueue()).toHaveLength(0)
    expect(mockSendQuestAnswerAttempts).toHaveBeenCalledTimes(2)
  })

  // #1719: прохождение без единой строки телеметрии было неотличимо от «игрок
  // молчал» — единственным следом был devWarn, который в проде никуда не пишется.
  it('отвергнутый батч уходит в карантин, а не исчезает: остаётся счётчик, статус и причина', async () => {
    mockSendQuestAnswerAttempts.mockRejectedValue(
      new ApiError(400, 'bad payload', { attempts: [{ platform: ['"ios" is not a valid choice.'] }] }),
    )

    await recordQuestAnswerAttempt(attempt())
    await flushQuestAnswerAttempts()

    expect(await readQueue()).toHaveLength(0)
    const log = await readQuestAttemptRejections()
    expect(log.total).toBe(1)
    expect(log.lastStatus).toBe(400)
    expect(log.lastAt).toEqual(expect.any(String))
    expect(log.reasons).toEqual({ platform: 1 })
    expect(log.events).toHaveLength(1)
    expect(log.events[0].step_id).toBe('3-pobeda')
  })

  // Ошибки DRF по списку приходят позиционно, поэтому одно негодное поле не
  // обязано уносить с собой исправные события того же батча.
  it('позиционный отказ снимает только виновное событие, остальные уходят следующим батчем', async () => {
    const rejection = new ApiError(400, 'bad payload', {
      attempts: [{}, { attempt_no: ['Ensure this value is greater than or equal to 1.'] }, {}],
    })
    mockSendQuestAnswerAttempts
      .mockRejectedValueOnce(rejection)
      .mockResolvedValueOnce({ accepted: 2, duplicates: 0, rejected: 0 })

    await recordQuestAnswerAttempt(attempt({ stepId: 'step-a' }))
    await recordQuestAnswerAttempt(attempt({ stepId: 'step-b', attemptNo: 0 }))
    await recordQuestAnswerAttempt(attempt({ stepId: 'step-c' }))
    await flushQuestAnswerAttempts()

    expect(await readQueue()).toHaveLength(0)
    const secondCall = mockSendQuestAnswerAttempts.mock.calls[1][0]
    expect(secondCall.attempts.map((event: any) => event.step_id)).toEqual(['step-a', 'step-c'])

    const log = await readQuestAttemptRejections()
    expect(log.total).toBe(1)
    expect(log.events.map((event) => event.step_id)).toEqual(['step-b'])
  })

  it('отказ без позиционных данных снимает батч целиком, но тоже в карантин', async () => {
    mockSendQuestAnswerAttempts.mockRejectedValue(
      new ApiError(400, 'bad payload', { session_key: ['Expected UUIDv4.'] }),
    )

    await recordQuestAnswerAttempt(attempt({ stepId: 'step-a' }))
    await recordQuestAnswerAttempt(attempt({ stepId: 'step-b' }))
    await flushQuestAnswerAttempts()

    expect(await readQueue()).toHaveLength(0)
    const log = await readQuestAttemptRejections()
    expect(log.total).toBe(2)
    expect(log.reasons).toEqual({ session_key: 1 })
  })

  it('429 придерживает батч: события остаются до следующей попытки', async () => {
    mockSendQuestAnswerAttempts.mockRejectedValue(new ApiError(429, 'too many'))

    await recordQuestAnswerAttempt(attempt())
    await flushQuestAnswerAttempts()

    expect(await readQueue()).toHaveLength(1)
  })
})

// #2182: приёмочные прогоны на проде отвечали на точки гостем и засоряли
// воронку квестов. Признак автоматизации читается при импорте модуля, поэтому
// каждый кейс поднимает свою копию модулей с нужными Platform.OS и webdriver.
describe('браузер под автоматизацией не пишет телеметрию', () => {
  const setWebdriver = (value: boolean) => {
    Object.defineProperty(window.navigator, 'webdriver', { value, configurable: true })
  }

  // `Platform` в индексе react-native — ленивый геттер: после isolateModules он
  // резолвится уже в основном реестре, поэтому OS выставляется в обоих.
  const mainPlatform = require('react-native').Platform
  const originalOS = mainPlatform.OS

  afterEach(() => {
    setWebdriver(false)
    mainPlatform.OS = originalOS
  })

  const recordAndFlush = async (os: string, webdriver: boolean) => {
    setWebdriver(webdriver)
    mainPlatform.OS = os
    let telemetry: typeof import('@/utils/questAnswerTelemetry') | undefined
    let appTelemetry: typeof import('@/utils/appTelemetry') | undefined
    jest.isolateModules(() => {
      require('react-native').Platform.OS = os
      appTelemetry = require('@/utils/appTelemetry')
      telemetry = require('@/utils/questAnswerTelemetry')
      // Native-гейт ставит точка старта приложения; на web его нет вовсе.
      if (os !== 'web') require('@/utils/questAnswerTelemetryConsent.native')
    })
    if (!telemetry || !appTelemetry) throw new Error('модуль телеметрии не загрузился')
    if (os !== 'web') await appTelemetry.setAppTelemetryEnabled(true)
    await telemetry.recordQuestAnswerAttempt(attempt({ verdict: 'accepted' }))
    await telemetry.flushQuestAnswerAttempts()
    telemetry.__resetQuestAnswerTelemetry()
  }

  it('web под webdriver: событие не ставится в очередь и не уходит', async () => {
    await recordAndFlush('web', true)
    expect(mockSendQuestAnswerAttempts).not.toHaveBeenCalled()
  })

  it('обычный web: событие уходит как раньше', async () => {
    await recordAndFlush('web', false)
    expect(mockSendQuestAnswerAttempts).toHaveBeenCalledTimes(1)
    expect(mockSendQuestAnswerAttempts.mock.calls[0][0].attempts[0].platform).toBe('web')
  })

  it.each(['android', 'ios'])('%s: признак webdriver на native не действует', async (os) => {
    await recordAndFlush(os, true)
    expect(mockSendQuestAnswerAttempts).toHaveBeenCalledTimes(1)
    expect(mockSendQuestAnswerAttempts.mock.calls[0][0].attempts[0].platform).toBe(os)
  })
})
