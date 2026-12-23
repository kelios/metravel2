import React from 'react'

import { useMapInstance } from '@/components/MapPage/Map/useMapInstance'
import { useMapApi } from '@/components/MapPage/Map/useMapApi'
import { WEB_MAP_BASE_LAYERS, getOsmTileUrl, OSM_PROXY_ATTRIBUTION } from '@/config/mapWebLayers'
import type { MapUiApi } from '@/types/mapUi'
import type { ImportedPoint } from '@/types/userPoints'
import { isWebAutomation } from '@/utils/isWebAutomation'
import { nearestWorldLongitude, wrappedBoundsReference } from '@/utils/circularLongitude';
import { createLeafletLayer } from '@/utils/mapWebLayers'

import { buildUserPointsTravelData, getUserPointsCenter, getUserPointsFocusBounds, normalizeUserPoints } from './userPointsMapData'
import { translate as i18nT } from '@/i18n'


type UserPointsMapWebControllerArgs = {
  points: ImportedPoint[]
  centerOverride?: { lat: number; lng: number }
  activePointId?: number | null
  hasRouteLine?: boolean
  mods: any
  colors: { primary: string }
  onMapUiApiReady?: (api: MapUiApi | null) => void
}

/** Доля точек, под которую подгоняется стартовая область карты (#3131). */
const FOCUS_BOUNDS_SHARE = 0.9
/** Максимальный зум стартовой подгонки и клика по точке из списка. */
const FOCUS_MAX_ZOOM = 14

/**
 * Минимальный зум, при котором мир целиком заполняет контейнер карты (#3131):
 * на телефоне 390×717 `fitBounds` по выбросам отдавал zoom 1 — мир высотой
 * 512 px и пустые полосы без тайлов сверху и снизу. `getBoundsZoom(world, true)`
 * возвращает наименьший зум, при котором вьюпорт лежит ВНУТРИ мира; Leaflet сам
 * поднимает текущий зум, если он оказался ниже нового минимума.
 */
export function applyWorldMinZoom(map: any, L: any): number | null {
  try {
    if (!map || !L?.latLngBounds || typeof map.getBoundsZoom !== 'function') return null
    const size = map.getSize?.()
    if (!size || !(size.x > 0) || !(size.y > 0)) return null
    const world = L.latLngBounds([
      [-85, -180],
      [85, 180],
    ])
    const minZoom = map.getBoundsZoom(world, true)
    if (!Number.isFinite(minZoom)) return null
    const next = Math.max(0, Math.ceil(minZoom))
    if (typeof map.setMinZoom === 'function' && map.getMinZoom?.() !== next) map.setMinZoom(next)
    return next
  } catch {
    return null
  }
}

export function useUserPointsMapWebController({
  points,
  centerOverride,
  activePointId,
  hasRouteLine = false,
  mods,
  colors,
  onMapUiApiReady,
}: UserPointsMapWebControllerArgs) {
  const [mapInstance, setMapInstance] = React.useState<any>(null)
  const mapRef = React.useRef<any>(null)
  const baseLayerFallbackIndexRef = React.useRef(0)
  const baseLayerFallbackSwitchingRef = React.useRef(false)
  const markerByIdRef = React.useRef<Map<number, any>>(new Map())
  const markerByCoordRef = React.useRef<Map<string, any>>(new Map())

  const safePoints = React.useMemo(() => normalizeUserPoints(points), [points])
  const travelData = React.useMemo(() => buildUserPointsTravelData(safePoints), [safePoints])
  const focusBounds = React.useMemo(() => getUserPointsFocusBounds(safePoints, FOCUS_BOUNDS_SHARE, !hasRouteLine), [hasRouteLine, safePoints]);
  const displayLongitudeReference = wrappedBoundsReference(focusBounds);
  const center = React.useMemo(() => getUserPointsCenter(centerOverride, safePoints, !hasRouteLine), [centerOverride, hasRouteLine, safePoints])
  const polylinePathOptions = React.useMemo(() => {
    return { color: colors.primary, weight: 4, opacity: 0.85 } as any
  }, [colors.primary])

  // Стабильная пустая ссылка — свежий [] на каждый рендер иначе пересобирал бы
  // GPX/KML-колбэки в useMapApi и вместе с ними весь api-объект.
  const emptyRoutePoints = React.useMemo<[number, number][]>(() => [], [])

  // Стабилизируем userLocation по числовым lat/lng — иначе новый объектный литерал
  // на каждый рендер менял бы identity зависимости useMapApi → api пересобирался бы
  // каждый рендер → эффект доставки дергал бы onMapUiApiReady(setMapUiApi) → новый
  // рендер → бесконечный цикл "Maximum update depth exceeded" (усиленный 2600+ маркерами).
  const userLocation = React.useMemo(() => {
    const lat = Number(centerOverride?.lat)
    const lng = Number(centerOverride?.lng)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
    return { lat, lng }
  }, [centerOverride?.lat, centerOverride?.lng])

  const { leafletBaseLayerRef, leafletOverlayLayersRef, leafletControlRef, weatherProvenance } = useMapInstance({
    map: mapInstance,
    L: mods?.L,
  })

  React.useEffect(() => {
    try {
      ;(leafletControlRef as any).markerByCoord = markerByCoordRef.current
    } catch {
      // noop
    }
  }, [leafletControlRef])

  // Освобождаем ссылки на маркеры при unmount — иначе обе Map держат detached-слои.
  React.useEffect(() => {
    const byId = markerByIdRef.current
    const byCoord = markerByCoordRef.current
    return () => {
      byId.clear()
      byCoord.clear()
    }
  }, [])

  React.useEffect(() => {
    const map = mapInstance
    const L = mods?.L
    if (!map || !L) return

    const canInitializeNow = () => {
      try {
        const c = map.getCenter?.()
        if (!c || !Number.isFinite(c.lat) || !Number.isFinite(c.lng)) return false
        const zoom = map.getZoom?.()
        if (!Number.isFinite(zoom)) return false
        const size = map.getSize?.()
        const x = size?.x
        const y = size?.y
        if (!Number.isFinite(x) || !Number.isFinite(y)) return false
        if (x <= 0 || y <= 0) return false
        return true
      } catch {
        return false
      }
    }

    const ensureBaseLayer = () => {
      try {
        if (!canInitializeNow()) return

        const current = leafletBaseLayerRef.current
        if (current && map.hasLayer?.(current)) return

        const baseDef = WEB_MAP_BASE_LAYERS.find((layer) => layer.defaultEnabled) || WEB_MAP_BASE_LAYERS[0]
        if (!baseDef) return

        const baseLayer = createLeafletLayer(L, baseDef)
        if (!baseLayer) return

        leafletBaseLayerRef.current = baseLayer
        baseLayer.addTo(map)
      } catch (error: any) {
        try {
          if (typeof error?.message === 'string' && error.message.includes('infinite number of tiles')) {
            const current = leafletBaseLayerRef.current
            if (current && map.hasLayer?.(current)) map.removeLayer(current)
            leafletBaseLayerRef.current = null
          }
        } catch {
          // noop
        }
      }
    }

    ensureBaseLayer()

    const onTry = () => ensureBaseLayer()
    try {
      map.on?.('load', onTry)
      map.on?.('resize', onTry)
      map.on?.('moveend', onTry)
      map.on?.('zoomend', onTry)
    } catch {
      // noop
    }

    return () => {
      try {
        map.off?.('load', onTry)
        map.off?.('resize', onTry)
        map.off?.('moveend', onTry)
        map.off?.('zoomend', onTry)
      } catch {
        // noop
      }
    }
  }, [leafletBaseLayerRef, mapInstance, mods?.L])

  React.useEffect(() => {
    const map = mapInstance
    const L = mods?.L
    if (!map || !L) return

    // Сбрасываем цепочку fallback при новом map/L — иначе монотонно растущий индекс
    // навсегда исчерпался бы и карта осталась без тайлов до полного ремаунта.
    baseLayerFallbackIndexRef.current = 0

    // Fallback остаётся на едином tile-прокси (#989): прямой обход на
    // {s}.tile.openstreetmap.org/.fr/.de нарушал OSM Tile Usage Policy и миновал
    // nginx tile-cache/limit_req. На transient-ошибке прокси один раз
    // переприкрепляем тот же провайдерский слой; постоянный отказ прокси — зона
    // бэкенда (#807), а не прямой OSM.
    const fallbackUrls = [getOsmTileUrl()]

    const attachedLayerRef = { current: null as any }

    const attach = (layer: any) => {
      if (!layer || typeof layer.on !== 'function') return () => {}

      const onTileError = () => {
        try {
          if (baseLayerFallbackSwitchingRef.current) return
          baseLayerFallbackSwitchingRef.current = true

          const idx = baseLayerFallbackIndexRef.current
          const nextUrl = fallbackUrls[idx]
          if (!nextUrl) {
            baseLayerFallbackSwitchingRef.current = false
            return
          }

          baseLayerFallbackIndexRef.current = idx + 1

          const nextDef = {
            id: `__fallback_osm_${idx}`,
            title: i18nT('map:components.UserPoints.useUserPointsMapWebController.openstreetmap_fallback_d7f00f7a'),
            kind: 'tile',
            url: nextUrl,
            attribution: OSM_PROXY_ATTRIBUTION,
            defaultEnabled: true,
          } as any

          const nextLayer = createLeafletLayer(L, nextDef)
          if (!nextLayer) {
            baseLayerFallbackSwitchingRef.current = false
            return
          }

          const current = leafletBaseLayerRef.current as any
          if (current && map.hasLayer?.(current)) {
            map.removeLayer(current)
          }

          leafletBaseLayerRef.current = nextLayer
          nextLayer.addTo(map)

          // Снимаем listener старого слоя через текущий detach и привязываем новый,
          // обновляя attachedLayerRef/detach — иначе рекурсивный attach утёк бы
          // tileerror-listener на detached-слое, а ensureAttached навесил бы дубль.
          try {
            detach?.()
          } catch {
            // noop
          }
          attachedLayerRef.current = nextLayer
          detach = attach(nextLayer)
          baseLayerFallbackSwitchingRef.current = false
        } catch {
          baseLayerFallbackSwitchingRef.current = false
        }
      }

      layer.on('tileerror', onTileError)
      return () => {
        try {
          layer.off?.('tileerror', onTileError)
        } catch {
          // noop
        }
      }
    }

    let detach: (() => void) | null = null

    const ensureAttached = () => {
      const nextLayer = leafletBaseLayerRef.current as any
      if (!nextLayer || nextLayer === attachedLayerRef.current) return

      try {
        detach?.()
      } catch {
        // noop
      }

      attachedLayerRef.current = nextLayer
      detach = attach(nextLayer)
    }

    ensureAttached()

    const onTry = () => ensureAttached()
    try {
      map.on?.('layeradd', onTry)
      map.on?.('load', onTry)
      map.on?.('resize', onTry)
    } catch {
      // noop
    }

    return () => {
      try {
        map.off?.('layeradd', onTry)
        map.off?.('load', onTry)
        map.off?.('resize', onTry)
      } catch {
        // noop
      }

      try {
        detach?.()
      } catch {
        // noop
      }
    }
  }, [leafletBaseLayerRef, mapInstance, mods?.L])

  useMapApi({
    map: mapInstance,
    L: mods?.L,
    onMapUiApiReady,
    travelData,
    userLocation,
    routePoints: emptyRoutePoints,
    leafletBaseLayerRef,
    leafletOverlayLayersRef,
    leafletControlRef,
    weatherProvenance,
  })

  React.useEffect(() => {
    if (!mapInstance) return
    if (!centerOverride) return
    if (activePointId != null && Number.isFinite(Number(activePointId))) return
    if (safePoints.length > 0) return
    const lat = centerOverride.lat
    const lng = centerOverride.lng
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return

    try {
      const currentZoom = typeof mapInstance.getZoom === 'function' ? mapInstance.getZoom() : 10
      const targetZoom = Math.max(12, Number.isFinite(currentZoom) ? currentZoom : 12)
      mapInstance.setView([lat, lng], targetZoom, { animate: true } as any)
    } catch {
      // noop
    }
  }, [activePointId, centerOverride, mapInstance, safePoints.length])

  React.useEffect(() => {
    if (!mapInstance) return
    const id = Number(activePointId)
    if (activePointId == null || !Number.isFinite(id)) return
    const target = safePoints.find((point) => Number((point as any)?.id) === id)
    if (!target) return

    try {
      const currentZoom = typeof mapInstance.getZoom === 'function' ? mapInstance.getZoom() : 12
      const nextZoom = Math.max(FOCUS_MAX_ZOOM, Number.isFinite(currentZoom) ? currentZoom : FOCUS_MAX_ZOOM)
      mapInstance.setView([target.latitude, displayLongitudeReference === undefined ? target.longitude : nearestWorldLongitude(target.longitude, displayLongitudeReference)], nextZoom, { animate: !isWebAutomation } as any)
    } catch {
      // noop
    }
  }, [activePointId, displayLongitudeReference, mapInstance, safePoints])

  // Мир не меньше контейнера: без пустых полос над и под картой (#3131).
  React.useEffect(() => {
    const map = mapInstance
    const L = mods?.L
    if (!map || !L) return
    applyWorldMinZoom(map, L)
    const onResize = () => applyWorldMinZoom(map, L)
    try {
      map.on?.('resize', onResize)
    } catch {
      // noop
    }
    return () => {
      try {
        map.off?.('resize', onResize)
      } catch {
        // noop
      }
    }
  }, [mapInstance, mods?.L])

  React.useEffect(() => {
    if (!mapInstance) return
    const L = mods?.L
    if (!L) return
    if (activePointId != null && Number.isFinite(Number(activePointId))) return
    if (!safePoints.length) return

    try {
      if (safePoints.length === 1) {
        const point = safePoints[0]
        mapInstance.setView([point.latitude, point.longitude], FOCUS_MAX_ZOOM, { animate: !isWebAutomation } as any)
      } else {
        // Подгонка под плотную часть коллекции, а не под все точки: четыре
        // выброса на других континентах отдаляли карту до zoom 1–3 (#3131).
        const focus = focusBounds
        if (!focus) return
        const bounds = L.latLngBounds(focus)
        mapInstance.fitBounds(bounds, { padding: [40, 40], maxZoom: FOCUS_MAX_ZOOM, animate: !isWebAutomation } as any)
      }
    } catch {
      // noop
    }
  }, [activePointId, focusBounds, mapInstance, mods?.L, safePoints])

  const handleMapReady = React.useCallback((map: any) => {
    setMapInstance((prev: any) => (prev === map ? prev : map))

    if (isWebAutomation && typeof window !== 'undefined') {
      try {
        ;(window as any).__metravelUserPointsMap = map
      } catch {
        // noop
      }
    }
  }, [])

  const handleWhenReady = React.useCallback(() => {
    try {
      const map = mapRef.current
      if (!map) return
      handleMapReady(map)
    } catch {
      // noop
    }
  }, [handleMapReady])

  const registerPointMarker = React.useCallback(
    ({
      pointId,
      marker,
      coordKey,
      coordKeyFixed,
    }: {
      pointId: number
      marker: any | null
      coordKey?: string
      coordKeyFixed?: string
    }) => {
      try {
        if (!Number.isFinite(pointId)) return

        if (marker) {
          markerByIdRef.current.set(pointId, marker)
        } else {
          markerByIdRef.current.delete(pointId)
        }

        if (!marker) {
          if (coordKey) markerByCoordRef.current.delete(coordKey)
          if (coordKeyFixed) markerByCoordRef.current.delete(coordKeyFixed)
          return
        }

        if (coordKey) markerByCoordRef.current.set(coordKey, marker)
        if (coordKeyFixed) markerByCoordRef.current.set(coordKeyFixed, marker)
      } catch {
        // noop
      }
    },
    []
  )

  return {
    center,
    mapInstance,
    mapRef,
    polylinePathOptions,
    registerPointMarker,
    safePoints,
    displayLongitudeReference,
    handleMapReady,
    handleWhenReady,
  }
}
