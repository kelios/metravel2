import type React from 'react'
import type { GameActivity } from '@/components/games/gameActivity'

let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let GameRoadBingoPage: typeof import('@/components/games/GameRoadBingoPage').default
let progressStore: typeof import('@/stores/gameProgressStore').useGameProgressStore
let authStore: typeof import('@/stores/authStore').useAuthStore
const mockConfirm = jest.fn()
jest.mock('@/utils/confirmAction', () => ({ confirmAction: (...args: unknown[]) => mockConfirm(...args) }))

jest.mock('@/components/games/GameIntro', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => require('react').createElement('section', null, children) }))
jest.mock('@/components/games/GamesPdfButton', () => ({ __esModule: true, default: () => null }))
jest.mock('@/utils/games/gameProgressSync', () => ({ acquireGameProgressSync: () => () => undefined }))
jest.mock('@/i18n/LocaleProvider', () => ({
  ...jest.requireActual('@/i18n/LocaleProvider'),
  useTranslation: () => ({ t: (key: string, values?: Record<string, unknown>) => key === 'gamesStatic:bingoProgress' ? key + ':' + values?.marked + '/' + values?.total + ':' + values?.lines : key }),
}))

const activity = {
  id: 'road-bingo', edition: 1, origin: 'api', kind: 'bingo', contentLocale: 'ru',
  payload: { schemaVersion: 1, cards: ['A', 'B'].map(title => ({
    id: title.toLowerCase(), title: `Card ${title}`, age: 'all',
    cells: Array.from({ length: 16 }, (_, index) => ({ text: `${title} cell ${index}`, symbol: 'tree' })),
  })) },
} as GameActivity

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ createElement } = require('react'))
  testDom = require('@testing-library/react/pure')
  GameRoadBingoPage = require('@/components/games/GameRoadBingoPage').default
  progressStore = require('@/stores/gameProgressStore').useGameProgressStore
  authStore = require('@/stores/authStore').useAuthStore
})

beforeEach(() => {
  mockConfirm.mockReset()
  localStorage.clear()
  progressStore.setState({ byOwner: {} })
  authStore.setState({ authReady: true, isAuthenticated: false, userId: null })
})

afterEach(() => testDom.cleanup())

const page = (edition = 1) => createElement(GameRoadBingoPage, { activity: { ...activity, edition }, source: 'direct' })

it('keeps marks per card, restores selection and marks after storage rehydration, and starts clean in a new guest context', async () => {
  const { render, screen, fireEvent, act } = testDom
  const mounted = render(page())
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed')
  click('A cell 0')
  click('A cell 3')
  click('Card B')
  click('B cell 7')
  click('Card A')
  expect(pressed('A cell 0')).toBe('true')
  expect(pressed('A cell 3')).toBe('true')
  click('Card B')
  mounted.unmount()
  const persisted = localStorage.getItem('game-progress-storage')
  expect(persisted).not.toBeNull()
  progressStore.setState({ byOwner: {} })
  localStorage.setItem('game-progress-storage', persisted!)
  await act(async () => { await progressStore.persist.rehydrate() })
  const reloaded = render(page())
  expect(pressed('B cell 7')).toBe('true')
  click('Card A')
  expect(pressed('A cell 0')).toBe('true')
  expect(pressed('A cell 3')).toBe('true')
  reloaded.rerender(page(2))
  expect(pressed('A cell 0')).toBe('false')
  expect(pressed('A cell 3')).toBe('false')
  reloaded.unmount()
  localStorage.clear()
  await act(async () => { await progressStore.persist.rehydrate() })
  render(page())
  expect(pressed('A cell 0')).toBe('false')
  expect(pressed('A cell 3')).toBe('false')
})

it('isolates two accounts, awards completion only after a real line, and retains facts after unmarking', () => {
  const { render, screen, fireEvent, act } = testDom
  authStore.setState({ authReady: true, isAuthenticated: true, userId: '123' })
  render(page())
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  click('A cell 0')
  click('A cell 1')
  click('A cell 2')
  expect(progressStore.getState().byOwner.u123?.activities['bingo:road-bingo']?.status).toBe('started')
  click('A cell 3')
  expect(screen.getByText('gamesStatic:bingoLine')).toBeTruthy()
  const completed = progressStore.getState().byOwner.u123.activities['bingo:road-bingo'].firstCompletedAt
  expect(completed).toBeTruthy()
  click('A cell 3')
  expect(progressStore.getState().byOwner.u123.activities['bingo:road-bingo'].firstCompletedAt).toBe(completed)
  act(() => authStore.setState({ userId: '456' }))
  expect(screen.getByRole('button', { name: 'A cell 0' }).getAttribute('aria-pressed')).toBe('false')
  act(() => authStore.setState({ userId: '123' }))
  expect(screen.getByRole('button', { name: 'A cell 0' }).getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByRole('button', { name: 'A cell 3' }).getAttribute('aria-pressed')).toBe('false')
})

it('does not write a draft before auth and hydration identify the owner', () => {
  const { render, screen, fireEvent, act } = testDom
  authStore.setState({ authReady: false })
  render(page())
  const cell = screen.getByRole('button', { name: 'A cell 0' })
  expect(cell.getAttribute('aria-disabled')).toBe('true')
  fireEvent.click(cell)
  expect(progressStore.getState().byOwner).toEqual({})
  act(() => authStore.setState({ authReady: true }))
  fireEvent.click(screen.getByRole('button', { name: 'A cell 0' }))
  expect(progressStore.getState().byOwner.guest.activities['bingo:road-bingo'].round).toEqual({
    selectedId: 'a', marks: { a: [0] },
  })
})

it('confirms reset of only the selected marked board, keeps history and restores cleared marks after reload', async () => {
  const { render, screen, fireEvent, act } = testDom
  const mounted = render(page())
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed')
  click('Card B')
  click('B cell 7')
  click('Card A')
  ;[0, 1, 2, 3].forEach(i => click(`A cell ${i}`))
  const wonAt = progressStore.getState().byOwner.guest.activities['bingo:road-bingo'].firstCompletedAt
  mockConfirm.mockResolvedValueOnce(false)
  await act(async () => click('gamesStatic:bingoNewRound'))
  expect(pressed('A cell 0')).toBe('true')
  mockConfirm.mockResolvedValueOnce(true)
  await act(async () => click('gamesStatic:bingoNewRound'))
  expect(pressed('A cell 0')).toBe('false')
  expect(progressStore.getState().byOwner.guest.activities['bingo:road-bingo'].firstCompletedAt).toBe(wonAt)
  click('Card B')
  expect(pressed('B cell 7')).toBe('true')
  click('Card A')
  mounted.unmount()
  render(page())
  expect(pressed('A cell 0')).toBe('false')
  click('Card B')
  expect(pressed('B cell 7')).toBe('true')
})

it('announces marked cells and completed lines per board and recalculates when unmarked', () => {
  const { render, screen, fireEvent } = testDom
  render(page())
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  const progress = () => screen.getByTestId('road-bingo-progress')
  expect(progress().textContent).toBe('gamesStatic:bingoProgress:0/16:0')
  expect(progress().getAttribute('aria-live')).toBe('polite')
  ;[0, 1, 2, 3, 4, 8, 12].forEach(i => click(`A cell ${i}`))
  expect(progress().textContent).toBe('gamesStatic:bingoProgress:7/16:2')
  click('A cell 0')
  expect(progress().textContent).toBe('gamesStatic:bingoProgress:6/16:0')
  click('Card B')
  expect(progress().textContent).toBe('gamesStatic:bingoProgress:0/16:0')
  click('Card A')
  expect(progress().textContent).toBe('gamesStatic:bingoProgress:6/16:0')
})

it('four scattered pictogram finds win only on the preschool card and preserve ordinary rules', () => {
  const { render, screen, fireEvent } = testDom
  const cards = (activity.payload as { cards: Record<string, unknown>[] }).cards
  const mixed = { ...activity, payload: { schemaVersion: 1, cards: [cards[0], { ...cards[1], age: '3-5' }] } }
  render(createElement(GameRoadBingoPage, { activity: mixed, source: 'direct' }))
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  expect(screen.getByText('gamesStatic:bingoInstructions')).toBeTruthy()
  ;[0, 1, 5, 6].forEach(i => click(`A cell ${i}`))
  expect(screen.queryByText('gamesStatic:bingoLine')).toBeNull()
  click('Card B')
  expect(screen.getByText('gamesStatic:bingoPreschoolInstructions')).toBeTruthy()
  expect(screen.getAllByTestId('road-bingo-pictogram')).toHaveLength(16)
  ;[0, 1, 5, 6].forEach(i => click(`B cell ${i}`))
  expect(screen.getByText('gamesStatic:bingoPreschoolWin')).toBeTruthy()
  expect(screen.getByTestId('road-bingo-progress').textContent).toBe('gamesStatic:bingoProgress:4/16:0')
  click('Card A')
  expect(screen.queryByText('gamesStatic:bingoLine')).toBeNull()
  expect(screen.getByText('gamesStatic:bingoInstructions')).toBeTruthy()
})

it('does not apply an accepted reset after switching cards or owners while confirmation is open', async () => {
  const { render, screen, fireEvent, act } = testDom
  authStore.setState({ authReady: true, isAuthenticated: true, userId: '123' })
  render(page())
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  let confirm!: (value: boolean) => void
  mockConfirm.mockImplementation(() => new Promise<boolean>(resolve => { confirm = resolve }))
  click('A cell 0')
  click('gamesStatic:bingoNewRound')
  click('Card B')
  await act(async () => confirm(true))
  click('Card A')
  expect(screen.getByRole('button', { name: 'A cell 0' }).getAttribute('aria-pressed')).toBe('true')
  click('gamesStatic:bingoNewRound')
  act(() => authStore.setState({ userId: '456' }))
  await act(async () => confirm(true))
  act(() => authStore.setState({ userId: '123' }))
  expect(screen.getByRole('button', { name: 'A cell 0' }).getAttribute('aria-pressed')).toBe('true')
})

it('preserves marks and winning history when the platform confirmation rejects, and allows a later retry', async () => {
  const { render, screen, fireEvent, act } = testDom
  render(page())
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  ;[0, 1, 2, 3].forEach(i => click(`A cell ${i}`))
  const completion = () => progressStore.getState().byOwner.guest.activities['bingo:road-bingo'].firstCompletedAt
  const wonAt = completion()
  mockConfirm.mockRejectedValueOnce(new Error('synthetic native Activity unavailable'))
  await act(async () => click('gamesStatic:bingoNewRound'))
  expect(screen.getByRole('button', { name: 'A cell 0' }).getAttribute('aria-pressed')).toBe('true')
  expect(completion()).toBe(wonAt)
  mockConfirm.mockResolvedValueOnce(true)
  await act(async () => click('gamesStatic:bingoNewRound'))
  expect(screen.getByRole('button', { name: 'A cell 0' }).getAttribute('aria-pressed')).toBe('false')
  expect(completion()).toBe(wonAt)
})


it('refuses delayed reset of a board after same-owner ABA publication even before the next React commit', async () => {
  const { render, screen, fireEvent, act } = testDom
  authStore.setState({ authReady: true, isAuthenticated: true, userId: '123' })
  render(page())
  fireEvent.click(screen.getByRole('button', { name: 'A cell 0' }))
  let confirm!: (value: boolean) => void
  mockConfirm.mockImplementationOnce(() => new Promise<boolean>(resolve => { confirm = resolve }))
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:bingoNewRound' }))
  expect(mockConfirm).toHaveBeenCalledTimes(1)
  const round = () => progressStore.getState().byOwner.u123.activities['bingo:road-bingo'].round
  const before = round()
  expect(before).toMatchObject({ marks: { a: [0] } })
  const { beginAuthPublication } = require('@/utils/authTransition') as typeof import('@/utils/authTransition')
  await act(async () => {
    // The issuing operation completes both transition notifications before a
    // render can commit; the visible owner ID is again exactly the same.
    const publication = beginAuthPublication()!
    expect(publication).not.toBeNull()
    publication.finish(true)
    confirm(true)
    await Promise.resolve()
    expect(round()).toEqual(before)
  })
  expect(screen.getByRole('button', { name: 'A cell 0' }).getAttribute('aria-pressed')).toBe('true')
  mockConfirm.mockResolvedValueOnce(true)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:bingoNewRound' })))
  expect(screen.getByRole('button', { name: 'A cell 0' }).getAttribute('aria-pressed')).toBe('false')
})

it('ignores a delayed reset after the board is unmounted and reopened in the same edition', async () => {
  const { render, screen, fireEvent, act } = testDom
  const first = render(page())
  fireEvent.click(screen.getByRole('button', { name: 'A cell 0' }))
  let confirm!: (value: boolean) => void
  mockConfirm.mockImplementationOnce(() => new Promise<boolean>(resolve => { confirm = resolve }))
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:bingoNewRound' }))
  first.unmount()
  render(page())
  fireEvent.click(screen.getByRole('button', { name: 'A cell 1' }))
  const round = () => progressStore.getState().byOwner.guest.activities['bingo:road-bingo'].round
  const before = round()
  expect(before).toMatchObject({ marks: { a: [0,1] } })
  await act(async () => confirm(true))
  expect(round()).toEqual(before)
  expect(screen.getByRole('button', { name: 'A cell 0' }).getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByRole('button', { name: 'A cell 1' }).getAttribute('aria-pressed')).toBe('true')
})
