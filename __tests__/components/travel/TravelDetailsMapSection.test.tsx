import { createRef } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react-native'

import type { Travel } from '@/types/types'
import { accessDecisionTravel } from '@/__tests__/fixtures/travelAccessDecision'
import { TravelDetailsMapSection } from '@/components/travel/details/sections/TravelDetailsMapSection'

const mockExcursionsSection = jest.fn((_props: any) => null)
const mockTravelRouteMapBlock = jest.fn((_props: any) => null)
const mockTravelWeatherBlock = jest.fn((_props: any) => null)
const mockTravelPointsBlock = jest.fn((_props: any) => null)
const mockSetMapSectionRef = jest.fn()
const mockHandleDownloadRoute = jest.fn()
const mockHandleMapOpenChange = jest.fn()
const mockHandleMapPointSelect = jest.fn()
const mockHandlePointCardPress = jest.fn()
const mockSetWeatherVisible = jest.fn()

jest.mock('@/components/travel/details/TravelDetailsStyles', () => ({
  useTravelDetailsStyles: () => ({
    sectionContainer: {},
    contentStable: {},
    webDeferredSection: {},
    fallback: {},
    mapEmptyState: {},
    mapEmptyText: {},
  }),
}))

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({ background: '#fff', primary: '#000' }),
}))

jest.mock('@/components/travel/details/hooks/useTravelDetailsMapSectionModel', () => ({
  useTravelDetailsMapSectionModel: () => ({
    downloadingRouteId: 7,
    handleDownloadRoute: mockHandleDownloadRoute,
    handleMapOpenChange: mockHandleMapOpenChange,
    handleMapPointSelect: mockHandleMapPointSelect,
    handlePointCardPress: mockHandlePointCardPress,
    hasEmbeddedCoords: true,
    hasTravelAddressPoints: true,
    highlightedPoint: { coord: '53.9,27.56', key: 'point-1' },
    isMobileWeb: false,
    mapOpenTrigger: 2,
    mapOpened: true,
    mapResizeTrigger: 3,
    placeHints: [{ name: 'Минск', coord: '53.9,27.56' }],
    selectedPointId: 1,
    setWeatherVisible: mockSetWeatherVisible,
    shouldForceRenderExcursions: true,
    shouldForceRenderMap: true,
    transportHints: ['Машина'],
    weatherVisible: true,
  }),
}))

jest.mock('@/components/travel/details/hooks/useTravelDetailsMapSectionContentModel', () => ({
  useTravelDetailsMapSectionContentModel: () => ({
    hasMapData: true,
    isLoading: false,
    isRoutePreviewLoading: false,
    keyPointLabels: { startName: 'Старт', peakName: 'Пик', finishName: 'Финиш' },
    routePreviewItems: [{ file: { id: 9 }, preview: { linePoints: [{ coord: '1,1' }, { coord: '2,2' }] } }],
    setMapSectionRef: mockSetMapSectionRef,
    shouldRender: true,
    shouldRenderMapContent: true,
  }),
}))

jest.mock('@/components/travel/details/sections/ExcursionsSection', () => ({
  __esModule: true,
  default: (props: any) => mockExcursionsSection(props),
}))

jest.mock('@/components/travel/details/sections/TravelRouteMapBlock', () => ({
  __esModule: true,
  default: (props: any) => mockTravelRouteMapBlock(props),
}))

jest.mock('@/components/travel/details/sections/TravelWeatherBlock', () => ({
  __esModule: true,
  default: (props: any) => mockTravelWeatherBlock(props),
}))

jest.mock('@/components/travel/details/sections/TravelPointsBlock', () => ({
  __esModule: true,
  default: (props: any) => mockTravelPointsBlock(props),
}))

jest.mock('@/components/travel/details/sections/TravelRegisterCtaSection', () => ({
  __esModule: true,
  default: () => null,
}))

jest.mock('@/components/MapPage/MapPlaceBottomCard', () => {
  const React = require('react')
  const { Text, View } = require('react-native')
  return {
    __esModule: true,
    default: ({ point }: any) => (
      <View testID="shared-map-place-bottom-card">
        <Text>{point?.address}</Text>
      </View>
    ),
  }
})

describe('TravelDetailsMapSection', () => {
  beforeEach(() => {
    mockExcursionsSection.mockClear()
    mockTravelRouteMapBlock.mockClear()
    mockTravelWeatherBlock.mockClear()
    mockTravelPointsBlock.mockClear()
    mockSetMapSectionRef.mockClear()
    mockHandlePointCardPress.mockClear()
  })

  it('composes map section blocks with props from map and content models', async () => {
    const anchors = {
      gallery: createRef(),
      video: createRef(),
      description: createRef(),
      recommendation: createRef(),
      plus: createRef(),
      minus: createRef(),
      map: createRef(),
      points: createRef(),
      near: createRef(),
      popular: createRef(),
      excursions: createRef(),
      comments: createRef(),
    }

    const travel = {
      id: 11,
      slug: 'map-travel',
      name: 'Map travel',
      travelAddress: [{ id: 1, coord: '53.9,27.56' }],
    } as Travel

    await render(
      <TravelDetailsMapSection
        travel={travel}
        anchors={anchors}
        canRenderHeavy
        scrollToMapSection={jest.fn()}
        forceOpenKey="map"
      />
    )

    expect(mockExcursionsSection).toHaveBeenCalledWith(
      expect.objectContaining({
        travel,
        anchors,
        shouldForceRenderExcursions: true,
      })
    )

    expect(mockTravelRouteMapBlock).toHaveBeenCalledWith(
      expect.objectContaining({
        downloadingRouteId: 7,
        handleDownloadRoute: mockHandleDownloadRoute,
        handleMapOpenChange: mockHandleMapOpenChange,
        hasMapData: true,
        highlightedPoint: { coord: '53.9,27.56', key: 'point-1' },
        selectedPointId: 1,
        onPointSelect: mockHandleMapPointSelect,
        isLoading: false,
        isRoutePreviewLoading: false,
        mapOpenTrigger: 2,
        mapResizeTrigger: 3,
        shouldForceRenderMap: true,
        shouldRender: true,
        shouldRenderMapContent: true,
        transportHints: ['Машина'],
        travel,
      })
    )

    expect(mockTravelWeatherBlock).toHaveBeenCalledWith(
      expect.objectContaining({
        setWeatherVisible: mockSetWeatherVisible,
        travel,
        weatherVisible: true,
      })
    )

    expect(mockTravelPointsBlock).toHaveBeenCalledWith(
      expect.objectContaining({
        anchors,
        handlePointCardPress: expect.any(Function),
        selectedPointId: 1,
        travel,
      })
    )
  })

  it('focuses the map marker from travel point cards without opening the shared card', async () => {
    const anchors = {
      gallery: createRef(),
      video: createRef(),
      description: createRef(),
      recommendation: createRef(),
      plus: createRef(),
      minus: createRef(),
      map: createRef(),
      points: createRef(),
      near: createRef(),
      popular: createRef(),
      excursions: createRef(),
      comments: createRef(),
    }

    const travel = {
      id: 11,
      slug: 'map-travel',
      name: 'Map travel',
      travelAddress: [{ id: 1, address: 'Point A', coord: '53.9,27.56' }],
    } as Travel

    const { queryByTestId } = await render(
      <TravelDetailsMapSection
        travel={travel}
        anchors={anchors}
        canRenderHeavy
        scrollToMapSection={jest.fn()}
        forceOpenKey="points"
      />
    )

    const props = mockTravelPointsBlock.mock.calls[0][0]
    await act(() => {
      props.handlePointCardPress({
        id: 1,
        address: 'Point A',
        coord: '53.9,27.56',
        categoryName: 'Музей',
        travelImageThumbUrl: 'https://example.com/point.jpg',
      })
    })

    expect(mockHandlePointCardPress).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 1,
        coord: '53.9,27.56',
      }),
    )
    expect(queryByTestId('shared-map-place-bottom-card')).toBeNull()
  })

  it('shows the access record and focuses its start point on the map (#4356)', async () => {
    const anchors = Object.fromEntries([
      'gallery', 'video', 'description', 'recommendation', 'plus', 'minus',
      'map', 'points', 'near', 'popular', 'excursions', 'comments',
    ].map((key) => [key, createRef()])) as any
    const section = (travel: Travel) => (
      <TravelDetailsMapSection
        travel={travel}
        anchors={anchors}
        canRenderHeavy
        scrollToMapSection={jest.fn()}
        forceOpenKey="map"
      />
    )

    const { rerender } = await render(section(accessDecisionTravel()))
    expect(screen.getByTestId('travel-access-decision')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('travel-access-decision-show-start'))
    expect(mockHandlePointCardPress).toHaveBeenCalledWith({ id: 16977, coord: '49.13,20.22' })

    await rerender(section(accessDecisionTravel(null)))
    expect(screen.queryByTestId('travel-access-decision')).toBeNull()
  })
})
