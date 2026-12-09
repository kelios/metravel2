import { getOnlyHost } from '@/__tests__/helpers/hostQueries'
// #1947 (IOS-06), семья NATIVE-TEXT-ROW-001. Мета-ряд карточки квеста
// («8 точек · ~2,5 ч · Средне») — вложенные `flexDirection: 'row'`, а сама
// карточка несёт `overflow: 'hidden'`. В RN `flexShrink` по умолчанию 0, поэтому
// группа, которая одна не помещается в строку (длинная локаль BE/PL/UK или
// системное увеличение шрифта), вылезала за карточку и обрезалась МОЛЧА: без
// многоточия, хвост значения просто исчезал. Тест держит sizing contract:
// единственный выход на сжатие в группе + явное многоточие у подписи, при этом
// разделитель сжиматься не имеет права.
import React from 'react'
import { StyleSheet } from 'react-native'
import { render, screen } from '@testing-library/react-native'

import { QuestForCityCard } from '@/components/quests/QuestForCityCard'

const mockUseBreakpoints = jest.fn(() => ({ isMobile: true, isPhone: true, isSmallPhone: false }))

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
}))

jest.mock('@/hooks/useResponsive', () => ({
  useBreakpoints: () => mockUseBreakpoints(),
}))

jest.mock('@/hooks/useTrackedImpression', () => ({
  useTrackedImpression: () => ({ ref: { current: null }, onLayout: jest.fn() }),
}))

jest.mock('@/components/ui/richMediaViewport', () => ({
  useRichMediaVisibility: () => ({ ref: { current: null }, visible: true, onLayout: jest.fn() }),
}))

jest.mock('@/components/ui/ImageCardMedia', () => {
  const ReactRuntime = require('react')
  const { View } = require('react-native')
  return {
    __esModule: true,
    default: (props: any) =>
      ReactRuntime.createElement(View, { ...props, testID: 'quest-card-media' }),
  }
})

const quest = {
  id: 'barkovshchina-spirits',
  title: 'Квест по Барковщине: озёра и легенды',
  points: 8,
  durationMin: 150,
  difficulty: 'medium',
  cityId: '7',
  cityName: 'Барковщина',
  lat: 55.18,
  lng: 28.6,
}

const renderCard = async () => await render(<QuestForCityCard quest={quest as any} />)

const flatten = (testID: string) =>
  StyleSheet.flatten(screen.getByTestId(testID).props.style) as Record<string, unknown>

describe('QuestForCityCard — мета-ряд при длинной подписи', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockUseBreakpoints.mockReturnValue({ isMobile: true, isPhone: true, isSmallPhone: false })
  })

  it('переносит мета-ряд и не задаёт ему фиксированной высоты', async () => {
    await renderCard()

    const row = flatten('quest-card-meta-row')

    expect(row.flexWrap).toBe('wrap')
    expect(row.height).toBeUndefined()
    expect(row.maxHeight).toBeUndefined()
  })

  it.each(['points', 'duration', 'difficulty'])(
    'даёт группе «%s» выход на сжатие внутри строки',
    async (key) => {
      await renderCard()

      const group = flatten(`quest-card-meta-${key}`)

      expect(group.flexShrink).toBe(1)
      expect(group.minWidth).toBe(0)
      expect(group.maxWidth).toBe('100%')
    },
  )

  it.each(['duration', 'difficulty'])(
    'держит разделитель перед группой «%s» несжимаемым — сжиматься должна подпись, а не точка',
    async (key) => {
      await renderCard()

      // Выход на сжатие в группе обязан быть ровно один (NATIVE-TEXT-ROW-001):
      // конкурирующий flexShrink у разделителя вернёт тихую обрезку подписи.
      const dots = screen
        .getByTestId(`quest-card-meta-${key}`)
        .queryAll(node => node.type === 'View')
        .map((node: { props: { style?: unknown } }) =>
          StyleSheet.flatten(node.props.style) as Record<string, unknown>,
        )
        .filter((style: Record<string, unknown>) => style.width === 3 && style.height === 3)

      expect(dots).toHaveLength(1)
      expect(dots[0].flexShrink).toBe(0)
    },
  )

  // #3822: квест на территории по билету несёт чип «Нужен билет», бесплатный — нет.
  it('показывает чип «Нужен билет» только у квеста с тегом', async () => {
    await render(<QuestForCityCard quest={{ ...quest, tags: ['castle', 'ticket-required'] } as any} />)
    expect(screen.getByTestId('quest-card-meta-ticket')).toBeTruthy()
    expect(screen.getByText('Нужен билет')).toBeTruthy()

    await renderCard()
    expect(screen.queryByTestId('quest-card-meta-ticket')).toBeNull()
  })

  it('оставляет подписи явное многоточие вместо тихой обрезки', async () => {
    await renderCard()

    const questLabel = getOnlyHost(screen.getByTestId('quest-card-meta-points'), node => node.props.numberOfLines === 1)

    expect(questLabel.props.numberOfLines).toBe(1)
    expect(StyleSheet.flatten(questLabel.props.style).flexShrink).toBe(1)
  })
})
