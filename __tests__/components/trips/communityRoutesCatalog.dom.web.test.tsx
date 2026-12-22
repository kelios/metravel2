import type { CommunityTripsFilters } from '@/api/plannedTrips'

it('renders a single H1 and six accessible toggle buttons, updates the actual query contract', async () => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@/hooks/useTheme', () => ({
    useThemedColors: () => require('@/constants/designSystem').getThemedColors(false),
  }))
  const useCommunityTrips = jest.fn((_filters: CommunityTripsFilters) => ({ data: [], isLoading: false, isError: false }))
  jest.doMock('@/hooks/usePlannedTripsApi', () => ({ useCommunityTrips }))
  jest.doMock('@/components/MapPage/MapIcon', () => () => null)
  jest.doMock('@/components/trips/planning/TripPlanCard', () => () => null)
  jest.doMock('@/components/ui/EmptyState', () => ({ title, description }: { title: string; description: string }) =>
    require('react').createElement('div', null, title, ' ', description))

  const ReactActual: typeof import('react') = require('react')
  const { createRoot }: typeof import('react-dom/client') = require('react-dom/client')
  const Catalog: typeof import('@/components/trips/planning/CommunityRoutesCatalog').default =
    require('@/components/trips/planning/CommunityRoutesCatalog').default
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)

  try {
    await ReactActual.act(async () => root.render(ReactActual.createElement(Catalog)))
    expect(host.querySelectorAll('h1')).toHaveLength(1)
    expect(host.querySelector('h1')?.textContent).toBe('Маршруты сообщества')
    const controls = Array.from(host.querySelectorAll<HTMLElement>('[data-testid^="community-filter-transport-"]'))
    expect(controls).toHaveLength(6)
    expect(controls.every(el => el.getAttribute('role') === 'button' && el.tabIndex === 0)).toBe(true)
    const all = controls[0], bike = controls[2]
    expect(all.getAttribute('aria-pressed')).toBe('true')
    expect(controls.filter(el => el.getAttribute('aria-pressed') === 'true')).toHaveLength(1)
    expect(useCommunityTrips).toHaveBeenLastCalledWith({})
    await ReactActual.act(async () => bike.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
    expect(bike.getAttribute('aria-pressed')).toBe('true')
    expect(all.getAttribute('aria-pressed')).toBe('false')
    expect(useCommunityTrips).toHaveBeenLastCalledWith({ transport: 'bike' })
    expect(host.textContent).toContain('Пока пусто')
    await ReactActual.act(async () => all.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
    expect(all.getAttribute('aria-pressed')).toBe('true')
    expect(bike.getAttribute('aria-pressed')).toBe('false')
    expect(useCommunityTrips).toHaveBeenLastCalledWith({})
  } finally {
    await ReactActual.act(async () => root.unmount())
    host.remove()
  }
})
