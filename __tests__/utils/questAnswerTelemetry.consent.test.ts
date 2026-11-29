// Попытки ответов в квестах под согласием приложения (решение владельца
// 29.11.2026). Native: гейт ставит utils/questAnswerTelemetryConsent.native.ts
// при старте; до него и до ответа — только локальная очередь, ни запроса, ни
// ретрая; «Нет» (в том числе сохранённое и '0' из 1.0.5) стирает очередь, сессию
// прохождения и карантин; «Да» досылает. Web: прежний контракт и прежний граф
// модулей — utils/questAnswerTelemetry.ts не импортирует ничего нового.
import fs from 'fs'
import path from 'path'

import AsyncStorage from '@react-native-async-storage/async-storage'

const mockSendQuestAnswerAttempts = jest.fn()

jest.mock('@/api/quests', () => ({
  sendQuestAnswerAttempts: (...args: unknown[]) => mockSendQuestAnswerAttempts(...args),
}))
jest.mock('@/api/client', () => {
  const { ApiError } = jest.requireActual('@/api/clientErrors')
  return { apiClient: { post: jest.fn() }, ApiError }
})
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.0.6' } } }))
jest.mock('expo-device', () => ({ modelName: 'iPhone 15', isDevice: true }))

import { ApiError } from '@/api/clientErrors'
import {
  APP_TELEMETRY_CONSENT_KEY,
  APP_TELEMETRY_ENABLED_KEY,
  __resetAppTelemetry,
  setAppTelemetryEnabled,
} from '@/utils/appTelemetry'
import {
  FLUSH_BATCH_SIZE,
  QUEST_ATTEMPTS_QUEUE_KEY,
  QUEST_ATTEMPTS_REJECTED_KEY,
  QUEST_ATTEMPTS_SESSION_KEY,
  __resetQuestAnswerTelemetry,
  flushQuestAnswerAttempts,
  getQuestAttemptSessionKey,
  recordQuestAnswerAttempt,
} from '@/utils/questAnswerTelemetry'
import { installQuestAnswerTelemetryConsent } from '@/utils/questAnswerTelemetryConsent.native'

const attempt = (overrides: Record<string, unknown> = {}) => ({
  questNumericId: 32,
  stepId: '3-pobeda',
  verdict: 'rejected' as const,
  normalized: '33',
  isFreeText: false,
  attemptNo: 1,
  hintShown: false,
  ...overrides,
})

const readQueue = async (): Promise<unknown[]> =>
  JSON.parse((await AsyncStorage.getItem(QUEST_ATTEMPTS_QUEUE_KEY)) || '[]')

const recordBatch = async (count = FLUSH_BATCH_SIZE) => {
  for (let index = 0; index < count; index += 1) {
    await recordQuestAnswerAttempt(attempt({ attemptNo: index + 1 }))
  }
}

const seedLeftovers = async () => {
  await AsyncStorage.setItem(QUEST_ATTEMPTS_QUEUE_KEY, JSON.stringify([
    { quest_id: 32, client_attempt_id: 'a', step_id: 's', verdict: 'accepted' },
  ]))
  await AsyncStorage.setItem(QUEST_ATTEMPTS_SESSION_KEY, 'old-session')
  await AsyncStorage.setItem(QUEST_ATTEMPTS_REJECTED_KEY, JSON.stringify({ total: 1, events: [] }))
}

const expectQuestStorageWiped = async () => {
  expect(await AsyncStorage.getItem(QUEST_ATTEMPTS_QUEUE_KEY)).toBeNull()
  expect(await AsyncStorage.getItem(QUEST_ATTEMPTS_SESSION_KEY)).toBeNull()
  expect(await AsyncStorage.getItem(QUEST_ATTEMPTS_REJECTED_KEY)).toBeNull()
}

beforeEach(async () => {
  jest.useRealTimers()
  __resetQuestAnswerTelemetry()
  __resetAppTelemetry()
  await AsyncStorage.clear()
  mockSendQuestAnswerAttempts.mockReset()
  mockSendQuestAnswerAttempts.mockResolvedValue({ accepted: 1, duplicates: 0, rejected: 0 })
})

afterEach(() => {
  __resetQuestAnswerTelemetry()
  __resetAppTelemetry()
  jest.useRealTimers()
})

describe('native gate not installed yet', () => {
  it('fails closed: attempts are kept locally and nothing is sent even after "Yes"', async () => {
    await AsyncStorage.setItem(APP_TELEMETRY_CONSENT_KEY, 'granted')
    await recordBatch()
    await flushQuestAnswerAttempts()

    expect(mockSendQuestAnswerAttempts).not.toHaveBeenCalled()
    expect(await readQueue()).toHaveLength(FLUSH_BATCH_SIZE)
  })
})

describe('quest answer attempts on native follow the app telemetry consent', () => {
  it('not asked yet: attempts stay in the local queue, nothing is sent', async () => {
    await installQuestAnswerTelemetryConsent()
    await recordBatch()
    await flushQuestAnswerAttempts()

    expect(mockSendQuestAnswerAttempts).not.toHaveBeenCalled()
    expect(await readQueue()).toHaveLength(FLUSH_BATCH_SIZE)
  })

  it('not asked yet: no retry timer is armed', async () => {
    await installQuestAnswerTelemetryConsent()
    jest.useFakeTimers()
    await recordBatch()
    await flushQuestAnswerAttempts()
    await jest.advanceTimersByTimeAsync(120_000)

    expect(mockSendQuestAnswerAttempts).not.toHaveBeenCalled()
  })

  it('"No" wipes the queue, the run session and the rejected quarantine, and stops collecting', async () => {
    await installQuestAnswerTelemetryConsent()
    await recordBatch(3)
    await getQuestAttemptSessionKey()
    await AsyncStorage.setItem(QUEST_ATTEMPTS_REJECTED_KEY, JSON.stringify({ total: 1, events: [] }))

    await setAppTelemetryEnabled(false)

    await expectQuestStorageWiped()
    await recordBatch()
    await flushQuestAnswerAttempts()
    expect(mockSendQuestAnswerAttempts).not.toHaveBeenCalled()
    expect(await readQueue()).toEqual([])
  })

  it('cold start with a stored "No" wipes leftovers as soon as the gate loads', async () => {
    await seedLeftovers()
    await AsyncStorage.setItem(APP_TELEMETRY_CONSENT_KEY, 'denied')

    await installQuestAnswerTelemetryConsent()

    await expectQuestStorageWiped()
    expect(mockSendQuestAnswerAttempts).not.toHaveBeenCalled()
  })

  it('cold start after 1.0.5 with the switch explicitly off migrates to "No" and wipes leftovers', async () => {
    await seedLeftovers()
    await AsyncStorage.setItem(APP_TELEMETRY_ENABLED_KEY, '0')

    await installQuestAnswerTelemetryConsent()

    expect(await AsyncStorage.getItem(APP_TELEMETRY_CONSENT_KEY)).toBe('denied')
    await expectQuestStorageWiped()
  })

  it('cold start after 1.0.5 with the implicit default keeps leftovers locally and asks', async () => {
    await seedLeftovers()
    await AsyncStorage.setItem(APP_TELEMETRY_ENABLED_KEY, '1')

    await installQuestAnswerTelemetryConsent()
    await flushQuestAnswerAttempts()

    expect(await readQueue()).toHaveLength(1)
    expect(mockSendQuestAnswerAttempts).not.toHaveBeenCalled()
  })

  it('"Yes" delivers what was buffered before the answer', async () => {
    await installQuestAnswerTelemetryConsent()
    await recordBatch(3)
    expect(mockSendQuestAnswerAttempts).not.toHaveBeenCalled()

    await setAppTelemetryEnabled(true)

    expect(mockSendQuestAnswerAttempts).toHaveBeenCalledTimes(1)
    expect(mockSendQuestAnswerAttempts.mock.calls[0][0].attempts).toHaveLength(3)
    expect(await readQueue()).toEqual([])
  })

  it('a rejected batch is quarantined only after "Yes": before it nothing reaches the server', async () => {
    // Карантин и его аналитика (queueAnalyticsEvent → гейт appEventTelemetry)
    // возникают только из ответа сервера, а запроса до «Да» нет.
    await installQuestAnswerTelemetryConsent()
    mockSendQuestAnswerAttempts.mockRejectedValue(new ApiError(400, 'bad'))
    await recordBatch(1)
    await flushQuestAnswerAttempts()
    expect(mockSendQuestAnswerAttempts).not.toHaveBeenCalled()
    expect(await AsyncStorage.getItem(QUEST_ATTEMPTS_REJECTED_KEY)).toBeNull()

    await setAppTelemetryEnabled(true)
    expect(mockSendQuestAnswerAttempts).toHaveBeenCalledTimes(1)
    expect(JSON.parse((await AsyncStorage.getItem(QUEST_ATTEMPTS_REJECTED_KEY)) as string).total).toBe(1)
  })
})

describe('quest answer attempts on web keep the previous contract', () => {
  it('imports exactly the modules of origin/main: the web module graph is unchanged', () => {
    const source = fs.readFileSync(path.join(__dirname, '../../utils/questAnswerTelemetry.ts'), 'utf8')
    const specifiers = [
      ...source.matchAll(/^\s*(?:import|export)\b[^'"]*?\bfrom\s+['"]([^'"]+)['"]/gm),
      ...source.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gm),
      ...source.matchAll(/\b(?:require|import)\(\s*['"]([^'"]+)['"]\s*\)/g),
    ].map((match) => match[1])
    expect([...new Set(specifiers)].sort()).toEqual([
      '@/api/client',
      '@/api/quests',
      '@/i18n',
      '@react-native-async-storage/async-storage',
      '@/utils/analytics',
      '@/utils/isWebAutomation',
      '@/utils/logger',
      '@/utils/uuid',
      'react-native',
    ].sort())
  })

  it('without any gate or app consent the web module sends a full batch exactly as before', async () => {
    let telemetry: typeof import('@/utils/questAnswerTelemetry') | undefined
    const mainPlatform = require('react-native').Platform
    const originalOS = mainPlatform.OS
    mainPlatform.OS = 'web'
    jest.isolateModules(() => {
      require('react-native').Platform.OS = 'web'
      telemetry = require('@/utils/questAnswerTelemetry')
    })
    try {
      for (let index = 0; index < FLUSH_BATCH_SIZE; index += 1) {
        await telemetry!.recordQuestAnswerAttempt(attempt({ attemptNo: index + 1 }))
      }
      await telemetry!.flushQuestAnswerAttempts()
      expect(mockSendQuestAnswerAttempts).toHaveBeenCalledTimes(1)
      expect(mockSendQuestAnswerAttempts.mock.calls[0][0].attempts).toHaveLength(FLUSH_BATCH_SIZE)
    } finally {
      telemetry?.__resetQuestAnswerTelemetry()
      mainPlatform.OS = originalOS
    }
  })

  it('on web the record path reaches the queue without awaiting the consent gate', async () => {
    let telemetry: typeof import('@/utils/questAnswerTelemetry') | undefined
    const mainPlatform = require('react-native').Platform
    const originalOS = mainPlatform.OS
    mainPlatform.OS = 'web'
    jest.isolateModules(() => {
      require('react-native').Platform.OS = 'web'
      telemetry = require('@/utils/questAnswerTelemetry')
    })
    const getItem = AsyncStorage.getItem as jest.Mock
    getItem.mockClear()
    try {
      // Синхронный гейт: первый await recordQuestAnswerAttempt — уже чтение очереди.
      const pending = telemetry!.recordQuestAnswerAttempt(attempt())
      expect(getItem).toHaveBeenCalledWith(QUEST_ATTEMPTS_QUEUE_KEY)
      await pending
    } finally {
      telemetry?.__resetQuestAnswerTelemetry()
      mainPlatform.OS = originalOS
    }
  })
})
