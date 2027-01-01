import React from 'react'
import { Platform, StyleSheet } from 'react-native'
import { fireEvent, render } from '@testing-library/react-native'

import { BottomChromeInsetProvider, webBottomChromeInset } from '@/components/layout/bottomChromeInset'
import { BOTTOM_DOCK_HEIGHT } from '@/components/layout/bottomDockItemDefs'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import type { UserPointsGeocodeState } from '@/components/UserPoints/useUserPointsGeocode'

jest.mock('@/hooks/useSafeAreaInsetsSafe', () => ({
  useSafeAreaInsetsSafe: () => ({ top: 0, bottom: 34, left: 0, right: 0 }),
}))

jest.mock('@/components/UserPoints/UserPointsMap', () => {
  const { View } = require('react-native')
  return { UserPointsMap: () => <View testID="mock-userpoints-map" /> }
})
jest.mock('@/i18n', () => ({
  ...jest.requireActual('@/i18n'),
  translate: (key: string, params?: { query?: string }) => (params?.query ? `${key}:${params.query}` : key),
}))

const { UserPointsMapCanvas } = require('@/components/UserPoints/UserPointsMapCanvas')

const geocodeState = (overrides: Partial<UserPointsGeocodeState> = {}): UserPointsGeocodeState => ({
  marker: null,
  query: 'Минск',
  status: 'idle',
  canLookup: true,
  failure: null,
  coolingDown: false,
  request: jest.fn(),
  retry: jest.fn(),
  ...overrides,
})

const props = (geocode?: UserPointsGeocodeState) => ({
  styles: { mapInner: {}, locateFab: {}, locateFabDisabled: {} },
  colors: { text: '#000' },
  points: [],
  currentLocation: null,
  searchMarker: null,
  geocode,
  routeLines: [],
  pendingMarker: null,
  pendingMarkerColor: '#000',
  isLoading: false,
  isLocating: false,
  onLocateMe: jest.fn(),
  onMapUiApiReady: jest.fn(),
})

// #4449: поиск места на карте «Моих точек» — по кнопке; отказ шлюза виден с повтором.
describe('UserPointsMapCanvas: поиск места на карте', () => {
  it('пустая коллекция предлагает «Найти на карте» и ищет только по нажатию', async () => {
    const request = jest.fn()
    const view = await render(<UserPointsMapCanvas {...props(geocodeState({ request }))} />)
    expect(view.getByText('map:addressSearch.mapLookup.action:Минск')).toBeTruthy()
    expect(request).not.toHaveBeenCalled()
    await fireEvent.press(view.getByTestId('userpoints-geocode-request'))
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('показывает «ищем» и «не нашли»', async () => {
    const pending = await render(<UserPointsMapCanvas {...props(geocodeState({ status: 'pending' }))} />)
    expect(pending.getByText('map:addressSearch.mapLookup.pending:Минск')).toBeTruthy()
    const empty = await render(<UserPointsMapCanvas {...props(geocodeState({ status: 'empty' }))} />)
    expect(empty.getByText('map:addressSearch.mapLookup.empty:Минск')).toBeTruthy()
  })

  it('показывает текст лимита и повторяет по кнопке; в паузе кнопка недоступна', async () => {
    const retry = jest.fn()
    const view = await render(<UserPointsMapCanvas {...props(geocodeState({ status: 'error', failure: 'limited', retry }))} />)
    expect(view.getByTestId('userpoints-geocode-failure')).toBeTruthy()
    expect(view.getByText('map:addressSearch.failure.limited')).toBeTruthy()
    await fireEvent.press(view.getByTestId('userpoints-geocode-retry'))
    expect(retry).toHaveBeenCalledTimes(1)

    const coolingRetry = jest.fn()
    const cooling = await render(
      <UserPointsMapCanvas {...props(geocodeState({ status: 'error', failure: 'limited', coolingDown: true, retry: coolingRetry }))} />,
    )
    await fireEvent.press(cooling.getByTestId('userpoints-geocode-retry'))
    expect(coolingRetry).not.toHaveBeenCalled()
  })

  // #5407: резерв берётся из настоящего bottomChromeInset — мок примитива скрыл бы расхождение.
  it.each([
    ['замер дока', 'android', 90, 90 + DESIGN_TOKENS.spacing.lg],
    ['замера ещё нет', 'ios', null, BOTTOM_DOCK_HEIGHT + 34 + DESIGN_TOKENS.spacing.lg],
    ['док скрыт', 'android', 0, DESIGN_TOKENS.spacing.lg],
    ['web', 'web', null, webBottomChromeInset(DESIGN_TOKENS.spacing.lg)],
  ] as const)('кнопка «Моё местоположение» стоит над доком: %s', async (_case, os, measuredHeight, bottom) => {
    const originalOS = Platform.OS
    ;(Platform as { OS: string }).OS = os
    try {
      const view = await render(
        <BottomChromeInsetProvider measuredHeight={measuredHeight}>
          <UserPointsMapCanvas {...props(geocodeState())} />
        </BottomChromeInsetProvider>,
      )
      const locate = view.getByLabelText('map:components.UserPoints.PointsListGrid.moe_mestopolozhenie_852e92f2')
      const style = typeof locate.props.style === 'function' ? locate.props.style({ pressed: false }) : locate.props.style
      expect(StyleSheet.flatten(style).bottom).toBe(bottom)
    } finally {
      ;(Platform as { OS: string }).OS = originalOS
    }
  })

  it('найдено, нечего искать или без геокода — плашки нет', async () => {
    const found = await render(<UserPointsMapCanvas {...props(geocodeState({ status: 'found' }))} />)
    expect(found.queryByTestId('userpoints-geocode-prompt')).toBeNull()
    expect(found.queryByTestId('userpoints-geocode-failure')).toBeNull()
    const nothing = await render(<UserPointsMapCanvas {...props(geocodeState({ canLookup: false }))} />)
    expect(nothing.queryByTestId('userpoints-geocode-prompt')).toBeNull()
    const withoutGeocode = await render(<UserPointsMapCanvas {...props()} />)
    expect(withoutGeocode.queryByTestId('userpoints-geocode-failure')).toBeNull()
  })
})
