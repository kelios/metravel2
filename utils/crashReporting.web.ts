// Ошибки посетителей сайта (#4222) → наш app_telemetry (platform=web, #4220).
// Здесь только то, что нужно с первой секунды: слушатели ошибок и буфер в
// памяти вкладки. Отправщик (`webErrorReporting`) грузится отдельным чанком и
// только после согласия на аналитику; без согласия ничего не уходит, а буфер
// живёт до закрытия вкладки. Автотесты (navigator.webdriver) не пишутся.

import { CHUNK_LOAD_ERROR_EVENT, isChunkLoadError } from '@/utils/chunkReload'
import { readConsent } from '@/utils/consent'
import { isWebAutomation } from '@/utils/isWebAutomation'
import { setMonitoringService } from '@/utils/logger'

export type WebErrorKind = 'js_exception' | 'unhandled_rejection' | 'render_error'

/** Ошибка, пойманная до загрузки отправщика. */
export type PendingWebError = {
  kind: WebErrorKind
  error: unknown
  /** Первая строка стека компонентов React — только у render_error. */
  component?: string
  /** Путь страницы без query и hash. */
  path: string
  ts: string
}

export type WebErrorSink = (report: PendingWebError) => void

/** Сколько ошибок держать до загрузки отправщика; дальше — повторы того же цикла. */
export const WEB_ERROR_BUFFER_MAX = 20
/**
 * Перезагрузка после устаревшего чанка (`chunkReload`) стирает память вкладки,
 * поэтому буфер дублируется в sessionStorage — он не покидает вкладку.
 */
export const WEB_ERROR_BUFFER_KEY = 'metravel_web_error_buffer_v1'

let installed = false
let sink: WebErrorSink | null = null
let loading: Promise<void> | null = null
const buffer: PendingWebError[] = []

const currentPath = () => (typeof window === 'undefined' ? '' : window.location.pathname)

// Error не сериализуется в JSON: для sessionStorage храним его поля. Иная
// причина отказа (объект ответа, строка) в отчёт не идёт — «Non-Error rejection».
const plainError = (error: unknown) => (error instanceof Error
  // Текст сообщения отправщику не нужен (уходит только класс), во вкладке его не храним.
  // Только строки-кадры (V8 `at …`, Firefox/Safari `fn@url`): заголовок V8
  // «Класс: сообщение» и строки многострочного сообщения во вкладке не храним.
  ? { name: error.name, stack: String(error.stack ?? '').split('\n').filter((line) => /^\s*at\s|^[^\s@]*@/.test(line)).join('\n') }
  : null)

const reviveError = (error: unknown): unknown => {
  if (!error || typeof error !== 'object' || typeof (error as { name?: unknown }).name !== 'string') return error
  const { name, stack } = error as { name: string; stack?: string }
  const revived = new Error()
  revived.name = name
  // describeError пропускает первую строку стека — возвращаем заголовок без сообщения.
  revived.stack = `${name}\n${typeof stack === 'string' ? stack : ''}`
  return revived
}

const persistBuffer = () => {
  try {
    if (buffer.length) {
      window.sessionStorage.setItem(WEB_ERROR_BUFFER_KEY, JSON.stringify(buffer.map((item) => ({ ...item, error: plainError(item.error) }))))
    } else {
      window.sessionStorage.removeItem(WEB_ERROR_BUFFER_KEY)
    }
  } catch {
    // Хранилище недоступно (приватный режим): буфер остаётся в памяти.
  }
}

const restoreBuffer = () => {
  try {
    const raw = window.sessionStorage.getItem(WEB_ERROR_BUFFER_KEY)
    const items: unknown = raw ? JSON.parse(raw) : []
    if (!Array.isArray(items)) return
    for (const item of items.slice(0, WEB_ERROR_BUFFER_MAX)) {
      if (item && typeof item === 'object' && typeof item.kind === 'string' && typeof item.path === 'string') {
        buffer.push({ ...item, error: reviveError(item.error) })
      }
    }
  } catch {
    // Повреждённый буфер просто пропускаем.
  }
}

export function recordWebError(report: PendingWebError): void {
  if (sink) {
    sink(report)
    return
  }
  if (buffer.length >= WEB_ERROR_BUFFER_MAX) return
  buffer.push(report)
  persistBuffer()
}

/**
 * Ошибка нашего кода, а не расширения браузера или чужого скрипта: у чужих
 * браузер прячет детали («Script error.») или файл лежит на другом origin.
 */
const isOwnScriptError = (event: ErrorEvent) => {
  if (!event.filename) return event.error instanceof Error
  try {
    return new URL(event.filename, window.location.href).origin === window.location.origin
  } catch {
    return false
  }
}

/**
 * Сообщение самого браузера, а не исключение скрипта: ни объекта ошибки, ни
 * строки в коде. Так приходит «ResizeObserver loop completed with undelivered
 * notifications» — браузер отложил уведомления о размере на следующий кадр
 * (onLayout в react-native-web наблюдает размеры через ResizeObserver). Это не
 * падение: страница продолжает работать, а отчёт указывал бы на этот слушатель.
 */
const isBrowserNotice = (event: ErrorEvent) => event.error == null && !event.lineno

/**
 * Событие без объекта ошибки, но с местом в скрипте (старые браузеры): кадр
 * берётся из события, иначе стек отчёта указывал бы на этот слушатель.
 */
const errorAtEventLocation = (event: ErrorEvent) => {
  const error = new Error()
  error.stack = `Error\n    at ${event.filename}:${event.lineno}:${event.colno}`
  return error
}

const loadSender = () => {
  if (loading || readConsent()?.analytics !== true) return
  // Metro может вернуть «голый» thenable без .catch (docs/NATIVE_COMPAT_RULES.md, правило 3).
  loading = Promise.resolve(import('./webErrorReporting'))
    .then(({ startWebErrorReporting }) => {
      sink = startWebErrorReporting()
      const pending = buffer.splice(0)
      persistBuffer()
      pending.forEach(sink)
    })
    .catch(() => {
      // Чанк не загрузился (офлайн, новый деплой): следующая попытка — при
      // следующем событии согласия или следующей загрузке страницы.
      loading = null
    })
}

/** Включает сбор ошибок сайта. Отправка — после согласия на аналитику. */
export function installCrashReporting(): void {
  if (installed || typeof window === 'undefined' || isWebAutomation) return
  // В dev ошибки видны в консоли; флаг включает сбор для проверки локально.
  if (__DEV__ && String(process.env.EXPO_PUBLIC_CRASH_REPORTING_DEV || '').toLowerCase() !== 'true') return
  installed = true
  restoreBuffer()

  window.addEventListener('error', (event: ErrorEvent) => {
    if (isBrowserNotice(event) || !isOwnScriptError(event) || isChunkLoadError(event.error)) return
    recordWebError({ kind: 'js_exception', error: event.error ?? errorAtEventLocation(event), path: currentPath(), ts: new Date().toISOString() })
  })

  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    const { reason } = event
    const path = currentPath()
    const ts = new Date().toISOString()
    // Сбой загрузки чанка приходит событием CHUNK_LOAD_ERROR_EVENT.
    if (isChunkLoadError(reason)) return
    // Известный шум (таймаут fontfaceobserver) гасят preventDefault в
    // WebAppRuntimeEffects; смотрим на него после остальных обработчиков.
    setTimeout(() => {
      if (!event.defaultPrevented) recordWebError({ kind: 'unhandled_rejection', error: reason, path, ts })
    }, 0)
  })

  setMonitoringService({
    // logError зовут и для обработанных ошибок: падение — только то, что
    // поймал error boundary (как в нативном сборе, #2840).
    captureException(error, context) {
      if (!context?.errorBoundary) return
      const componentStack = typeof context.componentStack === 'string' ? context.componentStack : ''
      recordWebError({
        kind: 'render_error',
        error,
        component: componentStack.trim().split('\n')[0]?.trim() || undefined,
        path: currentPath(),
        ts: new Date().toISOString(),
      })
    },
    captureMessage() {},
    setUser() {},
    setContext() {},
  })

  // Сбой загрузки чанка (chunkReload): до перезагрузки, буфер её переживёт.
  window.addEventListener(CHUNK_LOAD_ERROR_EVENT, () => {
    recordWebError({ kind: 'unhandled_rejection', error: Object.assign(new Error(), { name: 'ChunkLoadError', stack: '' }), path: currentPath(), ts: new Date().toISOString() })
  })

  // Отправщик не конкурирует с первым экраном: ранние ошибки ждут в буфере.
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(loadSender, { timeout: 1000 })
  else setTimeout(loadSender, 1000)
  // Посетитель согласился на этой странице: inline-скрипт аналитики сообщает об этом.
  window.addEventListener('metravel:analytics-ready', loadSender)
}
