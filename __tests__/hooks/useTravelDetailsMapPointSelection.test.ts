import { act, renderHook } from '@testing-library/react-native'
import { useTravelDetailsMapSectionModel } from '@/components/travel/details/hooks/useTravelDetailsMapSectionModel'
import { downloadTravelRouteFile } from '@/utils/travelRouteDownload'
import { showToast } from '@/utils/toast'
import type { Travel } from '@/types/types'

jest.mock('@/components/travel/details/hooks/useTravelDetailsMapSectionHintsModel', () => ({
  useTravelDetailsMapSectionHintsModel: () => ({
    hasEmbeddedCoords: true,
    hasTravelAddressPoints: true,
    placeHints: [],
    transportHints: [],
  }),
}))

jest.mock('@/utils/travelRouteDownload', () => ({ downloadTravelRouteFile: jest.fn() }))
jest.mock('@/utils/toast', () => ({ showToast: jest.fn() }))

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

describe('article map original route download', () => {
  const download = jest.mocked(downloadTravelRouteFile)
  const file = { id: 8, original_name: 'Łódź.gpx', ext: 'gpx' }
  const renderMap = (article = travel) => renderHook(() => useTravelDetailsMapSectionModel({
    travel: article,
    scrollToMapSection: jest.fn(),
    forceOpenKey: null,
    width: 390,
  }))

  beforeEach(() => { jest.clearAllMocks() })

  it('delegates each original once and keeps the newer download pending when the first finishes', async () => {
    const second = { ...file, id: 9 }
    let finishFirst!: (started: boolean) => void
    let finishSecond!: (started: boolean) => void
    download.mockReturnValueOnce(new Promise<boolean>(resolve => { finishFirst = resolve }))
      .mockReturnValueOnce(new Promise<boolean>(resolve => { finishSecond = resolve }))
    const { result } = await renderMap()
    let firstRequest!: Promise<void>
    let secondRequest!: Promise<void>
    await act(() => { firstRequest = result.current.handleDownloadRoute(file) })
    expect(result.current.downloadingRouteId).toBe(file.id)
    await act(() => result.current.handleDownloadRoute(file))
    expect(download).toHaveBeenCalledTimes(1)
    await act(() => { secondRequest = result.current.handleDownloadRoute(second) })
    expect(download).toHaveBeenNthCalledWith(1, travel.id, file)
    expect(download).toHaveBeenNthCalledWith(2, travel.id, second)
    await act(async () => { finishFirst(true); await firstRequest })
    expect(result.current.downloadingRouteId).toBe(second.id)
    await act(async () => { finishSecond(true); await secondRequest })
    expect(result.current.downloadingRouteId).toBeNull()
    expect(showToast).not.toHaveBeenCalled()
  })

  it('reports an unavailable transfer or rejected download once and releases the button for retry', async () => {
    const { result } = await renderMap()
    download.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error('offline'))
    for (const attempt of [1, 2]) {
      await act(() => result.current.handleDownloadRoute(file))
      expect(result.current.downloadingRouteId).toBeNull()
      expect(showToast).toHaveBeenCalledTimes(attempt)
      expect(showToast).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'info', position: 'bottom' }))
    }
  })

  it('reports a missing article without starting a download', async () => {
    const { result } = await renderMap({ ...travel, id: 0 })
    await act(() => result.current.handleDownloadRoute(file))
    expect(download).not.toHaveBeenCalled()
    expect(showToast).toHaveBeenCalledTimes(1)
    expect(result.current.downloadingRouteId).toBeNull()
  })
})
