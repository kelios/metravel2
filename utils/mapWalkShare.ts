import type { RouteData, RoutePoint } from '@/types/route'
import type { LatLng } from '@/types/coordinates'

export const WALK_RECEIVER = 'https://metravel.by/map-share-v1'
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const encodePixel = (n: number) => alphabet[n >> 6] + alphabet[n & 63]
const valid = ({ lat, lng }: LatLng) =>
  Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180

// Pack only the shape visible on the 320 × 200 sketch. Do not send intermediate GPS coordinates.
function sketch(points: LatLng[]): string | null {
  if (points.length < 2) return null
  let west = 180, east = -180, south = 90, north = -90
  for (const point of points) {
    if (!valid(point)) return null
    west = Math.min(west, point.lng)
    east = Math.max(east, point.lng)
    south = Math.min(south, point.lat)
    north = Math.max(north, point.lat)
  }
  if (east - west > 180) return null
  const aspect = Math.cos((south + north) * Math.PI / 360)
  const scale = Math.min(320 / ((east - west) * aspect), 200 / (north - south))
  if (!Number.isFinite(scale)) return null

  let drawing = ''
  const stride = (points.length - 1) / (Math.min(points.length, 480) - 1)
  for (let i = 0; i < Math.min(points.length, 480); i++) {
    const { lat, lng } = points[Math.round(i * stride)]
    const x = Math.round(160 + (lng - (west + east) / 2) * aspect * scale)
    const y = Math.round(100 - (lat - (north + south) / 2) * scale)
    if (x < 0 || x > 320 || y < 0 || y > 200) return null
    const pixel = encodePixel(x) + encodePixel(y)
    if (!drawing.endsWith(pixel)) drawing += pixel
  }
  return drawing.length >= 8 ? drawing : null
}

export function walkSnapshot(points: RoutePoint[], route: RouteData): string | null {
  if (points.length !== 2 || !points.every(p => valid(p.coordinates)) || !route.isOptimal || route.error) return null
  const [a, b] = points.map(({ coordinates }) =>
    [Math.round(coordinates.lat * 1e6), Math.round(coordinates.lng * 1e6)].join('.'))
  const metres = Math.round(route.distance)
  const seconds = Math.round(route.duration)
  if (a === b || !(metres > 0 && metres <= 2_000_000 && seconds > 0 && seconds <= 6_048_000)) return null
  const drawing = sketch(route.coordinates)
  if (!drawing) return null
  const hash = ['#foot', a, b, metres, seconds, drawing.length / 4, drawing].join('.')
  return hash.length <= 2000 ? WALK_RECEIVER + hash : null
}

export async function receiverReady(): Promise<boolean> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)
  try {
    const response = await fetch(WALK_RECEIVER, {
      method: 'HEAD', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
      redirect: 'error', signal: controller.signal,
    })
    const { headers } = response
    const csp = (headers.get('Content-Security-Policy') ?? '').split(';').map(d => d.trim())
    return response.status === 200 && response.url === WALK_RECEIVER && !response.redirected &&
      headers.get('X-MeTravel-Map-Share') === 'v1' &&
      headers.get('Content-Type')?.split(';')[0].trim() === 'text/html' &&
      (headers.get('Cache-Control') ?? '').split(',').some(v => v.trim() === 'no-store') &&
      headers.get('Referrer-Policy') === 'no-referrer' &&
      csp.includes("default-src 'none'") && csp.includes("connect-src 'none'") &&
      csp.includes("script-src 'sha256-Vk4HyrGKuuU5tMTgda6ky+Pz0OPAVao7eoHhfZtLT/4='") &&
      csp.includes("style-src 'sha256-Retjy2lC7rM5ofLHG31+61DTO94xcN5n5WPOun/KzDo='")
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

// Safari needs clipboard.write inside the original click. Resolve its data only after the HEAD check.
export async function copyWalkIfReady(currentSnapshot: () => string | null, checkReceiver = receiverReady): Promise<boolean> {
  const text = checkReceiver().then(ok => {
    const link = ok && currentSnapshot()
    if (!link) throw new Error('Walk unavailable')
    return link
  })
  try {
    if (typeof ClipboardItem === 'function' && navigator.clipboard.write) {
      const data = text.then(link => new Blob([link], { type: 'text/plain' }))
      void data.catch(() => undefined) // Some implementations reject write before consuming the item.
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': data })])
    } else {
      await navigator.clipboard.writeText(await text)
    }
    return true
  } catch {
    return false
  }
}
