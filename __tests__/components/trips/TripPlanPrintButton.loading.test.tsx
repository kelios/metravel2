import { render, fireEvent } from '@testing-library/react-native'

import TripPlanPrintButton from '@/components/trips/planning/print/TripPlanPrintButton'
import type { PlannedTrip } from '@/api/plannedTripsTypes'

jest.mock('@/utils/printHtml', () => ({ isPrintAvailable: () => true }))
jest.mock('@/components/trips/planning/print/printTripPlan', () => ({
  printTripPlan: jest.fn(() => new Promise(() => {})),
}))
jest.mock('@/utils/tripAnalytics', () => ({ trackRouteExported: jest.fn() }))

const trip = { id: 7 } as PlannedTrip

describe('TripPlanPrintButton', () => {
  it('keeps the print label while preparing and announces progress accessibly', async () => {
    const view = await render(<TripPlanPrintButton trip={trip} />)
    expect(view.getByText('Распечатать план')).toBeTruthy()
    await fireEvent.press(view.getByTestId('trip-plan-print-button'))
    expect(view.getByText('Распечатать план')).toBeTruthy()
    expect(view.queryByText('Готовим печатную версию…')).toBeNull()
    expect(view.getByTestId('trip-plan-print-button').props.accessibilityLabel).toBe('Готовим печатную версию…')
    expect(view.getByTestId('trip-plan-print-button').props.accessibilityState).toEqual(
      expect.objectContaining({ busy: true }),
    )
  })
})
