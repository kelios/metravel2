// Согласие на телеметрию приложения (решение владельца 29.11.2026, App Review
// 5.1.1): до ответа и после «Нет» на сервер не уходит ничего — ни события, ни
// отчёты о сбоях; до ответа они копятся только на устройстве и стираются при
// «Нет»; «Да» досылает накопленное. Миграция 1.0.5: явный '0' — «нет», нет
// ключа или '1' (неявное «да» по умолчанию) — «не спрошено».
import AsyncStorage from '@react-native-async-storage/async-storage'
import { AppState, Platform } from 'react-native'

const mockPost = jest.fn()

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    expoConfig: { version: '1.0.6', ios: { buildNumber: '15' } },
    platform: { ios: { buildNumber: '15' } },
  },
}))
jest.mock('@/i18n/format', () => ({ getActiveLocale: () => 'ru' }))
jest.mock('expo-device', () => ({ modelName: 'iPhone 15', modelId: 'iPhone15,4', isDevice: true }))
jest.mock('@/api/client', () => {
  const { ApiError } = jest.requireActual('@/api/clientErrors')
  return { apiClient: { post: (...args: unknown[]) => mockPost(...args) }, ApiError }
})

import {
  APP_CRASH_QUEUE_KEY,
  APP_TELEMETRY_CONSENT_KEY,
  APP_TELEMETRY_ENABLED_KEY,
  __resetAppTelemetry,
  flushAppCrashReports,
  getAppTelemetryConsent,
  getAppTelemetryConsentSnapshot,
  isAppTelemetryCollectionAllowed,
  setAppTelemetryEnabled,
  subscribeAppTelemetryConsent,
} from '@/utils/appTelemetry'
import {
  APP_EVENT_FLUSH_AT,
  APP_EVENT_QUEUE_KEY,
  __resetAppEventTelemetry,
  flushAppEvents,
  handleAppEventBackground,
  handleAppEventForeground,
  installAppEventTelemetry,
  recordNativeAnalyticsEvent,
  startAppEventSession,
} from '@/utils/appEventTelemetry'
import { __resetCrashReporting, captureAppCrash } from '@/utils/crashReporting'
import { __resetQuestAnswerTelemetry } from '@/utils/questAnswerTelemetry'
import { installQuestAnswerTelemetryConsent } from '@/utils/questAnswerTelemetryConsent.native'

const originalOS = Platform.OS

const readQueue = async (key: string): Promise<Array<{ name?: string; kind?: string }>> =>
  JSON.parse((await AsyncStorage.getItem(key)) || '[]')

const postedEndpoints = () => mockPost.mock.calls.map(([endpoint]) => endpoint as string)

const flushPromises = () => new Promise((resolve) => setImmediate(resolve))

/** Каждый отправитель: сессия, события до порога флаша, нефатальный сбой, флаши и возврат из фона. */
const exerciseEverySender = async () => {
  await startAppEventSession()
  for (let index = 0; index < APP_EVENT_FLUSH_AT + 5; index += 1) {
    await recordNativeAnalyticsEvent('quest_step_view', { index })
  }
  await captureAppCrash({ kind: 'js_exception', fatal: false, error: new TypeError('boom') })
  await flushPromises()
  await flushAppEvents()
  await flushAppCrashReports()
  await handleAppEventForeground()
  await handleAppEventBackground()
}

const resetModules = () => {
  __resetQuestAnswerTelemetry()
  __resetCrashReporting()
  __resetAppEventTelemetry()
  __resetAppTelemetry()
}

beforeEach(async () => {
  resetModules()
  await AsyncStorage.clear()
  mockPost.mockReset()
  mockPost.mockImplementation(async (_endpoint: string, body: { events?: unknown[] }) => ({
    accepted: body?.events?.length ?? 1,
    duplicates: 0,
  }))
  ;(Platform as { OS: string }).OS = 'ios'
})

afterEach(() => {
  jest.restoreAllMocks()
  resetModules()
  ;(Platform as { OS: string }).OS = originalOS
})

describe('app telemetry consent gate', () => {
  it('sends nothing before the user answers and keeps data only on the device', async () => {
    expect(await getAppTelemetryConsent()).toBe('unknown')

    await exerciseEverySender()

    expect(mockPost).not.toHaveBeenCalled()
    expect(isAppTelemetryCollectionAllowed()).toBe(false)
    const events = await readQueue(APP_EVENT_QUEUE_KEY)
    expect(events.map((event) => event.name)).toEqual(
      expect.arrayContaining(['app_first_open', 'app_open', 'session_start', 'quest_step_view']),
    )
    expect((await readQueue(APP_CRASH_QUEUE_KEY)).map((report) => report.kind)).toEqual(['js_exception'])
  })

  it('"No" wipes what was buffered and nothing is sent or queued afterwards', async () => {
    await exerciseEverySender()

    await setAppTelemetryEnabled(false)

    expect(await AsyncStorage.getItem(APP_TELEMETRY_CONSENT_KEY)).toBe('denied')
    expect(await readQueue(APP_EVENT_QUEUE_KEY)).toEqual([])
    expect(await readQueue(APP_CRASH_QUEUE_KEY)).toEqual([])

    resetModules()
    await exerciseEverySender()

    expect(mockPost).not.toHaveBeenCalled()
    expect(await readQueue(APP_EVENT_QUEUE_KEY)).toEqual([])
    expect(await readQueue(APP_CRASH_QUEUE_KEY)).toEqual([])
  })

  it('"No" wipes stored quest attempts through the quest gate loaded at app start', async () => {
    const keys = ['quest_attempts_queue_v1', 'quest_attempts_session_v1', 'quest_attempts_rejected_v1']
    for (const key of keys) await AsyncStorage.setItem(key, '[{"from":"1.0.5"}]')
    // NativeAppRuntime.native.tsx импортирует гейт квестов при старте приложения.
    await installQuestAnswerTelemetryConsent()

    await setAppTelemetryEnabled(false)

    for (const key of keys) expect(await AsyncStorage.getItem(key)).toBeNull()
    expect(mockPost).not.toHaveBeenCalled()
  })

  it('"Yes" delivers what was buffered before the answer, then keeps sending', async () => {
    await exerciseEverySender()
    expect(mockPost).not.toHaveBeenCalled()

    await setAppTelemetryEnabled(true)
    await flushPromises()

    expect(await AsyncStorage.getItem(APP_TELEMETRY_CONSENT_KEY)).toBe('granted')
    expect(postedEndpoints()).toEqual(expect.arrayContaining(['/app-telemetry/events/', '/app-telemetry/crashes/']))
    expect(await readQueue(APP_EVENT_QUEUE_KEY)).toEqual([])
    expect(await readQueue(APP_CRASH_QUEUE_KEY)).toEqual([])

    mockPost.mockClear()
    for (let index = 0; index < APP_EVENT_FLUSH_AT; index += 1) {
      await recordNativeAnalyticsEvent('quest_view', { index })
    }
    expect(postedEndpoints()).toEqual(['/app-telemetry/events/'])
  })

  it('a later "Yes" from settings after "No" opens a session and sends it', async () => {
    await setAppTelemetryEnabled(false)
    // Установка вне jest-заглушки: как в release-сборке, с подпиской на AppState.
    const env = { nodeEnv: process.env.NODE_ENV, worker: process.env.JEST_WORKER_ID }
    jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: jest.fn() } as never)
    process.env.NODE_ENV = 'production'
    delete process.env.JEST_WORKER_ID
    try {
      installAppEventTelemetry()
    } finally {
      process.env.NODE_ENV = env.nodeEnv
      process.env.JEST_WORKER_ID = env.worker
    }
    await startAppEventSession()
    expect(mockPost).not.toHaveBeenCalled()

    await setAppTelemetryEnabled(true)
    await flushPromises()

    const names = mockPost.mock.calls.flatMap(([, body]) => (body as { events?: Array<{ name: string }> }).events ?? [])
      .map((event) => event.name)
    expect(names).toEqual(expect.arrayContaining(['app_open', 'session_start']))
  })

  it('"Yes" after the app went to background unanswered sends the launch session once', async () => {
    const env = { nodeEnv: process.env.NODE_ENV, worker: process.env.JEST_WORKER_ID }
    jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: jest.fn() } as never)
    process.env.NODE_ENV = 'production'
    delete process.env.JEST_WORKER_ID
    try {
      installAppEventTelemetry()
    } finally {
      process.env.NODE_ENV = env.nodeEnv
      process.env.JEST_WORKER_ID = env.worker
    }
    await startAppEventSession()
    // Фон до ответа: сессия закрыта, события лежат на устройстве.
    await handleAppEventBackground()
    expect(mockPost).not.toHaveBeenCalled()

    await setAppTelemetryEnabled(true)
    await flushPromises()

    const names = mockPost.mock.calls.flatMap(([, body]) => (body as { events?: Array<{ name: string }> }).events ?? [])
      .map((event) => event.name)
    expect(names.filter((name) => name === 'app_open')).toHaveLength(1)
    expect(names.filter((name) => name === 'session_start')).toHaveLength(1)
    expect(names).toContain('session_end')
  })

  it.each([
    ['no key (fresh install or 1.0.5 default)', null, 'unknown'],
    ['implicit 1.0.5 "on"', '1', 'unknown'],
    ['explicit 1.0.5 "off"', '0', 'denied'],
  ] as const)('migrates 1.0.5 storage: %s → %s', async (_label, legacy, expected) => {
    if (legacy !== null) await AsyncStorage.setItem(APP_TELEMETRY_ENABLED_KEY, legacy)

    expect(await getAppTelemetryConsent()).toBe(expected)

    await exerciseEverySender()
    expect(mockPost).not.toHaveBeenCalled()
  })

  it('migrates an explicit 1.0.5 "off" once and the startup quest gate wipes leftover attempts', async () => {
    await AsyncStorage.setItem(APP_TELEMETRY_ENABLED_KEY, '0')
    await AsyncStorage.setItem('quest_attempts_queue_v1', '[{"from":"1.0.5"}]')

    await installQuestAnswerTelemetryConsent()
    expect(await getAppTelemetryConsent()).toBe('denied')

    expect(await AsyncStorage.getItem('quest_attempts_queue_v1')).toBeNull()
    expect(await AsyncStorage.getItem(APP_TELEMETRY_CONSENT_KEY)).toBe('denied')
  })

  it('keeps an explicit 1.0.6 answer over the legacy key', async () => {
    await AsyncStorage.setItem(APP_TELEMETRY_ENABLED_KEY, '0')
    await AsyncStorage.setItem(APP_TELEMETRY_CONSENT_KEY, 'granted')

    expect(await getAppTelemetryConsent()).toBe('granted')
  })

  it('fails closed when storage cannot be read', async () => {
    const getItem = AsyncStorage.getItem as jest.Mock
    const real = getItem.getMockImplementation()!
    getItem.mockImplementation(async (key: string) => {
      if (key === APP_TELEMETRY_CONSENT_KEY) throw new Error('disk')
      return real(key)
    })
    try {
      expect(await getAppTelemetryConsent()).toBe('unknown')
      await exerciseEverySender()
    } finally {
      getItem.mockImplementation(real)
    }
    expect(mockPost).not.toHaveBeenCalled()
  })

  it('notifies the prompt and the settings switch about the same answer', async () => {
    const listener = jest.fn()
    const unsubscribe = subscribeAppTelemetryConsent(listener)
    expect(getAppTelemetryConsentSnapshot()).toBeNull()

    await getAppTelemetryConsent()
    expect(getAppTelemetryConsentSnapshot()).toBe('unknown')

    await setAppTelemetryEnabled(true)
    expect(getAppTelemetryConsentSnapshot()).toBe('granted')
    expect(listener).toHaveBeenCalledTimes(2)
    unsubscribe()
  })
})
