import type React from 'react'
import type { GameActivity } from '@/components/games/gameActivity'

let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let GameRoadBingoPage: typeof import('@/components/games/GameRoadBingoPage').default
let progressStore: typeof import('@/stores/gameProgressStore').useGameProgressStore
let authStore: typeof import('@/stores/authStore').useAuthStore

jest.mock('@/components/games/GameIntro', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => require('react').createElement('section', null, children) }))
jest.mock('@/components/games/GamesPdfButton', () => ({ __esModule: true, default: () => null }))
jest.mock('@/utils/games/gameProgressSync', () => ({ acquireGameProgressSync: () => () => undefined }))
jest.mock('@/i18n/LocaleProvider', () => ({
  ...jest.requireActual('@/i18n/LocaleProvider'),
  useTranslation: () => ({ t: (key: string) => key }),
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
