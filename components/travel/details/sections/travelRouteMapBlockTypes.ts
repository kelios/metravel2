import type { StyleProp, TextStyle, ViewStyle } from 'react-native'
import type { RouteFilePointItem, RoutePreviewItem } from '@/hooks/useRouteFilePreviews'
import type { useKeyPointLabels } from '@/hooks/useKeyPointLabels'
import type { TravelRouteFile } from '@/types/travelRoutes'
import type { Travel } from '@/types/types'
import type { TravelMapPointSelectionProps } from '@/components/MapPage/Map/travelMapSelection'

/** Shared input contract; the two renderers retain their own placement/reserve behavior. */
export interface TravelRouteMapBlockProps {
  downloadingRouteId: number | null
  handleDownloadRoute: (file: TravelRouteFile) => void | Promise<void>
  handleMapOpenChange: (open: boolean) => void
  hasMapData: boolean
  highlightedPoint: TravelMapPointSelectionProps['highlightedPoint'] | null
  selectedPointId?: TravelMapPointSelectionProps['selectedPointId']
  onPointSelect?: TravelMapPointSelectionProps['onPointSelect']
  isLoading: boolean
  isRoutePreviewLoading: boolean
  /** Web reserve readiness; native keeps its existing renderer. */
  isRoutePreviewReady?: boolean
  keyPointLabels?: ReturnType<typeof useKeyPointLabels>['keyPointLabels']
  mapOpenTrigger: number
  mapResizeTrigger: number
  placeHints: Array<{ name: string; coord: string }>
  routeFilePoints: RouteFilePointItem[]
  routePreviewItems: RoutePreviewItem[]
  shouldForceRenderMap: boolean
  shouldRender: boolean
  shouldRenderMapContent: boolean
  styles: {
    sectionContainer: StyleProp<ViewStyle>
    contentStable: StyleProp<ViewStyle>
    webDeferredSection: StyleProp<ViewStyle>
    sectionHeaderText: StyleProp<TextStyle>
    mapEmptyState: StyleProp<ViewStyle>
    mapEmptyText: StyleProp<TextStyle>
  }
  transportHints: string[]
  travel: Travel
}

export type TravelRouteMapBlockModelProps = Pick<TravelRouteMapBlockProps,
  'downloadingRouteId' | 'handleDownloadRoute' | 'hasMapData' | 'isRoutePreviewLoading' |
  'keyPointLabels' | 'routeFilePoints' | 'routePreviewItems'>
