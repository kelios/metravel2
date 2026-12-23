import { fireEvent, render } from '@testing-library/react-native'
import MapRouteCorridorControl from '@/components/MapPage/MapRouteCorridorControl'
import { useRouteStore } from '@/stores/routeStore'
let mockConnected = true
jest.mock('@/hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isConnected: mockConnected }) }))

beforeEach(() => { mockConnected = true; useRouteStore.getState().setRouteCorridorMeters(3000) })
afterEach(() => useRouteStore.getState().setRouteCorridorMeters(3000))

it('selects only bounded corridor values and disables offline changes', async () => {
  const { getByTestId, queryByTestId, rerender } = await render(<MapRouteCorridorControl />)
  expect(getByTestId('route-corridor-3000').props.accessibilityState.selected).toBe(true)
  await fireEvent.press(getByTestId('route-corridor-500'))
  expect(useRouteStore.getState().routeCorridorMeters).toBe(500)
  expect(getByTestId('route-corridor-500').props.accessibilityState.selected).toBe(true)
  expect(queryByTestId('route-corridor-6000')).toBeNull()
  mockConnected = false
  await rerender(<MapRouteCorridorControl />)
  expect(getByTestId('route-corridor-300')).toBeDisabled()
  await fireEvent.press(getByTestId('route-corridor-300'))
  expect(useRouteStore.getState().routeCorridorMeters).toBe(500)
})
