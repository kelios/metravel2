import React from 'react'
import { act, renderHook, waitFor } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { PlannedTrip } from '@/api/plannedTrips'
import { queryKeys } from '@/api/queryKeys'
import type { TripGearItem } from '@/api/plannedTripsGear'
import { useTripGearAccess } from '@/hooks/useTripGearAccess'
import { useTripGear } from '@/hooks/useTripGearApi'

const mockAuth = { authReady: true, isAuthenticated: true, userId: '104' }
const mockFetch = jest.fn()
jest.mock('@/stores/authStore', () => ({ useAuthStore: Object.assign((select: (state: typeof mockAuth) => unknown) => select(mockAuth), {
  getState: () => mockAuth, subscribe: () => () => {},
}), getAuthSessionGeneration: () => 1 }))
jest.mock('@/utils/authTokenStore', () => ({ getSessionWriteMark: () => 1, subscribeSessionWriteMark: () => () => {} }))
jest.mock('@/api/plannedTripsGear', () => ({ ...jest.requireActual('@/api/plannedTripsGear'), fetchTripGear: (...args: unknown[]) => mockFetch(...args) }))
const trip: PlannedTrip = {
  id: 33, slug: 'synthetic-trip', title: 'Synthetic trip', description: '', startDate: '2026-12-23',
  endDate: null, startTime: null, transport: 'foot', bikeType: null, visibility: 'private', seatsTotal: 2,
  startPoint: null, status: 'planning', organizer: { id: 104, name: 'Synthetic', avatarUrl: null }, route: [],
  routeGeometry: null, routeSummary: null, routingState: null, participants: [], coverUrl: null,
  region: '', publishedToCommunity: false, report: null, isOwner: true, myRsvp: 'going', createdAt: '',
}
const row: TripGearItem = { id: 1, title: 'Synthetic private gear', category: 'other', status: 'buy', sortOrder: 0 }
const useView = () => {
  const access = useTripGearAccess(trip)
  const query = useTripGear(trip.id, access.canRead, access.scope)
  return { access, query }
}

it('fresh identical owner/role remount never reuses prior private gear or an old callback', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: React.PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  mockFetch.mockReset().mockResolvedValueOnce([row])
  let finish!: (value: TripGearItem[]) => void
  mockFetch.mockImplementationOnce(() => new Promise<TripGearItem[]>(resolve => { finish = resolve }))
  const first = await renderHook(useView, { wrapper })
  await waitFor(() => expect(first.result.current.query.data).toEqual([row]))
  const old = first.result.current.access.scope
  if (!old) throw new Error('Missing initial committed gear scope')
  await first.unmount()
  expect(old.isCurrent()).toBe(false)
  const second = await renderHook(useView, { wrapper })
  await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(2))
  const next = second.result.current.access.scope
  if (!next) throw new Error('Missing replacement committed gear scope')
  expect(next.cacheKey).not.toBe(old.cacheKey)
  expect(second.result.current.query.data).toBeUndefined()
  expect(client.getQueryData([...queryKeys.plannedTripGear(trip.id), old.cacheKey])).toEqual([row])
  expect(() => old.beforeFetch()).toThrow('Gear access changed')
  await act(async () => { finish([]) })
  await waitFor(() => expect(second.result.current.query.data).toEqual([]))
})

it('definitive retirement invalidates both mounted same-trip scopes synchronously and never reuses cached rows', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: React.PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  mockFetch.mockReset().mockResolvedValue([row])
  const first = await renderHook(useView, { wrapper })
  const second = await renderHook(useView, { wrapper })
  await waitFor(() => expect(first.result.current.query.data).toEqual([row]))
  await waitFor(() => expect(second.result.current.query.data).toEqual([row]))
  const a = first.result.current.access.scope, b = second.result.current.access.scope
  if (!a || !b) throw new Error('Missing committed gear scopes')
  expect(a.cacheKey).not.toBe(b.cacheKey)
  expect(a.siblingCacheKeys?.()).toContain(b.cacheKey)
  await act(async () => {
    a.retireAccess?.()
    expect(a.isCurrent()).toBe(false)
    expect(b.isCurrent()).toBe(false)
    expect(() => b.beforeFetch()).toThrow('Gear access changed')
  })
  await waitFor(() => expect(first.result.current.access.scope).toBeNull())
  expect(second.result.current.access.scope).toBeNull()
  expect(second.result.current.query.data).toBeUndefined()
  expect(mockFetch).toHaveBeenCalledTimes(2)
})
