/** A small metric scale in the shared Leaflet attribution corner. Bottom
 * controls already have a responsive reserve for the dock and consent banners. */
export const MAP_METRIC_SCALE_OPTIONS = Object.freeze({
  position: 'bottomright' as const,
  maxWidth: 80,
  metric: true,
  imperial: false,
})

type ScaleControl = { addTo: (map: unknown) => unknown; remove: () => void }

export function attachMapMetricScale(map: unknown, leaflet: { control?: { scale?: (options: typeof MAP_METRIC_SCALE_OPTIONS) => ScaleControl } } | null) {
  if (!map || !leaflet?.control?.scale) return undefined
  const control = leaflet.control.scale(MAP_METRIC_SCALE_OPTIONS)
  control.addTo(map)
  return () => control.remove()
}
