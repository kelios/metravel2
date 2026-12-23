import type React from 'react'

import { manifestToGameActivities, type GameActivity } from '@/components/games/gameActivity'
import { filterGameCatalog, type GameCatalogFilters } from '@/components/games/gameCatalogFilters'

let createElement: typeof React.createElement
let useState: typeof React.useState
let testDom: typeof import('@testing-library/react/pure')
let GameCatalogControls: typeof import('@/components/games/GameCatalogControls').default
let mockConsent = true
const mockQueue = jest.fn()
const mockShare = jest.fn(async (_payload: unknown) => 'copied')
jest.mock('@/utils/shareOrCopy', () => ({ shareOrCopy: (payload: unknown) => mockShare(payload) }))

jest.mock('@/utils/analytics', () => ({ queueAnalyticsEvent: (...args: unknown[]) => mockQueue(...args), sendAnalyticsEvent: jest.fn() }))
jest.mock('@/utils/consent', () => ({ readConsent: () => ({ analytics: mockConsent }) }))

const [quiz, kids, adults] = manifestToGameActivities({
  revision: 'v1', coloringIndexUrl: '/index.json',
  quizzes: [{ id: 'poland', dataUrl: '/quiz.json', meta: {} }],
  decks: [
    { id: 'kids', dataUrl: '/kids.json', pdfUrl: '/kids.pdf', meta: {} },
    { id: 'adults', dataUrl: '/adults.json', pdfUrl: '/adults.pdf', meta: {} },
  ], routeTasks: [], collections: [],
})
const games: GameActivity[] = [
  { ...quiz, situations: ['car'], audience: [], worksOffline: false },
  { ...kids, situations: ['walk'], audience: ['kids'], ageMin: 3, ageMax: 7, worksOffline: true },
  { ...adults, situations: ['walk'], audience: ['couple'], worksOffline: false },
]

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ createElement, useState } = require('react'))
  testDom = require('@testing-library/react/pure')
  GameCatalogControls = require('@/components/games/GameCatalogControls').default
})

beforeEach(() => {
  mockConsent = true
  mockQueue.mockReset()
  mockShare.mockClear()
})

afterEach(() => testDom.cleanup())

function Catalog({ activities }: { activities: GameActivity[] }) {
  const [filters, setFilters] = useState<GameCatalogFilters>({})
  return createElement(GameCatalogControls, {
    games: activities, filters, count: filterGameCatalog(activities, filters).length, onChange: setFilters,
  })
}

const payload = (filter: string, resultsCount: number, value?: string) => ['game_catalog_filter', {
  event_category: 'games', event_label: 'catalog', source: 'catalog', filter, results_count: resultsCount,
  ...(value === undefined ? {} : { value }),
}]

it('emits exactly once per real choice with the current result count, never for catalog rendering or refresh', () => {
  const { render, screen, fireEvent } = testDom
  const { rerender } = render(createElement(Catalog, { activities: games }))
  rerender(createElement(Catalog, { activities: [...games] }))
  expect(mockQueue).not.toHaveBeenCalled()

  fireEvent.click(screen.getByRole('button', { name: 'Без интернета' }))
  expect(screen.getByText('Найдено: 1')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Без интернета' }))
  fireEvent.click(screen.getByRole('button', { name: 'Без интернета' }))
  // Selecting a situation clears the option implicitly, without an extra event.
  fireEvent.click(screen.getByRole('button', { name: 'В машине' }))
  fireEvent.click(screen.getByRole('button', { name: 'Малыши 3–7' }))
  expect(screen.getByText('Найдено: 0')).toBeTruthy()
  // Alternative clears the conflicting age selection in one user action.
  fireEvent.click(screen.getAllByRole('button', { name: 'На прогулке' }).at(-1)!)
  expect(screen.getByText('Найдено: 2')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Вдвоём' }))
  fireEvent.click(screen.getByRole('button', { name: 'Вдвоём' }))
  fireEvent.click(screen.getByRole('button', { name: 'Сбросить фильтры' }))
  fireEvent.click(screen.getByRole('button', { name: 'Малыши 3–7' }))
  fireEvent.click(screen.getByRole('button', { name: 'Дети 8–10' }))
  fireEvent.click(screen.getByRole('button', { name: 'Дети 8–10' }))
  expect(mockQueue.mock.calls).toEqual([
    payload('offline', 1, 'on'), payload('offline', 3, 'off'), payload('offline', 1, 'on'), payload('situation', 1, 'car'),
    payload('age', 0), payload('situation', 2, 'walk'), payload('audience', 1, 'couple'),
    payload('audience', 2, 'none'), payload('reset', 3, 'all'), payload('age', 1),
    payload('age', 0), payload('age', 3),
  ])
})

it('does not queue an analytics event for a declined click; the filter still works', () => {
  const { render, screen, fireEvent } = testDom
  mockConsent = false
  render(createElement(Catalog, { activities: games }))
  fireEvent.click(screen.getByRole('button', { name: 'В машине' }))
  expect(screen.getByText('Найдено: 1')).toBeTruthy()
  expect(mockQueue).not.toHaveBeenCalled()
  mockConsent = true
  fireEvent.click(screen.getByRole('button', { name: 'В машине' }))
  expect(mockQueue.mock.calls).toEqual([payload('situation', 3, 'none')])
})

it('keeps one filter set: labelled groups in the mobile row, headed groups in the desktop column', () => {
  const { render, screen } = testDom
  const props = { games, filters: {}, count: games.length, onChange: jest.fn() }
  const { unmount } = render(createElement(GameCatalogControls, { ...props, layout: 'row' }))
  expect(screen.getAllByRole('group').map(group => group.getAttribute('aria-label'))).toEqual(['Где играем?', 'Кто играет?', 'Механика', 'Сортировка', 'Формат'])
  expect(screen.queryByRole('heading')).toBeNull()
  unmount()

  render(createElement(GameCatalogControls, { ...props, layout: 'sidebar' }))
  expect(screen.getAllByRole('heading').map(heading => heading.textContent)).toEqual(['Где играем?', 'Кто играет?', 'Механика', 'Сортировка', 'Формат'])
  expect(screen.getByRole('button', { name: 'Без интернета' })).toBeTruthy()
})


it('combines search, mechanic and age, resets query and shares exactly the current public state (#4545-4547)', async () => {
  const { render, screen, fireEvent, waitFor } = testDom
  const mir = { ...games[1], title: 'Мирский замок' }
  render(createElement(Catalog, { activities: [games[0], mir, games[2]] }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Поиск по названию, месту или игре' }), { target: { value: 'mir' } })
  expect(screen.getByText('Найдено: 1')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Карточки' }))
  fireEvent.click(screen.getByRole('button', { name: 'Малыши 3–7' }))
  expect(screen.getByText('Найдено: 1')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Поделиться подборкой' }))
  await waitFor(() => expect(mockShare).toHaveBeenCalledTimes(1))
  const request = mockShare.mock.calls[0][0] as { copyText: string; web: { url: string }; native: { message: string } }
  expect(request.copyText).toBe('https://metravel.by/games?q=mir&mechanic=deck&audience=age-5-7')
  expect(request.web.url).toBe(request.copyText)
  expect(request.native.message).toBe(request.copyText)
  expect(mockQueue.mock.calls.flat(2)).not.toContain('mir')
  fireEvent.click(screen.getByRole('button', { name: 'Сбросить фильтры' }))
  expect(screen.getByText('Найдено: 3')).toBeTruthy()
  expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('')
})
