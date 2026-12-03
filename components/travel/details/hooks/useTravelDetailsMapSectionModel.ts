import { useCallback, useEffect, useRef, useState } from 'react'
import { Platform } from 'react-native'

import { METRICS } from '@/constants/layout'
import type { TravelRouteFile } from '@/types/travelRoutes'
import type { Travel } from '@/types/types'
import { downloadTravelRouteFileBlob } from '@/api/travelRoutes'
import { downloadBlobOnWeb } from '@/utils/downloadUrlOnWeb'
import {
  isShareAvailable,
  resolveCacheDirectory,
  shareAsync,
  writeAsStringAsync,
} from '@/utils/fileTransfer'
import { useTravelDetailsMapSectionHintsModel } from './useTravelDetailsMapSectionHintsModel'
import { translate as i18nT } from '@/i18n'
import { showToast } from '@/utils/toast'
import {
  isSelectedTravelMapPoint,
  type TravelMapPointId,
  type TravelMapPointSelectionProps,
} from '@/components/MapPage/Map/travelMapSelection'


function getTravelDetailsMapSectionFlags(params: {
  forceOpenKey: string | null
  mapOpenTrigger: number
  width: number
}) {
  return {
    isMobileWeb: Platform.OS === 'web' && params.width <= METRICS.breakpoints.tablet,
    shouldForceRenderExcursions: params.forceOpenKey === 'excursions',
    shouldForceRenderMap:
      params.forceOpenKey === 'map' ||
      params.forceOpenKey === 'points' ||
      params.mapOpenTrigger > 0,
  }
}

function getTravelDetailsMapSectionResetState() {
  return {
    downloadingRouteId: null,
    highlightedPoint: null,
    mapOpenTrigger: 0,
    mapOpened: false,
    mapResizeTrigger: 0,
    weatherVisible: false,
  }
}

interface UseTravelDetailsMapSectionModelArgs {
  travel: Travel
  forceOpenKey: string | null
  scrollToMapSection: () => void
  width: number
}

export function useTravelDetailsMapSectionModel({
  travel,
  forceOpenKey,
  scrollToMapSection,
  width,
}: UseTravelDetailsMapSectionModelArgs) {
  const [highlightedPoint, setHighlightedPoint] = useState<TravelMapPointSelectionProps['highlightedPoint'] | null>(null)
  const [selectedPointId, setSelectedPointId] = useState<TravelMapPointId | null>(null)
  const focusRequestRef = useRef(0)
  const [mapOpenTrigger, setMapOpenTrigger] = useState(0)
  const [mapOpened, setMapOpened] = useState(false)
  const [mapResizeTrigger, setMapResizeTrigger] = useState(0)
  const [weatherVisible, setWeatherVisible] = useState(false)
  const [downloadingRouteId, setDownloadingRouteId] = useState<number | null>(null)
  const lastForcedMapKeyRef = useRef<string | null>(null)

  const {
    hasEmbeddedCoords,
    hasTravelAddressPoints,
    placeHints,
    transportHints,
  } = useTravelDetailsMapSectionHintsModel(travel)
  const { isMobileWeb, shouldForceRenderExcursions, shouldForceRenderMap } =
    getTravelDetailsMapSectionFlags({
      forceOpenKey,
      mapOpenTrigger,
      width,
    })

  useEffect(() => {
    const nextState = getTravelDetailsMapSectionResetState()
    lastForcedMapKeyRef.current = null
    setHighlightedPoint(nextState.highlightedPoint)
    setSelectedPointId(null)
    setMapOpenTrigger(nextState.mapOpenTrigger)
    setMapOpened(nextState.mapOpened)
    setMapResizeTrigger(nextState.mapResizeTrigger)
    setWeatherVisible(nextState.weatherVisible)
    setDownloadingRouteId(nextState.downloadingRouteId)
  }, [travel.id, travel.slug])

  useEffect(() => {
    const shouldOpenMap = forceOpenKey === 'map' || forceOpenKey === 'points'
    if (!shouldOpenMap) {
      lastForcedMapKeyRef.current = forceOpenKey
      return
    }
    if (lastForcedMapKeyRef.current === forceOpenKey) return

    lastForcedMapKeyRef.current = forceOpenKey
    setMapOpenTrigger((prev) => prev + 1)
  }, [forceOpenKey])

  // #2127: одно сообщение на обе платформы — тост вместо блокирующего window.alert на web.
  const notifyDownloadUnavailable = useCallback(() => {
    void showToast({
      type: 'info',
      text1: i18nT('travel:components.travel.details.hooks.useTravelDetailsMapSectionModel.nedostupno_72fbad4f'),
      text2: i18nT('travel:components.travel.details.hooks.useTravelDetailsMapSectionModel.fayl_marshruta_nedostupen_dlya_skachivaniya_eb34c600'),
      position: 'bottom',
    })
  }, [])

  const handleDownloadRoute = useCallback(async (file: TravelRouteFile) => {
    if (downloadingRouteId === file.id) return
    if (!travel?.id) {
      notifyDownloadUnavailable()
      return
    }

    setDownloadingRouteId(file.id)
    try {
      const ext = String(file.ext ?? '').replace(/^\./, '') || 'gpx'
      const filename = file.original_name || `route-${file.id}.${ext}`

      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const response = await downloadTravelRouteFileBlob(travel.id, file.id)
        const blob = new Blob([response.text], {
          type: response.contentType || 'application/octet-stream',
        })
        const started = downloadBlobOnWeb(blob, response.filename || filename)
        if (!started) {
          notifyDownloadUnavailable()
        }
        return
      }

      const response = await downloadTravelRouteFileBlob(travel.id, file.id)

      const cacheDir = resolveCacheDirectory(true)

      if (!cacheDir) {
        notifyDownloadUnavailable()
        return
      }

      const uri = `${cacheDir}${response.filename || filename}`
      await writeAsStringAsync(uri, response.text)

      if (await isShareAvailable()) {
        await shareAsync(uri, {
          mimeType: response.contentType || 'application/octet-stream',
          dialogTitle: i18nT('travel:components.travel.details.hooks.useTravelDetailsMapSectionModel.sohranit_fayl_marshruta_cdda8b31'),
        })
      } else {
        notifyDownloadUnavailable()
      }
    } catch {
      notifyDownloadUnavailable()
    } finally {
      setDownloadingRouteId(null)
    }
  }, [downloadingRouteId, notifyDownloadUnavailable, travel?.id])

  const handlePointCardPress = useCallback((point: { coord?: string; id?: TravelMapPointId }) => {
    const coord = String(point?.coord ?? '').trim()
    if (!coord) return
    setSelectedPointId(point.id ?? null)
    setHighlightedPoint({ coord, key: String(++focusRequestRef.current), pointId: point.id })
    setMapOpenTrigger((prev) => prev + 1)
    scrollToMapSection()
  }, [scrollToMapSection])

  const handleMapPointSelect = useCallback((pointId: TravelMapPointId) => {
    setHighlightedPoint(null)
    // GPX preview markers have no corresponding point in the article list.
    const points = travel.travelAddress
    if (!Array.isArray(points) || !points.some((point) =>
      point && typeof point === 'object' && isSelectedTravelMapPoint(point.id, pointId),
    )) return
    setSelectedPointId(pointId)
  }, [travel.travelAddress])

  const handleMapOpenChange = useCallback((open: boolean) => {
    if (Platform.OS !== 'web') return
    if (!open) return
    setMapOpened(true)
    setMapResizeTrigger((prev) => prev + 1)
  }, [])

  return {
    downloadingRouteId,
    handleDownloadRoute,
    handleMapOpenChange,
    handleMapPointSelect,
    handlePointCardPress,
    hasEmbeddedCoords,
    hasTravelAddressPoints,
    highlightedPoint,
    isMobileWeb,
    mapOpenTrigger,
    mapOpened,
    mapResizeTrigger,
    placeHints,
    selectedPointId,
    setWeatherVisible,
    shouldForceRenderExcursions,
    shouldForceRenderMap,
    transportHints,
    weatherVisible,
  }
}
