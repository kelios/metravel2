import type React from 'react'

let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let TravelRouteTasks: typeof import('@/components/games/TravelRouteTasks').default
let progressStore: typeof import('@/stores/gameProgressStore').useGameProgressStore
const mockOpenMap = jest.fn(async (_url: string) => true)
jest.mock('@/utils/externalLinks', () => ({ ...jest.requireActual('@/utils/externalLinks'), openExternalUrlInNewTab: (url: string) => mockOpenMap(url) }))
jest.mock('@/utils/games/gameProgressSync', () => ({ ...jest.requireActual('@/utils/games/gameProgressSync'), acquireGameProgressSync: () => () => undefined }))
jest.mock('@/components/ui/LinkPressable', () => ({ __esModule: true, default: ({href,children}: {href:string;children:React.ReactNode}) => require('react').createElement('a',{href},children) }))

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
  useGamesMediaManifest: () => ({ data: { routeTasks: [1, 2, 201].map(travelId =>
    ({ id: 'edition', travelId, locale: 'ru', dataUrl: '/tasks.json' })) } }),
  useRouteTasks: (edition: {travelId:number}) => ({ data: edition.travelId === 201 ? [
    {id:'castle-silhouette',pointId:5246,title:'Synthetic first',instruction:'Observe'},
    {id:'castle-postcard',pointId:5247,title:'Synthetic second',instruction:'Observe'},
    {id:'facade-rhythm',pointId:5250,title:'Synthetic third',instruction:'Observe'},
    {id:'craftsman-detail',pointId:5253,title:'Synthetic fourth',instruction:'Observe'},
  ] : [
    { id: 'one', pointId: 1, title: 'Find the gate', instruction: 'Look up' },
    { id: 'two', pointId: 2, title: 'Find the tower', instruction: 'Look down' },
  ] }),
}))
jest.mock('@/i18n/LocaleProvider', () => ({
  ...jest.requireActual('@/i18n/LocaleProvider'),
  useTranslation: () => ({ t: (key: string, values?: {value?:string;name?:string}) => [key, values?.value, values?.name].filter(v=>v!==undefined).join(' ') }),
}))

const points = [{ id: 1, name: 'Gate' }, { id: 2, name: 'Tower' }]

beforeEach(() => { progressStore.setState({ byOwner: {} }); mockOpenMap.mockClear(); require('@/stores/authStore').useAuthStore.setState({authReady:true,isAuthenticated:false,userId:null}) })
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

const article201Points = [
  {id:5246,name:'',address:'Synthetic Nesvizh',coord:'53.22,26.69'},
  {id:5247,name:'',address:'Synthetic Mir',coord:'53.45,26.47'},
  {id:5250,name:'',address:'Synthetic church',coord:'53.21,26.68'},
  {id:5253,name:'',address:'Synthetic craft',coord:',26.68'},
]

it('summarizes arbitrary stop order and restored guest marks without leaking another owner (#4569)', async () => {
  const {render,screen,fireEvent,act} = testDom
  const auth = require('@/stores/authStore').useAuthStore
  const view = render(createElement(TravelRouteTasks,{travelId:201,points:article201Points}))
  await screen.findByText('gamesStatic:routeTaskSummaryRemaining 4')
  fireEvent.click(stop('Synthetic Mir').getByRole('button',{name:'gamesStatic:routeTaskDone'}))
  fireEvent.click(stop('Synthetic Nesvizh').getByRole('button',{name:'gamesStatic:routeTaskDone'}))
  fireEvent.click(stop('Synthetic church').getByRole('button',{name:'gamesStatic:skip'}))
  expect(screen.getByText('gamesStatic:routeTaskSummaryDone 2')).toBeTruthy()
  expect(screen.getByText('gamesStatic:routeTaskSummarySkipped 1')).toBeTruthy()
  expect(screen.getByText('gamesStatic:routeTaskSummaryRemaining 1')).toBeTruthy()
  view.unmount()
  render(createElement(TravelRouteTasks,{travelId:201,points:article201Points}))
  expect(await screen.findByText('gamesStatic:routeTaskSummaryDone 2')).toBeTruthy()
  expect(screen.getByText('gamesStatic:routeTaskSummarySkipped 1')).toBeTruthy()
  expect(screen.getByText('gamesStatic:routeTaskSummaryRemaining 1')).toBeTruthy()
  act(()=>{ auth.setState({authReady:false,isAuthenticated:false,userId:null}) })
  expect(screen.queryByText('gamesStatic:routeTaskSummaryDone 0')).toBeNull()
  expect(screen.queryByText('gamesStatic:routeTaskSummaryDone 2')).toBeNull()
  // No guest transfer in this test: owner isolation, not migration.
  act(()=>{ progressStore.setState({byOwner:{u42:{activities:{},routeTasks:{'201:castle-postcard':'skipped'}},u43:{activities:{},routeTasks:{'201:craftsman-detail':'done'}}}}); auth.setState({authReady:true,isAuthenticated:true,userId:'42'}) })
  expect(await screen.findByText('gamesStatic:routeTaskSummarySkipped 1')).toBeTruthy()
  expect(screen.getByText('gamesStatic:routeTaskSummaryDone 0')).toBeTruthy()
  expect(screen.getByText('gamesStatic:routeTaskSummaryRemaining 3')).toBeTruthy()
})

it('opens exact distinct bound point coordinates, refuses invalid point instead of guessing (#4570)', async () => {
  const {render,fireEvent,waitFor} = testDom
  render(createElement(TravelRouteTasks,{travelId:201,points:article201Points,articleHref:'/travels/synthetic-route'}))
  const first = stop('Synthetic Nesvizh')
  const second = stop('Synthetic Mir')
  fireEvent.click(first.getByRole('button',{name:'gamesStatic:routeTaskMapFor Synthetic Nesvizh'}))
  fireEvent.click(second.getByRole('button',{name:'gamesStatic:routeTaskMapFor Synthetic Mir'}))
  await waitFor(()=>expect(mockOpenMap).toHaveBeenCalledTimes(2))
  expect(mockOpenMap).toHaveBeenNthCalledWith(1,'https://www.google.com/maps/search/?api=1&query=53.22,26.69')
  expect(mockOpenMap).toHaveBeenNthCalledWith(2,'https://www.google.com/maps/search/?api=1&query=53.45,26.47')
  const invalid = stop('Synthetic craft')
  expect(invalid.queryByRole('button',{name:/routeTaskMapFor/})).toBeNull()
  expect(invalid.getByText('gamesStatic:routeTaskMapUnavailable')).toBeTruthy()
  expect(invalid.getByRole('link',{name:'gamesStatic:routeArticle'}).getAttribute('href')).toBe('/travels/synthetic-route')
})
