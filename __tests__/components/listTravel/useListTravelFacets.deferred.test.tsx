import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react-native'
import type { ReactNode } from 'react'
import { fetchTravelFacets } from '@/api/travelListQueries'
import { resolveFacetGate, useListTravelFacets } from '@/components/listTravel/hooks/useListTravelFilterData'

jest.mock('@/api/travelListQueries', () => ({ ...jest.requireActual('@/api/travelListQueries'), fetchTravelFacets: jest.fn() }))
const fetchFacets = jest.mocked(fetchTravelFacets)
const queryParams = {}

describe('site search counts that wait for the article answer (#5448)', () => {
  it('are pending on a cold deep link, and keep the shown counts while the next text waits', async () => {
    fetchFacets.mockResolvedValue({ total: 7, facets: {} })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
    const view = await renderHook((props: { search: string; enabled: boolean; deferred: boolean }) => useListTravelFacets({ ...props, queryParams }), {
      wrapper, initialProps: { search: 'замки', enabled: false, deferred: true },
    })
    expect(view.result.current.facetCountsPending).toBe(true)
    expect(fetchFacets).not.toHaveBeenCalled()

    await view.rerender({ search: 'замки', enabled: true, deferred: false })
    await waitFor(() => expect(view.result.current.facetCountsSettled).toBe(true))
    expect(view.result.current.facetCountsPending).toBe(false)

    await view.rerender({ search: 'озеро', enabled: false, deferred: true })
    expect(view.result.current).toMatchObject({ facetCountsPending: false, facetCountsSettled: false })
    expect(fetchFacets).toHaveBeenCalledTimes(1)

    // A sheet nobody opened asks for nothing and waits for nothing.
    await view.rerender({ search: 'озеро', enabled: false, deferred: false })
    expect(view.result.current.facetCountsPending).toBe(false)
    await act(async () => { client.clear() })
  })

  it.each([
    ['catalogue', { isSiteSearch: false, articleReady: false }, true, false],
    ['route is resolving', { routePending: true, tooShort: true }, false, true],
    ['article answer pending', { articleReady: false }, false, true],
    ['article answered', { articleReady: true }, true, false],
    ['too short draft never answers', { articleReady: false, tooShort: true }, false, false],
    ['nobody needs counts', { needed: false, articleReady: false }, false, false],
  ])('gate: %s', (_name, input, enabled, deferred) => {
    expect(resolveFacetGate({ needed: true, isSiteSearch: true, routePending: false, search: 'замки', articleReady: true, tooShort: false, ...input })).toEqual({ enabled, deferred })
  })
})
