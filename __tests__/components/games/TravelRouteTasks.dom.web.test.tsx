import type React from 'react'

let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let TravelRouteTasks: typeof import('@/components/games/TravelRouteTasks.web').default

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ createElement } = require('react'))
  testDom = require('@testing-library/react/pure')
  TravelRouteTasks = require('@/components/games/TravelRouteTasks.web').default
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

afterEach(() => { testDom.cleanup(); window.localStorage.clear() })

it('restores completed and skipped stops after remount but not on another article', async () => {
  const { fireEvent, render, screen, within } = testDom
  const view = render(createElement(TravelRouteTasks, { travelId: 1, points }))
  const stop = (name: string) => {
    const details = screen.getByText(name).closest('details')!
    details.open = true
    return within(details)
  }
  fireEvent.click(stop('Gate').getByRole('button', { name: 'gamesStatic:routeTaskDone' }))
  fireEvent.click(stop('Tower').getByRole('button', { name: 'gamesStatic:skip' }))
  view.unmount()

  const reloaded = render(createElement(TravelRouteTasks, { travelId: 1, points }))
  expect(await stop('Gate').findByText('gamesStatic:routeTaskDoneStatus')).toBeTruthy()
  expect(await stop('Tower').findByText('gamesStatic:routeTaskSkippedStatus')).toBeTruthy()
  reloaded.rerender(createElement(TravelRouteTasks, { travelId: 2, points }))
  expect(stop('Gate').queryByText('gamesStatic:routeTaskDoneStatus')).toBeNull()
  expect(stop('Tower').queryByText('gamesStatic:routeTaskSkippedStatus')).toBeNull()
})
