import type React from 'react'

import { parseGameActivityDetail } from '@/components/games/gameActivityDetail'

let dom: typeof import('@testing-library/react/pure')
let createElement: typeof React.createElement
let MiniGamePage: typeof import('@/components/games/MiniGamePage').default
const mockReport = jest.fn()
const mockComplete = jest.fn()
const mockEvent = jest.fn()
const mockConfirm = jest.fn()

jest.mock('@/utils/confirmAction', () => ({ confirmAction: (...args: unknown[]) => mockConfirm(...args) }))

jest.mock('@/utils/gameAnalytics', () => ({
  ...jest.requireActual('@/utils/gameAnalytics'),
  trackGameComplete: (...args: unknown[]) => mockEvent(...args),
}))
jest.mock('@/components/ui/BottomSheet', () => ({ visible, children, footer }: {
  visible: boolean; children: React.ReactNode; footer: React.ReactNode
}) => visible ? require('react').createElement('div', null, children, footer) : null)

jest.mock('@/components/games/gameActivityApi', () => ({ reportGameActivityEvent: (...args: unknown[]) => mockReport(...args) }))
jest.mock('@/components/games/useGameProgressOwner', () => ({ useGameProgressOwner: () => 'guest' }))
jest.mock('@/components/ui/LinkPressable', () => ({ href, children }: { href: string; children: React.ReactNode }) =>
  require('react').createElement('a', { href }, children))
jest.mock('@/components/ui/ImageCardMedia', () => () => null)
jest.mock('@/i18n/LocaleProvider', () => ({
  ...jest.requireActual('@/i18n/LocaleProvider'),
  useTranslation: () => ({ t: (key: string, params?: Record<string, unknown>) => require('@/i18n').translate(key, params) }),
}))

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@/utils/viewFocus', () => jest.requireActual('@/utils/viewFocus.web'))
  ;({ createElement } = require('react'))
  dom = require('@testing-library/react/pure')
  MiniGamePage = require('@/components/games/MiniGamePage').default
  require('@/stores/gameProgressStore').useGameProgressStore.setState({ completeGame: mockComplete })
  HTMLElement.prototype.scrollIntoView = () => undefined
})

afterEach(() => {
  dom.cleanup()
  jest.useRealTimers()
  mockEvent.mockClear()
  mockConfirm.mockReset()
  mockReport.mockClear()
  mockComplete.mockClear()
})

const question = { travelId: 1, statement: 'A', isTrue: false, explain: 'B' }
const game = { kind: 'truefalse', items: [question, { ...question, isTrue: true, statement: 'C' }] }

function start(content: { kind: string; pairs?: unknown[] } = game) {
  const activity = parseGameActivityDetail({
    kind: 'mini-game', engine: content.kind, slug: 'mini-test', title: 'Test', edition: 1,
    bindings: [{ target_type: 'travel', target_id: '1' }], payload: { schemaVersion: 1, game: content },
  })!
  dom.render(createElement(MiniGamePage, { activity, source: 'catalog', nextStep: null }))
  return (key: string) => dom.fireEvent.click(dom.screen.getByTestId(key))
}

it('keeps the timer optional and permits completion after five minutes, with fresh scores on replay', () => {
  jest.useFakeTimers()
  const click = start()
  click('mini-timer')
  click('mini-play')
  expect(dom.screen.getByTestId('mini-countdown').textContent).toBe('5:00')
  dom.act(() => { jest.advanceTimersByTime(300000) })
  expect(dom.screen.getByTestId('mini-countdown').textContent).toContain('Пять минут')
  click('mini-truefalse-true')
  click('mini-truefalse-next')
  click('mini-truefalse-true')
  click('mini-truefalse-next')
  click('mini-results')
  expect(dom.screen.getByTestId('game-finale').textContent).toContain('1 из 2')
  expect(mockReport).toHaveBeenCalledTimes(1)
  expect(mockComplete).toHaveBeenCalledTimes(1)
  dom.fireEvent.click(dom.screen.getByRole('button', { name: 'Сыграть ещё раз' }))
  expect(dom.screen.getByTestId('mini-countdown').textContent).toBe('5:00')
  expect(dom.screen.getByTestId('mini-truefalse-card-0')).toBeTruthy()
  click('mini-truefalse-false')
  click('mini-truefalse-next')
  click('mini-truefalse-true')
  click('mini-truefalse-next')
  click('mini-results')
  expect(mockEvent.mock.calls.map(([, result]) => result.replay)).toEqual([false, true])
})

it('requires both stakes and host settlement before moving on, including the last question', () => {
  const click = start()
  click('mini-teams')
  dom.fireEvent.click(dom.screen.getByRole('button', { name: 'Понятно' }))
  expect(dom.screen.queryByTestId('mini-countdown')).toBeNull()
  for (const index of [0, 1]) {
    click('mini-bet-1-2')
    click('mini-show-answer')
    expect(dom.screen.queryByTestId('mini-truefalse-verdict')).toBeNull()
    click('mini-bet-2-3')
    click('mini-show-answer')
    click('mini-truefalse-next')
    expect(dom.screen.getByTestId(`mini-truefalse-card-${index}`)).toBeTruthy()
    click('mini-right-1')
    click('mini-settle')
    click('mini-truefalse-next')
  }
  click('mini-results')
  expect(dom.screen.getByTestId('game-score-row-0').textContent).toContain('Очки: 4')
  expect(dom.screen.getByTestId('game-score-row-1').textContent).toContain('Очки: -6')
  dom.fireEvent.click(dom.screen.getByRole('button', { name: 'Сыграть ещё раз' }))
  expect(dom.screen.getByTestId('game-driver-notice')).toBeTruthy()
  expect(dom.screen.queryByTestId('mini-bet-1-2')).toBeNull()
  dom.fireEvent.click(dom.screen.getByRole('button', { name: 'Понятно' }))
  expect(dom.screen.getByTestId('mini-bet-1-2')).toBeTruthy()
})

it('alternates team bets for matched pairs and retains the board until the final pair', () => {
  const pairs = ['a', 'b'].map(label => ({ travelId: 1, image: `/travel-games-media/demo/${label}.webp`, label }))
  const click = start({ kind: 'memory', pairs } as const)
  click('mini-teams')
  dom.fireEvent.click(dom.screen.getByRole('button', { name: 'Понятно' }))
  click('mini-bet-1-1')
  click('mini-memory-card-0')
  click('mini-memory-card-1')
  expect(dom.screen.queryByTestId('mini-results')).toBeNull()
  click('mini-bet-2-3')
  click('mini-memory-card-2')
  click('mini-memory-card-3')
  click('mini-results')
  expect(dom.screen.getByTestId('game-score-row-0').textContent).toContain('Очки: 1')
  expect(dom.screen.getByTestId('game-score-row-1').textContent).toContain('Очки: 3')
})

it('shows both missed cards before handing the phone to the next player', () => {
  jest.useFakeTimers()
  const pairs = ['a', 'b'].map(label => ({ travelId: 1, image: `/travel-games-media/demo/${label}.webp`, label }))
  const click = start({ kind: 'memory', pairs })
  const press = (name: string) => dom.fireEvent.click(dom.screen.getByRole('button', { name }))
  press('Как играем')
  dom.fireEvent.click(dom.screen.getByText('Передаём телефон по очереди'))
  press('Начать')
  press('Я готов')
  click('mini-memory-card-0')
  click('mini-memory-card-3')
  expect(dom.screen.queryByTestId('game-pass-phone')).toBeNull()
  expect(dom.screen.queryByTestId('mini-memory-cover-3')).toBeNull()
  dom.act(() => { jest.advanceTimersByTime(900) })
  expect(dom.screen.getByTestId('game-pass-phone').textContent).toContain('Игроку 2')
  press('Я готов')
  expect(dom.screen.getByTestId('mini-memory-cover-3')).toBeTruthy()
})

it('keeps the active round when the mode is unchanged or a restart is declined', async () => {
  const click = start()
  const apply = async (change: boolean) => {
    click('game-round-menu')
    dom.fireEvent.click(dom.screen.getByRole('button', { name: 'Как играем' }))
    if (change) dom.fireEvent.click(dom.screen.getByText('Передаём телефон по очереди'))
    await dom.act(async () => { dom.fireEvent.click(dom.screen.getByRole('button', { name: 'Начать' })) })
  }
  click('mini-play')
  click('mini-truefalse-false')
  click('mini-truefalse-next')
  await apply(false)
  expect(mockConfirm).not.toHaveBeenCalled()
  expect(dom.screen.getByTestId('mini-truefalse-card-1')).toBeTruthy()
  mockConfirm.mockResolvedValueOnce(false)
  await apply(true)
  expect(mockConfirm).toHaveBeenCalledTimes(1)
  expect(dom.screen.getByTestId('mini-truefalse-card-1')).toBeTruthy()
  mockConfirm.mockResolvedValueOnce(true)
  await apply(true)
  expect(dom.screen.getByTestId('game-pass-phone').textContent).toContain('Игроку 1')
})
