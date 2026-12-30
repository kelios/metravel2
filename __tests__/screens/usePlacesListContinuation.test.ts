import { act, renderHook } from '@testing-library/react-native'
import { Platform } from 'react-native'

import { CATALOG_AUTO_PAGE_LIMIT } from '@/components/listTravel/rightColumnModel'
import { PLACES_AUTO_PAGE_LIMIT, usePlacesListContinuation } from '@/screens/tabs/usePlacesListContinuation'

const originalOS = Platform.OS
beforeEach(() => { Platform.OS = 'web' })
afterEach(() => { Platform.OS = originalOS })

type Input = Parameters<typeof usePlacesListContinuation>[0]
const input = ({ pages = 1, fetching = false, paused = false, ...over }: Partial<Input> & { pages?: number; fetching?: boolean; paused?: boolean } = {}): Input => ({
  listKey: 'a', active: true, shown: 20, total: 205, hasMore: true, failed: false, loadMore: jest.fn(),
  query: { data: { pages: Array(pages).fill(null) }, isPlaceholderData: false, isFetchingNextPage: fetching, isPaused: paused },
  ...over,
})

it('shares the automatic budget with the route catalogue', () => {
  expect(PLACES_AUTO_PAGE_LIMIT).toBe(CATALOG_AUTO_PAGE_LIMIT)
})

it('continues by itself for two pages after the first and then waits for the button', async () => {
  const { result, rerender } = await renderHook(usePlacesListContinuation, { initialProps: input() })
  expect(result.current).toMatchObject({ autoContinue: true, footer: null, grid: { pendingCount: 20 } })
  expect(result.current.grid.onEndApproach).toBeDefined()
  await rerender(input({ pages: 2, shown: 40 }))
  expect(result.current.autoContinue).toBe(true)
  await rerender(input({ pages: 3, shown: 60 }))
  expect(result.current).toMatchObject({ autoContinue: false, footer: { hasMore: true }, grid: { pendingCount: 0, onEndApproach: undefined } })
})

it('reserves only the places that are left and nothing once the list is complete', async () => {
  const { result, rerender } = await renderHook(usePlacesListContinuation, { initialProps: input({ total: 27 }) })
  expect(result.current.grid.pendingCount).toBe(7)
  await rerender(input({ pages: 2, shown: 27, total: 27, hasMore: false }))
  expect(result.current).toMatchObject({ autoContinue: false, grid: { pendingCount: 0 } })
})

it('hands a failed page to the button and keeps the button after a manual retry', async () => {
  const loadMore = jest.fn()
  const { result, rerender } = await renderHook(usePlacesListContinuation, { initialProps: input({ failed: true, loadMore }) })
  expect(result.current).toMatchObject({ autoContinue: false, grid: { onEndApproach: undefined } })
  await act(async () => result.current.footer?.onPress())
  expect(loadMore).toHaveBeenCalledTimes(1)
  // Нажатая кнопка держит фокус: ни загрузка, ни ответ её не убирают.
  await rerender(input({ fetching: true, loadMore }))
  expect(result.current).toMatchObject({ autoContinue: false, grid: { pendingCount: 20 } })
  await rerender(input({ pages: 2, shown: 40, loadMore }))
  expect(result.current.autoContinue).toBe(false)
  // Другая выдача снова догружается сама.
  await rerender(input({ listKey: 'b', loadMore }))
  expect(result.current.autoContinue).toBe(true)
})

it('keeps the footer after a failure is cleared by a background refetch', async () => {
  const { result, rerender } = await renderHook(usePlacesListContinuation, { initialProps: input({ failed: true }) })
  await rerender(input())
  expect(result.current).toMatchObject({ autoContinue: false, footer: { hasMore: true } })
})

it('shows the footer instead of endless skeletons while the request waits for the network', async () => {
  const { result, rerender } = await renderHook(usePlacesListContinuation, { initialProps: input({ fetching: true, paused: true }) })
  expect(result.current).toMatchObject({ autoContinue: false, footer: { hasMore: true }, grid: { pendingCount: 0 } })
  await rerender(input({ fetching: true }))
  expect(result.current).toMatchObject({ autoContinue: true, footer: null })
})

it('does not request pages for a hidden screen and leaves native to its scroll handler', async () => {
  const { result, rerender } = await renderHook(usePlacesListContinuation, { initialProps: input({ active: false }) })
  expect(result.current).toMatchObject({ autoContinue: true, grid: { onEndApproach: undefined } })
  Platform.OS = 'ios'
  await rerender(input({ fetching: true }))
  expect(result.current).toMatchObject({ autoContinue: false, footer: { hasMore: true }, grid: { pendingCount: 0, onEndApproach: undefined } })
})
