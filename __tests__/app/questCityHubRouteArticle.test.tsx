/**
 * #3524: на хабе города статья-маршрут из реестра `utils/questCityRouteArticles.js`
 * стояла дважды — ссылкой в выборе квеста и карточкой в «Путешествия — <город>».
 * Серверный HTML (`scripts/lib/questWebProjection.js`) повтор уже снимал.
 * Тест рисует экран хаба с настоящими выбором квеста и разделом статей: адрес
 * статьи-маршрута встречается ровно один раз, остальные статьи на месте, город
 * без записи в реестре показывает раздел целиком. Id и slug берутся из реестра.
 */
import React from 'react'
import { Platform, StyleSheet } from 'react-native'
import { render } from '@testing-library/react-native'

import { QUEST_CITY_ROUTE_ARTICLES } from '@/utils/questCityRouteArticles'

let mockCityParam = 'gomel'
let mockQuests: unknown[] = []
let mockTravels: unknown[] = []
const mockTravelsLimits: (number | undefined)[] = []

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ city: mockCityParam }),
  useNavigation: () => ({ setOptions: jest.fn() }),
  useRouter: () => ({ replace: jest.fn(), push: jest.fn() }),
  useIsFocused: () => true,
  Stack: { Screen: () => null },
  // Ссылка выбора квеста (`QuestLandingCityLinks` → `LinkPressable`) оставляет свой адрес в дереве.
  Link: ({ href, children }: { href: string; children?: React.ReactNode }) => {
    const { createElement } = jest.requireActual('react')
    const { View } = jest.requireActual('react-native')
    return createElement(View, { href }, children)
  },
}))
// Экран каталога рисует только то, что маршрут города передал ему в `route`.
jest.mock('@/screens/tabs/QuestsScreenRoute', () => {
  const { createElement, Fragment } = jest.requireActual('react')
  return {
    __esModule: true,
    default: ({ route }: { route: { intro: React.ReactNode; footer: React.ReactNode } }) =>
      createElement(Fragment, null, route.intro, route.footer),
  }
})
jest.mock('@/components/seo/LazyInstantSEO', () => () => null)
jest.mock('@/components/quests/QuestCityLandingSections', () => () => null)
jest.mock('@/hooks/useQuestCityWalk', () => ({ useQuestCityWalk: () => ({ walk: null, settled: true }) }))
jest.mock('@/hooks/useQuestsApi', () => ({
  useQuestsList: () => ({ quests: mockQuests, loading: false, failed: false, refetch: jest.fn() }),
}))
jest.mock('@/hooks/useTravelsForQuest', () => ({
  useTravelsForQuest: (_query: unknown, opts?: { limit?: number }) => {
    mockTravelsLimits.push(opts?.limit)
    return { loading: false, matches: mockTravels.slice(0, opts?.limit ?? mockTravels.length) }
  },
}))
jest.mock('@/components/ui/UnifiedTravelCard', () => {
  const { createElement } = jest.requireActual('react')
  const { Text } = jest.requireActual('react-native')
  return {
    __esModule: true,
    default: ({ testID, title, webHref }: { testID: string; title: string; webHref?: string }) =>
      createElement(Text, { testID, href: webHref }, title),
  }
})

import QuestsByCityScreen from '@/app/(tabs)/quests/[city]/index'
import { DESIGN_TOKENS } from '@/constants/designSystem'

const quest = (id: string, cityId: string, cityName: string) => ({
  id, numericId: 1, title: `Квест ${id}`, cityId, cityName, countryCode: 'BY', countryName: 'Беларусь',
  lat: 52.43, lng: 30.99, points: 6, durationMin: 90, difficulty: 'easy', tags: [], ratingAvg: null,
  ratingCount: 0, completionsCount: 0, viewsCount: 0, isCompletedByMe: false, firstCompleter: null,
  contentLocale: 'ru', availableLocales: ['ru'],
})

const travel = (id: number, slug: string, name: string) => ({
  travel: { id, slug, name, cityName: '', countryName: 'Беларусь', travel_image_thumb_url: null },
  score: 100,
  distanceKm: 1,
})

const CITIES = [
  ['gomel', '19', 'Гомель'],
  ['mogilev', '14', 'Могилёв'],
] as const

const countHref = (tree: unknown, href: string) => (JSON.stringify(tree).match(
  new RegExp(`"href":"${href.replace(/[/.]/g, '\\$&')}"`, 'g')) ?? []).length

const originalOS = Platform.OS

beforeEach(() => {
  // Подвал города с разделом статей рисуется на web.
  ;(Platform as { OS: string }).OS = 'web'
  mockTravelsLimits.length = 0
})

afterAll(() => {
  ;(Platform as { OS: string }).OS = originalOS
})

describe('#3524 статья-маршрут на хабе города — один вход', () => {
  it.each(CITIES)('%s: адрес статьи-маршрута один раз, остальные статьи на месте', async (segment, cityId, cityName) => {
    const article = QUEST_CITY_ROUTE_ARTICLES[segment]
    expect(article).toBeTruthy()
    mockCityParam = segment
    mockQuests = [quest(`${segment}-old-town`, cityId, cityName), quest(`${segment}-park`, cityId, cityName)]
    mockTravels = [
      travel(article.id, article.slug, 'Статья-маршрут'),
      travel(9001, 'other-one', 'Другая статья 1'),
      travel(9002, 'other-two', 'Другая статья 2'),
      travel(9003, 'other-three', 'Другая статья 3'),
      travel(9004, 'other-four', 'Другая статья 4'),
    ]

    const screen = await render(<QuestsByCityScreen />)
    await screen.findByTestId('quest-city-picker')
    await screen.findByTestId('quest-travel-card-9001')

    expect(countHref(screen.toJSON(), `/travels/${article.slug}`)).toBe(1)
    expect(screen.queryByTestId(`quest-travel-card-${article.id}`)).toBeNull()
    // Раздел остаётся полным: исключённую статью запросили сверх лимита.
    for (const id of [9001, 9002, 9003, 9004]) expect(screen.getByTestId(`quest-travel-card-${id}`)).toBeTruthy()
    expect(mockTravelsLimits.at(-1)).toBe(5)
  })

  it('пустой после исключения раздел не рисует заголовок', async () => {
    const article = QUEST_CITY_ROUTE_ARTICLES.gomel
    mockCityParam = 'gomel'
    mockQuests = [quest('gomel-old-town', '19', 'Гомель'), quest('gomel-park', '19', 'Гомель')]
    mockTravels = [travel(article.id, article.slug, 'Статья-маршрут')]

    const screen = await render(<QuestsByCityScreen />)
    await screen.findByTestId('quest-city-picker')

    expect(countHref(screen.toJSON(), `/travels/${article.slug}`)).toBe(1)
    expect(screen.queryByText(/Путешествия/)).toBeNull()
  })

  it('город без статьи-маршрута в реестре показывает все статьи', async () => {
    expect(QUEST_CITY_ROUTE_ARTICLES).not.toHaveProperty('orsha')
    mockCityParam = 'orsha'
    mockQuests = [quest('orsha-old-town', '30', 'Орша'), quest('orsha-park', '30', 'Орша')]
    mockTravels = [travel(9001, 'other-one', 'Другая статья 1'), travel(9002, 'other-two', 'Другая статья 2')]

    const screen = await render(<QuestsByCityScreen />)
    await screen.findByTestId('quest-travel-card-9001')

    expect(screen.getByTestId('quest-travel-card-9002')).toBeTruthy()
    expect(mockTravelsLimits.at(-1)).toBe(4)
  })
})

// #5553: вступление — последний блок перед сеткой каталога (`introSlot`), своего
// отступа у сетки нет. Без обёртки заголовок стоял вплотную к карточке (0 px).
it('#5553 между заголовком «Все квесты города» и сеткой есть отступ, и он один', async () => {
  mockCityParam = 'orsha'
  mockQuests = [quest('orsha-old-town', '30', 'Орша'), quest('orsha-park', '30', 'Орша')]
  mockTravels = []

  const screen = await render(<QuestsByCityScreen />)
  await screen.findByTestId('quest-city-picker')
  const heading = screen.getByRole('header', { name: 'Все квесты города' })
  const intro = StyleSheet.flatten(heading.parent?.props.style)

  expect(intro).toMatchObject({ gap: DESIGN_TOKENS.spacing.md, paddingBottom: DESIGN_TOKENS.spacing.md })
  // Отступ держит колонка: свой у заголовка удвоил бы его на странице страны и «не найдено».
  const own = StyleSheet.flatten(heading.props.style) as Record<string, unknown>
  expect(Object.keys(own).filter((key) => /^(margin|padding)/.test(key))).toEqual([])
})
