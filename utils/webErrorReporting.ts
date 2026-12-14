// Отправщик ошибок сайта (#4222): отдельный чанк, грузится из
// `crashReporting.web.ts` только после согласия на аналитику.
//
// - Падения JS, отказы промисов и ошибки рендера → POST /app-telemetry/crashes/
//   (один отчёт на запрос, как в приложении). В отчёте — класс ошибки и
//   координаты кадров (`describeError`), без текста сообщения: в нём бывают
//   текст статьи, ввод или ответ API.
// - Ответы API 5xx и обрывы сети → события `web_api_error` в
//   POST /app-telemetry/events/ пачкой.
// - Не больше `WEB_REPORTS_PER_SESSION` отчётов и событий за сессию вкладки,
//   повтор той же ошибки на том же пути не отправляется.
// - Отказ сервера — молча: без повторов, чтобы ошибка не порождала шторм.

import { API_BASE_URL } from '@/api/apiConfig'
import { readConsent } from '@/utils/consent'
import { describeError } from '@/utils/crashErrorDescription'
import { createUuidV4 } from '@/utils/uuid'

import type { PendingWebError, WebErrorSink } from './crashReporting.web'

export const WEB_REPORTS_PER_SESSION = 20
export const WEB_EVENT_FLUSH_MS = 10_000
export const WEB_INSTALL_ID_KEY = 'metravel_web_install_id_v1'
export const WEB_SESSION_KEY = 'metravel_web_telemetry_session_v1'
const CRASH_STACK_MAX = 16 * 1024
const TELEMETRY_PATH = '/app-telemetry/'

type WebEnvironment = {
  install_id: string
  platform: 'web'
  app_version: string
  build_number: string
  os_version: string
  device_model: string
  locale: string
  test_source: boolean
}

type SessionState = { id: string; sent: number; seen: string[] }

type StorageName = 'localStorage' | 'sessionStorage'
// Само обращение к window.localStorage бросает SecurityError при запрете cookie,
// поэтому хранилище берётся внутри try.
const storageGet = (storage: StorageName, key: string) => {
  try { return window[storage].getItem(key) } catch { return null }
}
const storageSet = (storage: StorageName, key: string, value: string) => {
  try { window[storage].setItem(key, value) } catch { /* приватный режим */ }
}

const persistentId = (storage: StorageName, key: string) => {
  const stored = storageGet(storage, key)
  if (stored && /^[0-9a-f-]{36}$/i.test(stored)) return stored
  const id = createUuidV4()
  storageSet(storage, key, id)
  return id
}

const readSession = (): SessionState => {
  try {
    const parsed = JSON.parse(storageGet('sessionStorage', WEB_SESSION_KEY) ?? 'null')
    if (parsed && typeof parsed.id === 'string' && Number.isInteger(parsed.sent) && Array.isArray(parsed.seen)) return parsed
  } catch { /* новая сессия */ }
  return { id: createUuidV4(), sent: 0, seen: [] }
}

/** Браузер и система из user agent: только имя и мажорная версия. */
export function describeBrowser(userAgent: string): { browser: string; os: string } {
  const version = (pattern: RegExp) => userAgent.match(pattern)?.[1]?.replace(/_/g, '.') ?? ''
  const browser = /Edg\//.test(userAgent) ? `Edge ${version(/Edg\/(\d+)/)}`
    : /OPR\//.test(userAgent) ? `Opera ${version(/OPR\/(\d+)/)}`
      : /YaBrowser\//.test(userAgent) ? `Yandex ${version(/YaBrowser\/(\d+)/)}`
        : /SamsungBrowser\//.test(userAgent) ? `Samsung ${version(/SamsungBrowser\/(\d+)/)}`
          : /Firefox\/|FxiOS\//.test(userAgent) ? `Firefox ${version(/(?:Firefox|FxiOS)\/(\d+)/)}`
            : /Chrome\/|CriOS\//.test(userAgent) ? `Chrome ${version(/(?:Chrome|CriOS)\/(\d+)/)}`
              : /Safari\//.test(userAgent) ? `Safari ${version(/Version\/(\d+(?:\.\d+)?)/)}`
                : 'Other'
  const os = /iPhone|iPad|iPod/.test(userAgent) ? `iOS ${version(/OS (\d+(?:_\d+)?)/)}`
    : /Android/.test(userAgent) ? `Android ${version(/Android (\d+)/)}`
      : /Windows/.test(userAgent) ? 'Windows'
        : /Mac OS X/.test(userAgent) ? 'macOS'
          : /CrOS/.test(userAgent) ? 'ChromeOS'
            : /Linux/.test(userAgent) ? 'Linux'
              : 'Other'
  return { browser: browser.trim(), os: os.trim() }
}

/** Сборка сайта — хеш entry-чанка: по нему находится релиз и его source map. */
const webBuild = () => {
  const entry = Array.from(document.scripts).map((script) => script.src).find((src) => /\/entry-[0-9a-f]+\.js/.test(src))
  return entry?.match(/\/entry-([0-9a-f]+)\.js/)?.[1]?.slice(0, 16) ?? 'unknown'
}

const UUID_SEGMENT = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i
// Токен из ссылки письма (`uuid4().hex`), подпись, base64: без дефисов, буквы вперемешку с цифрами.
const TOKEN_SEGMENT = /^(?=[^-]*\d)(?=[^-]*[A-Za-z])[\w.:=]{16,}$/
const maskPath = (pathname: string, keep: (segment: string) => boolean) => pathname
  .split('/')
  .map((segment) => {
    if (!segment || keep(segment)) return segment
    if (/^\d+$/.test(segment)) return ':id'
    if (UUID_SEGMENT.test(segment)) return ':uuid'
    return TOKEN_SEGMENT.test(segment) ? ':token' : ':slug'
  })
  .join('/')

/**
 * Путь API без query и параметров: остаются только сегменты-слова
 * (`/api/travels/123/` → `/api/travels/:id/`, токен подписки → `:token`).
 */
export function apiPathGroup(url: string): string | null {
  try {
    const { origin, pathname } = new URL(url, window.location.href)
    const api = new URL(API_BASE_URL, window.location.href)
    if (origin !== api.origin || !pathname.startsWith(api.pathname.replace(/\/?$/, '/'))) return null
    if (pathname.includes(TELEMETRY_PATH)) return null
    return maskPath(pathname, (segment) => /^[a-z]+(?:[-_][a-z]+)*$/.test(segment)).slice(0, 200)
  } catch {
    return null
  }
}

/**
 * Путь страницы без query; слаги статей остаются, а сегменты с @ и %-кодами
 * (имя, e-mail, кириллица), uuid и токены маскируются.
 */
export const safePagePath = (pathname: string) => maskPath(
  pathname,
  (segment) => !/[%@]/.test(segment) && !UUID_SEGMENT.test(segment) && !TOKEN_SEGMENT.test(segment),
).slice(0, 120)

// Отзыв согласия в настройках действует сразу, без перезагрузки страницы.
const post = (path: string, body: unknown) => readConsent()?.analytics !== true ? Promise.resolve() : nativeFetchRef(`${API_BASE_URL.replace(/\/$/, '')}${path}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
  credentials: 'omit',
  keepalive: true,
}).then(() => undefined, () => undefined)

/** Исходный fetch: отправка телеметрии не должна проходить через свою же обёртку. */
let nativeFetchRef: typeof window.fetch = (...args) => window.fetch(...args)

export function startWebErrorReporting(): WebErrorSink {
  const { browser, os } = describeBrowser(window.navigator.userAgent)
  const environment: WebEnvironment = {
    install_id: persistentId('localStorage', WEB_INSTALL_ID_KEY),
    platform: 'web',
    app_version: 'web',
    build_number: webBuild(),
    os_version: os,
    device_model: browser,
    locale: (document.documentElement.lang || window.navigator.language || 'ru').slice(0, 32),
    // Свой трафик (маркер внутреннего трафика `__metravelInternal`: суперюзер, служебные аккаунты, utm_campaign=test) и не прод.
    test_source: Boolean((window as { __metravelInternal?: unknown }).__metravelInternal)
      || window.location.hostname !== 'metravel.by',
  }
  const session = readSession()
  const saveSession = () => storageSet('sessionStorage', WEB_SESSION_KEY, JSON.stringify(session))

  /** true — можно отправлять: не повтор и лимит сессии не исчерпан. */
  const admit = (signature: string) => {
    if (session.sent >= WEB_REPORTS_PER_SESSION || session.seen.includes(signature)) return false
    session.sent += 1
    session.seen.push(signature)
    saveSession()
    return true
  }

  const pendingEvents: Record<string, unknown>[] = []
  let flushTimer: ReturnType<typeof setTimeout> | null = null
  const flushEvents = () => {
    flushTimer = null
    const events = pendingEvents.splice(0)
    if (events.length) void post('/app-telemetry/events/', { ...environment, events })
  }
  window.addEventListener('pagehide', flushEvents)
  // Мобильный Safari убивает фоновую вкладку без pagehide: досылаем при уходе в фон.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushEvents()
  })

  // Сбой учёта не должен подменять ответ или исключение вызывающего fetch.
  const recordApiFailure = (status: number, input: RequestInfo | URL, init?: RequestInit) => {
    try {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      const method = String(init?.method || (typeof input === 'object' && 'method' in input ? input.method : 'GET')).toUpperCase()
      const path = apiPathGroup(url)
      if (!path || !admit(`api:${status}:${method}:${path}`)) return
      pendingEvents.push({
        id: createUuidV4(),
        name: 'web_api_error',
        ts: new Date().toISOString(),
        session_id: session.id,
        props: { status, method, api_path: path, page_path: safePagePath(window.location.pathname) },
      })
      flushTimer ??= setTimeout(flushEvents, WEB_EVENT_FLUSH_MS)
    } catch {
      // ignore
    }
  }

  // Ответы 5xx и обрывы сети ко всем нашим /api/ — и через apiClient, и через
  // прямой fetch. Офлайн не считается: это не поломка сайта.
  const nativeFetch = window.fetch.bind(window)
  nativeFetchRef = nativeFetch
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    try {
      const response = await nativeFetch(input, init)
      if (response.status >= 500) recordApiFailure(response.status, input, init)
      return response
    } catch (error) {
      const aborted = error instanceof DOMException && error.name === 'AbortError'
      if (!aborted && window.navigator.onLine !== false) recordApiFailure(0, input, init)
      throw error
    }
  }

  return ({ kind, error, component, path, ts }: PendingWebError) => {
    const described = describeError(error)
    const chunk = error instanceof Error && error.name === 'ChunkLoadError'
    const message = chunk ? 'ChunkLoadError' : described.message
    if (!admit(`${kind}:${message}:${path}:${described.stack.split('\n')[0] ?? ''}`)) return
    void post('/app-telemetry/crashes/', {
      ...environment,
      id: createUuidV4(),
      session_id: session.id,
      ts,
      kind,
      fatal: false,
      message,
      stack: described.stack.slice(0, CRASH_STACK_MAX),
      // Путь первым: длинная строка стека компонентов обрезается, а не путь.
      component: [`path ${safePagePath(path)}`, component].filter(Boolean).join(' · ').slice(0, 200),
    })
  }
}
