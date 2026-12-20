// components/MapPage/Map/clusterAccessibleName.ts
//
// Split out of MarkerClusterGroup.tsx (#1624 follow-up): the parent file sat
// right under `scripts/guard-file-complexity-changed.js`'s 800-LOC push-gate
// threshold, and this hook's own logic + explanatory comment pushed it over.
// Kept as a dedicated module rather than trimmed comments so the "why" isn't
// lost — same accessible-name contract is described where it is used from
// `ClusterLayer.tsx` (its own `applyAccessibleName` helper).
import { useCallback, useEffect, useRef } from 'react'
import { translate as i18nT } from '@/i18n'
import { formatMapPoints } from '@/utils/mapPointCount'

/**
 * Cluster bubbles built by `MarkerClusterGroup` are entirely leaflet.markercluster's
 * own doing: its `clusterIconFactory` only supplies the divIcon's `html`/size for
 * `iconCreateFunction`, and the plugin constructs the actual `L.MarkerCluster`
 * (a `<div role="button" tabindex="0">`) itself — there is no React ref to
 * attach an accessible name to, unlike `ClusterLayer`'s declarative `<Marker>`.
 * A divIcon never gets a name for free either: Leaflet only copies `alt` onto
 * `<img>` icons (`leaflet/src/layer/marker/Marker.js` `_initIcon`), so without
 * this, every cluster's accessible name falls back to nothing (verified live:
 * `.metravel-cluster-icon[role="button"]` had no `title`/`aria-label`, only the
 * bare visible digit in its DOM subtree — #1624).
 *
 * Returns a stable `(layer) => void` that the caller wires into both a
 * `map.on('layeradd', ...)` listener (every zoom/pan re-cluster) and a
 * post-sync `map.eachLayer(...)` sweep (the very first cluster batch, which
 * can land on the map before the `layeradd` listener attaches).
 */
export function useApplyClusterAccessibleName(
  L: any,
  /**
   * #2059: чем считать детей кластера в подписи. /map — места, карта
   * конструктора поездки — точки маршрута («Кластер: 12 точек»).
   */
  formatCount: (count: number) => string = formatMapPoints,
  keyboardMap?: {
    on: (type: 'layerremove', listener: (event: { layer?: unknown }) => void) => void
    off: (type: 'layerremove', listener: (event: { layer?: unknown }) => void) => void
  },
): (layer: any) => void {
  const keyboardIcons = useRef(new Map<unknown, { icon: HTMLElement; unbind: () => void }>())

  useEffect(() => {
    if (!keyboardMap) return
    const bindings = keyboardIcons.current
    const remove = ({ layer }: { layer?: unknown }) => {
      bindings.get(layer)?.unbind()
      bindings.delete(layer)
    }
    keyboardMap.on('layerremove', remove)
    return () => {
      keyboardMap.off('layerremove', remove)
      for (const { unbind } of bindings.values()) unbind()
      bindings.clear()
    }
  }, [keyboardMap])

  return useCallback(
    (layer: any) => {
      // `L.MarkerCluster` only exists once leaflet.markercluster has augmented
      // the shared `L` namespace (guarded the same way the group-creation
      // effect in MarkerClusterGroup checks `L.markerClusterGroup`) —
      // `instanceof` against a missing constructor throws instead of
      // returning `false`.
      if (!L || !layer || typeof L.MarkerCluster !== 'function') return
      if (!(layer instanceof L.MarkerCluster)) return
      try {
        const el = layer._icon || layer.getElement?.()
        if (!el) return
        const count =
          typeof layer.getChildCount === 'function' ? layer.getChildCount() : 0
        const label = i18nT(
          'map:components.MapPage.Map.ClusterLayer.klaster_value1_01722671',
          { value1: formatCount(count) },
        )
        el.setAttribute('aria-label', label)
        if (!keyboardMap || el.getAttribute('role') !== 'button' || el.tabIndex !== 0 || !label) return
        const bindings = keyboardIcons.current
        const previous = bindings.get(layer)
        if (previous?.icon === el) return
        previous?.unbind()
        bindings.delete(layer)
        const unbind = bindLeafletMarkerKeyboard(el)
        if (unbind) bindings.set(layer, { icon: el, unbind })
      } catch {
        // noop
      }
    },
    [L, formatCount, keyboardMap],
  )
}

type PoiMarker = {
  options?: { alt?: string }
  getElement?: () => HTMLElement | null
}

const keyboardEnabled = new WeakSet<HTMLElement>()

/** Add keyboard parity to a Leaflet div icon without changing pointer handling. */
export function bindLeafletMarkerKeyboard(
  element: HTMLElement,
  { allowShift = false }: { allowShift?: boolean } = {},
): (() => void) | undefined {
  if (keyboardEnabled.has(element)) return
  const onKeyDown = (event: KeyboardEvent) => {
    if (
      (event.key !== 'Enter' && event.key !== ' ') ||
      event.defaultPrevented || event.isComposing ||
      event.ctrlKey || event.metaKey || event.altKey || (!allowShift && event.shiftKey)
    ) return
    // Suppress Leaflet's default keypress so the normal click path is the
    // only activation, including when a marker has a bound desktop popup.
    event.preventDefault()
    event.stopPropagation()
    if (!event.repeat) element.click()
  }
  element.addEventListener('keydown', onKeyDown)
  keyboardEnabled.add(element)
  return () => {
    element.removeEventListener('keydown', onKeyDown)
    keyboardEnabled.delete(element)
  }
}

/** MarkerCluster detaches and recreates divIcons as the viewport changes. */
export function applyPoiMarkerAccessibility(marker: PoiMarker | undefined, name: string) {
  if (marker?.options) marker.options.alt = name
  const element = marker?.getElement?.()
  if (!element) return
  element.setAttribute('aria-label', name)
  bindLeafletMarkerKeyboard(element, { allowShift: true })
}
