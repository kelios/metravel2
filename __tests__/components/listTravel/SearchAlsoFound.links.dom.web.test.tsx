import type { Root } from 'react-dom/client'

// #3667: «Все квесты в городе», «Все места» и превью мест были `<div role="link">`
// без href — Enter не переходил, новая вкладка не открывалась. #3666: превью
// места вело на `/places?q=<название статьи>`, и разные точки открывали один список.
let ReactActual: typeof import('react')
let createRoot: typeof import('react-dom/client').createRoot
let SearchAlsoFound: typeof import('@/components/listTravel/SearchAlsoFound').default
const mockPush = jest.fn()

const legacyPoint = (id: string, address: string, category: string) => ({
  id,
  placeId: undefined,
  title: 'Польское Камино: Краков — Ченстохова',
  address,
  category,
  country: 'Польша',
  latNumber: 50.05,
  lngNumber: 19.94,
  urlTravel: '/travels/polskoe-kamino',
  travelId: 42,
})

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@expo/vector-icons/Feather', () => {
    const React = require('react')
    return ({ name }: { name: string }) => React.createElement('span', null, name)
  })
  jest.doMock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }))
  jest.doMock('@/components/quests/QuestForCityCard', () => ({ __esModule: true, default: () => null }))
  jest.doMock('@/hooks/useTheme', () => ({
    useThemedColors: () => require('@/constants/designSystem').getThemedColors(false),
  }))
  ReactActual = require('react')
  ;({ createRoot } = require('react-dom/client'))
  SearchAlsoFound = require('@/components/listTravel/SearchAlsoFound').default
})

describe('SearchAlsoFound links on web (#3667, #3666)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(async () => {
    mockPush.mockClear()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await ReactActual.act(async () => root.render(ReactActual.createElement(SearchAlsoFound, {
      query: 'Kraków',
      quests: [{ id: 'q1', title: 'Quest', cityName: 'Kraków' }] as never,
      questsTotal: 14,
      questCityName: 'Kraków',
      questCitySegment: 'krakow',
      places: [
        legacyPoint('river-1', 'Висла, Краков, Малопольское воеводство, Польша', 'Река'),
        legacyPoint('restaurant-2', 'Pod Wawelem, Краков, Польша', 'Ресторан'),
      ] as never,
      placesTotal: 16,
    })))
  })

  afterEach(async () => {
    await ReactActual.act(async () => root.unmount())
    container.remove()
  })

  const link = (testID: string) => container.querySelector<HTMLAnchorElement>(`[data-testid="${testID}"]`)!

  it('renders every known destination as a real anchor with its own address', () => {
    expect(link('search-also-found-quests-all').tagName).toBe('A')
    expect(link('search-also-found-quests-all').getAttribute('href')).toBe('/quests/krakow')
    expect(link('search-also-found-places-all').getAttribute('href')).toBe('/places?q=Krak%C3%B3w')

    const river = new URL(link('search-also-found-place-river-1').href)
    const restaurant = new URL(link('search-also-found-place-restaurant-2').href)
    expect(river.pathname).toBe('/map')
    expect(river.searchParams.get('placeId')).toBe('river-1')
    expect(river.searchParams.get('focusPlace')).toBe('1')
    expect(restaurant.searchParams.get('placeId')).toBe('restaurant-2')
    expect(river.href).not.toBe(restaurant.href)
  })

  it('names the point itself, not the parent article', () => {
    expect(link('search-also-found-place-river-1').textContent).toContain('Висла')
    expect(link('search-also-found-place-restaurant-2').textContent).toContain('Pod Wawelem')
    expect(link('search-also-found-place-river-1').getAttribute('aria-label')).toBe('Висла, Река · Польша')
    expect(container.textContent).not.toContain('Польское Камино')
  })

  it('navigates inside the app on a plain click and leaves modified clicks to the browser', async () => {
    const anchor = link('search-also-found-quests-all')
    const plain = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
    await ReactActual.act(async () => { anchor.dispatchEvent(plain) })
    expect(plain.defaultPrevented).toBe(true)
    expect(mockPush).toHaveBeenLastCalledWith('/quests/krakow')

    mockPush.mockClear()
    const newTab = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ctrlKey: true })
    await ReactActual.act(async () => { anchor.dispatchEvent(newTab) })
    expect(newTab.defaultPrevented).toBe(false)
    expect(mockPush).not.toHaveBeenCalled()
  })
})
