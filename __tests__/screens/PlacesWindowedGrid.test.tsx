import { act, fireEvent, render } from '@testing-library/react-native'
import { Platform, StyleSheet } from 'react-native'
import { PlacesCatalogScrollView, PlacesWindowedGrid, rememberRowHeight } from '@/screens/tabs/PlacesWindowedGrid'
import type { PlacesStyles } from '@/screens/tabs/PlacesScreen.styles'
import { mapPlacesCatalogResponse } from '@/utils/placesCatalog'

jest.mock('@/screens/tabs/PlacesScreen.parts', () => {
  const { Text } = require('react-native')
  return { PlaceCard: ({ place }: { place: { id: string } }) => <Text testID={`place-${place.id}`}>{place.id}</Text>,
    SkeletonGrid: ({ count, testID }: { count: number; testID: string }) => <Text testID={testID}>{count}</Text> }
})

const somePlaces = (size: number) => mapPlacesCatalogResponse({
  results: Array.from({ length: size }, (_, i) => ({ id: String(i + 1), title: `Place ${i + 1}`, lat: 53, lng: 26 })),
}).places

it('holds the exact height of the next page so appended cards push nothing (#5531)', async () => {
  const grid = (size: number, pendingCount: number) => (
    <PlacesWindowedGrid places={somePlaces(size)} columns={3} parentTop={0} firstScreenCount={2} footer={null}
      pendingCount={pendingCount} onOpenMap={jest.fn()} onOpenTravel={jest.fn()} styles={{} as PlacesStyles} />
  )
  // 20 карточек — 7 рядов с неполным последним, 40 — 14: новых рядов семь, а не 20 / 3.
  const view = await render(grid(20, 20))
  expect(StyleSheet.flatten(view.getByTestId('places-next-page').props.style).height % 7).toBe(0)
  expect(StyleSheet.flatten(view.getByTestId('places-next-page').props.style).height).toBeGreaterThanOrEqual(7 * 550)
  // На экран хватает четырёх рядов скелетонов.
  expect(view.getByTestId('places-next-page-skeleton')).toHaveTextContent('12')
  await view.rerender(grid(40, 0))
  expect(view.queryByTestId('places-next-page')).toBeNull()
})

it('fills the reserved space of the compact list with row skeletons', async () => {
  const view = await render(
    <PlacesWindowedGrid places={somePlaces(20)} columns={1} compactRows parentTop={0} firstScreenCount={0} footer={null}
      pendingCount={20} onOpenMap={jest.fn()} onOpenTravel={jest.fn()} styles={{} as PlacesStyles} />,
  )
  expect(view.getByTestId('places-next-page-skeleton').children).toHaveLength(10)
})

it('asks for the next page two screens before the end and again after the answer without a scroll event', async () => {
  const onEndApproach = jest.fn()
  const grid = (size: number, handler?: () => void) => (
    <PlacesCatalogScrollView testID="scroller">
      <PlacesWindowedGrid places={somePlaces(size)} columns={1} parentTop={0} firstScreenCount={2} footer={null}
        onEndApproach={handler} onOpenMap={jest.fn()} onOpenTravel={jest.fn()} styles={{} as PlacesStyles} />
    </PlacesCatalogScrollView>
  )
  const view = await render(grid(20, onEndApproach))
  await fireEvent(view.getByTestId('places-cards-grid'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 10000 } } })
  const scrollTo = (y: number) => fireEvent.scroll(view.getByTestId('scroller'), {
    nativeEvent: { contentOffset: { y, x: 0 }, layoutMeasurement: { height: 675, width: 390 }, contentSize: { height: 20000, width: 390 } },
  })
  await scrollTo(3000)
  expect(onEndApproach).not.toHaveBeenCalled()
  await scrollTo(9500)
  expect(onEndApproach).toHaveBeenCalledTimes(1)
  // Ответ пришёл, а читатель стоит на месте: конец списка всё ещё рядом.
  const next = jest.fn()
  await view.rerender(grid(21, next))
  expect(next).toHaveBeenCalledTimes(1)
})

it.each(['ios', 'android'] as const)('windows ten pages using the shared %s scroll event and restores earlier rows', async os => {
  const original = Platform.OS
  Platform.OS = os
  try {
    const { places } = mapPlacesCatalogResponse({
      results: Array.from({ length: 200 }, (_, i) => ({
        id: String(i + 1), title: `Place ${i + 1}`, lat: 53, lng: 26,
      })),
    })
    expect(places).toHaveLength(200)
    const view = await render(
      <PlacesCatalogScrollView testID="scroller">
        <PlacesWindowedGrid places={places} columns={1} parentTop={120} firstScreenCount={2} footer={null}
          onOpenMap={jest.fn()} onOpenTravel={jest.fn()} styles={{} as PlacesStyles} />
      </PlacesCatalogScrollView>,
    )
    const scrollTo = (y: number) => fireEvent.scroll(view.getByTestId('scroller'), {
      nativeEvent: { contentOffset: { y, x: 0 }, layoutMeasurement: { height: 675, width: 390 }, contentSize: { height: 105000, width: 390 } },
    })
    expect(view.getByTestId('place-1')).toBeTruthy()
    await scrollTo(51000)
    expect(view.queryByTestId('place-1')).toBeNull()
    expect(view.getByTestId('place-100')).toBeTruthy()
    expect(view.getAllByTestId(/^place-/).length).toBeLessThanOrEqual(7)
    await scrollTo(0)
    expect(view.getByTestId('place-1')).toBeTruthy()
    expect(view.queryByTestId('place-100')).toBeNull()
  } finally {
    Platform.OS = original
  }
})

it('keeps measured row heights when the grid width changes by a pixel', () => {
  const measured = rememberRowHeight(
    { width: 900, columns: 3, heights: new Map() },
    { width: 900, columns: 3, key: 'a', height: 720 },
  )
  const jittered = rememberRowHeight(measured, { width: 901, columns: 3, key: 'b', height: 700 })
  expect(jittered.heights.get('a')).toBe(720)
  expect(jittered.heights.get('b')).toBe(700)
  const regrouped = rememberRowHeight(jittered, { width: 390, columns: 1, key: 'c', height: 500 })
  expect(regrouped.heights.has('a')).toBe(false)
  expect(regrouped.heights.get('c')).toBe(500)
})

it('keeps an off-screen web row mounted until Tab focus has moved', async () => {
  const original = Platform.OS
  Platform.OS = 'web'
  // React's awaited act continues on setImmediate. A real setTimeout(0) from
  // blur can run before that continuation, so the deferred clear must be faked
  // or the row unmounts inside fireEvent.
  jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] })
  try {
    const { places } = mapPlacesCatalogResponse({
      results: Array.from({ length: 200 }, (_, i) => ({
        id: String(i + 1), title: `Place ${i + 1}`, lat: 53, lng: 26,
      })),
    })
    const view = await render(
      <PlacesCatalogScrollView testID="scroller">
        <PlacesWindowedGrid places={places} columns={1} parentTop={0} firstScreenCount={2} footer={null}
          onOpenMap={jest.fn()} onOpenTravel={jest.fn()} styles={{} as PlacesStyles} />
      </PlacesCatalogScrollView>,
    )
    const scrollTo = (y: number) => fireEvent.scroll(view.getByTestId('scroller'), {
      nativeEvent: { contentOffset: { y, x: 0 }, layoutMeasurement: { height: 675, width: 390 }, contentSize: { height: 105000, width: 390 } },
    })
    await scrollTo(51000)
    await fireEvent(view.getByTestId('place-100').parent!, 'focus')
    await scrollTo(0)
    expect(view.getByTestId('place-1')).toBeTruthy()
    expect(view.getByTestId('place-100')).toBeTruthy()
    const row = () => view.getByTestId('place-100').parent!
    await fireEvent(row(), 'blur', { nativeEvent: { relatedTarget: null } })
    expect(view.getByTestId('place-100')).toBeTruthy()
    await fireEvent(row(), 'focus')
    await act(async () => { jest.runOnlyPendingTimers() })
    expect(view.getByTestId('place-100')).toBeTruthy()
    await fireEvent(row(), 'blur', { nativeEvent: { relatedTarget: null } })
    await act(async () => { jest.runOnlyPendingTimers() })
    expect(view.queryByTestId('place-100')).toBeNull()
  } finally {
    jest.useRealTimers()
    Platform.OS = original
  }
})
