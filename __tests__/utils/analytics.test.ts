import { restoreWindowStubs, stubWindowProperties, stubWindowProperty } from '../helpers/windowStubs'

// Свойства, которые analytics.ts читает/пишет на window: заглушаем все, чтобы ничего не утекало
// между тестами, а restoreWindowStubs() вернул настоящее окно jsdom к исходному виду.
const installWindow = (props: Record<string, unknown>): any => {
  stubWindowProperties({
    gtag: undefined,
    ym: undefined,
    metravelLoadAnalytics: undefined,
    __metravelGaId: undefined,
    __metravelMetrikaId: undefined,
    __metravelMetrikaReady: undefined,
    __metravelMetrikaFailed: undefined,
    __metravelAnalyticsEventQueue: undefined,
    __metravelAnalyticsQueueListenerAttached: undefined,
    __metravelInternalTraffic: undefined,
    __metravelGaInternalTrafficApplied: undefined,
    __metravelMetrikaInternalTrafficApplied: undefined,
    ...props,
  })
  return window
}

describe('utils/analytics', () => {
  const originalEnv = process.env
  const originalJestWorkerId = process.env.JEST_WORKER_ID

  beforeEach(() => {
    jest.resetModules()
    jest.clearAllMocks()
    delete process.env.JEST_WORKER_ID
    process.env = {
      ...originalEnv,
      NODE_ENV: 'production',
      EXPO_PUBLIC_GOOGLE_GA4: 'G-TEST123',
    }
    delete process.env.JEST_WORKER_ID
  })

  afterEach(() => {
    restoreWindowStubs()
    process.env = originalEnv
    if (originalJestWorkerId) {
      process.env.JEST_WORKER_ID = originalJestWorkerId
    } else {
      delete process.env.JEST_WORKER_ID
    }
  })

  it.each(['ios', 'android'])('queues native product events without third-party network I/O on %s', async (os) => {
    const recordNativeAnalyticsEvent = jest.fn(async () => {})
    jest.doMock('react-native', () => ({
      Platform: { OS: os },
    }))
    jest.doMock('@/utils/appEventTelemetry', () => ({
      recordNativeAnalyticsEvent,
      installAppEventTelemetry: () => {},
    }))

    const fetchMock = jest.fn()
    global.fetch = fetchMock as any

    const { sendAnalyticsEvent } = require('@/utils/analytics')

    await sendAnalyticsEvent('quest_start', { quest_id: 'q1' })
    await sendAnalyticsEvent('AuthViewed', { source: 'test' })

    expect(fetchMock).not.toHaveBeenCalled()
    expect(recordNativeAnalyticsEvent).toHaveBeenNthCalledWith(1, 'quest_start', { quest_id: 'q1' })
    expect(recordNativeAnalyticsEvent).toHaveBeenNthCalledWith(2, 'AuthViewed', { source: 'test' })
  })

  it('sends web product events to both GA4 and Yandex Metrika when both are ready', async () => {
    jest.doMock('react-native', () => ({
      Platform: { OS: 'web' },
    }))

    const gtag = jest.fn()
    const ym = jest.fn()
    installWindow({
      gtag,
      ym,
      localStorage: {
        getItem: jest.fn(() => JSON.stringify({ necessary: true, analytics: true })),
      },
      __metravelMetrikaId: 62803912,
      __metravelMetrikaReady: true,
    })

    const { sendAnalyticsEvent } = require('@/utils/analytics')

    await sendAnalyticsEvent('AuthSuccess', { source: 'google', intent: 'build-pdf' })

    expect(gtag).toHaveBeenCalledWith('event', 'AuthSuccess', { ui_source: 'google', intent: 'build-pdf' })
    expect(ym).toHaveBeenCalledWith(62803912, 'reachGoal', 'AuthSuccess', {
      source: 'google',
      intent: 'build-pdf',
    })
  })

  it('does not send web events when analytics consent is denied', async () => {
    jest.doMock('react-native', () => ({
      Platform: { OS: 'web' },
    }))

    const gtag = jest.fn()
    const ym = jest.fn()
    installWindow({
      gtag,
      ym,
      localStorage: {
        getItem: jest.fn(() => JSON.stringify({ necessary: true, analytics: false })),
      },
      __metravelMetrikaId: 62803912,
      __metravelMetrikaReady: true,
    })

    const { sendAnalyticsEvent } = require('@/utils/analytics')

    await sendAnalyticsEvent('AuthSuccess', { source: 'google' })

    expect(gtag).not.toHaveBeenCalled()
    expect(ym).not.toHaveBeenCalled()
  })

  it('isolates GA acquisition and identity fields while preserving Metrika and local intent', async () => {
    jest.doMock('react-native', () => ({ Platform: { OS: 'web' } }))
    const gtag = jest.fn()
    const ym = jest.fn()
    const dispatchEvent = jest.fn()
    installWindow({
      gtag, ym, dispatchEvent,
      localStorage: { getItem: () => JSON.stringify({ necessary: true, analytics: true }) },
      __metravelMetrikaId: 62803912,
      __metravelMetrikaReady: true,
    })
    const params = Object.freeze({
      source: 'quest_detail', client_id: 'our-browser', session_id: 'our-visit', quest_id: 'q1',
    })
    await require('@/utils/analytics').sendAnalyticsEvent('quest_view', params)
    expect(gtag).toHaveBeenCalledWith('event', 'quest_view', {
      ui_source: 'quest_detail', metravel_client_id: 'our-browser', metravel_session_id: 'our-visit', quest_id: 'q1',
    })
    expect(ym).toHaveBeenCalledWith(62803912, 'reachGoal', 'quest_view', params)
    expect(dispatchEvent.mock.calls[0][0].detail.params).toEqual(params)
  })

  it('normalizes Yandex goal names on web when event names contain unsupported characters', async () => {
    jest.doMock('react-native', () => ({
      Platform: { OS: 'web' },
    }))

    const ym = jest.fn()
    installWindow({
      ym,
      localStorage: {
        getItem: jest.fn(() => JSON.stringify({ necessary: true, analytics: true })),
      },
      __metravelMetrikaId: 62803912,
      __metravelMetrikaReady: true,
    })

    const { sendAnalyticsEvent } = require('@/utils/analytics')

    await sendAnalyticsEvent('Goal: CTA click / hero')

    expect(ym).toHaveBeenCalledWith(62803912, 'reachGoal', 'Goal__CTA_click___hero', {})
  })

  it('sends every activation funnel goal id to Yandex Metrika reachGoal on web', async () => {
    jest.doMock('react-native', () => ({
      Platform: { OS: 'web' },
    }))

    const ym = jest.fn()
    installWindow({
      ym,
      localStorage: {
        getItem: jest.fn(() => JSON.stringify({ necessary: true, analytics: true })),
      },
      __metravelMetrikaId: 62803912,
      __metravelMetrikaReady: true,
    })

    const { sendAnalyticsEvent } = require('@/utils/analytics')
    const activationGoals = [
      'registration_complete',
      'login_success',
      'quest_start',
      'quest_point_done',
      'quest_finish',
      'favorite_add',
      'travel_publish',
      'cta_register_click',
    ]

    for (const goal of activationGoals) {
      await sendAnalyticsEvent(goal, { source: 'activation_test' })
    }

    expect(ym.mock.calls.map((call) => call[2])).toEqual(activationGoals)
    for (const goal of activationGoals) {
      expect(ym).toHaveBeenCalledWith(62803912, 'reachGoal', goal, {
        source: 'activation_test',
      })
    }
  })

  it('drops web events under web automation: nothing queued, the counters loader is not woken (#2192)', async () => {
    jest.doMock('react-native', () => ({
      Platform: { OS: 'web' },
    }))
    stubWindowProperty('navigator', { webdriver: true })

    const gtag = jest.fn()
    const ym = jest.fn()
    const metravelLoadAnalytics = jest.fn()
    // Оба счётчика готовы: без проверки автоматизации событие ушло бы сразу.
    installWindow({
      gtag,
      ym,
      addEventListener: jest.fn(),
      localStorage: {
        getItem: jest.fn(() => JSON.stringify({ necessary: true, analytics: true })),
      },
      metravelLoadAnalytics,
      __metravelGaId: 'G-TEST123',
      __metravelMetrikaId: 62803912,
      __metravelMetrikaReady: true,
    })

    const { sendAnalyticsEvent } = require('@/utils/analytics')
    await sendAnalyticsEvent('quest_view', { quest_id: 1 })

    expect(metravelLoadAnalytics).not.toHaveBeenCalled()
    expect(gtag).not.toHaveBeenCalled()
    expect(ym).not.toHaveBeenCalled()
    expect((global as any).window.__metravelAnalyticsEventQueue).toBeUndefined()
  })

  it('queues early web events until analytics providers become ready', async () => {
    jest.doMock('react-native', () => ({
      Platform: { OS: 'web' },
    }))

    const listeners: Record<string, Array<() => void>> = {}
    const addEventListener = jest.fn((name: string, handler: () => void) => {
      listeners[name] = listeners[name] || []
      listeners[name].push(handler)
    })
    const dispatchEvent = jest.fn((event: { type: string }) => {
      for (const handler of listeners[event.type] || []) {
        handler()
      }
      return true
    })
    const gtag = jest.fn()
    const ym = jest.fn()
    const metravelLoadAnalytics = jest.fn()
    const localStorage = {
      getItem: jest.fn(() => JSON.stringify({ necessary: true, analytics: true })),
      setItem: jest.fn(),
    }

    installWindow({
      addEventListener,
      dispatchEvent,
      localStorage,
      metravelLoadAnalytics,
      __metravelGaId: 'G-TEST123',
      __metravelMetrikaId: 62803912,
      __metravelMetrikaReady: false,
    })

    const { sendAnalyticsEvent } = require('@/utils/analytics')

    await sendAnalyticsEvent('HomeClick_OpenSearch', { source: 'hero' })

    expect(metravelLoadAnalytics).toHaveBeenCalledTimes(1)
    expect(gtag).not.toHaveBeenCalled()
    expect(ym).not.toHaveBeenCalled()
    expect((global as any).window.__metravelAnalyticsEventQueue).toEqual([
      {
        eventName: 'HomeClick_OpenSearch',
        eventParams: { source: 'hero' },
        providers: ['ga', 'metrika'],
      },
    ])

    ;(global as any).window.gtag = gtag
    ;(global as any).window.ym = ym
    ;(global as any).window.__metravelMetrikaReady = true
    dispatchEvent({ type: 'metravel:analytics-ready' })

    await Promise.resolve()

    expect(gtag).toHaveBeenCalledWith('event', 'HomeClick_OpenSearch', { ui_source: 'hero' })
    expect(ym).toHaveBeenCalledWith(62803912, 'reachGoal', 'HomeClick_OpenSearch', {
      source: 'hero',
    })
    expect((global as any).window.__metravelAnalyticsEventQueue).toEqual([])
  })

  describe('pre-provider analytics intent (#2281)', () => {
    const recordNativeAnalyticsEvent = jest.fn(async () => {})
    const setup = (automation: boolean, consent = true, os = 'web') => {
      recordNativeAnalyticsEvent.mockClear()
      jest.doMock('react-native', () => ({ Platform: { OS: os } }))
      jest.doMock('@/utils/appEventTelemetry', () => ({
        recordNativeAnalyticsEvent,
        installAppEventTelemetry: () => {},
      }))
      jest.doMock('@/utils/consent', () => ({ readConsent: () => ({ necessary: true, analytics: consent }) }))
      stubWindowProperty('navigator', { webdriver: automation })
      const listeners: Record<string, Array<(event: Event) => void>> = {}
      const props: any = {
        gtag: jest.fn(), ym: jest.fn(), metravelLoadAnalytics: jest.fn(),
        __metravelGaId: 'G-TEST123', __metravelMetrikaId: 62803912, __metravelMetrikaReady: true,
        addEventListener: jest.fn((name: string, handler: (event: Event) => void) => {
          ;(listeners[name] ??= []).push(handler)
        }),
        dispatchEvent: jest.fn((event: Event) => {
          for (const listener of listeners[event.type] ?? []) listener(event)
          return true
        }),
      }
      const w: any = installWindow(props)
      const intents = () => w.dispatchEvent.mock.calls
        .filter(([event]: [Event]) => event.type === 'metravel:analytics-intent')
        .map(([event]: [CustomEvent]) => event.detail)
      return { w, intents }
    }
    it.each([[true, true, false], [false, false, false], [false, true, true]])(
      'observes one intent with automation=%s consent=%s, preserving provider delivery=%s',
      async (automation, consent, delivered) => {
        const { w, intents } = setup(automation, consent)
        const { sendAnalyticsEvent } = require('@/utils/analytics')
        const params = { quest_id: 'q1', source: 'collection' }
        await sendAnalyticsEvent('next_quest_click', params)
        params.source = 'changed later'
        expect(intents()).toEqual([{ name: 'next_quest_click', params: { quest_id: 'q1', source: 'collection' } }])
        expect(w.gtag).toHaveBeenCalledTimes(delivered ? 1 : 0)
        expect(w.ym).toHaveBeenCalledTimes(delivered ? 1 : 0)
        expect(w.__metravelAnalyticsEventQueue).toBeUndefined()
        expect(w.metravelLoadAnalytics).not.toHaveBeenCalled()
      },
    )
    it('provider-ready flushes deliver each provider once without repeating local intent', async () => {
      const { w, intents } = setup(false)
      const ga = w.gtag, metrika = w.ym
      delete w.gtag
      delete w.ym
      w.__metravelMetrikaReady = false
      const { sendAnalyticsEvent } = require('@/utils/analytics')
      await sendAnalyticsEvent('return_visit_after_finish', { quest_id: 'q1', elapsed_ms: 42 })
      expect(intents()).toHaveLength(1)
      expect(w.__metravelAnalyticsEventQueue).toHaveLength(1)
      w.gtag = ga
      w.dispatchEvent(new CustomEvent('metravel:analytics-ready'))
      await Promise.resolve()
      await Promise.resolve()
      expect(ga).toHaveBeenCalledTimes(1)
      expect(metrika).not.toHaveBeenCalled()
      w.ym = metrika
      w.__metravelMetrikaReady = true
      w.dispatchEvent(new CustomEvent('metravel:analytics-ready'))
      await Promise.resolve()
      await Promise.resolve()
      expect(ga).toHaveBeenCalledTimes(1)
      expect(metrika).toHaveBeenCalledTimes(1)
      expect(w.__metravelAnalyticsEventQueue).toEqual([])
      expect(intents()).toEqual([{ name: 'return_visit_after_finish', params: { quest_id: 'q1', elapsed_ms: 42 } }])
    })
    it('a failed intent observer cannot prevent ordinary provider delivery', async () => {
      const { w } = setup(false)
      w.dispatchEvent.mockImplementation(() => { throw new Error('observer unavailable') })
      await require('@/utils/analytics').sendAnalyticsEvent('city_collection_view', { city_id: 'minsk' })
      expect(w.gtag).toHaveBeenCalledWith('event', 'city_collection_view', { city_id: 'minsk' })
      expect(w.ym).toHaveBeenCalledTimes(1)
    })
    it.each(['ios', 'android', 'test', 'jest'])('preserves native/test silence for %s', async (mode) => {
      const { w, intents } = setup(false, true, ['ios', 'android'].includes(mode) ? mode : 'web')
      if (mode === 'test') process.env.NODE_ENV = 'test'
      if (mode === 'jest') process.env.JEST_WORKER_ID = '1'
      await require('@/utils/analytics').sendAnalyticsEvent('next_quest_click', { quest_id: 'q1' })
      expect(intents()).toEqual([])
      expect(w.gtag).not.toHaveBeenCalled()
      expect(w.ym).not.toHaveBeenCalled()
      expect(w.metravelLoadAnalytics).not.toHaveBeenCalled()
      if (mode === 'ios' || mode === 'android') {
        expect(recordNativeAnalyticsEvent).toHaveBeenCalledWith('next_quest_click', { quest_id: 'q1' })
      } else {
        expect(recordNativeAnalyticsEvent).not.toHaveBeenCalled()
      }
    })
  })

  // #2062: the production inline script dispatches `metravel:analytics-ready`
  // from bootstrapGa() while Metrika is still loading tag.js, so the first
  // flush sees GA4 ready and Metrika not ready. An event delivered only to GA4
  // must stay queued for Metrika instead of being dropped as "sent".
  describe('providers becoming ready one by one (production order)', () => {
    const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

    const setupWindow = () => {
      jest.doMock('react-native', () => ({
        Platform: { OS: 'web' },
      }))

      const listeners: Record<string, Array<() => void>> = {}
      const props: any = {
        addEventListener: jest.fn((name: string, handler: () => void) => {
          listeners[name] = listeners[name] || []
          listeners[name].push(handler)
        }),
        localStorage: {
          getItem: jest.fn(() => JSON.stringify({ necessary: true, analytics: true })),
          setItem: jest.fn(),
        },
        metravelLoadAnalytics: jest.fn(),
        __metravelGaId: 'G-TEST123',
        __metravelMetrikaId: 62803912,
        __metravelMetrikaReady: false,
      }
      const emitReady = () => {
        for (const handler of listeners['metravel:analytics-ready'] || []) handler()
      }
      const w: any = installWindow(props)
      return { w, emitReady }
    }

    it('delivers an early event to Metrika after it becomes ready, without re-sending it to GA4', async () => {
      const { w, emitReady } = setupWindow()
      const gtag = jest.fn()
      const ym = jest.fn()
      const { sendAnalyticsEvent } = require('@/utils/analytics')

      await sendAnalyticsEvent('quest_view', { quest_id: 'q1' })
      expect(w.__metravelAnalyticsEventQueue).toHaveLength(1)

      // bootstrapGa(): gtag stub defined, ready event dispatched before Metrika starts.
      w.gtag = gtag
      emitReady()
      await settle()

      expect(gtag).toHaveBeenCalledTimes(1)
      expect(gtag).toHaveBeenCalledWith('event', 'quest_view', { quest_id: 'q1' })
      expect(ym).not.toHaveBeenCalled()

      // An event fired between GA4 and Metrika readiness is kept for Metrika too.
      await sendAnalyticsEvent('quest_start', { quest_id: 'q1' })
      expect(gtag).toHaveBeenCalledTimes(2)
      expect(gtag).toHaveBeenLastCalledWith('event', 'quest_start', { quest_id: 'q1' })

      // bootstrapMetrika(): ym stub exists, but reachGoal waits for initMetrika().
      w.ym = ym
      await sendAnalyticsEvent('quest_step_view', { quest_id: 'q1' })
      expect(ym).not.toHaveBeenCalled()

      // initMetrika(): counter ready, second ready event dispatched.
      w.__metravelMetrikaReady = true
      emitReady()
      await settle()

      expect(ym.mock.calls).toEqual([
        [62803912, 'reachGoal', 'quest_view', { quest_id: 'q1' }],
        [62803912, 'reachGoal', 'quest_start', { quest_id: 'q1' }],
        [62803912, 'reachGoal', 'quest_step_view', { quest_id: 'q1' }],
      ])
      expect(gtag).toHaveBeenCalledTimes(3)
      expect(w.__metravelAnalyticsEventQueue).toEqual([])
    })

    it('drops the Metrika leg when tag.js fails to load, without re-sending to GA4', async () => {
      const { w, emitReady } = setupWindow()
      const gtag = jest.fn()
      const { sendAnalyticsEvent } = require('@/utils/analytics')

      await sendAnalyticsEvent('quest_view', { quest_id: 'q1' })
      w.gtag = gtag
      emitReady()
      await settle()
      expect(w.__metravelAnalyticsEventQueue).toHaveLength(1)

      // bootstrapMetrika() onerror: Metrika settled as failed.
      w.__metravelMetrikaFailed = true
      emitReady()
      await settle()

      expect(gtag).toHaveBeenCalledTimes(1)
      expect(w.__metravelAnalyticsEventQueue).toEqual([])
    })
  })

  // #3506: наши приёмки (utm_campaign=test) и сессии staff помечаются штатным
  // параметром GA4 `traffic_type=internal` и параметром визита Метрики; у гостя
  // параметра нет, глушение автоматизации (#2192) не меняется.
  describe('internal traffic marker (#3506)', () => {
    const CONSENT_GRANTED = JSON.stringify({ necessary: true, analytics: true })
    const CONSENT_DENIED = JSON.stringify({ necessary: true, analytics: false })
    const METRIKA_ID = 62803912

    const memoryStorage = (initial: Record<string, string> = {}) => {
      const data = new Map(Object.entries(initial))
      return {
        data,
        getItem: jest.fn((key: string) => (data.has(key) ? data.get(key)! : null)),
        setItem: jest.fn((key: string, value: string) => void data.set(key, String(value))),
        removeItem: jest.fn((key: string) => void data.delete(key)),
      }
    }

    const setup = ({
      landing = 'https://metravel.by/quests/1/krakow-dragon',
      auth = { isAuthenticated: false, isSuperuser: false, userId: null as string | null },
      consent = CONSENT_GRANTED,
      session = memoryStorage(),
      webdriver = false,
    } = {}) => {
      jest.doMock('react-native', () => ({ Platform: { OS: 'web' } }))
      jest.doMock('@/stores/authStore', () => ({ useAuthStore: { getState: () => auth } }))
      // Согласие читается настоящим utils/consent из заглушки localStorage, а не
      // моком соседнего describe (doMock переживает resetModules).
      jest.dontMock('@/utils/consent')
      stubWindowProperty('navigator', { webdriver })
      const gtag = jest.fn()
      const ym = jest.fn()
      installWindow({
        gtag,
        ym,
        addEventListener: jest.fn(),
        metravelLoadAnalytics: jest.fn(),
        localStorage: { getItem: jest.fn(() => consent) },
        sessionStorage: session,
        performance: { getEntriesByType: (type: string) => (type === 'navigation' ? [{ name: landing }] : []) },
        __metravelGaId: 'G-TEST123',
        __metravelMetrikaId: METRIKA_ID,
        __metravelMetrikaReady: true,
      })
      const { sendAnalyticsEvent } = require('@/utils/analytics')
      return { gtag, ym, session, sendAnalyticsEvent }
    }

    it.each([
      ['superuser', { isAuthenticated: true, isSuperuser: true, userId: '1' }],
      ['service account «Редакция metravel»', { isAuthenticated: true, isSuperuser: false, userId: '120' }],
    ])('marks every event of a %s session as internal in GA4 and Metrika', async (_label, auth) => {
      const { gtag, ym, session, sendAnalyticsEvent } = setup({ auth })

      await sendAnalyticsEvent('quest_view', { quest_id: 1 })
      await sendAnalyticsEvent('quest_start', { quest_id: 1 })

      // Пометка уровня тега — один раз: её получают и автоматические события GA4.
      expect(gtag.mock.calls.filter((call) => call[0] === 'set')).toEqual([['set', { traffic_type: 'internal' }]])
      expect(gtag).toHaveBeenCalledWith('event', 'quest_view', { quest_id: 1, traffic_type: 'internal' })
      expect(gtag).toHaveBeenCalledWith('event', 'quest_start', { quest_id: 1, traffic_type: 'internal' })
      expect(ym.mock.calls.filter((call) => call[1] === 'params')).toEqual([
        [METRIKA_ID, 'params', { traffic_type: 'internal' }],
      ])
      expect(ym).toHaveBeenCalledWith(METRIKA_ID, 'reachGoal', 'quest_view', { quest_id: 1, traffic_type: 'internal' })
      expect(session.data.get('metravel_traffic_internal_v1')).toBe('1')
    })

    it('keeps the utm_campaign=test mark for the whole tab session, on the next page without the tag', async () => {
      const session = memoryStorage()
      const first = setup({ landing: 'https://metravel.by/?utm_source=instagram&utm_medium=social&utm_campaign=TEST', session })
      await first.sendAnalyticsEvent('quest_view', { quest_id: 1 })
      expect(first.gtag).toHaveBeenCalledWith('event', 'quest_view', { quest_id: 1, traffic_type: 'internal' })

      // Следующая страница: новый документ без метки в адресе, флаги окна сброшены.
      restoreWindowStubs()
      jest.resetModules()
      const next = setup({ landing: 'https://metravel.by/quests/1/krakow-dragon', session })
      await next.sendAnalyticsEvent('quest_start', { quest_id: 1 })

      expect(next.gtag).toHaveBeenCalledWith('set', { traffic_type: 'internal' })
      expect(next.gtag).toHaveBeenCalledWith('event', 'quest_start', { quest_id: 1, traffic_type: 'internal' })
    })

    it.each([
      ['guest without campaign', 'https://metravel.by/?utm_source=instagram&utm_campaign=profile'],
      ['guest with a campaign that only contains "test"', 'https://metravel.by/?utm_campaign=latest'],
      ['authenticated non-staff reader', 'https://metravel.by/'],
    ])('leaves external traffic unmarked: %s', async (label, landing) => {
      const auth = label.startsWith('authenticated')
        ? { isAuthenticated: true, isSuperuser: false, userId: '7' }
        : { isAuthenticated: false, isSuperuser: false, userId: null }
      const { gtag, ym, session, sendAnalyticsEvent } = setup({ landing, auth })

      await sendAnalyticsEvent('quest_view', { quest_id: 1 })

      expect(gtag.mock.calls).toEqual([['event', 'quest_view', { quest_id: 1 }]])
      expect(ym.mock.calls).toEqual([[METRIKA_ID, 'reachGoal', 'quest_view', { quest_id: 1 }]])
      expect(session.setItem).not.toHaveBeenCalled()
    })

    it('stores nothing and sends nothing without analytics consent', async () => {
      const { gtag, ym, session, sendAnalyticsEvent } = setup({
        landing: 'https://metravel.by/?utm_campaign=test',
        consent: CONSENT_DENIED,
      })

      await sendAnalyticsEvent('quest_view', { quest_id: 1 })

      expect(gtag).not.toHaveBeenCalled()
      expect(ym).not.toHaveBeenCalled()
      expect(session.setItem).not.toHaveBeenCalled()
    })

    it('does not change web automation suppression (#2192): a test campaign under webdriver still sends nothing', async () => {
      const { gtag, ym, sendAnalyticsEvent } = setup({
        landing: 'https://metravel.by/?utm_campaign=test',
        auth: { isAuthenticated: true, isSuperuser: true, userId: '1' },
        webdriver: true,
      })

      await sendAnalyticsEvent('quest_view', { quest_id: 1 })

      expect(gtag).not.toHaveBeenCalled()
      expect(ym).not.toHaveBeenCalled()
      expect((global as any).window.__metravelAnalyticsEventQueue).toBeUndefined()
    })
  })
})
