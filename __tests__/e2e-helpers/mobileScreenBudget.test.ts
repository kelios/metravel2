import { assertWithinBudget, MOBILE_SCREEN_BUDGET, SCREENS, countSearchboxes, type ScreenMetrics } from '../../e2e/helpers/mobileScreenBudget'
import type { Page } from '@playwright/test'

jest.mock('@playwright/test', () => ({ expect: jest.fn() }))
jest.mock('../../e2e/helpers/navigation', () => ({ gotoWithRetry: jest.fn(), preacceptCookies: jest.fn() }))

const tripsMetrics = (overrides: Partial<ScreenMetrics> = {}): ScreenMetrics => ({
  screen: 'trips-my', path: '/trips/my', viewport: '390x844', theme: 'dark',
  firstContentTopRatio: 0.2, pinnedChromeRatio: null, titleOccurrences: 1,
  searchboxCount: 1, ctaOccluded: false, darkBottomMatchesTheme: true,
  unlabeledInteractive: 0, emptyCtaDockGap: null, brandRowVisible: false,
  ...overrides,
})

describe('mobile screen budget semantics (#2297/#2298)', () => {
  it('requires a passing pixel zone, with exactly one documented raster-map exception', () => {
    expect(Object.values(MOBILE_SCREEN_BUDGET).every((budget) => budget.darkBottomMatchesThemeExpected)).toBe(true)
    expect(Object.entries(MOBILE_SCREEN_BUDGET).filter(([, budget]) => budget.darkBottomThemeException).map(([screen]) => screen)).toEqual(['userpoints'])
    expect(MOBILE_SCREEN_BUDGET.userpoints.darkBottomThemeException).toMatch(/Raster map tiles.*container/)
    expect(assertWithinBudget(tripsMetrics({ screen: 'userpoints', path: '/userpoints', firstContentTopRatio: 0.1, searchboxCount: 0, darkBottomMatchesTheme: false }), MOBILE_SCREEN_BUDGET.userpoints)).toEqual([])
  })
  it('requires exactly one existing search and zero on screens without search', () => {
    const withSearch = Object.entries(MOBILE_SCREEN_BUDGET).filter(([, budget]) => budget.searchboxCountExpected === 1).map(([key]) => key)
    expect(withSearch).toEqual(['home', 'search', 'quests', 'trips', 'trips-my', 'favorites', 'subscriptions'])
    expect(Object.values(MOBILE_SCREEN_BUDGET).every((budget) => [0, 1].includes(budget.searchboxCountExpected))).toBe(true)
  })
  it.each([0, 2])('fails when the existing search reports %s roles', (searchboxCount) => {
    expect(assertWithinBudget(tripsMetrics({ searchboxCount }), MOBILE_SCREEN_BUDGET['trips-my'])).toEqual([
      `trips-my @ 390x844/dark: searchboxCount ожидалось 1, стало ${searchboxCount}`,
    ])
  })
  it('permits zero only with positive unfiltered-empty evidence on public trips', () => {
    expect(Object.entries(MOBILE_SCREEN_BUDGET).filter(([, budget]) => budget.searchboxCountWhenUnfilteredEmpty !== undefined).map(([key]) => key)).toEqual(['trips'])
    const metrics = tripsMetrics({ screen: 'trips', path: '/trips', searchboxCount: 0 })
    expect(assertWithinBudget(metrics, MOBILE_SCREEN_BUDGET.trips).join()).toContain('searchboxCount ожидалось 1, стало 0')
    expect(assertWithinBudget({ ...metrics, publicTripsUnfilteredEmpty: false }, MOBILE_SCREEN_BUDGET.trips).join()).toContain('searchboxCount ожидалось 1, стало 0')
    expect(assertWithinBudget({ ...metrics, publicTripsUnfilteredEmpty: true }, MOBILE_SCREEN_BUDGET.trips)).toEqual([])
    expect(assertWithinBudget({ ...metrics, searchboxCount: 1, publicTripsUnfilteredEmpty: true }, MOBILE_SCREEN_BUDGET.trips).join()).toContain('searchboxCount ожидалось 0, стало 1')
    expect(assertWithinBudget(tripsMetrics({ searchboxCount: 0, publicTripsUnfilteredEmpty: true }), MOBILE_SCREEN_BUDGET['trips-my']).join()).toContain('searchboxCount ожидалось 1, стало 0')
  })
  it('fails when the screenshot reports a light underlay', () => {
    expect(assertWithinBudget(tripsMetrics({ darkBottomMatchesTheme: false }), MOBILE_SCREEN_BUDGET['trips-my']).join()).toContain('darkBottomMatchesTheme было true, стало false')
  })
  it('counts only visible accessibility searchboxes', async () => {
    const count = jest.fn().mockResolvedValue(1)
    const filter = jest.fn().mockReturnValue({ count })
    const getByRole = jest.fn().mockReturnValue({ filter })
    expect(await countSearchboxes({ getByRole } as unknown as Page)).toBe(1)
    expect(getByRole).toHaveBeenCalledWith('searchbox')
    expect(filter).toHaveBeenCalledWith({ visible: true })
  })
})

describe('quest-run budget target and viewports (#2198)', () => {
  const questScreens = SCREENS.filter((screen) => screen.key.startsWith('quest-run'))

  it('measures every quest-run state on the short 320x640 phone and on 390x844', () => {
    expect(questScreens.map((screen) => screen.key)).toEqual([
      'quest-run-intro', 'quest-run-intro-foreign-content', 'quest-run-step1', 'quest-run-finale',
    ])
    for (const screen of questScreens) {
      expect(screen.viewports?.map((viewport) => viewport.name)).toEqual(['320x640', '390x844'])
    }
    expect(SCREENS.filter((screen) => screen.viewports && !screen.key.startsWith('quest-run'))).toEqual([])
  })

  it.each(['quest-run-intro', 'quest-run-intro-foreign-content', 'quest-run-step1', 'quest-run-finale'])(
    'keeps the navigation label in the raw title count for %s (#3902)', screen => {
      const accepted = [0, 1, 2, 3].filter(titleOccurrences => {
        const metrics = tripsMetrics({ screen, titleOccurrences, searchboxCount: 0, firstContentTopRatio: 0.1 })
        return assertWithinBudget(metrics, MOBILE_SCREEN_BUDGET[screen]).length === 0
      })
      expect(accepted).toEqual(screen.startsWith('quest-run-intro') ? [2] : [0, 1])
    },
  )

  it('picks the first long quest with a start and a finale, whatever its translations', async () => {
    // 17.12.2026 все 188 квестов с 10+ точками переведены на все языки: перевод не
    // фильтр, иностранный контент сценарий получает ответом на языке источника.
    const catalog = [
      { quest_id: 'luxembourg-melusina', city_id: 117, title: 'Melusina', points: 14,
        point_counts: { start: 1, final: 1 }, available_locales: ['ru', 'be', 'uk', 'pl', 'en'] },
      { quest_id: 'minsk-short', city_id: 4, title: 'Short', points: 5,
        point_counts: { start: 1, final: 1 }, available_locales: ['ru'] },
      { quest_id: 'minsk-dvoriki', city_id: 4, title: 'Дворики', points: 10,
        point_counts: { start: 1, final: 1 }, available_locales: ['ru'] },
    ]
    const get = jest.fn(async () => ({ ok: () => true, json: async () => ({ results: catalog, next: null }) }))
    const page = { request: { get } } as unknown as Page
    const target = await questScreens[0].resolveTarget!(page)
    expect(target).toEqual({ path: '/quests/117/luxembourg-melusina', title: 'Melusina' })
  })
})
