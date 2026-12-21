import type React from 'react'

import { parseGameActivityDetail } from '@/components/games/gameActivityDetail'

let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let GameWorksheetPage: typeof import('@/components/games/GameWorksheetPage').default
const mockDownload = jest.fn(async (_url: string) => true)
const mockPdfAnalytics = jest.fn()

jest.mock('@/utils/games/gameFileAction', () => ({
  startGameFileAction: (url: string) => mockDownload(url),
  startGamePrintAction: jest.fn(), isGameFilePrintAvailable: () => false,
}))
jest.mock('@/utils/gameAnalytics', () => ({ trackGamePdfDownload: (...args: unknown[]) => mockPdfAnalytics(...args) }))
jest.mock('@/components/ui/LinkPressable', () => ({ href, children }: { href: string; children: React.ReactNode }) =>
  require('react').createElement('a', { href }, children))

const root = 'https://metravel.by/travel-games-media/worksheet-release-0123456789ab'
const a4 = { url: `${root}/navigator-a4.pdf`, pageCount: 2 }
const a5 = { url: `${root}/navigator-a5.pdf`, pageCount: 4 }
const activity = parseGameActivityDetail({
  slug: 'worksheet-navigator', kind: 'worksheet', edition: 1, title: 'Штурманский лист',
  content_locale: 'ru', print_locale: 'ru', print_url: a4.url, summary: 'Запишите остановки.',
  payload: { schemaVersion: 1, worksheetType: 'navigator', contentLocale: 'ru', printVariants: { a4, a5 } },
  bindings: [{ target_type: 'travel', target_id: '201', travel_slug: 'nesvizh-i-mir', label: 'Несвиж и Мир' }],
})!

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ createElement } = require('react'))
  testDom = require('@testing-library/react/pure')
  GameWorksheetPage = require('@/components/games/GameWorksheetPage').default
})

afterEach(() => {
  testDom.cleanup()
  mockDownload.mockClear()
  mockPdfAnalytics.mockClear()
})

it('shows both accessible formats and the actual source article; each button starts its own file', async () => {
  const { render, screen, fireEvent, waitFor } = testDom
  render(createElement(GameWorksheetPage, { activity, source: 'catalog' }))
  expect(screen.getByRole('heading', { level: 1, name: 'Штурманский лист' })).toBeTruthy()
  expect(screen.getByText('Язык файла: RU')).toBeTruthy()
  expect(screen.getByText('Страниц: 2')).toBeTruthy()
  expect(screen.getByText('Страниц: 4')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Несвиж и Мир' }).getAttribute('href')).toBe('/travels/nesvizh-i-mir')
  expect(screen.queryByRole('button', { name: /играть|начать|результат/i })).toBeNull()
  expect(mockDownload).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Скачать PDF A4' }))
  fireEvent.click(screen.getByRole('button', { name: 'Скачать PDF A5' }))
  await waitFor(() => expect(mockDownload.mock.calls).toEqual([[a4.url], [a5.url]]))
  await waitFor(() => expect(mockPdfAnalytics).toHaveBeenCalledTimes(2))
  // The download confirmation must wrap inside GameIntro's flex row on narrow screens.
  for (const count of [2, 4]) {
    const format = screen.getByText('Страниц: ' + count).parentElement!
    expect(window.getComputedStyle(format).maxWidth).toBe('100%')
  }
  expect(mockPdfAnalytics).toHaveBeenCalledWith({ activityId: activity.id, kind: 'worksheet', source: 'catalog', asset: 'sheet' }, 'sheet')
  expect(require('@/stores/gameProgressStore').useGameProgressStore.getState().byOwner).toEqual({})
})

it('does not present a stale worksheet without a public source, even when it still contains PDF URLs', () => {
  const { render, screen } = testDom
  render(createElement(GameWorksheetPage, { activity: { ...activity, bindings: [] }, source: 'direct' }))
  expect(screen.getByRole('alert')).toBeTruthy()
  expect(screen.queryByRole('button', { name: /PDF/ })).toBeNull()
  expect(mockDownload).not.toHaveBeenCalled()
})
