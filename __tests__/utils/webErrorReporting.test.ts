/**
 * Ошибки посетителей сайта → app_telemetry (#4222): согласие, автотесты,
 * повторы, лимит сессии, приватность отчёта и события API 5xx.
 */
import { Platform } from 'react-native'

import { API_BASE_URL } from '@/api/apiConfig'
import { CHUNK_LOAD_ERROR_EVENT } from '@/utils/chunkReload'
import { CONSENT_KEY } from '@/utils/consent'

type Listener = { type: string; handler: EventListenerOrEventListenerObject; options?: boolean | AddEventListenerOptions }

const added: Listener[] = []
const realAdd = window.addEventListener.bind(window)
const realFetch = window.fetch
let fetchMock: jest.Mock
let originalOS: typeof Platform.OS
// jsdom без fetch API: отправщику нужен только статус ответа.
const response = (status: number) => ({ status, ok: status < 400 }) as Response

const flush = async () => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve()
  await new Promise((resolve) => setTimeout(resolve, 0))
  for (let i = 0; i < 5; i += 1) await Promise.resolve()
}

const grantConsent = (analytics = true) => {
  window.localStorage.setItem(CONSENT_KEY, JSON.stringify({ necessary: true, analytics, date: '2026-12-14T00:00:00Z' }))
}

// Признак автоматизации — канонический модуль (#2192), его логику держат свои тесты.
const loadReporter = ({ automation = false } = {}) => {
  let mod: typeof import('@/utils/crashReporting.web')
  jest.isolateModules(() => {
    jest.doMock('@/utils/isWebAutomation', () => ({ isWebAutomation: automation }))
    mod = require('@/utils/crashReporting.web')
  })
  return mod!
}

const crashBodies = () => fetchMock.mock.calls
  .filter(([url]) => String(url).endsWith('/app-telemetry/crashes/'))
  .map(([, init]) => JSON.parse(String((init as RequestInit).body)))

const raise = (error: Error) => {
  const event = new ErrorEvent('error', { error, message: error.message, filename: `${window.location.origin}/_expo/static/js/web/entry-abc.js` })
  window.dispatchEvent(event)
}

const errorWithStack = (name: string, message: string, frame: string) => {
  const error = new Error(message)
  error.name = name
  error.stack = `${name}: ${message}\n    at ${frame} (https://metravel.by/_expo/static/js/web/entry-abc.js:1:200)`
  return error
}

beforeEach(() => {
  // Отправщик грузится в idle: в тестах — сразу.
  window.requestIdleCallback = ((callback: IdleRequestCallback) => { callback({ didTimeout: false, timeRemaining: () => 50 }); return 0 }) as typeof window.requestIdleCallback
  originalOS = Platform.OS
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'web' })
  process.env.EXPO_PUBLIC_CRASH_REPORTING_DEV = 'true'
  window.localStorage.clear()
  window.sessionStorage.clear()
  fetchMock = jest.fn(async () => response(202))
  window.fetch = fetchMock as unknown as typeof window.fetch
  jest.spyOn(window, 'addEventListener').mockImplementation((type: string, handler: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
    added.push({ type, handler, options })
    realAdd(type, handler, options)
  })
})

afterEach(() => {
  for (const { type, handler, options } of added.splice(0)) window.removeEventListener(type, handler, options)
  jest.restoreAllMocks()
  jest.useRealTimers()
  window.fetch = realFetch
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => originalOS })
  delete process.env.EXPO_PUBLIC_CRASH_REPORTING_DEV
})

describe('web error reporting', () => {
  it('sends nothing without analytics consent and keeps the error in the tab buffer', async () => {
    grantConsent(false)
    const { installCrashReporting, WEB_ERROR_BUFFER_KEY } = loadReporter()
    installCrashReporting()
    raise(errorWithStack('TypeError', 'secret text', 'renderCard'))
    await flush()

    expect(fetchMock).not.toHaveBeenCalled()
    const stored = window.sessionStorage.getItem(WEB_ERROR_BUFFER_KEY) ?? '[]'
    expect(JSON.parse(stored)).toHaveLength(1)
    expect(stored).not.toContain('secret text')
  })

  it('reports an own-script error with consent: web platform, class name and frames, no message text', async () => {
    grantConsent()
    const { installCrashReporting } = loadReporter()
    installCrashReporting()
    raise(errorWithStack('TypeError', 'Cannot read user@example.com', 'renderCard'))
    await flush()

    const [report] = crashBodies()
    expect(report).toMatchObject({ platform: 'web', kind: 'js_exception', fatal: false, message: 'TypeError' })
    expect(report.stack).toBe('at renderCard (entry-abc.js:1:200)')
    expect(JSON.stringify(report)).not.toContain('example.com')
    expect(report.device_model).toBeTruthy()
    expect(report.os_version).toBeTruthy()
    expect(report.component).toBe('path /')
  })

  it('keeps the frames of a buffered error across a page reload (chunk recovery)', async () => {
    const first = loadReporter()
    first.installCrashReporting()
    raise(errorWithStack('TypeError', 'secret text', 'beforeReload'))
    await flush()
    for (const { type, handler, options } of added.splice(0)) window.removeEventListener(type, handler, options)

    grantConsent()
    loadReporter().installCrashReporting()
    await flush()
    expect(crashBodies()).toMatchObject([{ message: 'TypeError', stack: 'at beforeReload (entry-abc.js:1:200)' }])
  })

  it('keeps the top Safari/Firefox frame and drops multi-line message text in the tab buffer', async () => {
    const first = loadReporter()
    first.installCrashReporting()
    const error = new Error('line one\nsecond line with input')
    error.name = 'TypeError'
    error.stack = 'renderCard@https://metravel.by/_expo/static/js/web/entry-abc.js:1:200\nsecond line with input'
    raise(error)
    await flush()
    expect(window.sessionStorage.getItem(first.WEB_ERROR_BUFFER_KEY)).not.toContain('second line')
    for (const { type, handler, options } of added.splice(0)) window.removeEventListener(type, handler, options)

    grantConsent()
    loadReporter().installCrashReporting()
    await flush()
    expect(crashBodies()).toMatchObject([{ message: 'TypeError', stack: 'at renderCard (entry-abc.js:1:200)' }])
  })

  it('delivers errors caught before consent once the visitor agrees on the page', async () => {
    const { installCrashReporting } = loadReporter()
    installCrashReporting()
    raise(errorWithStack('RangeError', 'x', 'early'))
    await flush()
    expect(fetchMock).not.toHaveBeenCalled()

    grantConsent()
    window.dispatchEvent(new CustomEvent('metravel:analytics-ready'))
    await flush()
    expect(crashBodies().map((report) => report.message)).toEqual(['RangeError'])
  })

  it('does not install under automation (navigator.webdriver)', async () => {
    grantConsent()
    const { installCrashReporting } = loadReporter({ automation: true })
    installCrashReporting()
    await flush()
    expect(added).toHaveLength(0)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('ignores errors from other origins (extensions, third-party scripts)', async () => {
    grantConsent()
    const { installCrashReporting } = loadReporter()
    installCrashReporting()
    window.dispatchEvent(new ErrorEvent('error', { message: 'Script error.', filename: 'chrome-extension://abc/content.js' }))
    await flush()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('skips browser notices without an error object or script line (ResizeObserver loop)', async () => {
    grantConsent()
    const { installCrashReporting } = loadReporter()
    installCrashReporting()
    // Так Chrome и Safari сообщают об отложенных уведомлениях ResizeObserver на странице статьи.
    window.dispatchEvent(new ErrorEvent('error', {
      message: 'ResizeObserver loop completed with undelivered notifications.',
      filename: `${window.location.origin}/travels/rodniki-yuckovskie`,
      lineno: 0,
      colno: 0,
    }))
    await flush()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('takes the frame from the event when an own-script error has no error object', async () => {
    grantConsent()
    const { installCrashReporting } = loadReporter()
    installCrashReporting()
    window.dispatchEvent(new ErrorEvent('error', {
      message: 'Uncaught secret text',
      filename: `${window.location.origin}/_expo/static/js/web/entry-abc.js`,
      lineno: 12,
      colno: 34,
    }))
    await flush()
    expect(crashBodies()).toMatchObject([{ message: 'Error', stack: 'at entry-abc.js:12:34' }])
    expect(JSON.stringify(crashBodies())).not.toContain('secret text')
  })

  it('keeps the top frame of a Safari stack that has no header line', async () => {
    grantConsent()
    const { installCrashReporting } = loadReporter()
    installCrashReporting()
    const error = new TypeError('secret text')
    error.stack = 'panBy@https://metravel.by/_expo/static/js/web/leafletVendor-abc.js:24:29846\n@https://metravel.by/_expo/static/js/web/leafletVendor-abc.js:24:139686'
    raise(error)
    await flush()
    expect(crashBodies()).toMatchObject([{
      message: 'TypeError',
      stack: 'at panBy (leafletVendor-abc.js:24:29846)\nat leafletVendor-abc.js:24:139686',
    }])
  })

  it('sends a repeated error once and caps the session at 20 reports', async () => {
    grantConsent()
    const { installCrashReporting } = loadReporter()
    installCrashReporting()
    await flush()
    const same = errorWithStack('TypeError', 'loop', 'tick')
    for (let i = 0; i < 5; i += 1) raise(same)
    for (let i = 0; i < 30; i += 1) raise(errorWithStack('TypeError', 'x', `frame${i}`))
    await flush()
    expect(crashBodies()).toHaveLength(20)
    expect(crashBodies().filter((report) => report.stack.includes('tick'))).toHaveLength(1)
  })

  it('skips rejections that another handler marked as known noise', async () => {
    grantConsent()
    const { installCrashReporting } = loadReporter()
    installCrashReporting()
    await flush()

    const event = new Event('unhandledrejection', { cancelable: true }) as PromiseRejectionEvent
    Object.defineProperty(event, 'reason', { value: new Error('6000ms timeout exceeded') })
    event.preventDefault()
    window.dispatchEvent(event)
    await flush()
    expect(crashBodies()).toHaveLength(0)
  })

  it('does not persist non-Error rejection reasons in the tab buffer', async () => {
    const { installCrashReporting, WEB_ERROR_BUFFER_KEY } = loadReporter()
    installCrashReporting()
    const event = new Event('unhandledrejection') as PromiseRejectionEvent
    Object.defineProperty(event, 'reason', { value: { detail: 'user@example.com', status: 500 } })
    window.dispatchEvent(event)
    await flush()
    const stored = window.sessionStorage.getItem(WEB_ERROR_BUFFER_KEY) ?? ''
    expect(JSON.parse(stored)).toMatchObject([{ kind: 'unhandled_rejection', error: null }])
    expect(stored).not.toContain('example.com')
  })

  it('reports a chunk load failure as ChunkLoadError', async () => {
    grantConsent()
    const { installCrashReporting } = loadReporter()
    installCrashReporting()
    await flush()

    // Сам отказ import() не считается: chunkReload сообщает о сбое событием,
    // и для importWithRetry (отказ перехвачен) это единственный сигнал.
    const event = new Event('unhandledrejection') as PromiseRejectionEvent
    Object.defineProperty(event, 'reason', { value: new TypeError('Failed to fetch dynamically imported module: https://metravel.by/_expo/x.js') })
    window.dispatchEvent(event)
    await flush()
    expect(crashBodies()).toHaveLength(0)

    window.dispatchEvent(new Event(CHUNK_LOAD_ERROR_EVENT))
    await flush()
    expect(crashBodies()).toMatchObject([{ kind: 'unhandled_rejection', message: 'ChunkLoadError', component: 'path /' }])
  })

  it('stops sending as soon as consent is withdrawn', async () => {
    grantConsent()
    const { installCrashReporting } = loadReporter()
    installCrashReporting()
    await flush()
    grantConsent(false)
    raise(errorWithStack('TypeError', 'x', 'later'))
    await flush()
    expect(crashBodies()).toHaveLength(0)
  })

  it('batches API 5xx and network failures as web_api_error events without ids or query', async () => {
    grantConsent()
    const { installCrashReporting } = loadReporter()
    installCrashReporting()
    await flush()
    jest.useFakeTimers()

    const api = API_BASE_URL.replace(/\/$/, '')
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('/travels/')) return response(502)
      if (url.includes('/points/')) throw new TypeError('Failed to fetch')
      return response(200)
    })
    await window.fetch(`${api}/travels/123/?token=abc`)
    await window.fetch(`${api}/travels/456/`)
    await expect(window.fetch(`${api}/points/9/`, { method: 'POST' })).rejects.toThrow('Failed to fetch')
    await window.fetch(`${api}/ok/`)

    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/app-telemetry/events/'))).toHaveLength(0)
    jest.advanceTimersByTime(10_000)
    const eventCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/app-telemetry/events/'))
    const body = JSON.parse(String((eventCall?.[1] as RequestInit).body))
    expect(body.platform).toBe('web')
    expect(body.events.map((event: { props: unknown }) => event.props)).toEqual([
      { status: 502, method: 'GET', api_path: expect.stringMatching(/\/travels\/:id\/$/), page_path: '/' },
      { status: 0, method: 'POST', api_path: expect.stringMatching(/\/points\/:id\/$/), page_path: '/' },
    ])
    expect(JSON.stringify(body)).not.toContain('token')
  })
})

describe('path masking', () => {
  it('keeps only word segments of API paths: ids, uuids, tokens from e-mail links and slugs are masked', () => {
    const { apiPathGroup } = require('@/utils/webErrorReporting')
    const api = API_BASE_URL.replace(/\/$/, '')
    // Токен отписки из письма — uuid4().hex без дефисов.
    expect(apiPathGroup(`${api}/subscribe/unsubscribe/3f2a9c0d4b6e4f1a8c7d2e5b9a0f1c3d/`)).toMatch(/\/subscribe\/unsubscribe\/:uuid\/$/)
    expect(apiPathGroup(`${api}/user/reset/MQ/c4h7n2Xk9Lp0Qw8Zr5/`)).toMatch(/\/user\/reset\/:slug\/:token\/$/)
    expect(apiPathGroup(`${api}/book-exports/selections/0f8e2b1c-3d4a-4b5c-8d9e-0a1b2c3d4e5f/finalize/`)).toMatch(/\/book-exports\/selections\/:uuid\/finalize\/$/)
    expect(apiPathGroup(`${api}/travels/resolve-slug/zamki-2024/`)).toMatch(/\/travels\/resolve-slug\/:slug\/$/)
    expect(apiPathGroup(`${api}/app-telemetry/events/`)).toBeNull()
    expect(apiPathGroup('https://example.com/api/travels/1/')).toBeNull()
  })

  it('keeps article slugs in page paths but masks tokens, uuids and encoded segments', () => {
    const { safePagePath } = require('@/utils/webErrorReporting')
    expect(safePagePath('/travels/zamki-belarusi-2024')).toBe('/travels/zamki-belarusi-2024')
    expect(safePagePath('/x/3f2a9c0d4b6e4f1a8c7d2e5b9a0f1c3d')).toBe('/x/:uuid')
    expect(safePagePath('/x/c4h7n2Xk9Lp0Qw8Zr5')).toBe('/x/:token')
    expect(safePagePath('/user/a%40b.by/')).toBe('/user/:slug/')
  })
})

describe('describeBrowser', () => {
  it('reduces the user agent to browser and OS with major versions', () => {
    const { describeBrowser } = require('@/utils/webErrorReporting')
    expect(describeBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'))
      .toEqual({ browser: 'Safari 18.1', os: 'iOS 18.1' })
    expect(describeBrowser('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'))
      .toEqual({ browser: 'Chrome 131', os: 'Android 14' })
    expect(describeBrowser('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 YaBrowser/24.12.0.0 Safari/537.36'))
      .toEqual({ browser: 'Yandex 24', os: 'Windows' })
  })
})
