/** #5407: «Моё местоположение» двигает карту «Моих точек» в приложении. */
import { render } from '@testing-library/react-native'

import { UserPointsMapNative } from '@/components/UserPoints/UserPointsMapNative'

const mockCenterOnUser = jest.fn()
jest.mock('@/components/MapPage/Map', () => {
  const { useEffect } = require('react')
  const MockMap = ({ onMapUiApiReady }: { onMapUiApiReady?: (api: unknown) => void }) => {
    useEffect(() => {
      onMapUiApiReady?.({ centerOnUser: mockCenterOnUser })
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

it('centers on every new position and stays put on other updates', async () => {
  mockCenterOnUser.mockClear()
  const { rerender } = await render(<UserPointsMapNative points={[]} />)
  expect(mockCenterOnUser).not.toHaveBeenCalled()

  await rerender(<UserPointsMapNative points={[]} center={here} />)
  expect(mockCenterOnUser).toHaveBeenCalledTimes(1)
  expect(mockCenterOnUser).toHaveBeenLastCalledWith(here)

  await rerender(<UserPointsMapNative points={[]} center={here} activePointId={7} />)
  expect(mockCenterOnUser).toHaveBeenCalledTimes(1)

  await rerender(<UserPointsMapNative points={[]} center={{ ...here }} />)
  expect(mockCenterOnUser).toHaveBeenCalledTimes(2)
})
