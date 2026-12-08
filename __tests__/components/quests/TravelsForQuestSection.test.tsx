jest.mock('@/hooks/useQuestContentLocale', () => ({ useQuestContentLocale: () => 'en' }))
import React from 'react'
import { StyleSheet } from 'react-native'
import { render } from '@testing-library/react-native'

import { TravelsForQuestSection } from '@/components/quests/TravelsForQuestSection'

// Раскладку секции решает ширина вьюпорта, а не платформа.
let mockResponsive: { isHydrated: boolean; isMobile: boolean } = {
  isHydrated: true,
  isMobile: false,
}

jest.mock('@/hooks/useResponsive', () => {
  const actual = jest.requireActual('@/hooks/useResponsive')
  return {
    ...actual,
    useResponsive: () => ({ ...actual.useResponsive(), ...mockResponsive }),
  }
})

const mockUnifiedTravelCard = jest.fn((props: any) => {
  const { View, Text } = require('react-native')
  return React.createElement(View, { testID: props.testID },
    React.createElement(Text, null, props.renderText ? props.renderText(props.title) : props.title),
    React.createElement(Text, null, props.renderText ? props.renderText(props.metaText) : props.metaText))
})

jest.mock('@/components/ui/UnifiedTravelCard', () => ({
  __esModule: true,
  default: (props: any) => mockUnifiedTravelCard(props),
}))

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
}))

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    text: '#111827',
    textMuted: '#6b7280',
    surface: '#ffffff',
  }),
}))

const mockMatches = [
  {
    travel: {
      id: 196,
      name: 'Маршрут по Ошмянам',
      slug: 'oshmyany-route',
      cityName: 'Ошмяны',
      countryName: 'Беларусь',
      travel_image_thumb_url: 'https://metravel.by/travel-image/958/conversions/photo-thumb_200.jpg',
    },
    score: 100,
    distanceKm: 1,
  },
]
const mockUseTravelsForQuest = jest.fn((_query: unknown, _options: unknown) => ({ loading: false, matches: mockMatches }))
jest.mock('@/hooks/useTravelsForQuest', () => ({
  useTravelsForQuest: (query: unknown, options: unknown) => mockUseTravelsForQuest(query, options),
}))

describe('TravelsForQuestSection', () => {
  beforeEach(() => {
    mockUnifiedTravelCard.mockClear()
    mockUseTravelsForQuest.mockClear()
    mockResponsive = { isHydrated: true, isMobile: false }
  })

  it('uses the literal first tour stop and only accepts a verified distance no greater than 3 km', async () => {
    const make = (id: number, distanceKm: number) => ({
      ...mockMatches[0],
      travel: { ...mockMatches[0].travel, id },
      distanceKm,
    })
    mockUseTravelsForQuest.mockReturnValueOnce({
      loading: false,
      matches: [make(664, 0.592), make(664, 1), make(646, Infinity), make(355, 3), make(341, 3.001), make(233, -1)],
    })
    const first = { lat: 52.09856, lng: 23.68938 }
    const { getByTestId, getAllByTestId, queryByTestId } = await render(
      <TravelsForQuestSection cityName="Брест" countryCode="BY" nearQuestStart
        coords={[first, { lat: 52.09, lng: 23.68 }]} />,
    )
    expect(mockUseTravelsForQuest).toHaveBeenLastCalledWith(
      { coords: [first] }, { limit: 8, enabled: true, authoritativeOnly: true },
    )
    expect(getAllByTestId('quest-travel-card-664')).toHaveLength(1)
    expect(getByTestId('quest-travel-card-355')).toBeTruthy()
    for (const id of [646, 341, 233]) expect(queryByTestId('quest-travel-card-' + id)).toBeNull()
  })

  it('does not use a city-only or country-only fallback when the literal first stop is invalid even with a valid second stop', async () => {
    const { queryByTestId } = await render(
      <TravelsForQuestSection cityName="Брест" countryCode="BY" nearQuestStart
        coords={[{ lat: 0, lng: 0 }, { lat: 52.09, lng: 23.68 }]} />,
    )
    expect(mockUseTravelsForQuest).toHaveBeenLastCalledWith(
      expect.anything(), expect.objectContaining({ enabled: false }),
    )
    expect(queryByTestId('quest-travel-card-196')).toBeNull()
  })

  // #1414: потолок ширины карточки снимается только на узкой раскладке, и
  // только ПОСЛЕ гидратации. До неё `useResponsive` отдаёт SSR-снимок нулевой
  // ширины, который проходит проверку `isMobile`, — без гейта десктопный первый
  // кадр рисовал бы карточки во всю ширину ряда и следующий кадр возвращал их к
  // 320 (CLS #1282).
  describe('ширина карточки', () => {
    const renderCardWrapper = async () => {
      const { getByTestId } = await render(
        <TravelsForQuestSection cityName="Ошмяны" countryName="Беларусь" />,
      )
      return StyleSheet.flatten(getByTestId('quest-travel-card-slot-196').props.style)
    }

    it('держит потолок 320 на широкой раскладке', async () => {
      expect(await renderCardWrapper()).toMatchObject({ maxWidth: 320 })
    })

    it('отдаёт карточке весь ряд на узкой раскладке', async () => {
      mockResponsive = { isHydrated: true, isMobile: true }
      expect((await renderCardWrapper()).maxWidth).toBeUndefined()
    })

    it('до гидратации остаётся на широкой раскладке, а не на нулевой ширине', async () => {
      mockResponsive = { isHydrated: false, isMobile: true }
      expect(await renderCardWrapper()).toMatchObject({ maxWidth: 320 })
    })
  })

  it('uses contain media with one source for the sharp image and blurred fill', async () => {
    await render(<TravelsForQuestSection cityName="Ошмяны" countryName="Беларусь" />)

    expect(mockUnifiedTravelCard).toHaveBeenCalledTimes(1)
    const props = mockUnifiedTravelCard.mock.calls[0]?.[0]

    expect(props.imageUrl).toBe(
      'https://metravel.by/travel-image/958/conversions/photo-thumb_200.jpg',
    )
    expect(props.mediaFit).toBe('contain')
    // #1221: `optimizeWeb` здесь больше нет — иначе карточка просит conversion-URL
    // без `?w=`, и ownership-роут отвечает мастером с `no-store`.
    expect(props.mediaProps).toEqual({
      blurBackground: true,
      allowCriticalWebBlur: true,
    })
  })

  // #3500: слой карточки — `<a href>` по slug, а не `<div role="link">` без адреса.
  it('passes the slug travel path as the card web href', async () => {
    await render(<TravelsForQuestSection cityName="Ошмяны" countryName="Беларусь" />)
    expect(mockUnifiedTravelCard.mock.calls.at(-1)?.[0].webHref).toBe('/travels/oshmyany-route')
  })
})


describe('#2482 travel editorial language', () => {
  it('marks the actual card title and location in the page locale without changing strings', async () => {
    const { Platform } = require('react-native')
    const originalOS = Platform.OS
    Platform.OS = 'web'
    try {
      const tree = await render(<TravelsForQuestSection cityName="Ошмяны" countryName="Беларусь" />)
      const parts = tree.container.queryAll((node) => node.props.lang === 'ru')
      expect(parts.some((node) => node.props.children === 'Маршрут по Ошмянам')).toBe(true)
      expect(parts.some((node) => node.props.children === 'Ошмяны')).toBe(true)
      expect(mockUnifiedTravelCard.mock.calls.at(-1)?.[0].title).toBe('Маршрут по Ошмянам')
    } finally { Platform.OS = originalOS }
  })
})
