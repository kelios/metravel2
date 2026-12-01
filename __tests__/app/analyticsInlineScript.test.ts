import {
  INTERNAL_TRAFFIC_SESSION_KEY,
  SERVICE_ACCOUNT_USER_IDS,
  getAnalyticsInlineScript,
} from '@/utils/analyticsInlineScript'
import { SECRET_LINK_ROUTES } from '@/utils/secretLinkRoutes'
import { isWebAutomationNavigator } from '@/utils/isWebAutomation'
import { buildQuestQrPrintModel } from '../../scripts/quests/qr-kit-model'

const { EXCLUDED_USER_IDS } = require('@/scripts/quest-funnel')
import qrQuest from '../fixtures/questQrPrintKit/krakow-dragon.json'

type Consent = { necessary: boolean; analytics: boolean }

type SetupOptions = {
  host?: string
  href?: string
  consent?: Consent | null
  navigator?: Record<string, unknown>
  /** Ключи localStorage помимо согласия (профиль authStore). */
  storage?: Record<string, string>
  sessionStorage?: Record<string, string>
}

const TEST_METRIKA_ID = '12345678'
const TEST_GA_ID = 'G-TEST'

const setupDomEnv = ({
  host = 'metravel.by',
  href,
  consent = { necessary: true, analytics: true },
  navigator = {},
  storage = {},
  sessionStorage,
}: SetupOptions = {}) => {
  const headMock = {
    appendChild: jest.fn(),
  }

  const createdScripts: Array<Record<string, any>> = []

  const documentMock = {
    readyState: 'complete',
    title: 'Test title',
    referrer: 'https://metravel.by',
    head: headMock,
    documentElement: {
      appendChild: jest.fn(),
    },
    createElement: jest.fn((tag: string) => {
      if (tag === 'script') {
        const script = {
          tagName: 'script',
          async: false,
          defer: false,
          src: '',
          setAttribute: jest.fn(),
          onload: null,
          onerror: null,
        }
        createdScripts.push(script)
        return script
      }
      return { tagName: tag }
    }),
    getElementsByTagName: jest.fn(() => [{ parentNode: { insertBefore: jest.fn() } }]),
    addEventListener: jest.fn(),
    querySelector: jest.fn(() => null),
  }

  const historyMock = {
    pushState: jest.fn(function pushState(this: unknown) {
      return null
    }),
    replaceState: jest.fn(function replaceState(this: unknown) {
      return null
    }),
  }

  const ymSpy = jest.fn()

  const windowMock: Record<string, any> = {
    location: { hostname: host, href: href ?? `https://${host}` },
    document: documentMock,
    history: historyMock,
    localStorage: {
      getItem: jest.fn((key: string) => {
        if (key === 'metravel_consent_v1') return consent ? JSON.stringify(consent) : null
        return Object.prototype.hasOwnProperty.call(storage, key) ? storage[key] : null
      }),
    },
    ...(sessionStorage
      ? {
          sessionStorage: {
            getItem: jest.fn((key: string) => (key in sessionStorage ? sessionStorage[key] : null)),
            setItem: jest.fn((key: string, value: string) => {
              sessionStorage[key] = String(value)
            }),
          },
        }
      : {}),
    addEventListener: jest.fn(),
    requestIdleCallback: jest.fn((cb: any) => cb()),
    dataLayer: [],
    ym: ymSpy,
  }

  windowMock.window = windowMock
  windowMock.navigator = navigator

  // Снипет получает window/document/navigator параметрами `new Function` (см. runAnalyticsSnippet) и
  // не читает одноимённые глобалы, поэтому подмена глобального окружения не нужна: с jsdom 26 она и
  // невозможна (#2735), а раньше была мёртвой.

  return { windowMock, documentMock, headMock, createdScripts, ymSpy }
}

const runAnalyticsSnippet = (windowMock: Record<string, any>, documentMock: Record<string, any>) => {
  process.env.EXPO_PUBLIC_METRIKA_ID = TEST_METRIKA_ID
  const snippet = getAnalyticsInlineScript(parseInt(TEST_METRIKA_ID, 10), TEST_GA_ID)

  try {
    const analyticsFunction = new Function('window', 'document', 'navigator', snippet)
    analyticsFunction(windowMock, documentMock, windowMock.navigator || {})
  } catch (error) {
    console.error('[Analytics Test] Ошибка выполнения аналитики:', error)
  }
}

describe('analytics inline script', () => {
  afterEach(() => {
    jest.resetModules()
    jest.clearAllMocks()
  })

  it('initializes Yandex Metrica and GA when consent is granted on production host', () => {
    const { windowMock, createdScripts, ymSpy } = setupDomEnv()

    runAnalyticsSnippet(windowMock, windowMock.document)

    expect(typeof windowMock.metravelLoadAnalytics).toBe('function')
    expect(windowMock.__metravelMetrikaId).toBe(parseInt(TEST_METRIKA_ID, 10))
    expect(windowMock.__metravelGaId).toBe(TEST_GA_ID)
    expect(windowMock.__metravelAnalyticsLoaded).toBeUndefined()

    windowMock.metravelLoadAnalytics()

    expect(windowMock.__metravelAnalyticsLoaded).toBe(true)
    expect(createdScripts).toHaveLength(2)
    const metrikaScript = createdScripts.find((entry) => entry.src === 'https://mc.yandex.ru/metrika/tag.js')
    expect(metrikaScript).toBeTruthy()
    metrikaScript?.onload?.()

    expect(ymSpy).toHaveBeenCalledWith(
      parseInt(TEST_METRIKA_ID, 10),
      'init',
      expect.objectContaining({ webvisor: false, triggerEvent: true })
    )
    expect(windowMock.gtag).toBeDefined()
    expect(windowMock.dataLayer.length).toBeGreaterThan(0)
  })

  // #2135: сайт заявляет «аналитика без рекламы» — GA4 config обязан сам выключать
  // Google Signals и рекламную персонализацию, не полагаясь на настройки ресурса.
  it('configures GA4 without Google Signals and ad personalization', () => {
    const { windowMock } = setupDomEnv()

    runAnalyticsSnippet(windowMock, windowMock.document)
    windowMock.metravelLoadAnalytics()

    const configCalls = (windowMock.dataLayer as ArrayLike<unknown>[])
      .map((entry) => Array.from(entry))
      .filter((args) => args[0] === 'config')

    expect(configCalls).toEqual([
      [
        'config',
        TEST_GA_ID,
        {
          send_page_view: false,
          allow_google_signals: false,
          allow_ad_personalization_signals: false,
        },
      ],
    ])
  })

  it('respects explicit analytics opt-out (does not init until user opts in)', () => {
    const { windowMock } = setupDomEnv({
      consent: { necessary: true, analytics: false },
    })

    runAnalyticsSnippet(windowMock, windowMock.document)

    expect(typeof windowMock.metravelLoadAnalytics).toBe('function')
    expect(windowMock.__metravelMetrikaId).toBe(parseInt(TEST_METRIKA_ID, 10))
    expect(windowMock.__metravelGaId).toBe(TEST_GA_ID)
    expect(windowMock.__metravelAnalyticsLoaded).toBeUndefined()
    expect(windowMock.gtag).toBeUndefined()
    expect(windowMock.dataLayer).toHaveLength(0)

    windowMock.metravelLoadAnalytics()

    expect(windowMock.__metravelAnalyticsLoaded).toBeUndefined()
    expect(windowMock.gtag).toBeUndefined()
    expect(windowMock.dataLayer).toHaveLength(0)
    expect(windowMock[`ga-disable-${TEST_GA_ID}`]).toBe(true)

    // Simulate user opt-in via banner/settings:
    windowMock.localStorage.getItem = jest.fn(() => JSON.stringify({ necessary: true, analytics: true }))
    windowMock.metravelLoadAnalytics()

    expect(windowMock.__metravelAnalyticsLoaded).toBe(true)
    expect(windowMock.gtag).toBeDefined()
    expect(windowMock.dataLayer.length).toBeGreaterThan(0)
  })

  it('treats missing analytics field as denied (opt-in default)', () => {
    const { windowMock } = setupDomEnv({
      consent: { necessary: true } as any,
    })

    runAnalyticsSnippet(windowMock, windowMock.document)

    expect(windowMock.__metravelAnalyticsLoaded).toBeUndefined()
    expect(windowMock.gtag).toBeUndefined()
    expect(windowMock.dataLayer).toHaveLength(0)
  })

  it('skips analytics injection on non-production hosts', () => {
    const { windowMock } = setupDomEnv({ host: 'localhost' })

    runAnalyticsSnippet(windowMock, windowMock.document)

    expect(windowMock.metravelLoadAnalytics).toBeUndefined()
    expect(windowMock.__metravelAnalyticsLoaded).toBeUndefined()
  })

  it('tracks pageviews for Metrika and GA on SPA navigation', () => {
    jest.useFakeTimers()
    const { windowMock, createdScripts, ymSpy } = setupDomEnv()

    runAnalyticsSnippet(windowMock, windowMock.document)
    expect(windowMock.__metravelAnalyticsLoaded).toBeUndefined()
    windowMock.metravelLoadAnalytics()
    createdScripts
      .find((entry) => entry.src === 'https://mc.yandex.ru/metrika/tag.js')
      ?.onload?.()
    jest.runOnlyPendingTimers()

    const ymHitCalls = () =>
      ymSpy.mock.calls.filter((call) => call[1] === 'hit')

    expect(ymHitCalls().length).toBeGreaterThanOrEqual(1)
    expect(ymHitCalls()[0][2]).toBe(`https://${windowMock.location.hostname}`)

    const pageViewEvents = () =>
      (windowMock.dataLayer || []).filter(
        (entry: any) => entry && entry[0] === 'event' && entry[1] === 'page_view'
      )

    expect(pageViewEvents().length).toBeGreaterThanOrEqual(1)

    windowMock.location.href = `https://${windowMock.location.hostname}/new-page`
    windowMock.history.pushState({}, '', '/new-page')
    jest.runOnlyPendingTimers()

    expect(ymHitCalls().length).toBeGreaterThanOrEqual(2)
    expect(ymHitCalls()[ymHitCalls().length - 1][2]).toBe(windowMock.location.href)
    expect(pageViewEvents().length).toBeGreaterThanOrEqual(2)

    windowMock.history.replaceState({}, '', '/new-page')
    jest.runOnlyPendingTimers()

    expect(ymHitCalls().length).toBeGreaterThanOrEqual(2)
    expect(ymHitCalls()[ymHitCalls().length - 1][2]).toBe(windowMock.location.href)

    jest.useRealTimers()
  })

  it('keeps planner journey identifiers out of real page locations, history and referrers through login', () => {
    jest.useFakeTimers()
    const { Platform } = require('react-native')
    const originalOs = Platform.OS
    const previousConsent = window.localStorage.getItem('metravel_consent_v1')
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
    window.localStorage.setItem('metravel_consent_v1', JSON.stringify({ necessary: true, analytics: true }))
    window.sessionStorage.removeItem('metravel_trip_planner_v1')
    try {
      const { beginTripPlannerEntry, trackTripPlannerForm } = require('@/utils/tripPlannerAnalytics')
      const { buildLoginHref } = require('@/utils/authNavigation')
      const formHref = beginTripPlannerEntry('/trips/plan/create?source=quest', false, 'assistant')
      const entryId = trackTripPlannerForm(formHref, false, false)
      const local = JSON.parse(window.sessionStorage.getItem('metravel_trip_planner_v1')!)
        .find((item: { id: string }) => item.id === entryId)
      const loginHref = buildLoginHref({ redirect: formHref, intent: 'plan-trip' })
      expect(formHref).toBe('/trips/plan/create?source=quest&planner_source=assistant')
      expect(new URLSearchParams(loginHref.split('?')[1]).get('redirect')).toBe(formHref)

      const { windowMock, documentMock, createdScripts, ymSpy } = setupDomEnv()
      const originalPushState = windowMock.history.pushState
      windowMock.location.href = 'https://metravel.by/assistant'
      runAnalyticsSnippet(windowMock, documentMock)
      windowMock.metravelLoadAnalytics()
      createdScripts.find((script) => script.src === 'https://mc.yandex.ru/metrika/tag.js')?.onload?.()
      jest.runOnlyPendingTimers()
      for (const href of [loginHref, formHref, '/trips/plan/42']) {
        windowMock.location.href = `https://metravel.by${href}`
        windowMock.history.pushState({}, '', href)
        jest.runOnlyPendingTimers()
      }
      const views = windowMock.dataLayer.map((entry: IArguments) => Array.from(entry))
        .filter((entry: unknown[]) => entry[0] === 'event' && entry[1] === 'page_view')
      expect(views).toHaveLength(4)
      expect(views[3][2]).toMatchObject({ page_referrer: `https://metravel.by${formHref}` })
      expect(ymSpy.mock.calls.filter((entry) => entry[1] === 'hit').at(-1))
        .toEqual([Number(TEST_METRIKA_ID), 'hit', 'https://metravel.by/trips/plan/42', expect.objectContaining({ referer: `https://metravel.by${formHref}` })])
      const providerAndHistory = JSON.stringify([windowMock.dataLayer.map((entry: IArguments) => Array.from(entry)), ymSpy.mock.calls, originalPushState.mock.calls])
      expect(providerAndHistory).toContain('planner_source=assistant')
      expect(providerAndHistory).toContain('planner_source%3Dassistant')
      for (const privateValue of ['planner_entry', entryId, local.targetKey]) expect(providerAndHistory).not.toContain(privateValue)
    } finally {
      if (previousConsent === null) window.localStorage.removeItem('metravel_consent_v1')
      else window.localStorage.setItem('metravel_consent_v1', previousConsent)
      window.sessionStorage.removeItem('metravel_trip_planner_v1')
      Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOs })
      jest.useRealTimers()
    }
  })

  it.each([
    'https://metravel.by/quests?utm_source=mail&utm_medium=email',
    buildQuestQrPrintModel(qrQuest, {questId: 'krakow-dragon', cityId: 1, locale: 'ru', campaign: 'park-start-01'}).targetUrl,
  ])('reports landing %s before product events, independently of late Metrika', (landingUrl) => {
    jest.useFakeTimers()
    try {
      const { windowMock, documentMock, createdScripts, ymSpy } = setupDomEnv()
      documentMock.referrer = 'https://www.google.com/'
      windowMock.location.href = landingUrl
      windowMock.dispatchEvent = jest.fn((event: Event) => {
        if (event.type === 'metravel:analytics-ready') windowMock.gtag('event', 'quest_view', { ui_source: 'quest_detail' })
      })
      runAnalyticsSnippet(windowMock, documentMock)
      // Hydration's history replacement must not consume a view before GA exists.
      windowMock.history.replaceState({}, '', windowMock.location.href)
      windowMock.metravelLoadAnalytics()
      const commands = windowMock.dataLayer.map((entry: IArguments) => Array.from(entry))
      expect(commands[1]).toEqual(['set', {
        page_location: landingUrl, page_referrer: 'https://www.google.com/',
      }])
      expect(commands[2][0]).toBe('config')
      const events = () => windowMock.dataLayer.map((entry: IArguments) => Array.from(entry)).filter((entry: unknown[]) => entry[0] === 'event')
      expect(events()[0]).toEqual(['event', 'page_view', expect.objectContaining({
        page_location: landingUrl, page_referrer: 'https://www.google.com/',
      })])
      expect(events()[1][1]).toBe('quest_view')
      jest.runOnlyPendingTimers()
      createdScripts.find((entry) => entry.src === 'https://mc.yandex.ru/metrika/tag.js')?.onload?.()
      expect(events().filter((entry: unknown[]) => entry[1] === 'page_view')).toHaveLength(1)
      expect(ymSpy.mock.calls.filter((entry) => entry[1] === 'hit')).toHaveLength(1)
    } finally {
      jest.useRealTimers()
    }
  })

  it('preserves external landing attribution across SPA changes before opt-in', () => {
    const { windowMock, documentMock } = setupDomEnv({ consent: null })
    documentMock.referrer = 'https://www.google.com/'
    windowMock.location.href = 'https://metravel.by/?utm_source=newsletter&utm_medium=email'
    runAnalyticsSnippet(windowMock, documentMock)
    windowMock.location.href = 'https://metravel.by/quests'
    windowMock.history.pushState({}, '', '/quests')
    expect(windowMock.dataLayer).toHaveLength(0)
    windowMock.localStorage.getItem = () => JSON.stringify({ necessary: true, analytics: true })
    windowMock.metravelLoadAnalytics()
    const views = windowMock.dataLayer.filter((entry: IArguments) => entry[0] === 'event' && entry[1] === 'page_view')
    expect(views).toHaveLength(2)
    expect(views[0][2]).toMatchObject({
      page_location: 'https://metravel.by/?utm_source=newsletter&utm_medium=email',
      page_referrer: 'https://www.google.com/',
    })
    expect(views[1][2]).toMatchObject({
      page_location: 'https://metravel.by/quests',
      page_referrer: 'https://metravel.by/?utm_source=newsletter&utm_medium=email',
    })
  })

  it('does not consume a GA page view while the provider opt-out flag is set', () => {
    const { windowMock, documentMock } = setupDomEnv()
    runAnalyticsSnippet(windowMock, documentMock)
    windowMock.metravelLoadAnalytics()
    const views = () => windowMock.dataLayer.filter((entry: IArguments) => entry[0] === 'event' && entry[1] === 'page_view')
    windowMock[`ga-disable-${TEST_GA_ID}`] = true
    windowMock.location.href = 'https://metravel.by/quests'
    windowMock.history.pushState({}, '', '/quests')
    expect(views()).toHaveLength(1)
    windowMock[`ga-disable-${TEST_GA_ID}`] = false
    windowMock.history.replaceState({}, '', '/quests')
    expect(views()).toHaveLength(2)
  })

  // #2121: Metrika (watch, clickmap) and GA4 (enhanced measurement) read
  // document.location by themselves, so the tags must not load at all while the
  // address bar carries an e-mail-link secret.
  it('holds Metrika and GA while the URL carries an e-mail link secret, starts on the first clean URL (#2121)', () => {
    jest.useFakeTimers()
    const { windowMock, documentMock, createdScripts, ymSpy } = setupDomEnv()
    windowMock.location = {
      hostname: 'metravel.by',
      href: 'https://metravel.by/subscribe/confirm?token=abc123&utm_source=mail',
      pathname: '/subscribe/confirm',
      search: '?token=abc123&utm_source=mail',
    }
    documentMock.referrer = 'https://mail.example.com/inbox?hash=deadbeef'

    runAnalyticsSnippet(windowMock, documentMock)
    windowMock.metravelLoadAnalytics()
    jest.runOnlyPendingTimers()

    expect(createdScripts).toHaveLength(0)
    expect(windowMock.__metravelAnalyticsLoaded).toBeUndefined()
    expect(ymSpy).not.toHaveBeenCalled()
    expect(JSON.stringify(windowMock.dataLayer)).not.toMatch(/abc123|token=/)

    // Same-page SPA updates that keep the secret do not start the tags either.
    windowMock.history.replaceState({}, '', '/subscribe/confirm?token=abc123&utm_source=mail')
    jest.runOnlyPendingTimers()
    expect(createdScripts).toHaveLength(0)

    windowMock.location.href = 'https://metravel.by/quests?utm_source=mail'
    windowMock.location.pathname = '/quests'
    windowMock.location.search = '?utm_source=mail'
    windowMock.history.pushState({}, '', '/quests?utm_source=mail')
    createdScripts
      .find((entry) => entry.src === 'https://mc.yandex.ru/metrika/tag.js')
      ?.onload?.()
    jest.runOnlyPendingTimers()

    expect(windowMock.__metravelAnalyticsLoaded).toBe(true)
    expect(createdScripts.some((entry) => entry.src === 'https://mc.yandex.ru/metrika/tag.js')).toBe(true)
    const hit = ymSpy.mock.calls.find((call) => call[1] === 'hit')
    expect(hit?.[2]).toBe('https://metravel.by/quests?utm_source=mail')
    expect(hit?.[3]?.referer).toBe('https://mail.example.com/inbox')

    const sent = JSON.stringify([ymSpy.mock.calls, windowMock.dataLayer])
    expect(sent).not.toMatch(/token=|hash=|abc123|deadbeef/)

    jest.useRealTimers()
  })

  it('strips e-mail link secrets from hits and GA page_location after the tags are loaded (#2121)', () => {
    jest.useFakeTimers()
    const { windowMock, documentMock, createdScripts, ymSpy } = setupDomEnv()
    windowMock.location = {
      hostname: 'metravel.by',
      href: 'https://metravel.by/quests',
      pathname: '/quests',
      search: '',
    }

    runAnalyticsSnippet(windowMock, documentMock)
    windowMock.metravelLoadAnalytics()
    createdScripts
      .find((entry) => entry.src === 'https://mc.yandex.ru/metrika/tag.js')
      ?.onload?.()
    jest.runOnlyPendingTimers()

    windowMock.location.href = 'https://metravel.by/set-password?password_reset_token=t1&utm_source=mail'
    windowMock.location.pathname = '/set-password'
    windowMock.location.search = '?password_reset_token=t1&utm_source=mail'
    windowMock.history.pushState({}, '', '/set-password?password_reset_token=t1&utm_source=mail')
    jest.runOnlyPendingTimers()

    const hits = ymSpy.mock.calls.filter((call) => call[1] === 'hit')
    expect(hits[hits.length - 1][2]).toBe('https://metravel.by/set-password?utm_source=mail')

    const pageViews = (windowMock.dataLayer || []).filter(
      (entry: any) => entry && entry[0] === 'event' && entry[1] === 'page_view'
    )
    expect(pageViews[pageViews.length - 1][2]).toEqual(
      expect.objectContaining({
        page_location: 'https://metravel.by/set-password?utm_source=mail',
        page_path: '/set-password?utm_source=mail',
        page_referrer: 'https://metravel.by/quests',
      })
    )
    const gaSets = (windowMock.dataLayer || []).filter((entry: any) => entry && entry[0] === 'set' && entry[1]?.page_location)
    expect(gaSets[gaSets.length - 1][1]).toEqual({
      page_location: 'https://metravel.by/set-password?utm_source=mail',
      page_referrer: 'https://metravel.by/quests',
    })

    const sent = JSON.stringify([ymSpy.mock.calls, windowMock.dataLayer])
    expect(sent).not.toMatch(/token=|t1/)

    jest.useRealTimers()
  })

  // #2145: семейство «тэги уже загружены, в адрес вернулся секрет» — для каждого
  // роута из общего списка и для обоих путей возврата (SPA-переход и «Назад»)
  // ни один наш вызов Метрики/GA4 не несёт секрет. Авто-модули Метрики
  // (clickmap, Вебвизор) этот тест не видят — их закрывает контракт
  // useSecretLinkParam в secretLinkRoutes.governance.test.ts.
  it.each(
    SECRET_LINK_ROUTES.flatMap((entry) =>
      entry.secretParams.flatMap((param) =>
        (['pushState', 'popstate'] as const).map((via) => [entry.route, param, via] as const)
      )
    )
  )('after the tags are loaded, %s?%s via %s never reaches ym/gtag (#2145)', (route, param, via) => {
    jest.useFakeTimers()
    const { windowMock, documentMock, createdScripts, ymSpy } = setupDomEnv()
    windowMock.location = { hostname: 'metravel.by', href: 'https://metravel.by/quests', pathname: '/quests', search: '' }

    runAnalyticsSnippet(windowMock, documentMock)
    windowMock.metravelLoadAnalytics()
    createdScripts.find((entry) => entry.src === 'https://mc.yandex.ru/metrika/tag.js')?.onload?.()
    jest.runOnlyPendingTimers()
    expect(windowMock.__metravelAnalyticsLoaded).toBe(true)

    const search = `?${param}=s3cr3tValue&utm_source=mail`
    windowMock.location.href = `https://metravel.by${route}${search}`
    windowMock.location.pathname = route
    windowMock.location.search = search
    if (via === 'pushState') {
      windowMock.history.pushState({}, '', `${route}${search}`)
    } else {
      const onPopState = windowMock.addEventListener.mock.calls.find((call: any[]) => call[0] === 'popstate')?.[1]
      expect(typeof onPopState).toBe('function')
      onPopState()
    }
    jest.runOnlyPendingTimers()

    const hits = ymSpy.mock.calls.filter((call) => call[1] === 'hit')
    expect(hits[hits.length - 1][2]).toBe(`https://metravel.by${route}?utm_source=mail`)
    const sent = JSON.stringify([ymSpy.mock.calls, windowMock.dataLayer])
    expect(sent).not.toMatch(/s3cr3tValue/)
    expect(sent).not.toContain(`${param}=`)

    jest.useRealTimers()
  })

  it('autoloads analytics shortly after page load for short passive sessions', () => {
    jest.useFakeTimers()
    const { windowMock, createdScripts, ymSpy } = setupDomEnv()

    runAnalyticsSnippet(windowMock, windowMock.document)

    expect(windowMock.__metravelAnalyticsLoaded).toBeUndefined()

    jest.advanceTimersByTime(999)
    expect(windowMock.__metravelAnalyticsLoaded).toBeUndefined()

    jest.advanceTimersByTime(1)
    expect(windowMock.__metravelAnalyticsLoaded).toBe(true)
    createdScripts
      .find((entry) => entry.src === 'https://mc.yandex.ru/metrika/tag.js')
      ?.onload?.()
    expect(ymSpy).toHaveBeenCalledWith(
      parseInt(TEST_METRIKA_ID, 10),
      'init',
      expect.objectContaining({ trackLinks: true, webvisor: false })
    )

    jest.useRealTimers()
  })

  describe('web automation (#2192): one sign with utils/isWebAutomation.ts', () => {
    const INTERACTION_EVENTS = ['pointerdown', 'keydown', 'touchstart', 'click', 'visibilitychange', 'pagehide']

    const listenerFor = (windowMock: Record<string, any>, name: string) =>
      windowMock.addEventListener.mock.calls.find((call: unknown[]) => call[0] === name)?.[1]

    it('under webdriver nothing starts: no interaction listeners, no timer start, the loader entry point is held', () => {
      jest.useFakeTimers()
      try {
        const { windowMock, createdScripts } = setupDomEnv({ navigator: { webdriver: true } })

        runAnalyticsSnippet(windowMock, windowMock.document)

        const registered = windowMock.addEventListener.mock.calls.map((call: unknown[]) => call[0])
        expect(registered.filter((name: string) => INTERACTION_EVENTS.includes(name))).toEqual([])

        jest.advanceTimersByTime(5000)
        expect(windowMock.__metravelAnalyticsLoaded).toBeUndefined()

        // Баннер согласия, настройки cookie и utils/analytics.ts зовут этот вход.
        windowMock.metravelLoadAnalytics()

        expect(windowMock.__metravelAnalyticsLoaded).toBeUndefined()
        expect(windowMock.__metravelAnalyticsHeldByAutomation).toBe(true)
        expect(windowMock.__metravelGaBootstrapped).toBeUndefined()
        expect(windowMock.__metravelMetrikaLoading).toBeUndefined()
        expect(createdScripts).toHaveLength(0)
      } finally {
        jest.useRealTimers()
      }
    })

    it('without webdriver the first interaction starts both counters as before', () => {
      const { windowMock, createdScripts } = setupDomEnv({ navigator: { webdriver: false } })

      runAnalyticsSnippet(windowMock, windowMock.document)

      const onPointerDown = listenerFor(windowMock, 'pointerdown')
      expect(typeof onPointerDown).toBe('function')
      expect(windowMock.__metravelAnalyticsLoaded).toBeUndefined()

      onPointerDown()

      expect(windowMock.__metravelAnalyticsLoaded).toBe(true)
      expect(windowMock.__metravelAnalyticsHeldByAutomation).toBeUndefined()
      expect(createdScripts.map((entry) => entry.src)).toEqual(
        expect.arrayContaining([
          'https://mc.yandex.ru/metrika/tag.js',
          `https://www.googletagmanager.com/gtag/js?id=${TEST_GA_ID}`,
        ])
      )
    })

    it.each([
      ['webdriver: true', { webdriver: true }],
      ['webdriver: false', { webdriver: false }],
      ['no webdriver field', {}],
      ['webdriver: "true"', { webdriver: 'true' }],
      ['webdriver: ""', { webdriver: '' }],
      ['webdriver: 1', { webdriver: 1 }],
      ['webdriver: 0', { webdriver: 0 }],
      ['webdriver: null', { webdriver: null }],
    ])('inline check matches isWebAutomationNavigator for %s', (_label, navigatorValue) => {
      const { windowMock } = setupDomEnv({ navigator: navigatorValue })

      runAnalyticsSnippet(windowMock, windowMock.document)
      windowMock.metravelLoadAnalytics()

      const inlineSeesAutomation = windowMock.__metravelAnalyticsLoaded !== true
      expect(inlineSeesAutomation).toBe(isWebAutomationNavigator(navigatorValue))
    })
  })

  // #3506: внутренний визит (приёмка с utm_campaign=test или staff) помечается
  // до config и первого page_view, чтобы `traffic_type` получили и
  // автоматические события GA4; у гостя пометки нет.
  describe('internal traffic (#3506): the only copy of the rules', () => {
    it('excludes the same service accounts as the server quest funnel', () => {
      expect([...SERVICE_ACCOUNT_USER_IDS]).toEqual(EXCLUDED_USER_IDS)
    })

    const gaCommands = (windowMock: Record<string, any>) =>
      (windowMock.dataLayer as ArrayLike<unknown>[]).map((entry) => Array.from(entry))
    const internalSetIndex = (windowMock: Record<string, any>) =>
      gaCommands(windowMock).findIndex(
        (args) => args[0] === 'set' && (args[1] as any)?.traffic_type === 'internal'
      )
    const loadBoth = (windowMock: Record<string, any>, createdScripts: Array<Record<string, any>>) => {
      windowMock.metravelLoadAnalytics()
      createdScripts.find((entry) => entry.src === 'https://mc.yandex.ru/metrika/tag.js')?.onload?.()
    }

    it('marks a utm_campaign=test landing before GA config and the first page_view, and Metrika visit params', () => {
      const session: Record<string, string> = {}
      const { windowMock, createdScripts, ymSpy } = setupDomEnv({
        href: 'https://metravel.by/?utm_source=instagram&utm_medium=social&utm_campaign=test',
        sessionStorage: session,
      })

      runAnalyticsSnippet(windowMock, windowMock.document)
      loadBoth(windowMock, createdScripts)

      const commands = gaCommands(windowMock)
      const setIndex = internalSetIndex(windowMock)
      const configIndex = commands.findIndex((args) => args[0] === 'config')
      const pageViewIndex = commands.findIndex((args) => args[0] === 'event' && args[1] === 'page_view')
      expect(setIndex).toBeGreaterThanOrEqual(0)
      expect(setIndex).toBeLessThan(configIndex)
      expect(setIndex).toBeLessThan(pageViewIndex)
      expect(commands.filter((args) => (args[1] as any)?.traffic_type === 'internal')).toHaveLength(1)
      expect(ymSpy).toHaveBeenCalledWith(parseInt(TEST_METRIKA_ID, 10), 'params', { traffic_type: 'internal' })
      expect(session[INTERNAL_TRAFFIC_SESSION_KEY]).toBe('1')
      expect(windowMock.__metravelGaInternal).toBe(true)
      expect(windowMock.__metravelYmInternal).toBe(true)
      // Бандл получает тот же признак для своих событий; повторной пометки нет.
      expect(windowMock.metravelTrafficType()).toBe('internal')
      expect(gaCommands(windowMock).filter((args) => (args[1] as any)?.traffic_type === 'internal')).toHaveLength(1)
    })

    it('keeps the mark on the next page of the tab session without the tag in the URL', () => {
      const { windowMock, createdScripts } = setupDomEnv({
        href: 'https://metravel.by/quests/1/krakow-dragon',
        sessionStorage: { [INTERNAL_TRAFFIC_SESSION_KEY]: '1' },
      })

      runAnalyticsSnippet(windowMock, windowMock.document)
      loadBoth(windowMock, createdScripts)

      expect(internalSetIndex(windowMock)).toBeGreaterThanOrEqual(0)
    })

    it.each([
      ['superuser profile', { userId: '1', isSuperuser: 'true' }],
      ['service account «Редакция metravel»', { userId: '120', isSuperuser: 'false' }],
    ])('marks a stored staff session: %s', (_label, storage) => {
      const { windowMock, createdScripts } = setupDomEnv({ storage })

      runAnalyticsSnippet(windowMock, windowMock.document)
      loadBoth(windowMock, createdScripts)

      expect(internalSetIndex(windowMock)).toBeGreaterThanOrEqual(0)
    })

    // #3562: сегмент Метрики «traffic_type = external» собирается в интерфейсе
    // только если параметр есть у каждого визита; GA4 external не получает.
    const ymParamsCalls = (ymSpy: jest.Mock) => ymSpy.mock.calls.filter((call) => call[1] === 'params')

    it('marks a guest as external in Metrika only, once per page, and leaves GA4 unmarked', () => {
      const session: Record<string, string> = {}
      const { windowMock, createdScripts, ymSpy } = setupDomEnv({
        href: 'https://metravel.by/?utm_source=instagram&utm_campaign=profile',
        storage: { userId: '7', isSuperuser: 'false' },
        sessionStorage: session,
      })

      runAnalyticsSnippet(windowMock, windowMock.document)
      loadBoth(windowMock, createdScripts)
      // Бандл спрашивает признак на каждом событии, SPA-переход — ещё раз.
      expect(windowMock.metravelTrafficType()).toBe('')
      windowMock.location.href = 'https://metravel.by/quests'
      windowMock.history.pushState({}, '', '/quests')

      expect(gaCommands(windowMock).some((args) => JSON.stringify(args).includes('traffic_type'))).toBe(false)
      expect(ymParamsCalls(ymSpy)).toEqual([
        [parseInt(TEST_METRIKA_ID, 10), 'params', { traffic_type: 'external' }],
      ])
      // Параметр визита уходит сразу после init, до первого хита страницы.
      const ymMethods = ymSpy.mock.calls.map((call) => call[1])
      expect(ymMethods.indexOf('params')).toBeGreaterThan(ymMethods.indexOf('init'))
      expect(ymMethods.indexOf('params')).toBeLessThan(ymMethods.indexOf('hit'))
      // Каждый хит несёт признак: хит после 30 минут простоя открывает новый
      // визит Метрики, и он тоже должен попасть в сегмент external.
      const hits = ymSpy.mock.calls.filter((call) => call[1] === 'hit')
      expect(hits.length).toBeGreaterThanOrEqual(2)
      for (const hit of hits) {
        expect(hit[3]).toEqual(expect.objectContaining({ params: { traffic_type: 'external' } }))
      }
      expect(session).toEqual({})
      expect(windowMock.__metravelInternal).toBeUndefined()
      expect(windowMock.__metravelYmExternal).toBe(true)
    })

    it('does not mark an internal visit as external in Metrika', () => {
      const { windowMock, createdScripts, ymSpy } = setupDomEnv({
        href: 'https://metravel.by/?utm_campaign=test',
      })

      runAnalyticsSnippet(windowMock, windowMock.document)
      loadBoth(windowMock, createdScripts)
      windowMock.metravelTrafficType()

      expect(ymParamsCalls(ymSpy)).toEqual([
        [parseInt(TEST_METRIKA_ID, 10), 'params', { traffic_type: 'internal' }],
      ])
      expect(windowMock.__metravelYmExternal).toBeUndefined()
    })

    it('sends no external mark before Metrika is initialised', () => {
      const { windowMock, ymSpy } = setupDomEnv({})

      runAnalyticsSnippet(windowMock, windowMock.document)
      windowMock.metravelLoadAnalytics()

      expect(windowMock.metravelTrafficType()).toBe('')
      expect(ymParamsCalls(ymSpy)).toEqual([])
    })

    it('marks GA before the next page_view when staff signs in mid-session', () => {
      const storage: Record<string, string> = {}
      const { windowMock, createdScripts, ymSpy } = setupDomEnv({ storage })

      runAnalyticsSnippet(windowMock, windowMock.document)
      loadBoth(windowMock, createdScripts)
      expect(internalSetIndex(windowMock)).toBe(-1)

      storage.userId = '1'
      storage.isSuperuser = 'true'
      windowMock.location.href = 'https://metravel.by/profile'
      windowMock.history.pushState({}, '', '/profile')

      const commands = gaCommands(windowMock)
      const setIndex = internalSetIndex(windowMock)
      const profileViewIndex = commands.findIndex(
        (args) => args[0] === 'event' && args[1] === 'page_view' && (args[2] as any)?.page_location === 'https://metravel.by/profile'
      )
      expect(setIndex).toBeGreaterThanOrEqual(0)
      expect(setIndex).toBeLessThan(profileViewIndex)
      // Метрика: визит уже получил external и дополнительно получает internal (#3562).
      expect(ymParamsCalls(ymSpy)).toEqual([
        [parseInt(TEST_METRIKA_ID, 10), 'params', { traffic_type: 'external' }],
        [parseInt(TEST_METRIKA_ID, 10), 'params', { traffic_type: 'internal' }],
      ])
      const lastHit = ymSpy.mock.calls.filter((call) => call[1] === 'hit').at(-1)
      expect(lastHit?.[2]).toBe('https://metravel.by/profile')
      expect(lastHit?.[3]).toEqual(expect.objectContaining({ params: { traffic_type: 'internal' } }))
    })

    it('under webdriver nothing starts even for a test campaign (#2192 unchanged)', () => {
      const { windowMock, createdScripts, ymSpy } = setupDomEnv({
        href: 'https://metravel.by/?utm_campaign=test',
        navigator: { webdriver: true },
      })

      runAnalyticsSnippet(windowMock, windowMock.document)
      windowMock.metravelLoadAnalytics()

      expect(windowMock.__metravelAnalyticsHeldByAutomation).toBe(true)
      expect(windowMock.dataLayer).toEqual([])
      expect(createdScripts).toHaveLength(0)
      expect(ymSpy).not.toHaveBeenCalled()
    })

    it.each([
      ['https://metravel.by/?utm_campaign=test', true],
      ['https://metravel.by/?utm_campaign=%20Test%20', true],
      ['https://metravel.by/?utm_campaign=TEST&utm_source=facebook', true],
      ['https://metravel.by/?utm_campaign=latest', false],
      ['https://metravel.by/?utm_campaign=test2680', false],
      ['https://metravel.by/?utm_source=test', false],
      ['https://metravel.by/', false],
    ])('campaign landing %s is internal: %p', (href, expected) => {
      const { windowMock, createdScripts } = setupDomEnv({ href })

      runAnalyticsSnippet(windowMock, windowMock.document)
      loadBoth(windowMock, createdScripts)

      expect(internalSetIndex(windowMock) >= 0).toBe(expected)
    })

    it.each([
      [{ userId: '1', isSuperuser: 'true' }, true],
      [{ userId: '120', isSuperuser: 'false' }, true],
      [{ userId: ' 120 ', isSuperuser: 'false' }, true],
      [{ userId: '7', isSuperuser: 'false' }, false],
      [{ userId: '1200', isSuperuser: 'false' }, false],
      // authStore пишет ключи профиля только вошедшему: нет userId — нет входа.
      [{ isSuperuser: 'true' }, false],
      [{}, false],
    ])('stored profile %j is staff: %p', (storage: Record<string, string>, expected) => {
      const { windowMock, createdScripts } = setupDomEnv({ storage })

      runAnalyticsSnippet(windowMock, windowMock.document)
      loadBoth(windowMock, createdScripts)

      expect(internalSetIndex(windowMock) >= 0).toBe(expected)
    })

    it('without analytics consent marks nothing and stores nothing', () => {
      const session: Record<string, string> = {}
      const { windowMock, ymSpy } = setupDomEnv({
        href: 'https://metravel.by/?utm_campaign=test',
        storage: { userId: '1', isSuperuser: 'true' },
        consent: { necessary: true, analytics: false },
        sessionStorage: session,
      })

      runAnalyticsSnippet(windowMock, windowMock.document)

      expect(windowMock.metravelTrafficType()).toBe('')
      expect(session).toEqual({})
      expect(windowMock.dataLayer).toEqual([])
      expect(ymParamsCalls(ymSpy)).toEqual([])
    })
  })

  it('marks metrika bootstrap as failed when the external script cannot be loaded', () => {
    const { windowMock, createdScripts, ymSpy } = setupDomEnv()

    runAnalyticsSnippet(windowMock, windowMock.document)
    windowMock.metravelLoadAnalytics()

    const metrikaScript = createdScripts.find((entry) => entry.src === 'https://mc.yandex.ru/metrika/tag.js')
    expect(metrikaScript).toBeTruthy()

    metrikaScript?.onerror?.()

    expect(windowMock.__metravelMetrikaFailed).toBe(true)
    expect(windowMock.__metravelMetrikaLoading).toBe(false)
    expect(ymSpy.mock.calls.some((call) => call[1] === 'init')).toBe(false)
  })
})
