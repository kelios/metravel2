import { act, renderHook } from '@testing-library/react-native'
import { useTravelDetailsMapSectionModel } from '@/components/travel/details/hooks/useTravelDetailsMapSectionModel'
import type { Travel } from '@/types/types'

jest.mock('@/components/travel/details/hooks/useTravelDetailsMapSectionHintsModel', () => ({
  useTravelDetailsMapSectionHintsModel: () => ({
    hasEmbeddedCoords: true,
    hasTravelAddressPoints: true,
    placeHints: [],
    transportHints: [],
  }),
}))

const coord = '50.0,20.0'
const travel = {
  id: 992,
  slug: 'article-with-route',
  travelAddress: [{ id: 111, coord }, { id: 222, coord }],
} as Travel

describe('article route point selection', () => {
  it('focuses an exact list point and updates the list from marker clicks without requesting another focus', async () => {
    const scrollToMapSection = jest.fn()
    const { result } = await renderHook(() => useTravelDetailsMapSectionModel({
      travel,
      scrollToMapSection,
      forceOpenKey: null,
      width: 390,
    }))

    await act(() => result.current.handlePointCardPress({ id: 222, coord }))
    const firstRequest = result.current.highlightedPoint
    expect(firstRequest).toMatchObject({ coord, pointId: 222 })
    expect(result.current.selectedPointId).toBe(222)
    expect(scrollToMapSection).toHaveBeenCalledTimes(1)

    await act(() => result.current.handlePointCardPress({ id: 222, coord }))
    expect(result.current.highlightedPoint?.key).not.toBe(firstRequest?.key)
    expect(scrollToMapSection).toHaveBeenCalledTimes(2)

    await act(() => result.current.handleMapPointSelect('111'))
    expect(result.current.selectedPointId).toBe('111')
    expect(result.current.highlightedPoint).toBeNull()
    expect(scrollToMapSection).toHaveBeenCalledTimes(2)

    await act(() => result.current.handlePointCardPress({ id: 111, coord }))
    await act(() => result.current.handleMapPointSelect('route-preview-8'))
    expect(result.current.selectedPointId).toBe(111)
    expect(result.current.highlightedPoint).toBeNull()
  })

  it('clears selection on navigation to a different article', async () => {
    const scrollToMapSection = jest.fn()
    const { result, rerender } = await renderHook(({ article }) => useTravelDetailsMapSectionModel({
      travel: article,
      scrollToMapSection,
      forceOpenKey: null,
      width: 1440,
    }), { initialProps: { article: travel } })

    await act(() => result.current.handlePointCardPress({ id: 222, coord }))
    await rerender({ article: { ...travel, id: 643, slug: 'next-article' } })
    expect(result.current.selectedPointId).toBeNull()
    expect(result.current.highlightedPoint).toBeNull()
  })
})
