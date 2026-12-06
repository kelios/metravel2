import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'

import DepartureOriginPicker from '@/components/listTravel/DepartureOriginPicker'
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

  it('выбор города пишет короткое имя и координаты, без текстового фильтра мест', async () => {
    mockSearch = {
      status: 'settled',
      results: [{ id: '1:50.06,19.94', label: 'Kraków, województwo małopolskie, Polska', lat: 50.06, lng: 19.94 }],
    }
    const screen = await render(<DepartureOriginPicker />)
    await fireEvent.press(screen.getByTestId('departure-origin-choose'))
    await fireEvent.changeText(screen.getByTestId('departure-origin-input'), 'Kraków')
    await fireEvent.press(screen.getByTestId('departure-origin-search'))
    expect(mockRequest).toHaveBeenCalledTimes(1)

    await fireEvent.press(screen.getByTestId('departure-origin-result-0'))

    expect(useDepartureOriginStore.getState().origin).toEqual({ name: 'Kraków', lat: 50.06, lng: 19.94 })
    expect(screen.getByTestId('departure-origin-name').props.children).toBe('Kraków')
  })

  it('«Убрать» снимает выбор', async () => {
    await act(() => useDepartureOriginStore.getState().setOrigin({ name: 'Kraków', lat: 50.06, lng: 19.94 }))
    const screen = await render(<DepartureOriginPicker />)
    await fireEvent.press(screen.getByTestId('departure-origin-clear'))
    expect(useDepartureOriginStore.getState().origin).toBeNull()
    expect(screen.getByTestId('departure-origin-choose')).toBeTruthy()
  })

  it('пустой ответ геокодера объясняет, что город не найден', async () => {
    mockSearch = { status: 'settled', results: [] }
    const screen = await render(<DepartureOriginPicker />)
    await fireEvent.press(screen.getByTestId('departure-origin-choose'))
    expect(screen.getByText(/не нашёлся/)).toBeTruthy()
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
