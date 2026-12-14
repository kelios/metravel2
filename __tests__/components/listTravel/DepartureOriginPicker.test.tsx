import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { StyleSheet } from 'react-native'

import CatalogControlsRow from '@/components/listTravel/CatalogControlsRow'
import DepartureOriginPicker from '@/components/listTravel/DepartureOriginPicker'
import { DepartureOriginChoiceContext } from '@/components/listTravel/departureOriginChoiceContext'
import { useDepartureOriginStore } from '@/stores/departureOriginStore'

const mockRequest = jest.fn()
let mockSearch: { status: string | null; results: Array<{ id: string; label: string; lat: number; lng: number }> } = {
  status: null,
  results: [],
}

jest.mock('@/hooks/map/useMapCitySearch', () => ({
  useMapCitySearch: () => ({
    ...mockSearch,
    request: mockRequest,
    retry: jest.fn(),
    select: jest.fn(),
    coolingDown: false,
  }),
}))

describe('DepartureOriginPicker (#3567)', () => {
  beforeEach(async () => {
    mockRequest.mockClear()
    mockSearch = { status: null, results: [] }
    await act(() => useDepartureOriginStore.getState().setOrigin(null))
  })

  // #3918: таблетка не растягивается в колонке карты, но внешний блок не
  // перебивает выравнивание родителя — на главной она остаётся по центру.
  it('свёрнутая таблетка держит выравнивание, заданное родителем', async () => {
    const screen = await render(<DepartureOriginPicker />)
    const host = screen.getByTestId('departure-origin-picker')
    expect(StyleSheet.flatten(host.props.style).alignSelf).toBeUndefined()
    const pill = host.children[0]
    expect(typeof pill === 'string' ? null : StyleSheet.flatten(pill.props.style).alignSelf).toBe('flex-start')
  })

  // Редактор — одна строка: поле, лента подсказок, «Отмена»; пояснение и
  // «Часто выбирают» не занимают своих строк, а озвучиваются.
  it('открытый редактор — одна строка без строк-пояснений', async () => {
    const screen = await render(<DepartureOriginPicker />)
    await fireEvent.press(screen.getByTestId('departure-origin-choose'))
    const panel = screen.getByTestId('departure-origin-editor')
    expect(StyleSheet.flatten(panel.props.style).flexDirection).toBe('row')
    expect(screen.queryByText(/считаем расстояния/)).toBeNull()
    expect(screen.queryByText('Часто выбирают:')).toBeNull()
    expect(screen.getByTestId('departure-origin-input').props.accessibilityHint).toMatch(/считаем расстояния/)
    const strip = screen.getByTestId('departure-origin-suggestions')
    expect(strip.props.accessibilityLabel).toBe('Часто выбирают:')
    expect(strip.props.role).toBe('group')
    // На узком экране лента не уступает всю строку полю: обе сжимаются от базы.
    expect(StyleSheet.flatten(strip.props.style)).toMatchObject({ flexGrow: 1, flexShrink: 1, flexBasis: 160 })
    expect(StyleSheet.flatten(screen.getByTestId('departure-origin-input').props.style)).toMatchObject({ flexShrink: 1, minWidth: 120 })
  })

  it('в ряду каталога открытый редактор занимает всю строку, закрытый — нет', async () => {
    const screen = await render(<CatalogControlsRow origin={<DepartureOriginPicker />} />)
    const slotBasis = () => StyleSheet.flatten(screen.getByTestId('catalog-controls-origin').props.style).flexBasis
    expect(slotBasis()).toBeUndefined()
    await fireEvent.press(screen.getByTestId('departure-origin-choose'))
    expect(slotBasis()).toBe('100%')
    await fireEvent.press(screen.getByTestId('departure-origin-cancel'))
    expect(slotBasis()).toBeUndefined()
  })

  it('выбор города пишет короткое имя и координаты, без текстового фильтра мест', async () => {
    mockSearch = { status: 'idle', results: [] }
    const screen = await render(<DepartureOriginPicker />)
    await fireEvent.press(screen.getByTestId('departure-origin-choose'))
    await fireEvent.changeText(screen.getByTestId('departure-origin-input'), 'Kraków')
    await fireEvent.press(screen.getByTestId('departure-origin-search'))
    expect(mockRequest).toHaveBeenCalledTimes(1)

    mockSearch = {
      status: 'settled',
      results: [{ id: '1:50.06,19.94', label: 'Kraków, województwo małopolskie, Polska', lat: 50.06, lng: 19.94 }],
    }
    // Компонент в memo: ответ геокодера приходит новым рендером, его даёт ввод.
    await fireEvent.changeText(screen.getByTestId('departure-origin-input'), 'Kraków ')
    // #3918: подпись ответа геокодера — «город, страна», без воеводства и индекса.
    expect(screen.getByText('Kraków, Polska')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('departure-origin-result-0'))

    expect(useDepartureOriginStore.getState().origin).toEqual({ name: 'Kraków', lat: 50.06, lng: 19.94 })
    expect(screen.getByTestId('departure-origin-name').props.children).toBe('Kraków')
  })

  it('пустое поле сразу предлагает популярные города, ввод сужает их без геокодера (#3918)', async () => {
    mockSearch = { status: null, results: [] }
    const screen = await render(<DepartureOriginPicker />)
    await fireEvent.press(screen.getByTestId('departure-origin-choose'))
    expect(screen.getByTestId('departure-origin-suggestion-minsk')).toBeTruthy()
    expect(screen.getByTestId('departure-origin-suggestion-krakow')).toBeTruthy()

    await fireEvent.changeText(screen.getByTestId('departure-origin-input'), 'кра')
    expect(screen.getByTestId('departure-origin-suggestion-krakow')).toBeTruthy()
    expect(screen.queryByTestId('departure-origin-suggestion-minsk')).toBeNull()
    expect(screen.getByText('Краков, Польша')).toBeTruthy()

    await fireEvent.press(screen.getByTestId('departure-origin-suggestion-krakow'))
    expect(mockRequest).not.toHaveBeenCalled()
    expect(useDepartureOriginStore.getState().origin).toEqual({ name: 'Краков', lat: 50.0614, lng: 19.9366 })
    expect(screen.getByTestId('departure-origin-name').props.children).toBe('Краков')
  })

  it('Enter выбирает первую подсказку, а без совпадений идёт в геокодер (#3918)', async () => {
    mockSearch = { status: 'idle', results: [] }
    const screen = await render(<DepartureOriginPicker />)
    await fireEvent.press(screen.getByTestId('departure-origin-choose'))
    await fireEvent.changeText(screen.getByTestId('departure-origin-input'), 'Гиссен')
    await fireEvent(screen.getByTestId('departure-origin-input'), 'submitEditing')
    expect(mockRequest).toHaveBeenCalledTimes(1)
    expect(useDepartureOriginStore.getState().origin).toBeNull()

    await fireEvent.changeText(screen.getByTestId('departure-origin-input'), 'vilni')
    await fireEvent(screen.getByTestId('departure-origin-input'), 'submitEditing')
    expect(mockRequest).toHaveBeenCalledTimes(1)
    expect(useDepartureOriginStore.getState().origin).toEqual({ name: 'Вильнюс', lat: 54.6872, lng: 25.2797 })
  })

  it('в каталоге выбор города сообщает каталогу, чтобы тот включил «Ближе · <город>» (#3918)', async () => {
    const onCatalogChoice = jest.fn()
    const screen = await render(
      <DepartureOriginChoiceContext.Provider value={onCatalogChoice}>
        <DepartureOriginPicker />
      </DepartureOriginChoiceContext.Provider>,
    )
    await fireEvent.press(screen.getByTestId('departure-origin-choose'))
    await fireEvent.press(screen.getByTestId('departure-origin-suggestion-brest'))
    expect(onCatalogChoice).toHaveBeenCalledTimes(1)
    expect(onCatalogChoice).toHaveBeenCalledWith('choose')
  })

  it('свой обработчик выбора (карта) не трогает сортировку каталога', async () => {
    const onCatalogChoice = jest.fn()
    const onChoose = jest.fn()
    const screen = await render(
      <DepartureOriginChoiceContext.Provider value={onCatalogChoice}>
        <DepartureOriginPicker onChoose={onChoose} />
      </DepartureOriginChoiceContext.Provider>,
    )
    await fireEvent.press(screen.getByTestId('departure-origin-choose'))
    await fireEvent.press(screen.getByTestId('departure-origin-suggestion-brest'))
    expect(onChoose).toHaveBeenCalledWith(expect.objectContaining({ label: 'Брест', lat: 52.0976, lng: 23.7341 }))
    expect(onCatalogChoice).not.toHaveBeenCalled()
  })

  it('«Убрать» снимает выбор', async () => {
    await act(() => useDepartureOriginStore.getState().setOrigin({ name: 'Kraków', lat: 50.06, lng: 19.94 }))
    const onCatalogChoice = jest.fn()
    const screen = await render(
      <DepartureOriginChoiceContext.Provider value={onCatalogChoice}>
        <DepartureOriginPicker />
      </DepartureOriginChoiceContext.Provider>,
    )
    await fireEvent.press(screen.getByTestId('departure-origin-clear'))
    expect(onCatalogChoice).toHaveBeenCalledWith('clear')
    expect(useDepartureOriginStore.getState().origin).toBeNull()
    expect(screen.getByTestId('departure-origin-choose')).toBeTruthy()
  })

  it('пустой ответ геокодера объясняет, что город не найден', async () => {
    mockSearch = { status: 'settled', results: [] }
    const screen = await render(<DepartureOriginPicker />)
    await fireEvent.press(screen.getByTestId('departure-origin-choose'))
    expect(screen.getByText(/не нашёлся/)).toBeTruthy()
  })

  it('после ошибки геокодера повтор — только «Повторить», без мёртвой кнопки поиска (#3918)', async () => {
    mockSearch = { status: 'error', results: [] }
    const screen = await render(<DepartureOriginPicker />)
    await fireEvent.press(screen.getByTestId('departure-origin-choose'))
    await fireEvent.changeText(screen.getByTestId('departure-origin-input'), 'Гиссен')
    expect(screen.getByTestId('departure-origin-retry')).toBeTruthy()
    expect(screen.queryByTestId('departure-origin-search')).toBeNull()
  })

  it('opens the mounted editor on request and keeps the selected city on cancel', async () => {
    const origin = { name: 'Брест', lat: 52.0976, lng: 23.7341 }
    await act(() => useDepartureOriginStore.getState().setOrigin(origin))
    const handled = jest.fn()
    const view = await render(<DepartureOriginPicker openRequested onOpenRequestHandled={handled} />)

    expect(view.getByTestId('departure-origin-input').props.autoFocus).toBe(true)
    expect(handled).toHaveBeenCalledTimes(1)
    await view.rerender(<DepartureOriginPicker onOpenRequestHandled={handled} />)
    await fireEvent.press(view.getByTestId('departure-origin-cancel'))
    expect(view.queryByTestId('departure-origin-input')).toBeNull()
    expect(useDepartureOriginStore.getState().origin).toEqual(origin)
  })
})
