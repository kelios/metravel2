import * as leafletNamespace from 'leaflet'
import { attachMapMetricScale, MAP_METRIC_SCALE_OPTIONS } from '@/components/MapPage/Map/mapMetricScale'

const L = ((leafletNamespace as any).default ?? leafletNamespace) as typeof import('leaflet')

it('Leaflet metric scale changes with actual zoom, stays in attribution corner, and detaches (#4512)', () => {
  const container = document.createElement('div')
  document.body.appendChild(container)
  Object.defineProperties(container, { clientWidth: { value: 320 }, clientHeight: { value: 480 } })
  const map = L.map(container, { zoomControl: false, zoomAnimation: false }).setView([50, 19], 10)
  const detach = attachMapMetricScale(map, L as any)
  try {
    const corner = container.querySelector('.leaflet-bottom.leaflet-right')!
    expect(corner.querySelector('.leaflet-control-attribution')).not.toBeNull()
    const scale = corner.querySelector('.leaflet-control-scale')!
    const before = scale.textContent
    expect(before).toMatch(/\d+ (m|km)/)
    map.setZoom(15, { animate: false })
    expect(scale.textContent).toMatch(/\d+ (m|km)/)
    expect(scale.textContent).not.toBe(before)
    expect(scale.querySelectorAll('.leaflet-control-scale-line')).toHaveLength(1)
    expect(MAP_METRIC_SCALE_OPTIONS.maxWidth).toBeLessThan(320)
    detach?.()
    expect(corner.querySelector('.leaflet-control-scale')).toBeNull()
    expect(corner.querySelector('.leaflet-control-attribution')).not.toBeNull()
  } finally { map.remove(); container.remove() }
})
