import { buildGuestPlanCommand, buildTravelStatusCommand, selectTravelStatusDialog, validateTravelStatusDialog, type TravelStatusTarget } from '@/utils/travelStatusActionModel'

const target: TravelStatusTarget = {
  id: 42, title: 'Route', url: '/travels/route', imageUrl: '/photo.jpg',
  country: 'PL', city: 'Krakow', travelYear: '2026', travelMonth: ['12'], travelMonthName: 'December',
}
it('preserves all shared metadata while keeping guest string id and status numeric id', () => {
  expect(buildGuestPlanCommand(target)).toEqual({ ...target, id: '42' })
  for (const status of ['visited', 'wishlist'] as const) {
    expect(buildTravelStatusCommand(target, status, '2026-12-22')).toEqual({ ...target, type: 'travel', status })
    expect(selectTravelStatusDialog(status)).toEqual({ kind: 'closed' })
  }
})
it('only builds a planned command from a valid calendar day, retains edit date and error codes', () => {
  expect(selectTravelStatusDialog('planned', '2026-12-22')).toEqual({ kind: 'date', date: '2026-12-22', error: null })
  expect(buildTravelStatusCommand(target, 'planned', '2026-12-22')).toEqual({ ...target, type: 'travel', status: 'planned', plannedDate: '2026-12-22' })
  expect(buildTravelStatusCommand(target, 'planned', '')).toBeNull()
  expect(buildTravelStatusCommand(target, 'planned', '2026-02-30')).toBeNull()
  expect(validateTravelStatusDialog({ kind: 'date', date: '', error: null })).toEqual({ kind: 'date', date: '', error: 'required' })
  expect(validateTravelStatusDialog({ kind: 'date', date: '2026-02-30', error: null })).toEqual({ kind: 'date', date: '2026-02-30', error: 'invalid' })
  expect(validateTravelStatusDialog({ kind: 'date', date: '2026-12-22', error: null })).toEqual({ kind: 'closed' })
})
