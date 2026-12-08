import React from 'react'
import { renderHook, waitFor } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { ApiError } from '@/api/client'
import { fetchTravels } from '@/api/travelsQueries'
import { fetchTravelsNearLocation } from '@/api/travelListQueries'
import { useTravelsForQuest } from '@/hooks/useTravelsForQuest'
import type { Travel } from '@/types/types'

jest.mock('@/api/travelsQueries', () => ({ fetchTravels: jest.fn() }))
jest.mock('@/api/travelListQueries', () => ({ fetchTravelsNearLocation: jest.fn() }))

const geo = jest.mocked(fetchTravelsNearLocation)
const search = jest.mocked(fetchTravels)
const fallbackTravel = { id: 501, cityName: 'Брест' } as Travel
const location = { cityName: 'Брест', coords: [{ lat: 52.09856, lng: 23.68938 }] }

beforeEach(() => {
  jest.clearAllMocks()
  geo.mockRejectedValue(new ApiError(404, 'not found'))
  search.mockResolvedValue({ data: [fallbackTravel], total: 1 } as Awaited<ReturnType<typeof fetchTravels>>)
})

function makeWrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
}

it('does not perform or display fallback even with a legacy city search cached on a 404', async () => {
  const client = new QueryClient()
  const wrapper = makeWrapper(client)
  const legacy = await renderHook(() => useTravelsForQuest(location), { wrapper })
  await waitFor(() => expect(legacy.result.current.matches[0]?.travel).toBe(fallbackTravel))
  await legacy.unmount()
  const strict = await renderHook(() => useTravelsForQuest(location, { authoritativeOnly: true }), { wrapper })
  await waitFor(() => expect(geo).toHaveBeenCalledTimes(2))
  await waitFor(() => expect(strict.result.current.loading).toBe(false))
  expect(strict.result.current.matches).toEqual([])
  expect(search).toHaveBeenCalledTimes(1)
})
