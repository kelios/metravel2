import React from 'react'
import { fireEvent, render, waitFor } from '@testing-library/react-native'
import { Platform } from 'react-native'

import AddressSearch from '@/components/MapPage/AddressSearch'
import LocationSearchInput from '@/components/travel/LocationSearchInput'
import { nominatimSearch } from '@/api/external/nominatim'
import type { SupportedLocale } from '@/i18n/config'
import { createQueryWrapper } from '../../helpers/testQueryClient'

let mockLocale: SupportedLocale = 'ru'

jest.mock('@/api/external/nominatim', () => ({ nominatimSearch: jest.fn() }))
// Проверяется реальный React Query cache и UI состояний; ожидание debounce
// остаётся обязанностью useDebouncedValue и не замедляет эти регрессии.
jest.mock('@/hooks/useDebouncedValue', () => ({ useDebouncedValue: (value: string) => value }))
jest.mock('@/i18n', () => {
  const actual = jest.requireActual('@/i18n')
  return {
    ...actual,
    getActiveLocale: () => mockLocale,
    getActiveLocaleDefinition: () => actual.getLocaleDefinition(mockLocale),
    translate: (key: string) => key,
  }
})

const mockSearch = jest.mocked(nominatimSearch)
const result = (name: string) => ({
  place_id: '123',
  display_name: name,
  lat: '49.8209',
  lon: '18.2625',
})
const response = (results: ReturnType<typeof result>[]) =>
  ({ ok: true, json: async () => results }) as Response

describe('AddressSearch: результаты поиска точки маршрута', () => {
  let query: ReturnType<typeof createQueryWrapper>

  beforeEach(() => {
    mockLocale = 'ru'
    mockSearch.mockReset()
    query = createQueryWrapper()
  })

  // RNTL 14 awaits root cleanup; the locale loop also awaits each unmount
  // before the next locale reuses this QueryClient.
  afterEach(() => {
    query.queryClient.clear()
  })

  it('разделяет ответы одного запроса по всем языкам и переиспользует кэш выбранного языка', async () => {
    mockSearch.mockImplementation(async (params) => response([result(`Ostrava (${params.acceptLanguage})`)]))

    // LocaleProvider пересоздаёт subtree при переключении языка; QueryClient
    // сохраняется. Повторный RU должен взять RU-кэш, а не последний EN-ответ.
    for (const locale of ['ru', 'be', 'uk', 'pl', 'en', 'ru'] as const) {
      mockLocale = locale
      const view = await render(<AddressSearch placeholder="Search" onAddressSelect={jest.fn()} />, {
        wrapper: query.Wrapper,
      })
      await fireEvent.changeText(view.getByPlaceholderText('Search'), 'Острава')
      await waitFor(() => expect(view.getByText(`Ostrava (${locale})`)).toBeTruthy())
      await view.unmount()
    }

    expect(mockSearch).toHaveBeenCalledTimes(5)
    for (const locale of ['ru', 'be', 'uk', 'pl', 'en']) {
      expect(mockSearch).toHaveBeenCalledWith(
        { q: 'Острава', limit: 7, addressdetails: 1, acceptLanguage: locale },
        expect.objectContaining({
          signal: expect.anything(),
          headers: expect.objectContaining({ 'Accept-Language': locale }),
        }),
      )
    }
  })

  it('показывает пустой результат после предыдущего успешного поиска', async () => {
    mockSearch
      .mockResolvedValueOnce(response([result('Острава, Чехия')]))
      .mockResolvedValueOnce(response([]))
    const view = await render(<AddressSearch placeholder="Search" onAddressSelect={jest.fn()} />, {
      wrapper: query.Wrapper,
    })

    await fireEvent.changeText(view.getByPlaceholderText('Search'), 'Острава')
    await waitFor(() => expect(view.getByText('Острава, Чехия')).toBeTruthy())
    await fireEvent.changeText(view.getByPlaceholderText('Search'), 'Неттакогоместа')

    await waitFor(() => expect(view.getByText(/nichego_ne_naydeno_po_zaprosu/)).toBeTruthy())
    expect(view.queryByText('Острава, Чехия')).toBeNull()
  })

  it('показывает отказ геокодера, повторяет поиск и отдаёт выбранные координаты', async () => {
    mockSearch
      .mockRejectedValueOnce(new Error('Offline'))
      .mockResolvedValueOnce(response([result('Острава, Чехия')]))
    const select = jest.fn()
    const view = await render(<AddressSearch placeholder="Search" onAddressSelect={select} />, {
      wrapper: query.Wrapper,
    })

    await fireEvent.changeText(view.getByPlaceholderText('Search'), 'Острава')
    await waitFor(() => expect(view.getByText(
      'map:components.MapPage.AddressSearch.ne_udalos_vypolnit_poisk_proverte_soedinenie_d006a955',
    )).toBeTruthy())
    await fireEvent.press(view.getByLabelText('map:components.MapPage.AddressSearch.povtorit_poisk_6e2f285c'))
    await waitFor(() => expect(view.getByText('Острава, Чехия')).toBeTruthy())
    await fireEvent.press(view.getByText('Острава, Чехия'))

    expect(mockSearch).toHaveBeenCalledTimes(2)
    expect(select).toHaveBeenCalledWith('Острава, Чехия', { lat: 49.8209, lng: 18.2625 })
  })

  it('подтверждает активную подсказку клавиатурой, сохраняет Tab и Escape без выбора', async () => {
    const originalPlatform = Platform.OS
    Platform.OS = 'web'
    const inputNode = document.createElement('input')
    document.body.append(inputNode)
    try {
      const select = jest.fn()
      mockSearch.mockResolvedValue(response([
        result('Первый адрес'),
        { ...result('Второй адрес'), place_id: '456', lat: '52.1', lon: '23.7' },
      ]))
      const view = await render(<AddressSearch placeholder="Старт" onAddressSelect={select} />, {
        wrapper: query.Wrapper,
      })
      const input = () => view.getByPlaceholderText('Старт')
      inputNode.id = input().props.nativeID
      const pressKey = async (key: string) => {
        const preventDefault = jest.fn()
        await fireEvent(input(), 'keyDownCapture', { key, preventDefault, target: inputNode, nativeEvent: {} })
        return preventDefault
      }

      await fireEvent.changeText(input(), 'Брест')
      await waitFor(() => expect(input().props['aria-expanded']).toBe(true))
      const listbox = view.getByLabelText('map:components.MapPage.AddressSearch.rezultaty_poiska_adresa_cf35a8de')
      expect(listbox.props.accessibilityRole).toBe('listbox')
      expect(input().props['aria-controls']).toBe(listbox.props.nativeID)
      await pressKey('ArrowDown')
      expect(input().props['aria-activedescendant']).toBe(view.getByRole('option', { name: 'Первый адрес' }).props.id)
      await pressKey('Escape')
      expect(input().props['aria-expanded']).toBe(false)
      expect(input().props['aria-activedescendant']).toBeUndefined()
      await pressKey('ArrowUp')
      expect(input().props['aria-activedescendant']).toBe(view.getByRole('option', { name: 'Второй адрес' }).props.id)
      expect(await pressKey('Tab')).not.toHaveBeenCalled()
      expect(input().props['aria-expanded']).toBe(false)
      expect(select).not.toHaveBeenCalled()
      await pressKey('ArrowUp')
      expect(await pressKey('Enter')).toHaveBeenCalledTimes(1)
      expect(select).toHaveBeenCalledTimes(1)
      expect(select).toHaveBeenCalledWith('Второй адрес', { lat: 52.1, lng: 23.7 })
    } finally {
      inputNode.remove()
      Platform.OS = originalPlatform
    }
  })

  it('keeps the typed draft and visible options when route validation rejects a suggestion', async () => {
    const originalPlatform = Platform.OS
    Platform.OS = 'web'
    mockSearch.mockResolvedValue(response([result('Точка рядом со стартом')]))
    const select = jest.fn(() => false)
    function DraftInput() {
      const [text, onChange] = React.useState<string | null>(null)
      return <AddressSearch value="Подтверждённый финиш" placeholder="Финиш" draft={{ text, onChange }} onAddressSelect={select} />
    }
    try {
      const view = await render(<DraftInput />, { wrapper: query.Wrapper })
      await fireEvent.changeText(view.getByPlaceholderText('Финиш'), 'Адрес рядом')
      await fireEvent.press(await view.findByText('Точка рядом со стартом'))

      expect(select).toHaveBeenCalledTimes(1)
      expect(view.getByPlaceholderText('Финиш')).toHaveDisplayValue('Адрес рядом')
      expect(view.getByText('Точка рядом со стартом')).toBeTruthy()
    } finally {
      Platform.OS = originalPlatform
    }
  })

  it.each(['ios', 'android'] as const)('leaves suggestion selection and search semantics unchanged on %s', async (os) => {
    const originalPlatform = Platform.OS
    Platform.OS = os
    try {
      mockSearch.mockResolvedValue(response([result('Точка рядом со стартом')]))
      const select = jest.fn(() => false)
      const onDraftChange = jest.fn()
      const view = await render(
        <AddressSearch value="Подтверждённый финиш" placeholder="Финиш" onAddressSelect={select} draft={{ text: 'Текст веб-черновика', onChange: onDraftChange }} />,
        { wrapper: query.Wrapper },
      )
      await fireEvent.changeText(view.getByPlaceholderText('Финиш'), 'Адрес рядом')
      await fireEvent.press(await view.findByText('Точка рядом со стартом'))
      const input = view.getByPlaceholderText('Финиш')

      expect(onDraftChange).not.toHaveBeenCalled()
      expect(select).toHaveBeenCalledTimes(1)
      expect(input).toHaveDisplayValue('Точка рядом со стартом')
      expect(input.props.accessibilityRole).toBe('search')
      expect(input.props['aria-expanded']).toBeUndefined()
      expect(view.queryByRole('list')).toBeNull()
    } finally {
      Platform.OS = originalPlatform
    }
  })

  // #1819: слой поиска один на все формы точки. Regression control — не «оба
  // компонента что-то показали», а «геокодер спрошен ровно один раз».
  it('берёт ответ на тот же запрос из общего кэша, не спрашивая геокодер второй раз', async () => {
    mockSearch.mockResolvedValue(response([result('Острава, Чехия')]))
    const view = await render(
      <>
        <AddressSearch placeholder="Точка маршрута поездки" onAddressSelect={jest.fn()} />
        <LocationSearchInput placeholder="Точка маршрута статьи" onLocationSelect={jest.fn()} />
      </>,
      { wrapper: query.Wrapper },
    )

    await fireEvent.changeText(view.getByPlaceholderText('Точка маршрута поездки'), 'Острава')
    await waitFor(() => expect(view.getByText('Острава, Чехия')).toBeTruthy())

    await fireEvent.changeText(view.getByPlaceholderText('Точка маршрута статьи'), 'Острава')
    await waitFor(() => expect(view.getByTestId('location-result-123')).toBeTruthy())

    expect(mockSearch).toHaveBeenCalledTimes(1)
  })
})
