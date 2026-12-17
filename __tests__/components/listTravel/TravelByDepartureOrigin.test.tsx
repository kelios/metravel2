import { render, waitFor } from '@testing-library/react-native'

import { TravelByDepartureOrigin } from '@/components/listTravel/TravelByDepartureOrigin'

jest.mock('@/components/listTravel/DepartureOriginPicker', () => {
  const React = require('react')
  const { Text } = require('react-native')
  function MockDepartureOriginPicker() {
    return React.createElement(Text, { testID: 'departure-origin-picker' }, 'Wieliczka')
  }
  return MockDepartureOriginPicker
})

describe('TravelByDepartureOrigin (#4112)', () => {
  it('stays empty until a departure city is selected', async () => {
    const hidden = await render(<TravelByDepartureOrigin visible={false} />)
    expect(hidden.queryByTestId('departure-origin-picker')).toBeNull()
  })

  it('shows the shared departure picker once a city is selected', async () => {
    const view = await render(<TravelByDepartureOrigin visible />)
    await waitFor(() => expect(view.getByTestId('departure-origin-picker')).toBeTruthy())
    expect(view.getByText('Wieliczka')).toBeTruthy()
  })
})
