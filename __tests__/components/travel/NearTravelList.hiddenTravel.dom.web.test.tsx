import type React from 'react'

/**
 * #4237: путешествие скрыли или сняли с публикации — /near/ отвечает 404 (#4232).
 * Ошибка запроса остаётся наблюдаемой (контракт api), а секция показывает
 * стандартное «недоступно» без кнопки повтора: повтор вернёт тот же 404.
 * Прочие ошибки — прежний текст с повтором.
 */
let createElement: typeof import('react').createElement
let renderToStaticMarkup: typeof import('react-dom/server').renderToStaticMarkup
let NearTravelList: React.ComponentType<any>
let nearError: unknown = null

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@/hooks/useNearTravelData', () => ({
    useNearTravelData: () => ({
      travelsNear: [],
      displayedTravels: [],
      mapPoints: [],
      isLoading: false,
      isMapLoading: false,
      isMapError: false,
      isError: true,
      error: nearError,
      refetchTravelsNear: jest.fn(),
      refetchMapPoints: jest.fn(),
    }),
  }))
  jest.doMock('expo-router', () => ({ router: { push: jest.fn() } }))
  jest.doMock('@/components/MapPage/TravelMap', () => ({ __esModule: true, TravelMap: () => null }))
  jest.doMock('@/components/listTravel/TravelListItem', () => ({ __esModule: true, default: () => null }))
  jest.doMock('@/components/ui/UnifiedTravelCard', () => ({ __esModule: true, default: () => null }))
  ;({ createElement } = require('react'))
  ;({ renderToStaticMarkup } = require('react-dom/server.node'))
  NearTravelList = require('@/components/travel/NearTravelList').default
})

const renderSection = (error: unknown): HTMLElement => {
  nearError = error
  const host = document.createElement('div')
  host.innerHTML = renderToStaticMarkup(
    createElement(NearTravelList, { travel: { id: 7 }, embedded: true, showHeader: false }),
  )
  return host
}

describe('NearTravelList — скрытое путешествие', () => {
  it('404 — «путешествие недоступно» без кнопки повтора', () => {
    const host = renderSection(Object.assign(new Error('HTTP 404'), { status: 404 }))

    expect(host.querySelector('[data-testid="near-travels-unavailable"]')).not.toBeNull()
    expect(host.textContent).toContain('Путешествие недоступно: его скрыли или сняли с публикации.')
    expect(host.textContent).not.toContain('Повторить')
  })

  it('прочие ошибки — прежний текст и повтор', () => {
    const host = renderSection(Object.assign(new Error('Ошибка сервера'), { status: 503 }))

    expect(host.querySelector('[data-testid="near-travels-unavailable"]')).toBeNull()
    expect(host.textContent).toContain('Ошибка сервера')
    expect(host.textContent).toMatch(/Повторить/)
  })
})
