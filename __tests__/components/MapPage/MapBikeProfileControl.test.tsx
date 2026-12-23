import { fireEvent, render } from '@testing-library/react-native'
import MapBikeProfileControl from '@/components/MapPage/MapBikeProfileControl'
import { useRouteStore } from '@/stores/routeStore'
import { getORSProfile } from '@/utils/routingHelpers'

beforeEach(() => useRouteStore.setState({ bikeType:'regular' }))
afterEach(() => useRouteStore.setState({ bikeType:'regular' }))

it('selects only the supported backend profile keys and preserves the exact ORS mapping', async () => {
  const { getByTestId, queryByTestId, rerender } = await render(<MapBikeProfileControl />)
  for (const type of ['regular','road','mountain','electric'] as const) {
    await fireEvent.press(getByTestId(`map-bike-profile-${type}`))
    expect(useRouteStore.getState().bikeType).toBe(type)
    expect(getByTestId(`map-bike-profile-${type}`).props.accessibilityState.selected).toBe(true)
    expect(getORSProfile('bike', type)).toBe(`cycling-${type}`)
  }
  expect(queryByTestId('map-bike-profile-gravel')).toBeNull()
  expect(getORSProfile('car','mountain')).toBe('driving-car')
  expect(getORSProfile('foot','road')).toBe('foot-walking')
  await rerender(<MapBikeProfileControl disabled />)
  expect(getByTestId('map-bike-profile-regular')).toBeDisabled()
})
