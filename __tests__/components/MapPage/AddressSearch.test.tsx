import React from 'react'
import { fireEvent, render, waitFor } from '@testing-library/react-native'
import { Platform } from 'react-native'
import { onlineManager } from '@tanstack/react-query'

import AddressSearch from '@/components/MapPage/AddressSearch'
import { API_BASE_URL } from '@/api/apiConfig'
import { resetAddressSearchCooldownsForTests } from '@/api/addressSearch'
import type { SupportedLocale } from '@/i18n/config'
import { createQueryWrapper } from '../../helpers/testQueryClient'

let mockLocale: SupportedLocale = 'ru'

// #4118/#4449: автодополнение планировщика не имеет права звать публичный
// Nominatim ни основным, ни запасным путём — только свой шлюз (#4320) через
// apiClient. Прямого поиска в клиенте больше нет совсем (страж
// `__tests__/config/address-search-nominatim-governance.test.ts`), а здесь
// проверяется, что каждый сетевой вызов уходит именно в шлюз.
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
const httpResponse = (status: number, body: unknown, headers: Record<string, string> = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  statusText: '',
  headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
  json: async () => body,
  text: async () => JSON.stringify(body),
}) as unknown as Response
const response = (results: GatewayItem[]) => httpResponse(200, { results })
const requestBody = (call: number) =>
  JSON.parse(fetchMock.mock.calls[call][1].body) as { text: string; lang: string; mode?: string; focus?: unknown }

describe('AddressSearch: результаты поиска точки маршрута', () => {
  let query: ReturnType<typeof createQueryWrapper>

  beforeEach(() => {
    mockLocale = 'ru'
    resetAddressSearchCooldownsForTests()
    fetchMock.mockReset()
    global.fetch = fetchMock
    query = createQueryWrapper()
  })

  // RNTL 14 awaits root cleanup; the locale loop also awaits each unmount
  // before the next locale reuses this QueryClient.
  afterEach(() => {
    query.queryClient.clear()
    for (const [url] of fetchMock.mock.calls) expect(url).toBe(GATEWAY_URL)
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
      await fireEvent.changeText(view.getByPlaceholderText('Search'), 'Ostrava')
      await waitFor(() => expect(view.getByText(`Ostrava (${locale})`)).toBeTruthy())
      await view.unmount()
    }

    expect(fetchMock).toHaveBeenCalledTimes(5)
    expect([0, 1, 2, 3, 4].map(requestBody)).toEqual(
      ['ru', 'be', 'uk', 'pl', 'en'].map((lang) => ({ text: 'Ostrava', lang })),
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

  // #4449: в Android-сборке (Hermes) нет `Intl.DisplayNames`; страна без
  // названия не показывается вовсе, а не кодом «PL».
  it('без названия страны (Android без Intl.DisplayNames) не показывает код страны во второй строке', async () => {
    const intl = Intl as { DisplayNames?: typeof Intl.DisplayNames }
    const displayNames = intl.DisplayNames
    mockLocale = 'pl'
    delete intl.DisplayNames
    try {
      fetchMock.mockResolvedValue(response([
        result('Trakt Solny', { locality: 'Wieliczka', country_code: 'PL' }),
        result('Rynek', { country_code: 'PL' }),
      ]))
      const view = await render(<AddressSearch placeholder="Search" onAddressSelect={jest.fn()} />, {
        wrapper: query.Wrapper,
      })

      await fireEvent.changeText(view.getByPlaceholderText('Search'), 'Trakt Solny')
      await waitFor(() => expect(view.getByText('Trakt Solny')).toBeTruthy())
      expect(view.getByText('Wieliczka')).toBeTruthy()
      expect(view.queryByText(/\bPL\b/)).toBeNull()
      // Без улицы, места и названия страны второй строки нет совсем.
      expect(view.getByText('Rynek')).toBeTruthy()
    } finally {
      intl.DisplayNames = displayNames
    }
  })

  it('показывает пустой результат после предыдущего успешного поиска', async () => {
    fetchMock
      .mockResolvedValueOnce(response([result('Острава, Чехия')]))
      .mockResolvedValueOnce(response([]))
    const view = await render(<AddressSearch placeholder="Search" onAddressSelect={jest.fn()} />, {
      wrapper: query.Wrapper,
    })

    await fireEvent.changeText(view.getByPlaceholderText('Search'), 'Ostrava')
    await waitFor(() => expect(view.getByText('Острава, Чехия')).toBeTruthy())
    await fireEvent.changeText(view.getByPlaceholderText('Search'), 'Nonexistentplace')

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

    await fireEvent.changeText(view.getByPlaceholderText('Search'), 'Ostrava')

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

      await fireEvent.changeText(view.getByPlaceholderText('Search'), 'Ostrava')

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

    await fireEvent.changeText(view.getByPlaceholderText('Search'), 'Ostrava')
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

      await fireEvent.changeText(input(), 'Brest')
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
      await fireEvent.changeText(view.getByPlaceholderText('Финиш'), 'Adres obok')
      await fireEvent.press(await view.findByText('Точка рядом со стартом'))

      expect(select).toHaveBeenCalledTimes(1)
      expect(view.getByPlaceholderText('Финиш')).toHaveDisplayValue('Adres obok')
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
      await fireEvent.changeText(view.getByPlaceholderText('Финиш'), 'Adres obok')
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

    await fireEvent.changeText(view.getByPlaceholderText('Старт'), 'Ostrava')
    await waitFor(() => expect(view.getAllByText('Острава, Чехия')).toHaveLength(1))

    await fireEvent.changeText(view.getByPlaceholderText('Финиш'), '  Ostrava ')
    await waitFor(() => expect(view.getAllByText('Острава, Чехия')).toHaveLength(2))

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  describe('#4449: кириллица — только по Enter, явный поиск `search`', () => {
    it('при кириллице не шлёт подсказок, подсказывает Enter и показывает «Найти»', async () => {
      const view = await render(<AddressSearch placeholder="Search" onAddressSelect={jest.fn()} />, {
        wrapper: query.Wrapper,
      })

      await fireEvent.changeText(view.getByPlaceholderText('Search'), 'Минск-Пассажирский')

      expect(view.getByTestId('address-search-submit-hint')).toBeTruthy()
      expect(view.getByLabelText('map:addressSearch.submit.action')).toBeTruthy()
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('латиница остаётся подсказкой на лету: тело без `mode`, как в #4118', async () => {
      fetchMock.mockResolvedValue(response([result('Kraków Główny', { category: 'railway=station' })]))
      const view = await render(<AddressSearch placeholder="Search" onAddressSelect={jest.fn()} />, {
        wrapper: query.Wrapper,
      })

      await fireEvent.changeText(view.getByPlaceholderText('Search'), 'Kraków Główny')

      await waitFor(() => expect(view.getByText(/^Kraków Główny/)).toBeTruthy())
      expect(requestBody(0)).toEqual({ text: 'Kraków Główny', lang: 'ru' })
    })

    it('Enter шлёт один `mode: search` с центром, показывает тот же список с атрибуцией; повторный Enter — из кэша', async () => {
      fetchMock.mockResolvedValue(response([
        result('Минск-Пассажирский', { category: 'railway=station', street: 'Привокзальная площадь', locality: 'Минск' }),
      ]))
      const select = jest.fn()
      const view = await render(
        <AddressSearch placeholder="Search" onAddressSelect={select} focus={{ lat: 53.90454, lng: 27.561524 }} />,
        { wrapper: query.Wrapper },
      )
      const input = view.getByPlaceholderText('Search')

      await fireEvent.changeText(input, 'Минск-Пассажирский')
      await fireEvent(input, 'submitEditing')

      await waitFor(() => expect(view.getByText(/^Минск-Пассажирский/)).toBeTruthy())
      expect(view.getByText(' · map:addressSearch.kind.railwayStation')).toBeTruthy()
      expect(view.getByText('Привокзальная площадь, Минск')).toBeTruthy()
      expect(view.getByText('© OpenStreetMap contributors')).toBeTruthy()
      expect(view.queryByTestId('address-search-submit-hint')).toBeNull()
      expect(requestBody(0)).toEqual({
        text: 'Минск-Пассажирский',
        lang: 'ru',
        mode: 'search',
        focus: { lat: 53.9, lng: 27.56 },
      })

      await fireEvent(input, 'submitEditing')
      await fireEvent(input, 'submitEditing')
      expect(fetchMock).toHaveBeenCalledTimes(1)

      await fireEvent.press(view.getByText(/^Минск-Пассажирский/))
      expect(select).toHaveBeenCalledWith('Минск-Пассажирский', { lat: 49.8209, lng: 18.2625 })
    })

    it('кнопка «Найти» ищет и латиницу явным поиском', async () => {
      fetchMock
        .mockResolvedValueOnce(response([]))
        .mockResolvedValueOnce(response([result('Brest')]))
      const view = await render(<AddressSearch placeholder="Search" onAddressSelect={jest.fn()} />, {
        wrapper: query.Wrapper,
      })

      await fireEvent.changeText(view.getByPlaceholderText('Search'), 'Brest')
      // Пустые подсказки на лету — не тупик: поле предлагает явный поиск.
      await waitFor(() => expect(view.getByTestId('address-search-submit-hint')).toBeTruthy())
      await fireEvent.press(view.getByLabelText('map:addressSearch.submit.action'))

      await waitFor(() => expect(view.getByText('Brest')).toBeTruthy())
      expect(requestBody(0)).toEqual({ text: 'Brest', lang: 'ru' })
      expect(requestBody(1)).toEqual({ text: 'Brest', lang: 'ru', mode: 'search' })
    })

    it('web: Enter при активном варианте выбирает его и не ищет; без активного — не перехвачен', async () => {
      const originalPlatform = Platform.OS
      Platform.OS = 'web'
      const inputNode = document.createElement('input')
      document.body.append(inputNode)
      try {
        const select = jest.fn()
        fetchMock.mockResolvedValue(response([result('Brest Centralny')]))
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

        await fireEvent.changeText(input(), 'Brest')
        await waitFor(() => expect(input().props['aria-expanded']).toBe(true))
        // Без активного варианта Enter не перехвачен: его получает submit поля.
        expect(await pressKey('Enter')).not.toHaveBeenCalled()
        expect(input().props.blurOnSubmit).toBe(false)
        await pressKey('ArrowDown')
        expect(await pressKey('Enter')).toHaveBeenCalledTimes(1)
        expect(select).toHaveBeenCalledWith('Brest Centralny', { lat: 49.8209, lng: 18.2625 })
        expect(fetchMock).toHaveBeenCalledTimes(1)
        expect(requestBody(0).mode).toBeUndefined()
      } finally {
        inputNode.remove()
        Platform.OS = originalPlatform
      }
    })

    it('пустой ответ явного поиска — «ничего не найдено», а не подсказка нажать Enter', async () => {
      fetchMock.mockResolvedValue(response([]))
      const view = await render(<AddressSearch placeholder="Search" onAddressSelect={jest.fn()} />, {
        wrapper: query.Wrapper,
      })
      const input = view.getByPlaceholderText('Search')

      await fireEvent.changeText(input, 'Нетакогоместа')
      await fireEvent(input, 'submitEditing')

      await waitFor(() => expect(view.getByText(/nichego_ne_naydeno_po_zaprosu/)).toBeTruthy())
      expect(view.queryByTestId('address-search-submit-hint')).toBeNull()
      expect(view.queryByLabelText('map:addressSearch.submit.action')).toBeNull()
    })

    it('занятый слот (503 address_search_busy) повторяется один раз через Retry-After и находит', async () => {
      fetchMock
        .mockResolvedValueOnce(httpResponse(503, { code: 'address_search_busy', message: 'x' }, { 'retry-after': '1' }))
        .mockResolvedValueOnce(response([result('Брест')]))
      const view = await render(<AddressSearch placeholder="Search" onAddressSelect={jest.fn()} />, {
        wrapper: query.Wrapper,
      })
      const input = view.getByPlaceholderText('Search')

      await fireEvent.changeText(input, 'Брест')
      await fireEvent(input, 'submitEditing')

      await waitFor(() => expect(view.getByText('Брест')).toBeTruthy(), { timeout: 3000 })
      expect(fetchMock).toHaveBeenCalledTimes(2)
      expect(requestBody(1)).toEqual(requestBody(0))
      expect(view.queryByText('map:addressSearch.failure.limited')).toBeNull()
    })

    it('повтор тоже busy — честный отказ с «Повторить», третьего запроса нет', async () => {
      fetchMock.mockResolvedValue(httpResponse(503, { code: 'address_search_busy', message: 'x' }))
      const view = await render(<AddressSearch placeholder="Search" onAddressSelect={jest.fn()} />, {
        wrapper: query.Wrapper,
      })
      const input = view.getByPlaceholderText('Search')

      await fireEvent.changeText(input, 'Краков')
      await fireEvent(input, 'submitEditing')

      await waitFor(() => expect(view.getByText('map:addressSearch.failure.limited')).toBeTruthy(), { timeout: 3000 })
      expect(view.getByLabelText('map:components.MapPage.AddressSearch.povtorit_poisk_6e2f285c')).toBeTruthy()
      expect(view.queryByText(/nichego_ne_naydeno_po_zaprosu/)).toBeNull()
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it.each([
      [503, 'address_search_budget_exhausted'],
      [503, 'provider_rate_limited'],
      [429, 'address_search_rate_limited'],
      [502, 'provider_unavailable'],
    ])('отказ %i %s не повторяется сам; Retry-After держит «Повторить» и Enter', async (status, code) => {
      fetchMock.mockResolvedValue(httpResponse(status, { code, message: 'x' }, { 'retry-after': '60' }))
      const view = await render(<AddressSearch placeholder="Search" onAddressSelect={jest.fn()} />, {
        wrapper: query.Wrapper,
      })
      const input = view.getByPlaceholderText('Search')

      await fireEvent.changeText(input, 'Брест')
      await fireEvent(input, 'submitEditing')

      const message = status === 502 ? 'map:addressSearch.failure.unavailable' : 'map:addressSearch.failure.limited'
      await waitFor(() => expect(view.getByText(message)).toBeTruthy())
      await new Promise((resolve) => setTimeout(resolve, 1200))
      expect(fetchMock).toHaveBeenCalledTimes(1)

      await fireEvent.press(view.getByLabelText('map:components.MapPage.AddressSearch.povtorit_poisk_6e2f285c'))
      if (status === 502) {
        // 502 паузы не называет — повтор по кнопке уходит, один.
        await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
        return
      }
      // Лимит ждёт Retry-After: ни «Повторить», ни Enter запрос не шлют.
      await fireEvent(input, 'submitEditing')
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it('возврат к тексту после отказа не ищет сам: явный поиск — только новым Enter', async () => {
      fetchMock.mockResolvedValue(httpResponse(502, { code: 'provider_unavailable', message: 'x' }))
      const view = await render(<AddressSearch placeholder="Search" onAddressSelect={jest.fn()} />, {
        wrapper: query.Wrapper,
      })
      const input = view.getByPlaceholderText('Search')

      await fireEvent.changeText(input, 'Брест')
      await fireEvent(input, 'submitEditing')
      await waitFor(() => expect(view.getByText('map:addressSearch.failure.unavailable')).toBeTruthy())

      await fireEvent.changeText(input, 'Брестс')
      await fireEvent.changeText(input, 'Брест')
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(view.getByTestId('address-search-submit-hint')).toBeTruthy()

      fetchMock.mockResolvedValue(response([result('Брест')]))
      await fireEvent(input, 'submitEditing')
      await waitFor(() => expect(view.getByText('Брест')).toBeTruthy())
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it('смена языка после явного поиска не шлёт его заново', async () => {
      fetchMock.mockResolvedValue(response([result('Брест')]))
      const view = await render(<AddressSearch placeholder="Search" onAddressSelect={jest.fn()} />, {
        wrapper: query.Wrapper,
      })
      const input = view.getByPlaceholderText('Search')

      await fireEvent.changeText(input, 'Брест')
      await fireEvent(input, 'submitEditing')
      await waitFor(() => expect(view.getByText('Брест')).toBeTruthy())

      mockLocale = 'en'
      await view.rerender(<AddressSearch placeholder="Search" onAddressSelect={jest.fn()} />)
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(view.getByTestId('address-search-submit-hint')).toBeTruthy()
    })

    it('Enter на новом тексте в паузе лимита — честный отказ без сети, а не молчание', async () => {
      fetchMock.mockResolvedValue(httpResponse(429, { code: 'address_search_rate_limited', message: 'x' }, { 'retry-after': '60' }))
      const view = await render(<AddressSearch placeholder="Search" onAddressSelect={jest.fn()} />, {
        wrapper: query.Wrapper,
      })
      const input = view.getByPlaceholderText('Search')

      await fireEvent.changeText(input, 'Брест')
      await fireEvent(input, 'submitEditing')
      await waitFor(() => expect(view.getByText('map:addressSearch.failure.limited')).toBeTruthy())

      await fireEvent.changeText(input, 'Гродно')
      expect(view.queryByText('map:addressSearch.failure.limited')).toBeNull()
      await fireEvent(input, 'submitEditing')

      await waitFor(() => expect(view.getByText('map:addressSearch.failure.limited')).toBeTruthy())
      expect(view.getByLabelText('map:components.MapPage.AddressSearch.povtorit_poisk_6e2f285c').props.accessibilityState)
        .toMatchObject({ disabled: true })
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it('отказ подсказки не повторяется сам и после конца паузы Retry-After', async () => {
      fetchMock.mockResolvedValue(httpResponse(429, { code: 'address_search_rate_limited', message: 'x' }, { 'retry-after': '1' }))
      const view = await render(<AddressSearch placeholder="Search" onAddressSelect={jest.fn()} />, {
        wrapper: query.Wrapper,
      })

      await fireEvent.changeText(view.getByPlaceholderText('Search'), 'Warsaw')
      await waitFor(() => expect(view.getByText('map:addressSearch.failure.limited')).toBeTruthy())
      await new Promise((resolve) => setTimeout(resolve, 1300))

      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(view.getByLabelText('map:components.MapPage.AddressSearch.povtorit_poisk_6e2f285c').props.accessibilityState)
        .toMatchObject({ disabled: false })
    })
  })
})
