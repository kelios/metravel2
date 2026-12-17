import type React from 'react'

let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let WalkDeckPanel: typeof import('@/components/games/WalkDeckPanel.web').default

const mockCards = [
  { title: 'Первая', body: 'Найдите дверь' },
  { title: 'Вторая', body: 'Найдите окно' },
  { title: 'Финал', body: 'Расскажите, что видели' },
]

jest.mock('@/components/games/gamesMedia', () => ({
  useWalkCards: () => ({ data: mockCards, isError: false, isFetching: false, refetch: jest.fn() }),
}))
// Каталог импортирует `./GamesPdfButton` без суффикса платформы: Jest находит его только по виртуальному пути.
jest.mock('../../../components/games/GamesPdfButton', () => () => null, { virtual: true })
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

const deck = { id: 'kids' as const, dataUrl: '/kids-reveal.json', pdfUrl: '/kids.pdf' }
let scrolled: string[]
let original: typeof HTMLElement.prototype.scrollIntoView

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ createElement } = require('react'))
  testDom = require('@testing-library/react/pure')
  WalkDeckPanel = require('@/components/games/WalkDeckPanel.web').default
})

beforeEach(() => {
  window.sessionStorage.clear()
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
  window.sessionStorage.setItem('metravel:games:v1:deck-view:kids', JSON.stringify({ edition: deck.dataUrl, value: 'round' }))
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
