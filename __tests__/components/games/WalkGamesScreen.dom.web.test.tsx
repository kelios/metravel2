import type React from 'react'

import { translate } from '@/i18n'
import { gamesStaticResources as ru } from '@/i18n/locales/ru/static/games_static'
import { resolveStaticRouteSeo } from '@/utils/seoRoutes/staticRoutes'

let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let WalkGamesScreen: typeof import('@/components/games/WalkGamesScreen.web').default

const mockSeo: Record<string, unknown>[] = []
let mockParams: Record<string, string> = {}
let mockLocale = 'ru'
const mockManifest = {
  quizzes: [] as unknown[],
  decks: [{ id: 'adults', dataUrl: '/adults.json', pdfUrl: '/adults.pdf' }],
  routeTasks: [] as unknown[],
  collections: [{ id: 'book', title: 'Книжка', sheetCount: 4, pdfUrl: '/book.pdf' }],
}

jest.mock('@/i18n/format', () => ({ ...jest.requireActual('@/i18n/format'), getActiveLocale: () => mockLocale }))

jest.mock('expo-router', () => ({ useLocalSearchParams: () => mockParams }))
jest.mock('@/components/seo/LazyInstantSEO', () => (props: Record<string, unknown>) => {
  mockSeo.push(props)
  return null
})
jest.mock('@/components/layout/ScreenHeaderContext', () => ({ useScreenHeader: () => undefined }))
jest.mock('@/components/layout/bottomChromeInset', () => ({ useScrollBottomPadding: () => 0, asBottomDimension: (value: number) => value }))
jest.mock('@/components/ui/LinkPressable', () => () => null)
jest.mock('@/hooks/useHydrationReady', () => ({ useHydrationReady: () => true }))
jest.mock('@/components/games/gamesMedia', () => ({
  useGamesMediaManifest: () => ({ data: mockManifest, isError: false, isPending: false, refetch: jest.fn() }),
}))
// Экран импортирует соседей без суффикса платформы: Jest находит их только по виртуальному пути.
for (const name of ['GamesPdfButton', 'RoadQuizScreen', 'RoadQuizSection']) {
  jest.doMock(`../../../components/games/${name}`, () => () => null, { virtual: true })
}
const mockDeckPanels: { deck: { id: string }; onLeaveRound?: (id: string) => void }[] = []
jest.doMock('../../../components/games/WalkDeckPanel', () => (props: (typeof mockDeckPanels)[number]) => {
  mockDeckPanels.push(props)
  return null
}, { virtual: true })

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ createElement } = require('react'))
  testDom = require('@testing-library/react/pure')
  WalkGamesScreen = require('@/components/games/WalkGamesScreen.web').default
})

afterEach(() => {
  testDom.cleanup()
  mockSeo.length = 0
  mockParams = {}
  mockLocale = 'ru'
  window.sessionStorage.clear()
})

it('sets the games head on client navigation from the same static route entry as SSR (#4296)', () => {
  const expected = resolveStaticRouteSeo('/games', translate)!
  for (const params of [{}, { quiz: 'poland' }]) {
    mockParams = params
    testDom.render(createElement(WalkGamesScreen))
    expect(mockSeo.at(-1)).toMatchObject({
      title: expected.title,
      description: expected.description,
      canonical: 'https://metravel.by/games',
    })
    testDom.cleanup()
  }
  expect(expected.title).toBe(translate('gamesStatic:seoTitle'))
})

it('offers to continue a deck round of this tab at the top of the hub (#4297)', () => {
  const { render, screen, fireEvent } = testDom
  const empty = render(createElement(WalkGamesScreen))
  expect(screen.queryByRole('button', { name: /Продолжить игру/ })).toBeNull()
  empty.unmount()

  window.sessionStorage.setItem('metravel:games:v1:deck-view:adults', JSON.stringify({ edition: '/adults.json', value: 'round' }))
  const target = document.createElement('div')
  target.id = 'walk-game-deck-adults'
  target.tabIndex = -1
  const scrolled = jest.fn()
  target.scrollIntoView = scrolled
  document.body.appendChild(target)
  try {
    render(createElement(WalkGamesScreen))
    const resume = screen.getByRole('button', { name: 'Продолжить игру: Город на двоих' })
    expect(resume.compareDocumentPosition(screen.getByRole('heading', { level: 2, name: translate('gamesStatic:walkTitle') })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(resume)
    expect(scrolled).toHaveBeenCalledWith({ block: 'start' })
    expect(document.activeElement).toBe(target)

    // #3731: ушёл из раунда к описанию — «Продолжить игру: <колода>» остаётся только у колоды.
    testDom.act(() => mockDeckPanels.at(-1)!.onLeaveRound!('adults'))
    expect(screen.queryByRole('button', { name: /Продолжить игру/ })).toBeNull()
  } finally {
    target.remove()
  }
})

it('states the Russian content language once, only when the interface is in another language (#4297)', () => {
  const languageNotes = () => screen().queryAllByText(/на русском|in Russian|по-русски/i)
  const screen = () => testDom.screen
  testDom.render(createElement(WalkGamesScreen))
  expect(languageNotes()).toHaveLength(0)
  testDom.cleanup()

  mockLocale = 'en'
  testDom.render(createElement(WalkGamesScreen))
  // Одна строка на весь каталог, а не подпись в каждом разделе.
  expect(screen().getAllByText(translate('gamesStatic:languageNote'))).toHaveLength(1)
  // Русские тексты, которые хаб и статья показывают всегда, о языке не говорят.
  const alwaysShown = Object.entries(ru).filter(([key]) => key !== 'languageNote')
  expect(alwaysShown.filter(([, text]) => /русск/i.test(text))).toEqual([])
})
