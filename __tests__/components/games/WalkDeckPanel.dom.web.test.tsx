import type React from 'react'

import { manifestToGameActivities, type GameActivity } from '@/components/games/gameActivity'

let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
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

it('keeps the deck actions in view when the round opens and after every move (#4295)', () => {
  const { render, screen, fireEvent } = testDom
  render(createElement(WalkDeckPanel, { deck }))
  expect(scrolled).toEqual([])

  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:deckAction' }))
  expect(scrolled).toHaveLength(1)
  expect(scrolled[0]).toContain('gamesStatic:complete')

  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:earlyFinish' }))
  expect(scrolled).toHaveLength(2)
  expect(scrolled[1]).toContain('gamesStatic:done')

  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:done' }))
  expect(scrolled).toHaveLength(3)
  expect(scrolled[2]).toContain('gamesStatic:replay')
})

it('does not scroll the page when a saved round is restored on load', () => {
  progressStore.getState().saveDeckView('guest', 'deck:kids', deck.payloadUrl!, 'round')
  const { render, screen } = testDom
  render(createElement(WalkDeckPanel, { deck }))
  expect(screen.getByRole('button', { name: 'gamesStatic:complete' })).toBeTruthy()
  expect(scrolled).toEqual([])
})

it('asks before restarting a started deck round (#4297)', async () => {
  const { render, screen, fireEvent, act } = testDom
  render(createElement(WalkDeckPanel, { deck }))
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:deckAction' }))
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:complete' }))
  const progress = () => screen.getByTestId('walk-game-active-card').textContent

  const before = progress()
  mockConfirm.mockResolvedValueOnce(false)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:restartRound' })) })
  expect(mockConfirm).toHaveBeenCalledWith(expect.objectContaining({ message: 'gamesStatic:restartConfirmMessage' }))
  expect(progress()).toBe(before)
  expect(screen.getByRole('button', { name: 'gamesStatic:restartRound' })).toBeTruthy()

  mockConfirm.mockResolvedValueOnce(true)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:restartRound' })) })
  expect(screen.queryByRole('button', { name: 'gamesStatic:restartRound' })).toBeNull()
})

it('reports the deck funnel from the catalog (#4265)', () => {
  mockAnalytics.mockReset()
  const { render, screen, fireEvent } = testDom
  render(createElement(WalkDeckPanel, { deck }))
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:deckAction' }))
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:complete' }))
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:earlyFinish' }))
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:done' }))

  expect(mockAnalytics.mock.calls.map(([name]) => name)).toEqual(['game_open', 'game_start', 'game_complete'])
  const shared = { activity_id: 'kids', kind: 'deck', source: 'catalog' }
  expect(mockAnalytics.mock.calls[1][1]).toMatchObject({ ...shared, edition: '/kids-reveal.json', resumed: false })
  expect(mockAnalytics.mock.calls[2][1]).toMatchObject({ ...shared, score: 1, total: 5, replay: false })
})

it('tells the hub when the player leaves the round for the description (#4297, #3731)', () => {
  const onLeaveRound = jest.fn()
  const { render, screen, fireEvent } = testDom
  render(createElement(WalkDeckPanel, { deck, onLeaveRound }))
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:deckAction' }))
  expect(onLeaveRound).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:back' }))
  expect(onLeaveRound).toHaveBeenCalledWith('kids')
})

it('keeps the round and the funnel of a catalog deck on the ids of the first release (#4267)', () => {
  mockAnalytics.mockReset()
  const fromApi: GameActivity = { ...deck, id: 'gorodskie-sledopyty', origin: 'api', edition: 3 }
  const { render, screen, fireEvent } = testDom
  const { container } = render(createElement(WalkDeckPanel, { deck: fromApi }))
  // Якорь и раунд вкладки остаются на прежнем id: игрок не теряет начатую игру при смене источника.
  expect(container.querySelector('#walk-game-deck-kids')).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:deckAction' }))
  expect(progressStore.getState().byOwner.guest.activities['deck:kids']).toMatchObject({ edition: '3', view: 'round' })
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:complete' }))
  expect(mockAnalytics.mock.calls[1][1]).toMatchObject({ activity_id: 'gorodskie-sledopyty', kind: 'deck', edition: '3' })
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

it('ends a short deck on its last ordinary card instead of an unreachable goal (#4267)', () => {
  mockAnalytics.mockReset()
  const { render, screen, fireEvent } = testDom
  // Колода не из первого выпуска: цель по умолчанию шесть, обычных карточек в ней пять.
  render(createElement(WalkDeckPanel, { deck: { ...deck, id: 'short', legacyId: 'short' } }))
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:deckAction' }))
  for (let step = 0; step < 5; step += 1) fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:complete' }))
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:done' }))

  expect(mockAnalytics.mock.calls.at(-1)![1]).toMatchObject({ activity_id: 'short', score: 5, total: 5 })
})

it('scrolls to the deck and focuses it when the hub asks to continue (#4297)', () => {
  const starts: unknown[] = []
  HTMLElement.prototype.scrollIntoView = function (this: HTMLElement, options?: unknown) { starts.push(options) }
  const view = testDom.render(createElement(WalkDeckPanel, { deck, focusRequest: 0 }))
  expect(starts).toEqual([])
  view.rerender(createElement(WalkDeckPanel, { deck, focusRequest: 1 }))
  expect(starts).toEqual([{ block: 'start' }])
  expect(document.activeElement).toBe(view.container.querySelector('#walk-game-deck-kids'))
})

it('records the finished deck with its best score (#4274)', () => {
  const { render, screen, fireEvent } = testDom
  render(createElement(WalkDeckPanel, { deck }))
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:deckAction' }))
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:complete' }))
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:earlyFinish' }))
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:done' }))
  expect(progressStore.getState().byOwner.guest.activities['deck:kids']).toMatchObject({
    edition: deck.payloadUrl, status: 'completed', bestScore: 1, view: 'round',
  })
})
