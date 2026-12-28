import React from 'react'
import * as ReactNative from 'react-native'
import { act, fireEvent, render, within } from '@testing-library/react-native'

import CatalogControlsRow from '@/components/listTravel/CatalogControlsRow'
import DepartureOriginPicker from '@/components/listTravel/DepartureOriginPicker'
import { useDepartureOriginStore } from '@/stores/departureOriginStore'

const { StyleSheet, Text } = ReactNative

jest.mock('@/hooks/map/useMapCitySearch', () => ({
  useMapCitySearch: () => ({ status: null, results: [], request: jest.fn(), retry: jest.fn(), coolingDown: false }),
}))

const slots = {
  origin: <DepartureOriginPicker />,
  filters: <Text testID="filters">Пешком</Text>,
  action: <Text testID="action">Сравнить маршруты</Text>,
  links: <Text testID="links">Места</Text>,
}
const hidden = { includeHiddenElements: true }

describe('CatalogControlsRow: одна строка управления над карточками', () => {
  beforeEach(() => useDepartureOriginStore.setState({ origin: null }))

  it('на широком экране город и действие стоят вне ленты и не прокручиваются', async () => {
    const screen = await render(<CatalogControlsRow {...slots} />)
    const rail = within(screen.getByTestId('catalog-controls-rail'))
    expect(rail.getByTestId('filters')).toBeTruthy()
    expect(rail.getByTestId('links')).toBeTruthy()
    expect(rail.queryByTestId('action')).toBeNull()
    expect(rail.queryByTestId('catalog-controls-origin')).toBeNull()
    expect(StyleSheet.flatten(screen.getByTestId('catalog-controls-row').props.style).flexWrap).toBeUndefined()
  })

  it('на телефоне всё идёт одной лентой', async () => {
    const screen = await render(<CatalogControlsRow {...slots} singleRail />)
    const rail = within(screen.getByTestId('catalog-controls-rail'))
    for (const id of ['catalog-controls-origin', 'filters', 'action', 'links']) expect(rail.getByTestId(id)).toBeTruthy()
  })

  it.each([false, true])('открытый редактор города занимает строку, соседи скрыты без размонтирования (singleRail: %s)', async (singleRail) => {
    const screen = await render(<CatalogControlsRow {...slots} singleRail={singleRail} />)
    await fireEvent.press(screen.getByTestId('departure-origin-choose'))
    expect(StyleSheet.flatten(screen.getByTestId('catalog-controls-origin').props.style).flexBasis).toBe('100%')
    for (const id of ['filters', 'action', 'links']) {
      expect(screen.queryByTestId(id)).toBeNull()
      expect(screen.getByTestId(id, hidden)).toBeTruthy()
    }
    await fireEvent.press(screen.getByTestId('departure-origin-cancel'))
    for (const id of ['filters', 'action', 'links']) expect(screen.getByTestId(id)).toBeTruthy()
  })

  it('подсказки города листаются внутри ленты: на Android внешний ряд не забирает жест', async () => {
    const screen = await render(<CatalogControlsRow {...slots} singleRail />)
    await fireEvent.press(screen.getByTestId('departure-origin-choose'))
    const strip = screen.getByTestId('departure-origin-suggestions')
    expect(strip.queryAll((node) => node.props.nestedScrollEnabled === true)).toHaveLength(1)
  })

  it.each([
    { singleRail: false, labelled: true },
    { singleRail: true, labelled: false },
  ])('подпись стоит только при выбранном городе на широком экране (singleRail: $singleRail)', async ({ singleRail, labelled }) => {
    const previous = ReactNative.useWindowDimensions()
    const windowSize = jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({ width: 1700, height: 900, scale: 1, fontScale: 1 })
    try {
      const screen = await render(<CatalogControlsRow {...slots} singleRail={singleRail} />)
      expect(screen.queryByText('Расстояния от:')).toBeNull()
      expect(screen.getByText('Откуда едем')).toBeTruthy()

      await act(async () => useDepartureOriginStore.setState({ origin: { name: 'Kraków', lat: 50.06, lng: 19.94 } }))
      await screen.rerender(<CatalogControlsRow {...slots} originChosen singleRail={singleRail} />)
      expect(screen.getByText('Kraków')).toBeTruthy()
      expect(Boolean(screen.queryByText('Расстояния от:'))).toBe(labelled)
      // Без видимой подписи её произносит имя кнопки.
      expect(Boolean(screen.queryByLabelText('Расстояния от: Kraków'))).toBe(!labelled)
    } finally {
      windowSize.mockReturnValue(previous)
    }
  })

  it('без содержимого строки нет', async () => {
    const screen = await render(<CatalogControlsRow />)
    expect(screen.queryByTestId('catalog-controls-row')).toBeNull()
  })
})
