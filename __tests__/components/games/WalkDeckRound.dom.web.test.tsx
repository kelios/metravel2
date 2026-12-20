import type React from 'react'

import { manifestToGameActivities, type GameActivity } from '@/components/games/gameActivity'

let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let WalkDeckRound: typeof import('@/components/games/WalkDeckRound').default
let WalkDeckPanel: typeof import('@/components/games/WalkDeckPanel').default
let progressStore: typeof import('@/stores/gameProgressStore').useGameProgressStore

const mockCards = [
  { title: 'Первая', body: 'Найдите дверь' },
  { title: 'Вторая', body: 'Найдите окно' },
  { title: 'Третья', body: 'Найдите арку' },
  { title: 'Четвёртая', body: 'Найдите флюгер' },
  { title: 'Пятая', body: 'Найдите герб' },
  { title: 'Финал', body: 'Расскажите, что видели' },
]

jest.mock('@/components/games/useGameActivities', () => ({
  useWalkCards: () => ({ data: mockCards, isError: false, isFetching: false, refetch: jest.fn() }),
}))
const mockPdfButtons: { url: string }[] = []
jest.mock('@/components/games/GamesPdfButton', () => (props: { url: string }) => {
  mockPdfButtons.push(props)
  return null
})
jest.mock('@/components/ui/LinkPressable', () => {
  const ReactLib = require('react')
  return ({ href, children }: { href: string; children: React.ReactNode }) => ReactLib.createElement('a', { href }, children)
})
const mockConfirm = jest.fn()
jest.mock('@/utils/confirmAction', () => ({ confirmAction: (...args: unknown[]) => mockConfirm(...args) }))
const mockAnalytics = jest.fn()
jest.mock('@/utils/analytics', () => ({
  queueAnalyticsEvent: (name: string, params: Record<string, unknown>) => mockAnalytics(name, params),
  sendAnalyticsEvent: (name: string, params: Record<string, unknown>) => mockAnalytics(name, params),
}))
jest.mock('@/i18n/LocaleProvider', () => ({
  ...jest.requireActual('@/i18n/LocaleProvider'),
  useTranslation: () => ({ t: (key: string) => key }),
}))

const deck = manifestToGameActivities({
  revision: 'test',
  coloringIndexUrl: '/coloring.json',
  quizzes: [],
  decks: [{ id: 'kids', dataUrl: '/kids-reveal.json', pdfUrl: '/kids.pdf', meta: {} }],
  routeTasks: [],
  collections: [],
})[0]
let scrolled: string[]
let original: typeof HTMLElement.prototype.scrollIntoView

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ createElement } = require('react'))
  testDom = require('@testing-library/react/pure')
  // Фокус и прокрутка — web-файл пары `viewFocus`; Jest по умолчанию берёт native.
  jest.doMock('@/utils/viewFocus', () => jest.requireActual('@/utils/viewFocus.web'))
  WalkDeckRound = require('@/components/games/WalkDeckRound').default
  WalkDeckPanel = require('@/components/games/WalkDeckPanel').default
  progressStore = require('@/stores/gameProgressStore').useGameProgressStore
  require('@/stores/authStore').useAuthStore.setState({ authReady: true, isAuthenticated: false, userId: null })
})

beforeEach(() => {
  progressStore.setState({ byOwner: {} })
  scrolled = []
  original = HTMLElement.prototype.scrollIntoView
  HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
    expect(this.style.scrollMarginBottom).toContain('--mt-dock-h')
    scrolled.push(this.textContent ?? '')
  }
})

afterEach(() => {
  HTMLElement.prototype.scrollIntoView = original
  testDom.cleanup()
  mockPdfButtons.length = 0
})

type RoundProps = Partial<import('react').ComponentProps<typeof WalkDeckRound>>
const onExit = jest.fn()
const onComplete = jest.fn()
const round = (props: RoundProps = {}) => createElement(WalkDeckRound, {
  deck, source: 'catalog', nextStep: null, onExit, menu: [], onComplete, ...props,
})

it('keeps the deck actions in view after every move, the finale included (#4295)', () => {
  const { render, screen, fireEvent } = testDom
  render(round())
  // Раунд открывается на странице занятия: сохранённое место не прокручивает страницу.
  expect(scrolled).toEqual([])

  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:complete' }))
  expect(scrolled).toHaveLength(1)
  expect(scrolled[0]).toContain('gamesStatic:complete')

  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:earlyFinish' }))
  expect(scrolled).toHaveLength(2)
  expect(scrolled[1]).toContain('gamesStatic:done')

  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:done' }))
  expect(scrolled).toHaveLength(3)
  expect(scrolled[2]).toContain('gamesStatic:replay')
  expect(onComplete).toHaveBeenCalledTimes(1)
})

it('asks before restarting a started deck round from the round menu (#4297)', async () => {
  const { render, screen, fireEvent, act } = testDom
  render(round())
  // До первого хода в меню нечего начинать заново.
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:roundMenu' }))
  expect(screen.queryByRole('button', { name: 'gamesStatic:restartRound' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:complete' }))
  const progress = () => screen.getByTestId('game-round').textContent
  const restartFromMenu = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:roundMenu' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:restartRound' })) })
  }

  const before = progress()
  mockConfirm.mockResolvedValueOnce(false)
  await restartFromMenu()
  expect(mockConfirm).toHaveBeenCalledWith(expect.objectContaining({ message: 'gamesStatic:restartConfirmMessage' }))
  expect(progress()).toBe(before)

  mockConfirm.mockResolvedValueOnce(true)
  await restartFromMenu()
  expect(progressStore.getState().byOwner.guest.activities['deck:kids'].round).toMatchObject({ cursor: 0, completed: 0 })
})

it('reports the deck round funnel with the entry source (#4265)', () => {
  mockAnalytics.mockReset()
  const { render, screen, fireEvent } = testDom
  render(round())
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:complete' }))
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:earlyFinish' }))
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:done' }))

  // `game_open` колоды шлёт страница занятия при старте раунда, не сам раунд.
  expect(mockAnalytics.mock.calls.map(([name]) => name)).toEqual(['game_start', 'game_complete'])
  const shared = { activity_id: 'gorodskie-sledopyty', kind: 'deck', source: 'catalog' }
  expect(mockAnalytics.mock.calls[0][1]).toMatchObject({ ...shared, edition: '/kids-reveal.json', resumed: false })
  expect(mockAnalytics.mock.calls[1][1]).toMatchObject({ ...shared, score: 1, total: 5, replay: false })
})

it('leaves the round for the description on the exit button without a question', () => {
  onExit.mockReset()
  mockConfirm.mockReset()
  const { render, screen, fireEvent } = testDom
  render(round())
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:back' }))
  expect(onExit).toHaveBeenCalledTimes(1)
  expect(mockConfirm).not.toHaveBeenCalled()
})

it('keeps the round of a catalog deck on the id of the first release (#4267)', () => {
  mockAnalytics.mockReset()
  const fromApi: GameActivity = { ...deck, origin: 'api', edition: 3 }
  const { render, screen, fireEvent } = testDom
  render(round({ deck: fromApi }))
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:complete' }))
  expect(Object.keys(progressStore.getState().byOwner.guest.activities)).toEqual(['deck:kids'])
  expect(mockAnalytics.mock.calls[0][1]).toMatchObject({ activity_id: 'gorodskie-sledopyty', kind: 'deck', edition: '3' })
})

it('ends a short deck on its last ordinary card instead of an unreachable goal (#4267)', () => {
  mockAnalytics.mockReset()
  const { render, screen, fireEvent } = testDom
  // Колода не из первого выпуска: цель по умолчанию шесть, обычных карточек в ней пять.
  render(round({ deck: { ...deck, id: 'short', legacyId: 'short' } }))
  for (let step = 0; step < 5; step += 1) fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:complete' }))
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:done' }))

  expect(mockAnalytics.mock.calls.at(-1)![1]).toMatchObject({ activity_id: 'short', score: 5, total: 5 })
})

it('records the finished deck with its best score and shows the finale (#4274, #4272)', () => {
  const { render, screen, fireEvent } = testDom
  render(round())
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:complete' }))
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:earlyFinish' }))
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:done' }))
  expect(progressStore.getState().byOwner.guest.activities['deck:kids']).toMatchObject({
    edition: deck.payloadUrl, status: 'completed', bestScore: 1,
  })
  expect(screen.getByTestId('game-finale')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'gamesStatic:allGames' }).getAttribute('href')).toBe('/games')
})

describe('deck card on the hub (#4272)', () => {
  it('leads to the deck address instead of opening the round in place', () => {
    const { container } = testDom.render(createElement(WalkDeckPanel, { deck }))
    const link = container.querySelector('a')
    expect(link?.getAttribute('href')).toBe('/games/gorodskie-sledopyty?from=catalog')
    expect(link?.textContent).toContain('gamesStatic:play')
    expect(container.querySelector('#walk-game-deck-kids')).toBeTruthy()
    expect(testDom.screen.queryByRole('button', { name: 'gamesStatic:complete' })).toBeNull()
  })

  it('names the link «resume» when a round is waiting on the device', () => {
    const { container } = testDom.render(createElement(WalkDeckPanel, { deck, resumable: true }))
    expect(container.querySelector('a')?.textContent).toContain('gamesStatic:resumeRound')
  })

  it('offers the PDF only when the deck has a print file (#4267)', () => {
    const { render, cleanup } = testDom
    render(createElement(WalkDeckPanel, { deck }))
    expect(mockPdfButtons.at(-1)).toMatchObject({ url: '/kids.pdf' })
    cleanup()
    mockPdfButtons.length = 0

    render(createElement(WalkDeckPanel, { deck: { ...deck, printUrl: null, situations: ['walk'] } }))
    expect(mockPdfButtons).toEqual([])
  })
})
