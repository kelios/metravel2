/**
 * @jest-environment jsdom
 * @jest-environment-options {"url": "https://metravel.by/map"}
 */
import React from 'react'
import { Platform } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'
import WalkShare from '@/components/MapPage/WalkShare'
import { useRouteStore } from '@/stores/routeStore'
import { copyWalkIfReady, receiverReady } from '@/utils/mapWalkShare'

jest.mock('@/utils/mapWalkShare', () => ({
  ...jest.requireActual('@/utils/mapWalkShare'),
  receiverReady: jest.fn(),
  copyWalkIfReady: jest.fn(),
}))

const original = useRouteStore.getState()
const originalOS = Platform.OS
const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')

afterEach(() => {
  Platform.OS = originalOS
  if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard)
  else Reflect.deleteProperty(navigator, 'clipboard')
  jest.clearAllMocks()
  useRouteStore.setState(original)
})

it('offers a verified link only until route rebuilding begins', async () => {
  Platform.OS = 'web'
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {} })
  const coordinates = [{ lat: 50, lng: 20 }, { lat: 50.01, lng: 20.02 }]
  const store = useRouteStore.getState()
  store.setMode('route')
  store.setTransportMode('foot')
  store.addPoint(coordinates[0], 'A')
  store.addPoint(coordinates[1], 'B')
  store.setRoute({ coordinates, isOptimal: true, duration: 1234, distance: 2167 })
  const { points } = useRouteStore.getState()
  jest.mocked(receiverReady).mockResolvedValueOnce(false).mockResolvedValueOnce(true)
  jest.mocked(copyWalkIfReady).mockImplementation(async snapshot => !!snapshot())

  const unavailable = await render(<WalkShare points={points} />)
  expect(unavailable.queryByTestId('route-copy-walk')).toBeNull()
  await unavailable.unmount()
  const view = await render(<WalkShare points={points} />)
  const copy = await view.findByTestId('route-copy-walk')
  await fireEvent.press(copy)
  expect(await view.findByText('Ссылка скопирована')).toBeTruthy()
  expect(copyWalkIfReady).toHaveBeenCalledTimes(1)
  await act(async () => store.forceRebuild())
  expect(view.queryByTestId('route-copy-walk')).toBeNull()
  await view.unmount()
})
