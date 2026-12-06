import { useLayoutEffect } from 'react'

import { translate as i18nT } from '@/i18n'

type MapWithZoomControl = { zoomControl?: { getContainer: () => HTMLElement | undefined } }

export function EmbeddedLeafletZoomLabels({ map }: { map: MapWithZoomControl | null }) {
  const zoomControl = map?.zoomControl
  const zoomInLabel = i18nT('map:components.MapPage.Map.MapControls.priblizit_kartu_4dd33fad')
  const zoomOutLabel = i18nT('map:components.MapPage.Map.MapControls.otdalit_kartu_335bc514')

  useLayoutEffect(() => {
    const container = zoomControl?.getContainer()
    if (!container) return

    // Keep Leaflet's own buttons mounted so locale changes preserve keyboard focus.
    const buttons = [
      [container.querySelector('.leaflet-control-zoom-in'), zoomInLabel],
      [container.querySelector('.leaflet-control-zoom-out'), zoomOutLabel],
    ] as const
    for (const [button, label] of buttons) {
      button?.setAttribute('title', label)
      button?.setAttribute('aria-label', label)
    }
  }, [zoomControl, zoomInLabel, zoomOutLabel])

  return null
}

export function EmbeddedLeafletZoomLabelsInContext({ useMap }: { useMap: () => MapWithZoomControl }) {
  return <EmbeddedLeafletZoomLabels map={useMap()} />
}
