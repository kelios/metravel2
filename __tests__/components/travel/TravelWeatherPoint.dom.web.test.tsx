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
  default: ({ points }: { points: { coord: string }[] }) => require('react').createElement('output', null, points.map(point => point.coord).join(';')),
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
  expect(await screen.findByText('53,30')).toBeTruthy()
  expect(screen.queryByText('53,24')).toBeNull()
  rerender(createElement(WeatherBlock, { ...props, travel: { ...travel, id: 2 } }))
  expect(await screen.findByText('53,24')).toBeTruthy()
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
