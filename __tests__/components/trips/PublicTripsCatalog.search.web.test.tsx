import type { Root } from 'react-dom/client'
import type { PublicTrip } from '@/api/publicTrips'
import type { ScreenMetrics } from '../../../e2e/helpers/mobileScreenBudget'

let ReactActual: typeof import('react')
let createRoot: typeof import('react-dom/client').createRoot
let Catalog: typeof import('@/components/trips/PublicTripsCatalog').default
let PublicTripFilters: typeof import('@/components/trips/PublicTripFilters').default
let webStyleSheet: typeof import('react-native').StyleSheet
let budgetHelpers: typeof import('../../../e2e/helpers/mobileScreenBudget')
let mockResult: { data: PublicTrip[] | undefined; isPending: boolean; isLoading: boolean; isError: boolean }
let mockCatalogWidth = 390
let mockAuth: { authReady: boolean; isAuthenticated: boolean }
const authListeners = new Set<() => void>()
const subscribeAuth = (listener: () => void) => {
  authListeners.add(listener)
  return () => { authListeners.delete(listener) }
}
const mockPush = jest.fn()

beforeAll(() => {
  jest.resetModules()
  Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 390 })
  Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: 844 })
  jest.doMock('react-native', () => ({ ...jest.requireActual('react-native-web'), useWindowDimensions: () => ({ width: mockCatalogWidth, height: 844, scale: 1, fontScale: 1 }) }))
  jest.doMock('@expo/vector-icons/Feather', () => () => null)
  jest.doMock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }))
  jest.doMock('@/stores/authStore', () => ({
    useAuthStore: Object.assign(
      (select: (state: typeof mockAuth) => unknown) => require('react').useSyncExternalStore(
        subscribeAuth, () => select(mockAuth),
      ),
      { getState: () => mockAuth },
    ),
  }))
  jest.doMock('@/hooks/useTheme', () => ({ useThemedColors: () => new Proxy({}, { get: () => '#222222' }) }))
  jest.doMock('@/hooks/usePublicTripsApi', () => ({ usePublicTrips: () => mockResult }))
  jest.doMock('@/utils/tripAnalytics', () => ({ trackTripCatalogViewed: jest.fn() }))
  jest.doMock('@/i18n', () => ({ translate: (key: string) => key }))
  jest.doMock('@/components/layout/ScreenHeaderContext', () => ({ useScreenHeader: (value: unknown) => value }))
  jest.doMock('@/components/ui/ScreenHeader', () => ({ header }: {
    header: { primaryAction: { label: string; disabled?: boolean; onPress: () => void; testID: string } }
  }) => {
    const { label, disabled, onPress, testID } = header.primaryAction
    return require('react').createElement('button', { 'data-testid': testID, disabled, onClick: onPress }, label)
  })
  for (const module of ['@/components/ui/SafetyNotice', '@/components/trips/PublicTripCard']) {
    jest.doMock(module, () => () => null)
  }
  jest.doMock('@/components/trips/PublicTripFilters', () => (props: { onChange: (filters: { region: string }) => void }) =>
    require('react').createElement('button', { 'data-testid': 'catalog-filter-mock', onClick: () => props.onChange({ region: 'missing' }) }, 'Filter'))
  jest.doMock('@/components/ui/EmptyState', () => (props: {
    testID: string; title: string; description?: string; action?: { testID: string; onPress: () => void; label: string; disabled?: boolean }
  }) =>
    require('react').createElement('div', { 'data-testid': props.testID },
      props.title, props.description,
      props.action ? require('react').createElement('button', {
        'data-testid': props.action.testID, onClick: props.action.onPress, disabled: props.action.disabled,
      }, props.action.label) : null))
  jest.doMock('@playwright/test', () => ({ expect: jest.fn() }))
  jest.doMock('../../../e2e/helpers/navigation', () => ({ gotoWithRetry: jest.fn(), preacceptCookies: jest.fn() }))
  ReactActual = require('react')
  ;({ createRoot } = require('react-dom/client'))
  Catalog = require('@/components/trips/PublicTripsCatalog').default
  PublicTripFilters = jest.requireActual('@/components/trips/PublicTripFilters').default
  webStyleSheet = jest.requireActual('react-native-web').StyleSheet
  budgetHelpers = require('../../../e2e/helpers/mobileScreenBudget')
})

const trip = { id: 1, title: 'Minsk', description: '', region: 'Minsk', tripType: 'car', organizer: { name: 'Julia' }, startDate: '2026-10-10', featured: false } as PublicTrip
let container: HTMLDivElement
let root: Root
beforeEach(() => {
  mockCatalogWidth = 390
  mockPush.mockClear()
  mockAuth = { authReady: true, isAuthenticated: false }
  mockResult = { data: [trip], isPending: false, isLoading: false, isError: false }
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(async () => {
  await ReactActual.act(async () => root.unmount())
  container.remove()
})

const metrics = (): ScreenMetrics => ({
  screen: 'trips', path: '/trips', viewport: '390x844', theme: 'light',
  firstContentTopRatio: null, pinnedChromeRatio: null, titleOccurrences: 1,
  searchboxCount: container.querySelectorAll('input[role="searchbox"]').length,
  publicTripsUnfilteredEmpty: budgetHelpers.isPublicTripsUnfilteredEmpty(container),
  ctaOccluded: false, darkBottomMatchesTheme: null, unlabeledInteractive: 0,
  emptyCtaDockGap: null, brandRowVisible: false,
})

it('renders actual web filters without registering the native-only trigger and modal styles', async () => {
  const createStyles = jest.spyOn(webStyleSheet, 'create')
  const onChange = jest.fn()
  try {
    await ReactActual.act(async () => root.render(ReactActual.createElement(PublicTripFilters, {
      trips: [trip], value: {}, onChange,
    })))

    const styleDefinitions = createStyles.mock.calls.map(([styles]) => styles)
      .find((styles) => 'selectWrap' in styles)
    expect(styleDefinitions).toMatchObject({ selectWrap: { width: 138 }, resetButton: { minHeight: 44 } })
    expect(styleDefinitions).not.toHaveProperty('nativeSelect')
    expect(styleDefinitions).not.toHaveProperty('modalSheet')
    expect(styleDefinitions).not.toHaveProperty('optionRow')
    const region = container.querySelector<HTMLSelectElement>('select[data-testid="trip-filter-region"]')!
    expect(Array.from(region.options, (option) => option.value)).toEqual(['', 'Minsk'])
    await ReactActual.act(async () => {
      region.value = 'Minsk'
      region.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(onChange).toHaveBeenCalledWith({ region: 'Minsk' })
  } finally {
    createStyles.mockRestore()
  }
})

it('actual populated catalog requires its RNW input role: removal fails and restoration passes', async () => {
  await ReactActual.act(async () => root.render(ReactActual.createElement(Catalog)))
  const input = container.querySelector<HTMLInputElement>('[data-testid="public-trips-search-input"]')!
  expect(input).not.toBeNull()
  expect(input.getAttribute('aria-label')).toBeTruthy()
  expect(container.querySelector('[data-testid="public-trips-controls-scroll"]')).not.toBeNull()
  expect(metrics().publicTripsUnfilteredEmpty).toBe(false)
  expect(metrics().searchboxCount).toBe(1)
  expect(budgetHelpers.assertWithinBudget(metrics(), budgetHelpers.MOBILE_SCREEN_BUDGET.trips)).toEqual([])
  input.removeAttribute('role')
  expect(metrics().publicTripsUnfilteredEmpty).toBe(false)
  expect(container.querySelector('[data-testid="public-trips-create-listing"]')).toBeNull()
  expect(budgetHelpers.assertWithinBudget(metrics(), budgetHelpers.MOBILE_SCREEN_BUDGET.trips).join()).toContain('searchboxCount ожидалось 1, стало 0')
  input.setAttribute('role', 'searchbox')
  expect(budgetHelpers.assertWithinBudget(metrics(), budgetHelpers.MOBILE_SCREEN_BUDGET.trips)).toEqual([])
})

it.each([[390, true], [402, true], [1280, false]])('uses only local compact catalog spacing at %ipx', async (width, compact) => {
  mockCatalogWidth = width
  await ReactActual.act(async () => root.render(ReactActual.createElement(Catalog)))
  const scroll = container.querySelector('[data-testid="public-trips-catalog"]')!
  const content = scroll.firstElementChild!
  const inner = content.firstElementChild!
  const declared = (node: Element) => {
    const sheet = (webStyleSheet as unknown as { getSheet: () => { textContent: string } }).getSheet().textContent
    return Array.from(node.classList).map(name => sheet.match(new RegExp(`\\.${name}\\{([^}]*)\\}`))?.[1] ?? '').join('') + (node.getAttribute('style') ?? '')
  }
  expect(declared(content)).toContain('padding:16px')
  if (compact) expect(declared(content)).toContain('padding-top:8px')
  else expect(declared(content)).not.toContain('padding-top:8px')
  expect(declared(inner)).toContain(`gap:${compact ? 8 : 12}px`)
  expect(container.querySelector<HTMLInputElement>('[data-testid="public-trips-search-input"]')).not.toBeNull()
  expect(accountHint()).not.toBeNull()
  expect(organizer()).not.toBeNull()
  expect(Boolean(container.querySelector('[data-testid="public-trips-controls-scroll"]'))).toBe(compact)
  const grid = container.querySelector('[data-screen-content="first"]')!
  expect(declared(grid)).toMatch(/gap:\s*12px/)
  expect(declared(container.querySelector('[data-testid="public-trips-search"]')!)).toContain('min-height:44px')
})

it('actual resolved unfiltered empty catalog omits controls and proves the zero-field state', async () => {
  mockResult.data = []
  await ReactActual.act(async () => root.render(ReactActual.createElement(Catalog)))
  expect(metrics()).toMatchObject({ publicTripsUnfilteredEmpty: true, searchboxCount: 0 })
  expect(budgetHelpers.assertWithinBudget(metrics(), budgetHelpers.MOBILE_SCREEN_BUDGET.trips)).toEqual([])
  expect(container.querySelector('[data-testid="public-trips-organize-account-hint"]')).not.toBeNull()
  expect(listing()).not.toBeNull()
  expect(container.textContent).toContain('tripsStatic:publicCatalog.empty.title')
  expect(container.textContent).toContain('tripsStatic:publicCatalog.empty.description')
  expect(listing().textContent).toContain('tripsStatic:publicCatalog.empty.createListing')
  await ReactActual.act(async () => listing().click())
  expect(mockPush.mock.calls).toEqual([['/trips/plan/create?planner_source=navigation']])
})

const listing = () => container.querySelector<HTMLButtonElement>('[data-testid="public-trips-create-listing"]')!
const organizer = () => container.querySelector<HTMLButtonElement>('[data-testid="public-trips-organize"]')!
const accountHint = () => container.querySelector('[data-testid="public-trips-organize-account-hint"]')

it('enables organizer navigation only after a resolved guest can see the account requirement', async () => {
  mockAuth = { authReady: false, isAuthenticated: false }
  mockResult.data = []
  await ReactActual.act(async () => root.render(ReactActual.createElement(Catalog)))
  expect(accountHint()).toBeNull()
  expect(organizer().disabled).toBe(true)
  expect(listing().disabled).toBe(true)
  await ReactActual.act(async () => {
    organizer().click()
    listing().click()
  })
  expect(mockPush).not.toHaveBeenCalled()

  await ReactActual.act(async () => {
    mockAuth = { authReady: true, isAuthenticated: false }
    authListeners.forEach((listener) => listener())
  })
  expect(accountHint()).not.toBeNull()
  expect(organizer().disabled).toBe(false)
  expect(listing().disabled).toBe(false)
  await ReactActual.act(async () => {
    organizer().click()
    listing().click()
  })
  expect(mockPush.mock.calls).toEqual([
    ['/trips/plan/create?planner_source=navigation'],
    ['/trips/plan/create?planner_source=navigation'],
  ])
})

it('opens the organizer for a signed-in user from the empty state without a guest hint', async () => {
  mockResult.data = []
  mockAuth = { authReady: true, isAuthenticated: true }
  await ReactActual.act(async () => root.render(ReactActual.createElement(Catalog)))
  expect(accountHint()).toBeNull()
  expect(organizer().disabled).toBe(false)
  expect(listing().disabled).toBe(false)
  await ReactActual.act(async () => listing().click())
  expect(mockPush.mock.calls).toEqual([['/trips/plan/create?planner_source=navigation']])
})

it.each([
  ['fetching pending', { data: undefined, isPending: true, isLoading: true, isError: false }],
  ['idle pending', { data: undefined, isPending: true, isLoading: false, isError: false }],
  ['error', { data: undefined, isPending: false, isLoading: false, isError: true }],
] as const)('does not exempt the actual %s catalog', async (_state, result) => {
  mockResult = result
  await ReactActual.act(async () => root.render(ReactActual.createElement(Catalog)))
  expect(container.querySelector('[data-testid="public-trips-loading"]') !== null).toBe(result.isPending)
  expect(metrics().publicTripsUnfilteredEmpty).toBe(false)
  expect(container.querySelector('[data-testid="public-trips-create-listing"]')).toBeNull()
  expect(budgetHelpers.assertWithinBudget(metrics(), budgetHelpers.MOBILE_SCREEN_BUDGET.trips).join()).toContain('searchboxCount ожидалось 1, стало 0')
})

it('actual filtered empty results retain the search and cannot claim the no-controls exception', async () => {
  await ReactActual.act(async () => root.render(ReactActual.createElement(Catalog)))
  mockResult.data = []
  await ReactActual.act(async () => container.querySelector<HTMLButtonElement>('[data-testid="catalog-filter-mock"]')!.click())
  expect(container.querySelector('[data-testid="public-trips-reset-empty"]')).not.toBeNull()
  expect(container.querySelector('[data-testid="public-trips-create-listing"]')).toBeNull()
  expect(container.textContent).not.toContain('tripsStatic:publicCatalog.empty.description')
  expect(metrics()).toMatchObject({ publicTripsUnfilteredEmpty: false, searchboxCount: 1 })
  expect(budgetHelpers.assertWithinBudget(metrics(), budgetHelpers.MOBILE_SCREEN_BUDGET.trips)).toEqual([])
})
