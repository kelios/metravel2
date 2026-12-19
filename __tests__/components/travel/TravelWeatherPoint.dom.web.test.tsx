import type React from 'react'
import type { Travel } from '@/types/types'
let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let WeatherBlock: typeof import('@/components/travel/details/sections/TravelWeatherBlock').TravelWeatherBlock
let toWeatherPoints: typeof import('@/components/travel/details/sections/TravelWeatherBlock').toWeatherPoints

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ createElement } = require('react'))
  testDom = require('@testing-library/react/pure')
  ;({ TravelWeatherBlock: WeatherBlock, toWeatherPoints } = require('@/components/travel/details/sections/TravelWeatherBlock.tsx'))
})

afterEach(() => testDom.cleanup())

jest.mock('@/utils/isWebAutomation', () => ({ isWebAutomation: false }))
jest.mock('@/components/home/WeatherWidget', () => ({
  __esModule: true,
  default: function WeatherForPoint({ points, routeForecast }: { points: { coord: string }[]; routeForecast: { kind: string; pointNumber: number } }) {
    const React = require('react')
    const [initialCoord] = React.useState(points.map(point => point.coord).join(';'))
    return React.createElement('output', { 'data-kind': routeForecast.kind, 'data-point': routeForecast.pointNumber }, initialCoord)
  },
}))

const props = {
  colors: { text: '#123', textMuted: '#456', surface: '#eee', border: '#ccc' },
  styles: {},
  setWeatherVisible: jest.fn(),
  weatherVisible: true,
}

it('hands only the selected point to the forecast and resets selection for a new route', async () => {
  const travel = {
    id: 1,
    travelAddress: [{ id: 1, coords: '53,24', name: 'Желудок' }, { id: 2, coords: '53,30', name: 'Быховский замок' }],
  } as Travel
  const { fireEvent, render, screen } = testDom
  const { rerender } = render(createElement(WeatherBlock, { ...props, travel }))
  const select = screen.getByRole('combobox', { name: 'Точка прогноза' })
  expect(await screen.findByText('53,24')).toBeTruthy()
  fireEvent.change(select, { target: { value: '1' } })
  const forecast = await screen.findByText('53,30')
  expect(forecast.getAttribute('data-kind')).toBe('selected')
  expect(forecast.getAttribute('data-point')).toBe('2')
  expect(screen.queryByText('53,24')).toBeNull()
  rerender(createElement(WeatherBlock, { ...props, travel: { ...travel, id: 2 } }))
  expect(await screen.findByText('53,24')).toBeTruthy()
})

it('discards the forecast subtree when the same selected index receives new coordinates', async () => {
  const travel = {
    id: 1,
    travelAddress: [{ id: 1, coords: '53,24', name: 'Krakowska' }, { id: 2, coords: '53,30', name: 'Górka' }],
  } as Travel
  const { fireEvent, render, screen } = testDom
  const { rerender } = render(createElement(WeatherBlock, { ...props, travel }))
  fireEvent.change(screen.getByRole('combobox', { name: 'Точка прогноза' }), { target: { value: '1' } })
  expect(await screen.findByText('53,30')).toBeTruthy()

  const refreshed = { ...travel, travelAddress: [travel.travelAddress![0], { id: 2, coords: '53,31', name: 'Górka' }] } as Travel
  rerender(createElement(WeatherBlock, { ...props, travel: refreshed }))

  expect(screen.queryByText('53,30')).toBeNull()
  expect(screen.queryByRole('alert')).toBeNull()
  expect((await screen.findByText('53,31')).getAttribute('data-point')).toBe('2')
})

it('does not show a selector for a single point', async () => {
  const travel = { id: 1, travelAddress: [{ id: 1, coords: '53,24', name: 'Желудок' }] } as Travel
  const { render, screen } = testDom
  render(createElement(WeatherBlock, { ...props, travel }))
  expect(await screen.findByText('53,24')).toBeTruthy()
  expect(screen.queryByRole('combobox')).toBeNull()
})

it('ignores malformed coordinates and takes a valid stop name when legacy address is not text', () => {
  const travelAddress = [
    { id: 1, coord: '53;24', address: { label: 'legacy' }, name: ' Желудок ' },
    { id: 2, coords: '101,30', name: 'Invalid latitude' },
    { id: 3, lat: 53, lng: 30, address: ' Быховский замок ', name: 'Fallback' },
    'not a coordinate',
  ]
  expect(toWeatherPoints(travelAddress)).toEqual([
    { coord: '53,24', address: 'Желудок' },
    { coord: '53,30', address: 'Быховский замок' },
  ])
})
