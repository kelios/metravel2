jest.mock('@/hooks/useQuestContentLocale', () => ({ useQuestContentLocale: () => 'pl' }))
/**
 * #1569: то же содержание, что у краулера.
 *
 * Статический HTML посадочной города несёт заметки о местах, и после гидратации
 * их обязан показать экран. Текст, который видит только краулер, — это
 * клоакинг, поэтому здесь проверяется сам факт: модель прогулки доезжает до
 * разметки теми же предложениями, а без модели секции просто нет.
 */
import React from 'react'
import { render, screen } from '@testing-library/react-native'

import QuestCityLandingSections from '@/components/quests/QuestCityLandingSections'
import { QuestLandingSectionTitle } from '@/components/quests/QuestLandingLayout'

jest.mock('expo-router', () => ({
  Link: ({ children }: { children?: React.ReactNode }) => children ?? null,
}))

jest.mock('@expo/vector-icons/Feather', () => () => null)

const CITY = {
  segment: 'rome',
  alias: 'rome',
  cityId: '121',
  cityIds: ['121'],
  legacyAliases: [],
  cityName: 'Рим',
  countryName: 'Италия',
  countryCode: 'it',
  lat: 41.89,
  lng: 12.49,
  quests: [
    {
      id: 'rome-forum',
      numericId: 1,
      title: 'Квест по Риму: Форум',
      points: 2,
      cityId: '121',
      lat: 41.89,
      lng: 12.49,
      durationMin: 120,
      ratingAvg: null,
      ratingCount: 0,
      completionsCount: 0,
      viewsCount: 0,
      isCompletedByMe: false,
      firstCompleter: null,
    },
  ],
} as never

const WALK = {
  places: [
    {
      questId: 'rome-forum',
      questTitle: 'Квест по Риму: Форум',
      pointIndex: 0,
      title: 'Капитолий',
      location: 'Площадь Микеланджело',
      sentences: ['Площадь перестроил Микеланджело, и это его единственный градостроительный проект.'],
      openingHours: 'вт–вс 09:30–19:30',
      ticketPrice: '16 евро',
      isMuseum: true,
    },
  ],
  otherPlaces: ['Римский форум'],
  routes: [
    {
      questId: 'rome-forum',
      title: 'Квест по Риму: Форум',
      pointCount: 2,
      optionalCount: 1,
      museumCount: 1,
      durationMin: 120,
      difficulty: 'easy',
      petFriendly: true,
      startLocation: 'Площадь Венеции',
      finishLocation: 'Улица Императорских форумов',
    },
  ],
}

describe('QuestCityLandingSections', () => {
  // #5290: «Билет» — только музею; у кафе с заполненной ценой подпись нейтральная.
  it('подписывает цену кафе «Цена», а не «Билет»', async () => {
    const cafe = { ...WALK.places[0], title: 'Пышечная', location: '', ticketPrice: 'оплата по меню', isMuseum: false }
    await render(<QuestCityLandingSections city={CITY} nearbyCities={[]} walk={{ ...WALK, places: [cafe] }} />)

    expect(screen.getByText('Цена: оплата по меню')).toBeTruthy()
    expect(screen.queryByText('Билет: оплата по меню')).toBeNull()
  })

  it('показывает заметки о местах и структуру маршрута теми же фразами, что и SSG', async () => {
    await render(<QuestCityLandingSections city={CITY} nearbyCities={[]} walk={WALK} />)

    expect(screen.getByTestId('quest-city-walk')).toBeTruthy()
    expect(screen.getByText('Что увидите по дороге: Рим')).toBeTruthy()
    expect(screen.getByText('Капитолий — Площадь Микеланджело')).toBeTruthy()
    expect(
      screen.getByText('Площадь перестроил Микеланджело, и это его единственный градостроительный проект.'),
    ).toBeTruthy()
    expect(screen.getByText('Часы работы: вт–вс 09:30–19:30')).toBeTruthy()
    expect(screen.getByText('Билет: 16 евро')).toBeTruthy()
    // #2654: перечень «Ещё по дороге» и шаблонные секции сняты.
    expect(screen.queryByText('Ещё по дороге: Римский форум.')).toBeNull()
    expect(screen.queryByTestId('quest-city-overview')).toBeNull()
    expect(screen.queryByTestId('quest-city-practical')).toBeNull()

    expect(screen.getByTestId('quest-city-routes')).toBeTruthy()
    expect(
      screen.getByText(
        'Квест «Квест по Риму: Форум»: 2 точки, примерно 2 ч, сложность — лёгкая.' +
          ' По желанию — 1 точка: их можно пропустить.' +
          ' Старт — Площадь Венеции, финиш — Улица Императорских форумов.' +
          ' Музеев по дороге: 1 — часы работы лучше проверить заранее.' +
          ' Маршрут отмечен как подходящий для прогулки с собакой.',
      ),
    ).toBeTruthy()
  })

  it('не рисует пустых секций, пока бандлы квестов не загружены', async () => {
    await render(<QuestCityLandingSections city={CITY} nearbyCities={[]} walk={null} />)

    expect(screen.queryByTestId('quest-city-walk')).toBeNull()
    expect(screen.queryByTestId('quest-city-routes')).toBeNull()
    expect(screen.queryByTestId('quest-city-overview')).toBeNull()
  })
})


it('#2482 marks route titles, city names and original place descriptions on the landing', async () => {
  const { Platform } = require('react-native')
  const originalOS = Platform.OS
  Platform.OS = 'web'
  try {
    const tree = await render(<QuestCityLandingSections city={CITY} nearbyCities={[]} walk={WALK} />)
    const marked = tree.container.queryAll((node) => node.props.lang === 'ru')
      .map((node) => String(node.props.children))
    expect(marked.some((text) => text.includes('Квест по Риму'))).toBe(true)
    expect(marked.some((text) => text.includes('Рим'))).toBe(true)
    expect(marked.some((text) => text.includes('Капитолий'))).toBe(true)
  } finally { Platform.OS = originalOS }
})

it('#2482 marks the city name interpolated into the catalog section heading', async () => {
  const { Platform } = require('react-native')
  const originalOS = Platform.OS
  Platform.OS = 'web'
  try {
    const tree = await render(<QuestLandingSectionTitle colors={{ text: '#000' } as never}>Choose a quest in Могилёв</QuestLandingSectionTitle>)
    expect(tree.container.queryAll((node) => node.props.lang === 'ru')
      .some((node) => node.props.children === 'Могилёв')).toBe(true)
    expect(tree.getByRole('header')).toHaveTextContent('Choose a quest in Могилёв')
  } finally { Platform.OS = originalOS }
})

it('explains that the mixed route needs a car without putting the walking route in that group', async () => {
  await render(<QuestCityLandingSections city={CITY} nearbyCities={[]} walk={{ ...WALK, routes: [
    { ...WALK.routes[0], questId: 'hel-fishermen', title: 'Колокола', durationMin: 150 },
    { ...WALK.routes[0], questId: 'hel-jurata-amber', title: 'Янтарь', durationMin: 480 },
  ] }} />)
  expect(screen.getByText(/«Колокола».*Пешком/)).toBeTruthy()
  expect(screen.getByText(/«Янтарь».*между остановками нужна машина.*последние три точки пешком/)).toBeTruthy()
})
