jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'))

import { useTripGamesKitStore } from '@/stores/tripGamesKitStore'

beforeEach(() => useTripGamesKitStore.setState({ byTrip: {} }))

it('keeps who is going and the removed items per trip (#4282)', () => {
  const { setCompany, toggleRemoved } = useTripGamesKitStore.getState()
  setCompany('7', 'kids')
  toggleRemoved('7', 'coloring:mir')
  toggleRemoved('8', 'quiz:belarus')

  expect(useTripGamesKitStore.getState().byTrip).toEqual({
    7: { company: 'kids', removed: ['coloring:mir'] },
    8: { company: null, removed: ['quiz:belarus'] },
  })

  toggleRemoved('7', 'coloring:mir')
  setCompany('7', null)
  expect(useTripGamesKitStore.getState().byTrip['7']).toEqual({ company: null, removed: [] })
})

it('remembers only the latest trips', () => {
  const { setCompany } = useTripGamesKitStore.getState()
  for (let id = 1; id <= 35; id += 1) setCompany(String(id), 'couple')

  const trips = Object.keys(useTripGamesKitStore.getState().byTrip)
  expect(trips).toHaveLength(30)
  expect(trips).toContain('35')
  expect(trips).not.toContain('1')
})
