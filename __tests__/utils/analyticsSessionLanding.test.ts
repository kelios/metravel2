import { readConsent } from '@/utils/consent'
import { SESSION_LANDING_PATH_KEY } from '@/utils/analyticsSessionLanding'

jest.mock('@/utils/consent', () => ({ readConsent: jest.fn() }))

const mockedConsent = readConsent as jest.MockedFunction<typeof readConsent>

// Как в analyticsContext.test.ts: expo-пресет кеширует `react-native`, поэтому
// платформа подменяется через `doMock` + `require`.
const load = (os = 'web'): typeof import('@/utils/analyticsSessionLanding') => {
  jest.resetModules()
  jest.doMock('react-native', () => ({ Platform: { OS: os } }))
  jest.doMock('@/utils/consent', () => ({ readConsent: mockedConsent }))
  return require('@/utils/analyticsSessionLanding')
}

const originalEntries = window.performance.getEntriesByType
const loadDocument = (href: string, referrer = '') => {
  window.performance.getEntriesByType = jest.fn((type: string) =>
    type === 'navigation' ? [{ name: href }] : [],
  ) as unknown as typeof window.performance.getEntriesByType
  Object.defineProperty(window.document, 'referrer', { value: referrer, configurable: true })
  window.history.replaceState(null, '', new URL(href).pathname)
}

describe('isAnalyticsSessionLanding (#4223)', () => {
  beforeEach(() => {
    window.sessionStorage.clear()
    mockedConsent.mockReturnValue({ necessary: true, analytics: true, date: '2026-12-18' })
  })

  afterEach(() => {
    window.performance.getEntriesByType = originalEntries
    Object.defineProperty(window.document, 'referrer', { value: '', configurable: true })
    window.history.replaceState(null, '', '/')
    jest.dontMock('react-native')
    jest.dontMock('@/utils/consent')
  })

  it('treats the article that opened the visit as its landing, and an SPA move away as not', () => {
    const { isAnalyticsSessionLanding } = load()
    loadDocument('http://localhost/travels/a/?utm_source=google', 'https://www.google.com/')

    expect(isAnalyticsSessionLanding()).toBe(true)
    expect(window.sessionStorage.getItem(SESSION_LANDING_PATH_KEY)).toBe('/travels/a')

    window.history.pushState(null, '', '/travels/b')
    expect(isAnalyticsSessionLanding()).toBe(false)
    window.history.pushState(null, '', '/travels/a/')
    expect(isAnalyticsSessionLanding()).toBe(true)
  })

  it('keeps the landing fixed for the tab: a reload of another article does not become the entry', () => {
    const { isAnalyticsSessionLanding } = load()
    loadDocument('http://localhost/travels/a', 'https://www.google.com/')
    expect(isAnalyticsSessionLanding()).toBe(true)

    loadDocument('http://localhost/travels/b', 'https://www.google.com/')
    expect(isAnalyticsSessionLanding()).toBe(false)
  })

  it('a tab opened from our own page did not start the visit', () => {
    const { isAnalyticsSessionLanding } = load()
    loadDocument('http://localhost/travels/a', 'http://localhost/search')

    expect(isAnalyticsSessionLanding()).toBe(false)
    expect(isAnalyticsSessionLanding()).toBe(false)
  })

  it('writes nothing and reports nothing without analytics consent or off the web', () => {
    mockedConsent.mockReturnValue({ necessary: true, analytics: false, date: '2026-12-18' })
    loadDocument('http://localhost/travels/a', 'https://www.google.com/')
    expect(load().isAnalyticsSessionLanding()).toBeUndefined()
    expect(window.sessionStorage.length).toBe(0)

    mockedConsent.mockReturnValue({ necessary: true, analytics: true, date: '2026-12-18' })
    expect(load('ios').isAnalyticsSessionLanding()).toBeUndefined()
    expect(window.sessionStorage.length).toBe(0)
  })
})
