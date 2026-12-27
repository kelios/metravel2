import React from 'react'
import { renderHook, waitFor } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fetchTravelFacets } from '@/api/travelListQueries'
import { useCatalogFacets } from '@/components/listTravel/hooks/useListTravelFilterData'
import { normalizeQuickFilters } from '@/components/listTravel/utils/quickFilters'

jest.mock('@/api/travelListQueries', () => ({ fetchTravelFacets: jest.fn() }))
jest.mock('@/hooks/useQueryOwner', () => ({ useQueryOwner: () => 'guest' }))

const fetchFacets = jest.mocked(fetchTravelFacets)
const presets = normalizeQuickFilters([], [3, 4, 5, 8].map(id => ({ id: String(id) })))
const params = { countries: [3], transports: [2], companions: [9] }
const selected = { ...params, companions: [3, 4, 5, 8, 9] }
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
)
afterEach(() => {
  client.clear()
  fetchFacets.mockReset()
})

it('counts distinct matches only after readiness, reuses the result on selection and hides stale counts', async () => {
  fetchFacets.mockResolvedValueOnce({ total: 10, facets: { companions: [{ id: 3, count: 4 }, { id: 4, count: 3 }] } })
    .mockResolvedValueOnce({ total: 5, facets: {} })
  const props = { enabled: true, search: 'Минск', queryParams: params, presets, countReady: false }
  const { result, rerender } = await renderHook(useCatalogFacets, { wrapper, initialProps: props })
  await waitFor(() => expect(result.current.facetCountsSettled).toBe(true))
  expect(fetchFacets).toHaveBeenCalledTimes(1)
  expect(result.current.childrenTotal).toBeUndefined()
  await rerender({ ...props, countReady: true })
  await waitFor(() => expect(result.current.childrenTotal).toBe(5))
  expect(fetchFacets).toHaveBeenLastCalledWith('Минск', selected, expect.anything())
  await rerender({ ...props, countReady: true, queryParams: selected })
  expect(result.current.childrenTotal).toBe(5)
  expect(fetchFacets).toHaveBeenCalledTimes(2)
  await rerender({ ...props, countReady: false, queryParams: selected })
  expect(result.current.childrenTotal).toBeUndefined()

  fetchFacets.mockResolvedValueOnce({ total: 0, facets: {} }).mockRejectedValueOnce(new Error('offline'))
  await rerender({ ...props, search: 'Брест', countReady: true })
  expect(result.current.childrenTotal).toBeUndefined()
  await waitFor(() => expect(fetchFacets).toHaveBeenCalledTimes(4))
  expect(result.current.childrenTotal).toBeUndefined()
})
