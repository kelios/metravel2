import type React from 'react'

let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let TravelRouteTasks: typeof import('@/components/games/TravelRouteTasks').default
let progressStore: typeof import('@/stores/gameProgressStore').useGameProgressStore

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  // Перенос старых ключей браузера живёт в web-файле пары; Jest по умолчанию берёт native-заглушку.
  jest.doMock('@/utils/games/legacyGameProgress', () => jest.requireActual('@/utils/games/legacyGameProgress.web'))
  ;({ createElement } = require('react'))
  testDom = require('@testing-library/react/pure')
  TravelRouteTasks = require('@/components/games/TravelRouteTasks').default
  progressStore = require('@/stores/gameProgressStore').useGameProgressStore
  require('@/stores/authStore').useAuthStore.setState({ authReady: true, isAuthenticated: false, userId: null })
})
jest.mock('@/components/games/gamesMedia', () => ({
  useGamesMediaManifest: () => ({ data: { routeTasks: [1, 2].map(travelId =>
    ({ id: 'edition', travelId, locale: 'ru', dataUrl: '/tasks.json' })) } }),
  useRouteTasks: () => ({ data: [
    { id: 'one', pointId: 1, title: 'Find the gate', instruction: 'Look up' },
    { id: 'two', pointId: 2, title: 'Find the tower', instruction: 'Look down' },
  ] }),
}))
jest.mock('@/i18n/LocaleProvider', () => ({
  ...jest.requireActual('@/i18n/LocaleProvider'),
  useTranslation: () => ({ t: (key: string) => key }),
}))

const points = [{ id: 1, name: 'Gate' }, { id: 2, name: 'Tower' }]

beforeEach(() => progressStore.setState({ byOwner: {} }))
afterEach(() => { testDom.cleanup(); window.localStorage.clear(); window.sessionStorage.clear() })

/** Раскрывает остановку (кнопка с `aria-expanded`) и возвращает запросы внутри неё. */
function stop(name: string) {
  const { fireEvent, screen, within } = testDom
  const header = screen.getByText(name).closest('[role="button"]') as HTMLElement
  if (header.getAttribute('aria-expanded') !== 'true') fireEvent.click(header)
  return within(header.parentElement!)
}

it('restores completed and skipped stops after remount but not on another article', async () => {
  const { fireEvent, render } = testDom
  const view = render(createElement(TravelRouteTasks, { travelId: 1, points }))
  fireEvent.click(stop('Gate').getByRole('button', { name: 'gamesStatic:routeTaskDone' }))
  expect(progressStore.getState().byOwner.guest.activities['route-tasks:edition']).toMatchObject({
    status: 'completed', firstCompletedAt: expect.any(String),
  })
  fireEvent.click(stop('Tower').getByRole('button', { name: 'gamesStatic:skip' }))
  view.unmount()

  const reloaded = render(createElement(TravelRouteTasks, { travelId: 1, points }))
  expect(await stop('Gate').findByText('gamesStatic:routeTaskDoneStatus')).toBeTruthy()
  expect(await stop('Tower').findByText('gamesStatic:routeTaskSkippedStatus')).toBeTruthy()
  reloaded.rerender(createElement(TravelRouteTasks, { travelId: 2, points }))
  expect(stop('Gate').queryByText('gamesStatic:routeTaskDoneStatus')).toBeNull()
  expect(stop('Tower').queryByText('gamesStatic:routeTaskSkippedStatus')).toBeNull()
})

it('shows the hint about the order of the stops unless the host already shows it (#4275)', () => {
  const { render, screen } = testDom
  const view = render(createElement(TravelRouteTasks, { travelId: 1, points }))
  expect(screen.getByText('gamesStatic:routeTasksNote')).toBeTruthy()

  view.rerender(createElement(TravelRouteTasks, { travelId: 1, points, note: false }))
  expect(screen.queryByText('gamesStatic:routeTasksNote')).toBeNull()
  expect(screen.getByText('Gate')).toBeTruthy()
})

it('keeps the marks a guest made before the store and moves them out of the old keys (#4274)', () => {
  window.localStorage.setItem('metravel:route-tasks:v1:1:one', 'done')
  window.localStorage.setItem('metravel:route-tasks:v1:1:two', 'skipped')
  testDom.render(createElement(TravelRouteTasks, { travelId: 1, points }))

  expect(stop('Gate').getByText('gamesStatic:routeTaskDoneStatus')).toBeTruthy()
  expect(stop('Tower').getByText('gamesStatic:routeTaskSkippedStatus')).toBeTruthy()
  expect(window.localStorage.getItem('metravel:route-tasks:v1:1:one')).toBeNull()
  expect(progressStore.getState().byOwner.guest.routeTasks).toEqual({ '1:one': 'done', '1:two': 'skipped' })
})

it('renders no DOM disclosure elements and keeps the stop name in the task language', () => {
  const { container } = testDom.render(createElement(TravelRouteTasks, { travelId: 1, points }))
  expect(container.querySelector('details, summary')).toBeNull()
  const name = testDom.screen.getByText('Gate')
  expect(name.getAttribute('lang')).toBe('ru')
  const header = name.closest('[role="button"]') as HTMLElement
  expect(header.getAttribute('aria-expanded')).toBe('false')
  expect(testDom.screen.queryByText('Find the gate')).toBeNull()
  testDom.fireEvent.click(header)
  expect(header.getAttribute('aria-expanded')).toBe('true')
  expect(testDom.screen.getByText('Find the gate')).toBeTruthy()
})

it('picks up progress written by another tab instead of overwriting it with a stale snapshot', () => {
  const { act, render } = testDom
  render(createElement(TravelRouteTasks, { travelId: 1, points }))
  // Другая вкладка (викторина) записала весь снимок стора, пока статья была открыта.
  const otherTab = { state: { byOwner: { guest: {
    activities: { 'quiz:poland': { edition: 'e1', status: 'completed', bestScore: 3, firstCompletedAt: '2026-12-19T00:00:00.000Z' } },
    routeTasks: { '1:two': 'skipped' },
  } } }, version: 1 }
  window.localStorage.setItem('game-progress-storage', JSON.stringify(otherTab))
  act(() => { window.dispatchEvent(new StorageEvent('storage', { key: 'game-progress-storage' })) })

  expect(stop('Tower').getByText('gamesStatic:routeTaskSkippedStatus')).toBeTruthy()
  testDom.fireEvent.click(stop('Gate').getByRole('button', { name: 'gamesStatic:routeTaskDone' }))
  const saved = JSON.parse(window.localStorage.getItem('game-progress-storage')!).state.byOwner.guest
  expect(saved.activities['quiz:poland']).toMatchObject({ status: 'completed', bestScore: 3 })
  expect(saved.routeTasks).toEqual({ '1:two': 'skipped', '1:one': 'done' })
})
