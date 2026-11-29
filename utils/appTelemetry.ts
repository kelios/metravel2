// Телеметрия нативного приложения в НАШ бэкенд (#2840/#2841): никаких сторонних
// сервисов. Здесь — общий для потоков слой: id установки, id сессии процесса,
// окружение сборки, очередь отчётов о падениях и единственный гейт согласия.
// Контракт API — back-карточка «Телеметрия приложения» (/api/app-telemetry/*).
//
// Согласие (решение владельца 29.11.2026, App Review 5.1.1): при первом запуске
// приложение спрашивает «Помогать улучшать приложение?». До ответа и после «Нет»
// на сервер не уходит ничего; до ответа отчёты и события копятся только на
// устройстве и стираются при «Нет». Все отправители проходят через гейт ниже.

import AsyncStorage from '@react-native-async-storage/async-storage'
import Constants from 'expo-constants'
import * as Device from 'expo-device'
import { Platform } from 'react-native'

import { apiClient } from '@/api/client'
import { getActiveLocale } from '@/i18n/format'
import { createPersistentDeliveryQueue, DeliveryPausedError } from '@/utils/persistentDeliveryQueue'
import { createUuidV4 } from '@/utils/uuid'

export const APP_INSTALL_ID_KEY = 'metravel_app_install_id_v1'
export const APP_CRASH_QUEUE_KEY = 'metravel_app_crash_queue_v1'
/** Ключ 1.0.5: '0' — выключено, '1' или нет ключа — включено по умолчанию. Только для миграции. */
export const APP_TELEMETRY_ENABLED_KEY = 'metravel_app_telemetry_enabled_v1'
/** Ответ на запрос согласия: 'granted' | 'denied'. Общий для падений и событий (#2841). */
export const APP_TELEMETRY_CONSENT_KEY = 'metravel_app_telemetry_consent_v2'

/** unknown — не спрошено: ничего не отправляется, приложение показывает запрос. */
export type AppTelemetryConsent = 'unknown' | 'granted' | 'denied'

export const CRASH_MESSAGE_MAX = 500
export const CRASH_STACK_MAX = 16 * 1024

export type AppTelemetryEnvironment = {
  platform: 'android' | 'ios'
  app_version: string
  build_number: string
  os_version: string
  device_model: string
  locale: string
  /** Симулятор, эмулятор или dev-сборка: сервер не считает их в статистике (#2977). */
  test_source: boolean
}

export type AppCrashKind = 'js_exception' | 'unhandled_rejection' | 'render_error' | 'abnormal_exit'

export type AppCrashReport = AppTelemetryEnvironment & {
  id: string
  install_id: string
  session_id: string
  ts: string
  kind: AppCrashKind
  fatal: boolean
  message: string
  stack: string
  component?: string
}

let installId: string | null = null
let installIdPromise: Promise<string> | null = null
let sessionId: string | null = null
/** null — хранилище ещё не прочитано. */
let consent: AppTelemetryConsent | null = null
let consentPromise: Promise<AppTelemetryConsent> | null = null
let consentRevision = 0
let consentWrite: Promise<void> = Promise.resolve()
type TelemetryConsentHooks = { onDenied: () => Promise<void>; onGranted: () => Promise<void> }
/** Очереди событий и попыток квестов: каждая стирается при «Нет» и досылается при «Да». */
const consentHooks: TelemetryConsentHooks[] = []
const consentListeners = new Set<() => void>()

const notifyConsent = () => {
  for (const listener of consentListeners) listener()
}

/** Синхронный гейт отправки: true только после явного «Да». */
export function isAppTelemetryCollectionAllowed(): boolean {
  return consent === 'granted'
}

/** true только после чтения хранилища, когда пользователь ответил «Да». */
export function isAppTelemetryEnabledSnapshot(): boolean {
  return consent === 'granted'
}

/** Снимок для UI: null — ещё не прочитано. */
export function getAppTelemetryConsentSnapshot(): AppTelemetryConsent | null {
  return consent
}

export function subscribeAppTelemetryConsent(listener: () => void): () => void {
  consentListeners.add(listener)
  return () => {
    consentListeners.delete(listener)
  }
}

/** Очереди регистрируют очистку и досылку, не создавая цикл импортов. */
export function registerTelemetryConsentHooks(hooks: TelemetryConsentHooks): void {
  if (!consentHooks.includes(hooks)) consentHooks.push(hooks)
}

const readStoredConsent = async (): Promise<AppTelemetryConsent> => {
  try {
    const answer = await AsyncStorage.getItem(APP_TELEMETRY_CONSENT_KEY)
    if (answer === 'granted' || answer === 'denied') return answer
    // Миграция 1.0.5: явный '0' остаётся «нет»; нет ключа или '1' (неявное «да» по умолчанию) — «не спрошено».
    if ((await AsyncStorage.getItem(APP_TELEMETRY_ENABLED_KEY)) !== '0') return 'unknown'
    // Ответ записываем в новый ключ, чтобы миграция не повторялась. Остатки
    // попыток квестов 1.0.5 стирает хук «Нет» из questAnswerTelemetryConsent.native.ts,
    // загруженный при старте.
    try {
      await AsyncStorage.setItem(APP_TELEMETRY_CONSENT_KEY, 'denied')
    } catch {
      // Не записалось — миграция повторится при следующем чтении, это безопасно.
    }
    return 'denied'
  } catch {
    // Хранилище недоступно — не отправляем и спрашиваем снова.
    return 'unknown'
  }
}

/** Ответ пользователя на запрос «Помогать улучшать приложение?». */
export async function getAppTelemetryConsent(): Promise<AppTelemetryConsent> {
  if (consent !== null) return consent
  if (!consentPromise) {
    consentPromise = readStoredConsent()
      .then((value) => {
        if (consent === null) {
          consent = value
          notifyConsent()
        }
        return consent
      })
      .finally(() => {
        consentPromise = null
      })
  }
  return consentPromise
}

/** Можно ли отправлять: только явное «Да». «Не спрошено» и «Нет» — нельзя. */
export async function isAppTelemetryEnabled(): Promise<boolean> {
  return (await getAppTelemetryConsent()) === 'granted'
}

/** Ответ из запроса при запуске и выключатель в настройках — один и тот же выбор. */
export async function setAppTelemetryEnabled(enabled: boolean): Promise<void> {
  const revision = ++consentRevision
  consent = enabled ? 'granted' : 'denied'
  notifyConsent()
  const write = consentWrite.then(async () => {
    if (revision !== consentRevision) return
    try {
      await AsyncStorage.setItem(APP_TELEMETRY_CONSENT_KEY, consent === 'granted' ? 'granted' : 'denied')
    } catch {
      // Выбор этого процесса остаётся в памяти, даже если диск недоступен.
    }
  })
  consentWrite = write
  await write
  // Старый ответ не должен стереть или отправить очередь после более нового.
  if (revision !== consentRevision) return
  if (consent === 'denied') {
    await Promise.all([clearAppCrashQueue(), ...consentHooks.map((hooks) => hooks.onDenied())])
    return
  }
  // «Да»: досылаем то, что копилось на устройстве до ответа.
  await Promise.all([crashQueue.flush(), ...consentHooks.map((hooks) => hooks.onGranted())])
}

/** Id установки: не рекламный, живёт до удаления приложения. */
export async function getAppInstallId(): Promise<string> {
  if (installId) return installId
  if (!installIdPromise) {
    installIdPromise = (async () => {
      try {
        const stored = await AsyncStorage.getItem(APP_INSTALL_ID_KEY)
        if (stored) return stored
      } catch {
        // Сбой чтения не равен отсутствующему ключу. Не затираем возможный
        // сохранённый id: временный живёт только до перезапуска процесса.
        return createUuidV4()
      }
      const created = createUuidV4()
      try {
        await AsyncStorage.setItem(APP_INSTALL_ID_KEY, created)
      } catch {
        // noop
      }
      return created
    })()
      .then((value) => {
        installId = value
        return value
      })
      .finally(() => {
        installIdPromise = null
      })
  }
  return installIdPromise
}

/** Сессия = запуск процесса приложения. */
export function getAppSessionId(): string {
  if (!sessionId) sessionId = createUuidV4()
  return sessionId
}

const readDeviceModel = (): string => {
  const constants = (Platform as { constants?: Record<string, unknown> }).constants ?? {}
  if (Platform.OS === 'android') {
    const manufacturer = String(constants.Manufacturer ?? constants.Brand ?? '').trim()
    const model = String(constants.Model ?? '').trim()
    return [manufacturer, model].filter(Boolean).join(' ') || 'unknown'
  }
  return Device.modelName ?? Device.modelId ?? 'unknown'
}

export function getAppTelemetryEnvironment(): AppTelemetryEnvironment {
  const config = Constants.expoConfig
  const isAndroid = Platform.OS === 'android'
  return {
    platform: isAndroid ? 'android' : 'ios',
    app_version: String(config?.version ?? 'unknown'),
    build_number: String(
      (isAndroid ? config?.android?.versionCode : Constants.platform?.ios?.buildNumber ?? config?.ios?.buildNumber) ?? 'unknown',
    ),
    os_version: String(Platform.Version ?? 'unknown'),
    device_model: readDeviceModel(),
    locale: getActiveLocale(),
    test_source: Device.isDevice === false || __DEV__,
  }
}

const isCrashReport = (value: unknown): value is AppCrashReport => {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return (
    typeof record.id === 'string' &&
    typeof record.install_id === 'string' &&
    typeof record.session_id === 'string' &&
    typeof record.kind === 'string' &&
    typeof record.message === 'string'
  )
}

const crashQueue = createPersistentDeliveryQueue<AppCrashReport>({
  storageKey: APP_CRASH_QUEUE_KEY,
  maxItems: 100,
  // Эндпоинт падений принимает один отчёт на запрос.
  batchSize: 1,
  idOf: (report) => report.id,
  isValid: isCrashReport,
  allowSend: () => isAppTelemetryEnabled(),
  send: async ([report]) => {
    if (!isAppTelemetryCollectionAllowed()) throw new DeliveryPausedError()
    const acknowledgement = await apiClient.post<unknown>('/app-telemetry/crashes/', report, undefined, {
      expectedStatus: 202,
      beforeFetch: () => {
        if (!isAppTelemetryCollectionAllowed()) throw new DeliveryPausedError()
      },
    })
    // Удаляем отчёт только после HTTP 202 и явного подтверждения одного
    // принятого/дублирующего id; неожиданный ответ оставляем для повтора.
    const ack = acknowledgement as { accepted?: unknown; duplicates?: unknown } | null
    if (
      !ack || typeof ack !== 'object' ||
      typeof ack.accepted !== 'number' || typeof ack.duplicates !== 'number' ||
      !Number.isInteger(ack.accepted) || !Number.isInteger(ack.duplicates) ||
      ack.accepted < 0 || ack.duplicates < 0 || ack.accepted + ack.duplicates !== 1
    ) {
      throw new Error('Crash receiver did not acknowledge the report')
    }
  },
})

const isTelemetryDenied = () => consent === 'denied'

/** До ответа отчёт копится только на устройстве; после «Нет» в очередь не попадает. */
export async function enqueueAppCrashReport(report: AppCrashReport): Promise<boolean> {
  if (isTelemetryDenied()) return false
  const saved = await crashQueue.enqueue(report)
  // Ответ мог смениться, пока запись ждала диск.
  if (isTelemetryDenied()) {
    await crashQueue.clear()
    return false
  }
  return saved
}

export async function flushAppCrashReports(): Promise<void> {
  const answer = await getAppTelemetryConsent()
  if (answer === 'denied') {
    await crashQueue.clear()
    return
  }
  if (answer !== 'granted') return
  return crashQueue.flush()
}

export function clearAppCrashQueue(): Promise<boolean> {
  return crashQueue.clear()
}

/** Только для тестов. */
export function __resetAppTelemetry(): void {
  crashQueue.__reset()
  installId = null
  installIdPromise = null
  sessionId = null
  consent = null
  consentPromise = null
  consentRevision = 0
  consentWrite = Promise.resolve()
  consentListeners.clear()
}
