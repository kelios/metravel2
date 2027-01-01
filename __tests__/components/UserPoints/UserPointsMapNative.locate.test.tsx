/** #5407: «Моё местоположение» двигает карту «Моих точек» в приложении. */
import { render } from '@testing-library/react-native'

import { UserPointsMapNative } from '@/components/UserPoints/UserPointsMapNative'

const mockCenterOnUser = jest.fn()
const mockFocus = jest.fn()
jest.mock('@/components/MapPage/Map', () => {
  const { useEffect } = require('react')
  const MockMap = ({ onMapUiApiReady }: { onMapUiApiReady?: (api: unknown) => void }) => {
    useEffect(() => {
      onMapUiApiReady?.({ centerOnUser: mockCenterOnUser, focusOnCoord: mockFocus })
      return () => onMapUiApiReady?.(null)
    }, [onMapUiApiReady])
    return null
  }
  return { __esModule: true, default: MockMap }
})

const here = { lat: 50.0617, lng: 19.9371 }

it('keeps the view on the points when the position was known before the map opened', async () => {
  mockCenterOnUser.mockClear()
  await render(<UserPointsMapNative points={[]} center={here} />)
  expect(mockCenterOnUser).not.toHaveBeenCalled()
})

it('does not recenter on late geolocation from recommendations', async () => {
  mockCenterOnUser.mockClear()
  const { rerender } = await render(<UserPointsMapNative points={[]} />)
  await rerender(<UserPointsMapNative points={[]} center={here} />)
  expect(mockCenterOnUser).not.toHaveBeenCalled()
})

it('centers on each explicit press and stays put on other updates', async () => {
  mockCenterOnUser.mockClear()
  const { rerender } = await render(<UserPointsMapNative points={[]} />)
  expect(mockCenterOnUser).not.toHaveBeenCalled()

  await rerender(<UserPointsMapNative points={[]} center={here} locateTarget={here} />)
  expect(mockCenterOnUser).toHaveBeenCalledTimes(1)
  expect(mockCenterOnUser).toHaveBeenLastCalledWith(here)

  await rerender(<UserPointsMapNative points={[]} center={here} locateTarget={here} activePointId={7} />)
  expect(mockCenterOnUser).toHaveBeenCalledTimes(1)

  await rerender(<UserPointsMapNative points={[]} center={{ ...here }} locateTarget={{ ...here }} />)
  expect(mockCenterOnUser).toHaveBeenCalledTimes(2)
})

it('sends a newer selection to the same bridge once, with canonical coordinates', async () => {
  mockFocus.mockClear()
  const points = [{ id: 7, latitude: 50, longitude: 179.75 }, { id: 8, latitude: 50, longitude: -179.75 }] as React.ComponentProps<typeof UserPointsMapNative>['points']
  const view = await render(<UserPointsMapNative points={points} locateTarget={here} />)
  await view.rerender(<UserPointsMapNative points={points} activePointId={8} />)
  await view.rerender(<UserPointsMapNative points={[...points]} activePointId={8} />)
  expect(mockFocus).toHaveBeenCalledTimes(1)
  expect(mockFocus).toHaveBeenCalledWith('50,-179.75')
})
