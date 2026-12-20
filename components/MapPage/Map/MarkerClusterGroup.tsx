/**
 * MarkerClusterGroup — imperative Leaflet markerClusterGroup wrapper for react-leaflet.
 *
 * Uses `leaflet.markercluster` under the hood. Adds/removes markers imperatively
 * via the map instance (react-leaflet v4+ does not ship a built-in cluster wrapper).
 */
import React, { useEffect, useRef, useMemo, useState, useCallback } from 'react'
import { createPortal } from 'react-dom'
import type { Point } from './types'
import { getMapPointContentKey, strToLatLng } from './utils'
import { groupMapPlaces, materializeMapPlaceRecord } from '@/api/mapPlaces'
import { CoordinateConverter } from '@/utils/coordinateConverter'
import { createMapClusterGroup, runClusterClick } from './mapClusterGroup'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useTheme } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import { useLocaleRevision } from '@/i18n/useLocaleRevision'

import { buildClusterIconHtml } from './mapMarkerStyles'
import { applyPoiMarkerAccessibility, useApplyClusterAccessibleName } from './clusterAccessibleName'
import { isSelectedTravelMapPoint, type TravelMapPointId, type TravelMapPointSelectionProps } from './travelMapSelection'

interface PopupContentProps {
  point: Point
  closePopup?: () => void
}

interface MarkerClusterGroupProps {
  /** Leaflet namespace (dynamic import) */
  L: any
  /** react-leaflet useMap hook */
  useMap: () => any
  /** Points to render as clustered markers */
  points: Point[]
  /** Leaflet divIcon for individual markers */
  markerIcon: any
  /** Opacity for markers (reduced in route mode) */
  markerOpacity?: number
  /** Enable keyboard parity for the /map client cluster (including bootstrap). */
  enableClusterKeyboard?: boolean
  /** Popup React component */
  PopupContent: React.ComponentType<PopupContentProps>
  /** react-leaflet Popup component */
  Popup: React.ComponentType<any>
  /** react-leaflet Tooltip component */
  Tooltip?: React.ComponentType<any>
  /** Popup auto-pan settings */
  popupProps?: Record<string, unknown>
  /**
   * #207 — mobile-web: surface the point as a bottom card instead of the anchored
   * Leaflet popup. When true, single markers are not bound to a popup (no flicker
   * over the bottom card) and no popup portal is rendered.
   */
  suppressLeafletPopupOnSelect?: boolean
  /** Callback on marker click */
  onMarkerClick?: (
    point: Point,
    coords: { lat: number; lng: number },
    marker?: any,
  ) => void
  /** Register a marker by coordinate or by an explicit URL target key. */
  onMarkerInstance?: (key: string, marker: any | null) => void
  /** Notify parent that a cluster was tapped (tap-guard for background dismiss) */
  onClusterTap?: () => void
  /** Hint for coordinate parsing (lng/lat swap) */
  hintCenter?: { lat: number; lng: number } | null
  /** Article selection stays visible even when another route point has the same coordinates. */
  routePointSelection?: Omit<TravelMapPointSelectionProps, 'onPointSelect'>
}

type PopupEventHandlers = Record<string, (event: any) => void>

const splitPopupProps = (popupProps?: Record<string, unknown>) => {
  if (!popupProps) {
    return {
      popupOptions: {} as Record<string, unknown>,
      popupEventHandlers: {} as PopupEventHandlers,
    }
  }

  const {
    eventHandlers,
    ...popupOptions
  } = popupProps as Record<string, unknown> & {
    eventHandlers?: PopupEventHandlers
  }

  return {
    popupOptions,
    popupEventHandlers:
      eventHandlers && typeof eventHandlers === 'object'
        ? (eventHandlers as PopupEventHandlers)
        : ({} as PopupEventHandlers),
  }
}

const TOOLTIP_MAX_LEN = 30

// Клик по кластеру и настройки группы — общий механизм кластеров web-карт (#2059).
export { runClusterClick }

interface OpenPopupEntry {
  point: Point
  container: HTMLElement
}

type MarkerEntry = {
  lookupKeys: [coordinate: string, ...aliases: string[]]
  pointId?: TravelMapPointId
  marker: any
  contentKey: string
}

function applyRoutePointSelection(entry: MarkerEntry, selected: boolean) {
  const { marker, pointId } = entry
  const element: HTMLElement | null = marker.getElement?.() ?? null
  if (!element || pointId == null) return
  element.setAttribute('data-point-id', String(pointId))
  element.setAttribute('aria-pressed', String(selected))
  element.classList.toggle('metravel-travel-highlighted-marker', selected)
  element.style.filter = selected
    ? 'drop-shadow(0 0 4px var(--color-primaryText)) saturate(1.3) brightness(1.08)'
    : ''
}

const MarkerClusterGroup: React.FC<MarkerClusterGroupProps> = ({
  L,
  useMap,
  points,
  markerIcon,
  markerOpacity = 1,
  enableClusterKeyboard = false,
  PopupContent,
  Popup: _Popup,
  Tooltip: _Tooltip,
  popupProps,
  suppressLeafletPopupOnSelect = false,
  onMarkerClick,
  onMarkerInstance,
  onClusterTap,
  hintCenter,
  routePointSelection,
}) => {
  const map = useMap()
  const { isDark } = useTheme()
  const clusterGroupRef = useRef<any>(null)
  const markerMapRef = useRef(new Map<string, MarkerEntry>())
  const routePointSelectionEnabled = routePointSelection != null
  const selectedPointId = routePointSelection?.selectedPointId
  const highlightedPoint = routePointSelection?.highlightedPoint
  const selectedPointIdRef = useRef(selectedPointId)
  const [openPopups, setOpenPopups] = useState<Map<string, OpenPopupEntry>>(
    () => new Map(),
  )
  // Бамп при (пере)создании cluster-группы — чтобы sync-эффект перезаполнил новую
  // (пустую) группу. Иначе при пересоздании группы маркеры молча исчезают.
  const [groupVersion, setGroupVersion] = useState(0)
  const [clusterPluginNonce, setClusterPluginNonce] = useState(0)

  // «Latest»-рефы на нестабильные пропсы. Родитель передаёт инлайн onMarkerInstance
  // (и потенциально onMarkerClick/popupProps); без рефов sync-эффект делал бы полный
  // destroy+rebuild маркеров и закрывал открытый попап на КАЖДЫЙ рендер родителя.
  const onMarkerClickRef = useRef(onMarkerClick)
  const onMarkerInstanceRef = useRef(onMarkerInstance)
  const onClusterTapRef = useRef(onClusterTap)
  const popupPropsRef = useRef(popupProps)
  useEffect(() => {
    onMarkerClickRef.current = onMarkerClick
    onMarkerInstanceRef.current = onMarkerInstance
    onClusterTapRef.current = onClusterTap
    popupPropsRef.current = popupProps
    selectedPointIdRef.current = selectedPointId
  })

  const closeOpenPopup = useCallback(() => {
    try {
      map?.closePopup?.()
    } catch {
      // noop
    }
  }, [map])

  // Parsed + validated places — ОДИН маркер и один hit target на физическое место
  // (#1573): несколько статей об одном объекте приходят отдельными записями и
  // раньше давали стопку перекрывающихся маркеров. Группировка идёт через общую
  // модель `groupMapPlaces` (#1571) строго по backend `place_id`; запись без него
  // сохраняет прежний record-ключ и остаётся самостоятельным маркером.
  //
  // The key must be stable across data refreshes, because the sync effect below
  // diffs by it. The old key fell back to the ARRAY INDEX for points without an
  // id, so a reordered response looked like "every marker replaced". Collisions
  // (two points at the same coord within one payload) get a deterministic suffix
  // by first-seen order instead — `groupMapPlaces` keeps that same rule.
  //
  // The key includes the coordinate, and `contentKey` carries everything the marker
  // renders — a surviving marker is never re-created, so a point that moved or whose
  // address/thumb changed has to be detected here or it would keep showing stale data
  // at a stale position.
  const validPoints = useMemo(() => {
    // Координаты разбираются ДО группировки: невалидная запись не должна ни
    // занимать место в `#n`-нумерации legacy-ключей, ни становиться носителем
    // канонических полей места.
    const coordsByPoint = new Map<Point, { lat: number; lng: number }>()
    const renderablePoints: Point[] = []
    for (const point of points) {
      const ll = strToLatLng(String(point.coord), hintCenter)
      if (!ll) continue
      const coords = { lat: ll[1], lng: ll[0] }
      if (!CoordinateConverter.isValid(coords)) continue
      if (!coordsByPoint.has(point)) renderablePoints.push(point)
      coordsByPoint.set(point, coords)
    }

    const places: Array<{
      point: Point
      coords: { lat: number; lng: number }
      key: string
      contentKey: string
    }> = []
    for (const place of groupMapPlaces(renderablePoints)) {
      // Lookup обязан использовать исходный object identity. Только после него
      // добавляем вычисленные place summary в record, который увидит popup.
      const coords = coordsByPoint.get(place.record)
      if (!coords) continue
      const point = materializeMapPlaceRecord(place)
      places.push({
        point,
        coords,
        key: place.placeKey,
        // Coordinates are resolved with `hintCenter`, which can flip an ambiguous
        // "lat,lng" pair — fold the resolved position in so that flip re-creates
        // the marker instead of leaving it at the old spot.
        contentKey: `${getMapPointContentKey(point)}|${coords.lat},${coords.lng}`,
      })
    }
    return places
  }, [points, hintCenter])

  const localeRevision = useLocaleRevision()


  const clusterIconFactory = useMemo(() => {
    if (!L?.divIcon || typeof document === 'undefined') return null

    return (cluster: any) => {
      const { metrics, html } = buildClusterIconHtml({
        count: Number(cluster?.getChildCount?.() ?? 0),
        accentColor: String(DESIGN_TOKENS.colors.primary),
        accentDarkColor: String(DESIGN_TOKENS.colors.primaryDark),
        softGlowColor: String(DESIGN_TOKENS.colors.primaryAlpha30),
        textColor: String(DESIGN_TOKENS.colors.textOnDark),
        isDark,
      })

      return L.divIcon({
        className: 'metravel-cluster-icon',
        html,
        iconSize: [metrics.size, metrics.size],
        iconAnchor: [metrics.size / 2, metrics.size / 2],
      })
    }
  }, [L, isDark])

  // «Latest»-ref на текущую icon-factory. Держим её вне зависимостей create-эффекта,
  // чтобы смена темы (isDark) не уничтожала и не пересоздавала весь markerClusterGroup
  // (и не переприлагала все маркеры) — вместо этого тема обновляет только иконки
  // кластеров через group.refreshClusters() в отдельном эффекте ниже.
  const clusterIconFactoryRef = useRef(clusterIconFactory)
  useEffect(() => {
    clusterIconFactoryRef.current = clusterIconFactory
  }, [clusterIconFactory])

  // Create cluster group once
  useEffect(() => {
    if (!L || !map) return
    // Ensure leaflet.markercluster has augmented L
    if (typeof L.markerClusterGroup !== 'function') {
      // #765: sync require('leaflet.markercluster') хойстил leaflet-вендор в eager
      // __common. Штатный путь — markercluster уже применён в loadLeafletRuntime;
      // это async-фолбэк для нештатного L.
      let cancelled = false
      Promise.resolve(import('@/utils/leafletVendor'))
        .then(() => {
          if (!cancelled && typeof L.markerClusterGroup === 'function') {
            setClusterPluginNonce((v) => v + 1)
          }
        })
        .catch(() => {})
      return () => {
        cancelled = true
      }
    }

    // Stable wrapper → the factory identity changing on theme switch never forces
    // a group rebuild; refreshClusters() below re-runs this against the fresh ref.
    const iconCreateFunction = clusterIconFactoryRef.current
      ? (cluster: any) => {
          const factory = clusterIconFactoryRef.current
          return factory ? factory(cluster) : undefined
        }
      : undefined

    const { group, dispose } = createMapClusterGroup(L, map, {
      iconCreateFunction,
      onClusterTap: () => onClusterTapRef.current?.(),
      // Keep exactly coincident article markers in a group at max zoom so the
      // plugin can spiderfy them instead of overlapping individual pins.
      overrides: routePointSelectionEnabled ? { disableClusteringAtZoom: map.getMaxZoom() + 1 } : undefined,
    })

    clusterGroupRef.current = group
    map.addLayer(group)
    // Сообщаем sync-эффекту, что появилась новая (пустая) группа — он перезаполнит её.
    setGroupVersion((v) => v + 1)

    const currentMarkerMap = markerMapRef.current

    return () => {
      try {
        dispose()
        map.removeLayer(group)
        group.clearLayers()
      } catch {
        // noop
      }
      clusterGroupRef.current = null
      for (const { lookupKeys } of currentMarkerMap.values()) {
        for (const key of lookupKeys) onMarkerInstanceRef.current?.(key, null)
      }
      currentMarkerMap.clear()
      setOpenPopups((prev) => (prev.size ? new Map() : prev))
    }
    // Theme (isDark) intentionally NOT a dep: icons recolor via the refreshClusters
    // effect below, not by tearing down/rebuilding the group + re-adding markers.
  }, [L, map, clusterPluginNonce, routePointSelectionEnabled])

  // Theme switch: recolor existing cluster icons in place. The create-effect uses a
  // stable iconCreateFunction wrapper reading clusterIconFactoryRef, so once the ref
  // points at the new-theme factory, refreshClusters() re-runs it for all clusters —
  // no group teardown, no marker re-add (which would flash markers / close popups).
  useEffect(() => {
    const group = clusterGroupRef.current
    if (!group || typeof group.refreshClusters !== 'function') return
    try {
      group.refreshClusters()
    } catch {
      // noop
    }
  }, [isDark, groupVersion])

  // Accessible name for leaflet.markercluster's own cluster bubbles — logic
  // and rationale live in `clusterAccessibleName.ts` (#1624; split out to keep
  // this file under the push-gate's 800-LOC threshold).
  const applyClusterAccessibleName = useApplyClusterAccessibleName(L, undefined, enableClusterKeyboard ? map : undefined)

  useEffect(() => {
    // Translate existing marker accessibility without rebuilding markers/popups.
    for (const { point, key } of validPoints) {
      const marker = markerMapRef.current.get(key)?.marker
      const alt = point.address || i18nT('map:components.MapPage.Map.MarkerClusterGroup.tochka_na_karte_13493b1e')
      applyPoiMarkerAccessibility(marker, alt)
    }
    map?.eachLayer?.(applyClusterAccessibleName)
  }, [localeRevision, validPoints, map, applyClusterAccessibleName])

  // `map.fire('layeradd', ...)` runs synchronously right after
  // `onAdd()`/`_initIcon()` for every layer the group adds
  // (`leaflet/src/layer/Layer.js` `_layerAdd`), so `_icon` is guaranteed to
  // exist here. This alone still misses the very first cluster batch: the
  // initial `group.addLayers(...)` call below (in the marker-sync effect)
  // builds the WHOLE clustering tree — including every zoom level, not only
  // the one currently shown — and calls `_recursivelyAddChildrenToMap`
  // synchronously inside that same call, so it can add the starting view's
  // clusters to the map before this effect (declared after "create group",
  // before "sync markers") finishes attaching on a slower first commit.
  // Zoom/pan-driven re-clustering afterwards is unaffected and always goes
  // through `layeradd`. The sync effect's own sweep below is what actually
  // covers the initial batch; this listener's job is every batch after it.
  useEffect(() => {
    if (!L || !map || typeof map.on !== 'function' || typeof map.off !== 'function') {
      return
    }
    const handleLayerAdd = (event: any) => applyClusterAccessibleName(event?.layer)
    map.on('layeradd', handleLayerAdd)
    return () => {
      map.off('layeradd', handleLayerAdd)
    }
  }, [L, map, applyClusterAccessibleName])

  // Sync markers with cluster group.
  //
  // #1347 — this used to unbind every handler/popup, `clearLayers()` and rebuild
  // ALL markers whenever `validPoints` changed identity. Because the server-cluster
  // query re-keys on every viewport change, that meant a complete Leaflet teardown
  // + rebuild on EVERY pan and zoom (measured: 20 DOM ops for 10 markers, 111 ms
  // long task on a throttled phone). Now we diff by key: only markers that actually
  // appeared or disappeared are touched, and markers that survive keep their popup,
  // tooltip and open state.
  useEffect(() => {
    const group = clusterGroupRef.current
    if (!group || !L) return

    const existing = markerMapRef.current
    // A key that survived but whose rendered content changed counts as gone: the
    // marker is re-created below with fresh position, tooltip and handlers.
    const nextByKey = new Map(validPoints.map((item) => [item.key, item]))

    // 1. Remove markers that are gone (or stale).
    const removedMarkers: any[] = []
    const removedKeys: string[] = []
    const removedLookupKeys: string[] = []
    let linkedPopupToRestore: string | undefined
    for (const [key, entry] of existing) {
      const next = nextByKey.get(key)
      if (next && next.contentKey === entry.contentKey) continue
      removedKeys.push(key)
      removedLookupKeys.push(...entry.lookupKeys)
      removedMarkers.push(entry.marker)
      const [, popupKey] = entry.lookupKeys
      if (popupKey && entry.marker.isPopupOpen?.()) linkedPopupToRestore = popupKey
      try {
        entry.marker.off()
        entry.marker.unbindPopup?.()
      } catch {
        // noop
      }
    }
    if (removedMarkers.length) {
      try {
        group.removeLayers(removedMarkers)
      } catch {
        for (const m of removedMarkers) {
          try {
            group.removeLayer(m)
          } catch {
            // noop
          }
        }
      }
      for (const key of removedKeys) existing.delete(key)
      setOpenPopups((prev) => {
        if (!removedKeys.some((key) => prev.has(key))) return prev
        const next = new Map(prev)
        for (const key of removedKeys) next.delete(key)
        return next
      })
    }

    // 2. Create markers that are new.
    const newMarkers: any[] = []

    for (const { point, coords, key, contentKey } of validPoints) {
      if (existing.has(key)) continue
      const marker = L.marker([coords.lat, coords.lng], {
        icon: markerIcon,
        opacity: markerOpacity,
        alt: point.address || i18nT('map:components.MapPage.Map.MarkerClusterGroup.tochka_na_karte_13493b1e'),
        title: point.address || '',
      })
      marker.on('add', () => applyPoiMarkerAccessibility(marker, marker.options.alt))
      const entry: MarkerEntry = {
        lookupKeys: point.urlPopupKey ? [point.coord, point.urlPopupKey] : [point.coord],
        pointId: point.id,
        marker,
        contentKey,
      }

      if (routePointSelectionEnabled) {
        marker.on('add', () => applyRoutePointSelection(
          entry,
          isSelectedTravelMapPoint(entry.pointId, selectedPointIdRef.current),
        ))
      }

      // #207 — mobile-web: do not bind a Leaflet popup. Leaflet auto-opens a bound
      // popup on marker click, which briefly flickers over the bottom card before
      // handleMarkerZoom closes it. Skipping the bind removes the flicker entirely.
      if (!suppressLeafletPopupOnSelect) {
        // Popup with point info
        const popupContainer = document.createElement('div')
        popupContainer.className = 'metravel-cluster-popup-root'
        popupContainer.setAttribute('data-point-id', String(point.id ?? ''))

        const { popupOptions: rawPopupOptions } =
          splitPopupProps(popupPropsRef.current)
        const popupOptions: any = {
          maxWidth: rawPopupOptions.maxWidth ?? 320,
          minWidth: rawPopupOptions.minWidth ?? 200,
          autoPan: rawPopupOptions.autoPan ?? true,
          // The popup content (PlacePopupCard) draws its OWN themed close ✕
          // (top-right, z-index 12). Leaflet's built-in `.leaflet-popup-close-button`
          // (z-index 30) would stack a second raw ✕ over it — the "double cross"
          // artifact. Default OFF so only the card's close shows; callers can still
          // opt back in via popupProps.closeButton.
          closeButton: rawPopupOptions.closeButton ?? false,
        }
        if (rawPopupOptions.keepInView !== undefined) {
          popupOptions.keepInView = rawPopupOptions.keepInView
        }
        if (routePointSelectionEnabled && rawPopupOptions.closeOnClick !== undefined) {
          popupOptions.closeOnClick = rawPopupOptions.closeOnClick
        }
        if (typeof rawPopupOptions.className === 'string' && rawPopupOptions.className.trim()) {
          popupOptions.className = rawPopupOptions.className.trim()
        }
        if (rawPopupOptions.autoPanPadding) {
          popupOptions.autoPanPadding = rawPopupOptions.autoPanPadding
        }
        if (rawPopupOptions.autoPanPaddingTopLeft) {
          popupOptions.autoPanPaddingTopLeft = rawPopupOptions.autoPanPaddingTopLeft
        }
        if (rawPopupOptions.autoPanPaddingBottomRight) {
          popupOptions.autoPanPaddingBottomRight =
            rawPopupOptions.autoPanPaddingBottomRight
        }

        marker.bindPopup(popupContainer, popupOptions)

        marker.on('popupopen', (event: any) => {
          splitPopupProps(popupPropsRef.current).popupEventHandlers.popupopen?.(event)
          setOpenPopups((prev) => {
            if (prev.get(key)?.container === popupContainer) return prev
            const next = new Map(prev)
            next.set(key, { point, container: popupContainer })
            return next
          })
        })

        marker.on('popupclose', (event: any) => {
          splitPopupProps(popupPropsRef.current).popupEventHandlers.popupclose?.(event)
          setOpenPopups((prev) => {
            if (!prev.has(key)) return prev
            const next = new Map(prev)
            next.delete(key)
            return next
          })
        })
      }

      // Tooltip
      if (point.address) {
        const tooltipText =
          point.address.length > TOOLTIP_MAX_LEN
            ? point.address.slice(0, TOOLTIP_MAX_LEN) + '…'
            : point.address
        const tooltip = document.createElement('span')
        tooltip.textContent = tooltipText
        marker.bindTooltip(tooltip, {
          direction: 'top',
          offset: [0, -10],
          opacity: 0.95,
          className: 'metravel-marker-tooltip',
        })
      }

      // Click handler
      marker.on('click', (e: any) => {
        try {
          // Stop at the Leaflet layer level too so the synthesized touch `tap`
          // does not bubble a map `click` that dismisses the place card.
          L?.DomEvent?.stopPropagation?.(e)
          e?.originalEvent?.stopPropagation?.()
        } catch {
          // noop
        }
        const handleClick = onMarkerClickRef.current
        if (typeof handleClick === 'function') {
          handleClick(point, coords, e?.target)
          return
        }
        if (e?.target?.openPopup) {
          try {
            e.target.openPopup()
          } catch {
            // noop
          }
        }
      })

      existing.set(key, entry)

      newMarkers.push(marker)
    }

    if (newMarkers.length) {
      // Bulk add for performance
      try {
        group.addLayers(newMarkers)
      } catch {
        // Fallback: add one by one
        for (const m of newMarkers) {
          try {
            group.addLayer(m)
          } catch {
            // noop
          }
        }
      }
    }

    // `layeradd` (the effect above) misses the very first cluster batch: this
    // very call — `group.addLayers(newMarkers)` a few lines up — builds the
    // whole clustering tree AND adds the starting view's clusters to the map
    // synchronously inside itself, which can finish before that effect
    // attaches on a slower first commit (#1624). Sweep every currently-shown
    // cluster right after touching the group so the initial batch, and any
    // batch whose count shifted from a removal alone, always ends up labelled.
    if (map && typeof map.eachLayer === 'function') {
      try {
        map.eachLayer(applyClusterAccessibleName)
      } catch {
        // noop
      }
    }

    if (!removedMarkers.length && !newMarkers.length) return

    // Keep coordinate lookups for list taps and the exact key for a deep link.
    // Another marker may still own a coordinate after a colocated marker is removed.
    const liveLookups = new Map<string, any>()
    for (const { lookupKeys, marker } of existing.values()) {
      for (const key of lookupKeys) liveLookups.set(key, marker)
    }
    for (const key of removedLookupKeys) {
      if (!liveLookups.has(key)) onMarkerInstanceRef.current?.(key, null)
    }
    for (const [key, marker] of liveLookups) {
      onMarkerInstanceRef.current?.(key, marker)
    }
    // The fetched marker can replace an already-open URL fallback at the same exact target.
    if (linkedPopupToRestore) liveLookups.get(linkedPopupToRestore)?.openPopup?.()
  }, [
    L,
    map,
    validPoints,
    markerIcon,
    markerOpacity,
    suppressLeafletPopupOnSelect,
    routePointSelectionEnabled,
    groupVersion,
    applyClusterAccessibleName,
  ])

  useEffect(() => {
    if (!routePointSelectionEnabled) return
    for (const entry of markerMapRef.current.values()) {
      applyRoutePointSelection(entry, isSelectedTravelMapPoint(entry.pointId, selectedPointId))
    }
  }, [groupVersion, routePointSelectionEnabled, selectedPointId])

  useEffect(() => {
    const group = clusterGroupRef.current
    if (!highlightedPoint || !groupVersion || typeof group?.zoomToShowLayer !== 'function') return

    const entry = Array.from(markerMapRef.current.values()).find(({ lookupKeys: [coord], pointId }) =>
      highlightedPoint.pointId != null
        ? isSelectedTravelMapPoint(pointId, highlightedPoint.pointId)
        : coord.trim() === highlightedPoint.coord.trim(),
    )
    if (!entry) return

    let active = true
    // The list can reopen the keep-mounted map in the same commit as focus.
    // Let its wrapper lay out before reading bounds or zooming to the marker.
    const frame = requestAnimationFrame(() => {
      map?.invalidateSize?.({ animate: false, pan: false })
      group.zoomToShowLayer(entry.marker, () => {
        if (active) applyRoutePointSelection(
          entry,
          isSelectedTravelMapPoint(entry.pointId, selectedPointIdRef.current),
        )
      })
    })
    return () => {
      active = false
      cancelAnimationFrame(frame)
    }
  }, [groupVersion, highlightedPoint, map, validPoints])

  // Marker options that are baked in at creation time (icon, opacity, whether a
  // popup is bound at all) change far more rarely than the point set. When they do,
  // drop the index once so the diff effect above re-creates every marker with the
  // new options — the effect itself must never rebuild on a plain data change.
  const markerBuildKey = `${markerOpacity}|${suppressLeafletPopupOnSelect ? 1 : 0}`
  const lastMarkerBuildRef = useRef<{ icon: any; buildKey: string } | null>(null)
  useEffect(() => {
    const previous = lastMarkerBuildRef.current
    lastMarkerBuildRef.current = { icon: markerIcon, buildKey: markerBuildKey }
    if (!previous) return
    if (previous.icon === markerIcon && previous.buildKey === markerBuildKey) return

    const group = clusterGroupRef.current
    if (!group) return
    for (const { lookupKeys, marker } of markerMapRef.current.values()) {
      for (const key of lookupKeys) onMarkerInstanceRef.current?.(key, null)
      try {
        marker.off()
        marker.unbindPopup?.()
      } catch {
        // noop
      }
    }
    try {
      group.clearLayers()
    } catch {
      // noop
    }
    markerMapRef.current.clear()
    setOpenPopups((prev) => (prev.size ? new Map() : prev))
    // Re-uses the same path as a freshly created group: bump the version so the
    // diff effect sees an empty index and repopulates it.
    setGroupVersion((v) => v + 1)
  }, [markerIcon, markerBuildKey])

  return (
    <>
      {Array.from(openPopups.entries()).map(([key, { point, container }]) =>
        createPortal(
          <PopupContent point={point} closePopup={closeOpenPopup} />,
          container,
          key,
        ),
      )}
    </>
  )
}

export default React.memo(MarkerClusterGroup)
