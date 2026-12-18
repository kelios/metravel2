/**
 * #3522: выбор квеста на хабе города — несколько квестов (переключатели и
 * строки-ответы), один квест (строка с кнопкой старта) и город без статьи-маршрута.
 */
import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react-native'

import QuestCityPicker from '@/components/quests/QuestCityPicker'
import { formatQuestDuration } from '@/utils/travelTime'

jest.mock('expo-router', () => {
  const { View } = require('react-native')
  return {
    Link: ({ href, children }: { href: string; children?: React.ReactNode }) => <View testID={`href:${href}`}>{children}</View>,
    router: { push: jest.fn() },
    useIsFocused: () => true,
  }
})

jest.mock('@expo/vector-icons/Feather', () => () => null)

const quest = (id: string, title: string, durationMin: number, tags: string[], points = 8) => ({
  id, numericId: 1, title, points, cityId: '19', lat: 52.4, lng: 31, durationMin, tags,
  ratingAvg: null, ratingCount: 0, completionsCount: 0, viewsCount: 0, isCompletedByMe: false,
})

const city = (segment: string, cityName: string, quests: unknown[]) => ({
  segment, alias: segment, cityId: '19', cityIds: ['19'], legacyCityIds: [], legacyAliases: [], cityName,
  countryName: 'Беларусь', countryCode: 'by', lat: 52.4, lng: 31, quests,
}) as never

const GOMEL = city('gomel', 'Гомель', [
  quest('gomel-palace', 'Дворец Румянцевых', 90, ['history']),
  quest('gomel-kids-park-secrets', 'Тайны парка', 80, ['kids', 'age-8-10']),
  quest('gomel-kids-lost-playbill', 'Потерянная афиша', 50, ['kids', 'age-5-7'], 6),
])

describe('QuestCityPicker', () => {
  it('several quests: age and length switches narrow the answer rows', async () => {
    await render(<QuestCityPicker formatDuration={formatQuestDuration} city={GOMEL} />)

    expect(screen.getByText('Квест по возрасту и времени: Гомель')).toBeTruthy()
    expect(screen.getByTestId('quest-city-picker-age-age-5-7')).toBeTruthy()
    expect(screen.getByTestId('quest-city-picker-length-short')).toBeTruthy()
    expect(screen.getByText('5-7 лет · 50 мин · 6 точек')).toBeTruthy()
    expect(screen.getByText(/1 ч 30 мин · 8 точек/)).toBeTruthy()
    expect(screen.getByText(/Возраст не указан/i)).toBeTruthy()
    expect(screen.getByTestId('href:/quests/19/gomel-palace')).toBeTruthy()

    await fireEvent.press(screen.getByTestId('quest-city-picker-age-age-8-10'))
    expect(screen.getByText('Тайны парка')).toBeTruthy()
    expect(screen.queryByText('Дворец Румянцевых')).toBeNull()
    expect(screen.getByText(/это не значит, что они не подходят/i)).toBeTruthy()

    await fireEvent.press(screen.getByTestId('quest-city-picker-length-short'))
    expect(screen.getByTestId('quest-city-picker-empty')).toBeTruthy()

    await fireEvent.press(screen.getByTestId('quest-city-picker-age-all'))
    expect(screen.getByText('Потерянная афиша')).toBeTruthy()
    expect(screen.queryByText('Тайны парка')).toBeNull()
  })

  it('links the author route article of the city', async () => {
    await render(<QuestCityPicker formatDuration={formatQuestDuration} city={GOMEL} />)
    expect(screen.getByTestId('href:/travels/gomel-chto-posmotret-za-odin-den')).toBeTruthy()
    expect(screen.getByText('Статья-маршрут: Гомель')).toBeTruthy()
  })

  it('a single quest: one line «age, time» and a start button, no switches', async () => {
    await render(<QuestCityPicker formatDuration={formatQuestDuration} city={city('orsha', 'Орша', [quest('orsha-kids', 'Квест по Орше', 75, ['kids', 'age-8-10'], 9)])} />)

    expect(screen.getByText('Кому подойдёт квест: Орша')).toBeTruthy()
    expect(screen.getByText('Возраст: 8-10 лет · 1 ч 15 мин · 9 точек')).toBeTruthy()
    expect(screen.getByTestId('href:/quests/19/orsha-kids')).toBeTruthy()
    expect(screen.getByText('Начать квест')).toBeTruthy()
    expect(screen.queryByTestId('quest-city-picker-age')).toBeNull()
    expect(screen.queryByTestId('quest-city-picker-length')).toBeNull()
  })

  it('a city without a route article of its own shows no article link', async () => {
    await render(<QuestCityPicker formatDuration={formatQuestDuration} city={city('baranovichi', 'Барановичи', [
      quest('baranovichi-dva-goroda', 'Два города', 140, ['history']),
      quest('baranovichi-kids-iron-horse', 'Железный конь', 75, ['kids', 'age-8-10']),
    ])} />)

    expect(screen.getByTestId('quest-city-picker')).toBeTruthy()
    expect(screen.queryByText(/Статья-маршрут/)).toBeNull()
    expect(screen.queryAllByTestId(/^href:\/travels\//)).toHaveLength(0)
  })

  it('drops a selection whose switch disappeared after the catalog changed', async () => {
    const { rerender } = await render(<QuestCityPicker formatDuration={formatQuestDuration} city={GOMEL} />)
    await fireEvent.press(screen.getByTestId('quest-city-picker-age-age-5-7'))
    expect(screen.queryByText('Дворец Румянцевых')).toBeNull()

    await rerender(<QuestCityPicker formatDuration={formatQuestDuration} city={city('gomel', 'Гомель', [
      quest('gomel-palace', 'Дворец Румянцевых', 90, ['history']),
      quest('gomel-kids-park-secrets', 'Тайны парка', 80, ['kids', 'age-8-10']),
    ])} />)
    expect(screen.queryByTestId('quest-city-picker-age-age-5-7')).toBeNull()
    expect(screen.getByText('Дворец Румянцевых')).toBeTruthy()
    expect(screen.getByText('Тайны парка')).toBeTruthy()
  })

  it('renders nothing for a city without routable quests', async () => {
    await render(<QuestCityPicker formatDuration={formatQuestDuration} city={city('x', 'X', [])} />)
    expect(screen.queryByTestId('quest-city-picker')).toBeNull()
  })
})

it('distinguishes the walking and mixed Hel routes in the visible picker rows', async () => {
  await render(<QuestCityPicker formatDuration={formatQuestDuration} city={city('hel', 'Хель', [
    quest('hel-fishermen', 'Колокола', 150, ['citywalk']),
    quest('hel-jurata-amber', 'Янтарь', 480, ['roadtrip'], 14),
  ])} />)
  expect(screen.getByText(/^Пешком · 2 ч 30 мин/)).toBeTruthy()
  expect(screen.getByText(/^На машине, финиш пешком · 8 ч/)).toBeTruthy()
})
