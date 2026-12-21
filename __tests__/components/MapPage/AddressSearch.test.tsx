import React from 'react'
import { fireEvent, render, waitFor } from '@testing-library/react-native'
import { Platform } from 'react-native'
import { onlineManager } from '@tanstack/react-query'

import AddressSearch from '@/components/MapPage/AddressSearch'
import { API_BASE_URL } from '@/api/apiConfig'
import { nominatimSearch } from '@/api/external/nominatim'
import type { SupportedLocale } from '@/i18n/config'
import { createQueryWrapper } from '../../helpers/testQueryClient'

let mockLocale: SupportedLocale = 'ru'

// #4118: автодополнение планировщика не имеет права звать публичный Nominatim
// ни основным, ни запасным путём — только свой шлюз (#4320) через apiClient.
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

const mockNominatim = jest.mocked(nominatimSearch)
const fetchMock = jest.fn()
const originalFetch = global.fetch
const GATEWAY_URL = `${API_BASE_URL}/routing/address-search/`

type GatewayItem = {
  label: string
  name: string
  street: string | null
  locality: string | null
  country_code: string | null
  layer: string | null
  category: string | null
  lat: number
  lng: number
}
const result = (name: string, extra: Partial<GatewayItem> = {}): GatewayItem => ({
  label: name,
  name,
  street: null,
  locality: null,
  country_code: null,
  layer: null,
  category: null,
  lat: 49.8209,
  lng: 18.2625,
  ...extra,
})
const httpResponse = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  statusText: '',
  headers: { get: () => null },
  json: async () => body,
  text: async () => JSON.stringify(body),
}) as unknown as Response
const response = (results: GatewayItem[]) => httpResponse(200, { results })
const requestBody = (call: number) => JSON.parse(fetchMock.mock.calls[call][1].body) as { text: string; lang: string }

describe('AddressSearch: результаты поиска точки маршрута', () => {
  let query: ReturnType<typeof createQueryWrapper>

  beforeEach(() => {
    mockLocale = 'ru'
    fetchMock.mockReset()
    mockNominatim.mockReset()
    global.fetch = fetchMock
    query = createQueryWrapper()
  })

  // RNTL 14 awaits root cleanup; the locale loop also awaits each unmount
  // before the next locale reuses this QueryClient.
  afterEach(() => {
    query.queryClient.clear()
    for (const [url] of fetchMock.mock.calls) expect(url).toBe(GATEWAY_URL)
    expect(mockNominatim).not.toHaveBeenCalled()
    global.fetch = originalFetch
  })

  it('разделяет ответы одного запроса по всем языкам и переиспользует кэш выбранного языка', async () => {
    fetchMock.mockImplementation(async (_url: string, init: RequestInit) =>
      response([result(`Ostrava (${JSON.parse(String(init.body)).lang})`)]))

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

    expect(fetchMock).toHaveBeenCalledTimes(5)
    expect([0, 1, 2, 3, 4].map(requestBody)).toEqual(
      ['ru', 'be', 'uk', 'pl', 'en'].map((lang) => ({ text: 'Острава', lang })),
    )
    for (const [, init] of fetchMock.mock.calls) {
      expect(init).toEqual(expect.objectContaining({ method: 'POST', signal: expect.anything() }))
    }
  })

  it('различает одинаковые названия типом объекта, держит улицу второй строкой и не угадывает тип', async () => {
    const station = (category: string | null, street: string, layer: string | null = 'house') =>
      result('Wieliczka Rynek-Kopalnia', { street, category, layer, locality: 'Wieliczka', country_code: 'PL' })
    fetchMock.mockResolvedValue(response([
      station('railway=halt', 'Dembowskiego'),
      station('railway=stop', 'Kościuszki'),
      station('railway=platform', 'Słowackiego'),
      station('tourism=museum', 'Daniłowicza'),
    ]))
    const view = await render(<AddressSearch placeholder="Start" onAddressSelect={jest.fn()} />, {
      wrapper: query.Wrapper,
    })

    await fireEvent.changeText(view.getByPlaceholderText('Start'), 'Wieliczka Rynek')
    await waitFor(() => expect(view.getAllByText(/^Wieliczka Rynek-Kopalnia/)).toHaveLength(4))

    for (const kind of ['railwayHalt', 'railwayStop', 'railwayPlatform']) {
      expect(view.getByText(` · map:addressSearch.kind.${kind}`)).toBeTruthy()
    }
    expect(view.queryAllByText(/ · map:addressSearch\.kind\./)).toHaveLength(3)
    const country = new Intl.DisplayNames(['ru-RU'], { type: 'region' }).of('PL')
    expect(view.getByText(`Dembowskiego, Wieliczka, ${country}`)).toBeTruthy()
    expect(view.getByText(`Daniłowicza, Wieliczka, ${country}`)).toBeTruthy()
    expect(view.getByText('© OpenStreetMap contributors')).toBeTruthy()
    expect(requestBody(0)).toEqual({ text: 'Wieliczka Rynek', lang: 'ru' })
  })

  it('показывает пустой результат после предыдущего успешного поиска', async () => {
    fetchMock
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

  it.each([
    [503, 'address_search_budget_exhausted', 'map:addressSearch.failure.limited'],
    [429, 'address_search_rate_limited', 'map:addressSearch.failure.limited'],
    [502, 'provider_unavailable', 'map:addressSearch.failure.unavailable'],
  ])('показывает отказ шлюза %i %s как ошибку, а не «ничего не найдено», и без запасного геокодера', async (status, code, message) => {
    fetchMock.mockResolvedValue(httpResponse(status, { code, message: 'x' }))
    const view = await render(<AddressSearch placeholder="Search" onAddressSelect={jest.fn()} />, {
      wrapper: query.Wrapper,
    })

    await fireEvent.changeText(view.getByPlaceholderText('Search'), 'Острава')

    await waitFor(() => expect(view.getByText(message)).toBeTruthy())
    expect(view.getByLabelText('map:components.MapPage.AddressSearch.povtorit_poisk_6e2f285c')).toBeTruthy()
    expect(view.queryByText(/nichego_ne_naydeno_po_zaprosu/)).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('офлайн не прячет отказ за «ничего не найдено»: запрос не встаёт на паузу', async () => {
    onlineManager.setOnline(false)
    try {
      fetchMock.mockRejectedValue(new TypeError('Network request failed'))
      const view = await render(<AddressSearch placeholder="Search" onAddressSelect={jest.fn()} />, {
        wrapper: query.Wrapper,
      })

      await fireEvent.changeText(view.getByPlaceholderText('Search'), 'Острава')

      await waitFor(() => expect(view.getByText(
        'map:components.MapPage.AddressSearch.ne_udalos_vypolnit_poisk_proverte_soedinenie_d006a955',
      )).toBeTruthy())
      expect(view.queryByText(/nichego_ne_naydeno_po_zaprosu/)).toBeNull()
    } finally {
      onlineManager.setOnline(true)
    }
  })

  it('показывает отказ сети, повторяет поиск и отдаёт выбранные координаты', async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError('Network request failed'))
      .mockResolvedValueOnce(response([result('Острава', { label: 'Острава, Чехия' })]))
    const select = jest.fn()
    const view = await render(<AddressSearch placeholder="Search" onAddressSelect={select} />, {
      wrapper: query.Wrapper,
    })

    await fireEvent.changeText(view.getByPlaceholderText('Search'), 'Острава')
    await waitFor(() => expect(view.getByText(
      'map:components.MapPage.AddressSearch.ne_udalos_vypolnit_poisk_proverte_soedinenie_d006a955',
    )).toBeTruthy())
    await fireEvent.press(view.getByLabelText('map:components.MapPage.AddressSearch.povtorit_poisk_6e2f285c'))
    await waitFor(() => expect(view.getByText('Острава')).toBeTruthy())
    await fireEvent.press(view.getByText('Острава'))

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(select).toHaveBeenCalledWith('Острава, Чехия', { lat: 49.8209, lng: 18.2625 })
  })

  it('подтверждает активную подсказку клавиатурой, сохраняет Tab и Escape без выбора', async () => {
    const originalPlatform = Platform.OS
    Platform.OS = 'web'
    const inputNode = document.createElement('input')
    document.body.append(inputNode)
    try {
      const select = jest.fn()
      fetchMock.mockResolvedValue(response([
        result('Первый адрес'),
        result('Второй адрес', { lat: 52.1, lng: 23.7 }),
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
    fetchMock.mockResolvedValue(response([result('Точка рядом со стартом')]))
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
      fetchMock.mockResolvedValue(response([result('Точка рядом со стартом')]))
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

  // Бюджет шлюза общий: одинаковый запрос из «Старта» и «Финиша» уходит один раз.
  it('берёт ответ на тот же запрос из общего кэша, не спрашивая шлюз второй раз', async () => {
    fetchMock.mockResolvedValue(response([result('Острава, Чехия')]))
    const view = await render(
      <>
        <AddressSearch placeholder="Старт" onAddressSelect={jest.fn()} />
        <AddressSearch placeholder="Финиш" onAddressSelect={jest.fn()} />
      </>,
      { wrapper: query.Wrapper },
    )

    await fireEvent.changeText(view.getByPlaceholderText('Старт'), 'Острава')
    await waitFor(() => expect(view.getAllByText('Острава, Чехия')).toHaveLength(1))

    await fireEvent.changeText(view.getByPlaceholderText('Финиш'), '  Острава ')
    await waitFor(() => expect(view.getAllByText('Острава, Чехия')).toHaveLength(2))

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
