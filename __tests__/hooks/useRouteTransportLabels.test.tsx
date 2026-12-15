import { act, renderHook, waitFor } from '@testing-library/react-native'

import { useRouteTransportLabels } from '@/components/travel/details/sections/routeElevationProfile/useRouteTransportLabels'

const mockFetchFilters = jest.fn()
let mockLocale = 'en'

jest.mock('@/i18n/useLocaleRevision', () => ({ useLocaleRevision: () => mockLocale }))
jest.mock('@/api/miscOptimized', () => ({
  fetchFiltersOptimized: (options: unknown) => mockFetchFilters(options),
}))

const dictionary = (name: string) => ({ transports: [{ id: 7, name }] })

describe('route elevation transport labels', () => {
  beforeEach(() => {
    mockLocale = 'en'
    mockFetchFilters.mockReset()
  })

  it('resolves known article transport IDs in order, never displaying bare IDs', async () => {
    let finish!: (value: ReturnType<typeof dictionary>) => void
    mockFetchFilters.mockReturnValue(new Promise((resolve) => { finish = resolve }))
    const { result } = await renderHook(() => useRouteTransportLabels(['7', 'On foot', '777', '7']))
    await waitFor(() => expect(mockFetchFilters).toHaveBeenCalledWith(
      expect.objectContaining({ lang: 'en', signal: expect.anything() }),
    ))
    expect(result.current).toEqual(['On foot'])
    await act(async () => { finish(dictionary('Bicycle')) })
    expect(result.current).toEqual(['Bicycle', 'On foot'])
  })

  it('does not request the dictionary for already usable route planner labels', async () => {
    const { result } = await renderHook(() => useRouteTransportLabels(['Bicycle', 'Bicycle']))
    expect(result.current).toEqual(['Bicycle'])
    expect(mockFetchFilters).not.toHaveBeenCalled()
  })

  it('keeps only usable labels if the dictionary request fails', async () => {
    mockFetchFilters.mockRejectedValue(new Error('Unavailable'))
    const { result } = await renderHook(() => useRouteTransportLabels(['7']))
    await waitFor(() => expect(mockFetchFilters).toHaveBeenCalledTimes(1))
    expect(result.current).toEqual([])
  })

  it('aborts the old locale and ignores its late response', async () => {
    let finishEnglish!: (value: ReturnType<typeof dictionary>) => void
    const english = new Promise((resolve) => { finishEnglish = resolve })
    mockFetchFilters.mockImplementation(({ lang }) =>
      lang === 'en' ? english : Promise.resolve(dictionary('Rower')),
    )
    const { result, rerender } = await renderHook(() => useRouteTransportLabels(['7']))
    await waitFor(() => expect(mockFetchFilters).toHaveBeenCalledTimes(1))
    const { signal } = mockFetchFilters.mock.calls[0][0]
    mockLocale = 'pl'
    await rerender(undefined)
    await waitFor(() => expect(result.current).toEqual(['Rower']))
    expect(signal.aborted).toBe(true)
    await act(async () => { finishEnglish(dictionary('Bicycle')) })
    expect(result.current).toEqual(['Rower'])
  })
})
