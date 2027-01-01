import React from 'react'
import { View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import { UserPointsMap } from '@/components/UserPoints/UserPointsMap'
import { asBottomDimension, useScrollBottomPadding } from '@/components/layout/bottomChromeInset'
import IconButton from '@/components/ui/IconButton'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { translate as i18nT } from '@/i18n'
import type { MapUiApi } from '@/types/mapUi'
import type { ImportedPoint } from '@/types/userPoints'
import { SCREEN_CONTENT_FIRST_PROPS } from '@/utils/screenContentMarker'

import type { LocateUser } from './usePointsRecommendations'
import type { PointsListStyles } from './types'
import type { UserPointsGeocodeState, UserPointsSearchMarker } from './useUserPointsGeocode'
import { UserPointsGeocodeNotice } from './UserPointsGeocodeNotice'

type Location = { lat: number; lng: number }
type LocateTarget = Location & { signal: AbortSignal }
type LocateCommand = {
  previousPointId?: number | null
  pending?: LocateTarget
  delivered?: LocateTarget
}

type Props = {
  styles: PointsListStyles
  colors: { text: string }
  points: ImportedPoint[]
  currentLocation: Location | null
  isLoading: boolean
  searchMarker: UserPointsSearchMarker | null
  /** Поиск места на карте по явному действию и его отказ (#4449). */
  geocode?: UserPointsGeocodeState
  routeLines: Array<{ id: number; line: Array<[number, number]> }>
  activePointId?: number | null
  pendingMarker: { lat: number; lng: number } | null
  pendingMarkerColor: string
  isLocating: boolean
  onLocateMe: LocateUser
  onMapPress?: (coords: { lat: number; lng: number }) => void
  onMapPointPress?: (point: ImportedPoint) => void
  onPointEdit?: (point: ImportedPoint) => void
  onPointDelete?: (point: ImportedPoint) => void
  onMapUiApiReady: (api: MapUiApi | null) => void
}

/** Канвас карты «Моих точек» с кнопкой «Моё местоположение» (#3135: вынесен из `PointsListGrid`). */
export const UserPointsMapCanvas: React.FC<Props> = ({
  styles,
  colors,
  points,
  currentLocation,
  isLoading,
  searchMarker,
  geocode,
  routeLines,
  activePointId,
  pendingMarker,
  pendingMarkerColor,
  isLocating,
  onLocateMe,
  onMapPress,
  onMapPointPress,
  onPointEdit,
  onPointDelete,
  onMapUiApiReady,
}) => {
  // Один сигнал на нажатие до ответа GPS, загрузки точек и отложенного
  // показа. Отзыв не возвращает фокус старой точке поверх нового жеста.
  const request = React.useRef<AbortController | null>(null)
  const [locate, setLocate] = React.useState<LocateCommand>()
  const cancelLocate = React.useCallback(() => {
    request.current?.abort()
    request.current = null
  }, [])
  React.useLayoutEffect(() => cancelLocate, [activePointId, cancelLocate])

  const locateOnMap = () => {
    cancelLocate()
    const controller = new AbortController()
    request.current = controller
    const { signal } = controller
    void onLocateMe((location) => {
      if (signal.aborted) return
      setLocate(previous => ({ previousPointId: activePointId, pending: { ...location, signal }, delivered: previous?.delivered }))
    })
  }

  // Передаём команду вместе с первой коллекцией, в том числе пустой при ошибке.
  // Позднее ожидание данных не сбрасывает уже переданную цель и не повторяет её.
  if (locate && locate.previousPointId !== activePointId) {
    setLocate(undefined)
  } else if (locate?.pending && !isLoading) {
    setLocate({ previousPointId: activePointId, delivered: locate.pending })
  }

  // #5407: карта уходит под нижнюю панель. Зазор — extra хелпера, высота панели — не константа.
  const locateBottom = useScrollBottomPadding(DESIGN_TOKENS.spacing.lg)
  return (
    <View style={styles.mapInner} {...SCREEN_CONTENT_FIRST_PROPS}>
      <UserPointsMap
        points={points}
        center={currentLocation ?? undefined}
        locateTarget={locate?.delivered}
        onViewIntent={cancelLocate}
        searchMarker={searchMarker}
        routeLines={routeLines}
        onMapPress={onMapPress}
        onEditPoint={onPointEdit}
        onDeletePoint={onPointDelete}
        pendingMarker={pendingMarker}
        pendingMarkerColor={pendingMarkerColor}
        activePointId={locate ? undefined : activePointId ?? undefined}
        onPointPress={onMapPointPress}
        onMapUiApiReady={onMapUiApiReady}
      />

      <IconButton
        icon={<Feather name="crosshair" size={20} color={colors.text} />}
        label={i18nT('map:components.UserPoints.PointsListGrid.moe_mestopolozhenie_852e92f2')}
        onPress={locateOnMap}
        disabled={isLocating}
        style={[styles.locateFab, { bottom: asBottomDimension(locateBottom) }, isLocating && styles.locateFabDisabled]}
      />

      {geocode ? <UserPointsGeocodeNotice geocode={geocode} /> : null}
    </View>
  )
}
