import { DESIGN_TOKENS } from '@/constants/designSystem'
import { isValidCoordinate } from '@/utils/coordinateValidator'

export function isTestEnvironment(): boolean {
  return (
    typeof process !== 'undefined' &&
    !!(process as any).env &&
    (process as any).env.NODE_ENV === 'test'
  )
}

export function ensureLeafletSnapshotStyles(): void {
  if (typeof document === 'undefined') return
  if (document.getElementById('metravel-leaflet-snapshot-styles')) return

  // The reserved id namespace is assigned only to generated offscreen
  // snapshots, and Leaflet adds the root class on initialization. Keep every
  // supplemental rule inside that root; :where preserves existing selector
  // specificity rather than overriding the pinned Leaflet stylesheet.
  const scope = ':where([id^="metravel-map-snapshot-"].leaflet-container)'
  const style = document.createElement('style')
  style.id = 'metravel-leaflet-snapshot-styles'
  style.textContent = `
    .leaflet-container:where([id^="metravel-map-snapshot-"]) {
      overflow: hidden;
      background: ${DESIGN_TOKENS.colors.backgroundSecondary};
      outline: 0;
      position: relative;
      font-family: sans-serif;
    }
    ${scope} .leaflet-pane,
    ${scope} .leaflet-tile,
    ${scope} .leaflet-marker-icon,
    ${scope} .leaflet-marker-shadow,
    ${scope} .leaflet-tile-container,
    ${scope} .leaflet-pane > svg,
    ${scope} .leaflet-pane > canvas,
    ${scope} .leaflet-zoom-box,
    ${scope} .leaflet-image-layer,
    ${scope} .leaflet-layer {
      position: absolute;
      left: 0;
      top: 0;
    }
    /* The owned route SVG has concrete intrinsic dimensions and its
       absolute pane is zero-sized. Retain the other owned sizing rules. */
    ${scope} .leaflet-pane > svg:where(:not(.leaflet-overlay-pane > svg)),
    ${scope} .leaflet-pane > canvas {
      width: 100%;
      height: 100%;
    }
    ${scope} .leaflet-tile-container {
      pointer-events: none;
    }
    ${scope} .leaflet-marker-icon,
    ${scope} .leaflet-marker-shadow {
      display: block;
    }
    ${scope} .leaflet-control-container,
    ${scope} .leaflet-attribution-flag {
      display: none !important;
    }
  `
  document.head.appendChild(style)
}

export function normalizeCoordPair(lat: number, lng: number): string {
  const safeLat = Number.isFinite(lat) ? Number(lat).toFixed(6) : 'NaN'
  const safeLng = Number.isFinite(lng) ? Number(lng).toFixed(6) : 'NaN'
  return `${safeLat},${safeLng}`
}

export {lngToTileX, latToTileY, calculateFitZoom} from './viewport'

export function loadCrossOriginImage(
  url: string,
  timeoutMs: number = 8000,
): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    const timer = window.setTimeout(() => {
      reject(new Error('timeout'))
    }, timeoutMs)
    img.onload = () => {
      window.clearTimeout(timer)
      resolve(img)
    }
    img.onerror = () => {
      window.clearTimeout(timer)
      reject(new Error('load error'))
    }
    img.src = url
  })
}

export function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

export function filterValidCoords<T extends { lat: number; lng: number }>(
  points: T[],
): T[] {
  return points.filter((p) => isValidCoordinate(p.lat, p.lng))
}

export function filterValidRouteLine(
  routeLine: Array<[number, number]>,
): Array<[number, number]> {
  return routeLine.filter(([lat, lng]) => isValidCoordinate(lat, lng))
}
