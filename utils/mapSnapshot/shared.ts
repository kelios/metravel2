import { isValidCoordinate } from '@/utils/coordinateValidator'

export { lngToTileX, latToTileY } from './viewport'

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
