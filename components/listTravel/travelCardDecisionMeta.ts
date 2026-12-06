import { translate as i18nT } from '@/i18n'
import { formatNumber } from '@/i18n/format'
import type { TravelMatchedPoint } from '@/types/types'
import { calculateDistance, formatDistance } from '@/utils/distanceCalculator'
import { formatDays } from '@/utils/pluralize'

/**
 * Мета, по которой на карточке решают «поеду ли».
 * Список отдаёт длительность и одну опорную точку (#2783). Длина маршрута и
 * транспорт в этом ответе не приходят. Расстояние считается до опорной точки
 * только от известной точки отсчёта: выбранного города отправления (#3567)
 * или уже разрешённой позиции пользователя. Запасного города нет (#3566):
 * «от Минска» человеку, который едет не из Минска, вводит в заблуждение.
 * Геолокацию карточка сама не запрашивает.
 */
export type CardDistanceOrigin =
  | { lat: number; lng: number; kind: 'user' }
  | { lat: number; lng: number; kind: 'city'; name: string }

export type TravelCardDecisionMeta = {
  duration: string | null
  distance: string | null
  line: string | null
  match: { label: string; more: string | null } | null
}

const isFiniteCoord = (lat: number, lng: number): boolean =>
  Number.isFinite(lat) &&
  Number.isFinite(lng) &&
  lat >= -90 &&
  lat <= 90 &&
  lng >= -180 &&
  lng <= 180

export function readTravelCardAnchor(source: {
  lat?: unknown
  lng?: unknown
}): { lat: number; lng: number } | null {
  if (source.lat == null || source.lng == null || source.lat === '' || source.lng === '') return null
  const lat = typeof source.lat === 'number' ? source.lat : Number(source.lat)
  const lng = typeof source.lng === 'number' ? source.lng : Number(source.lng)
  if (!isFiniteCoord(lat, lng)) return null
  return { lat, lng }
}

export function readTravelCardDuration(numberDays: unknown): string | null {
  const days = typeof numberDays === 'number' ? numberDays : Number(numberDays)
  if (!Number.isFinite(days) || days <= 0) return null
  return formatDays(Math.round(days)) || null
}

export function formatTravelCardDistance(
  anchor: { lat: number; lng: number },
  origin: CardDistanceOrigin,
): string | null {
  const km = calculateDistance(anchor, { lat: origin.lat, lng: origin.lng })
  if (!Number.isFinite(km) || km <= 0) return null
  // «Краков — 120 км»: подпись без падежа названия города во всех локалях.
  return origin.kind === 'city'
    ? i18nT('travel:components.listTravel.travelCardDecisionMeta.distanceFromCity', { city: origin.name, value1: formatDistance(km) })
    : i18nT('map:components.MapPage.TravelListPanel.nearbyOrder.distanceFromYou', { value1: formatDistance(km) })
}

export function buildTravelCardDecisionMeta(input: {
  numberDays?: unknown
  lat?: unknown
  lng?: unknown
  origin?: CardDistanceOrigin | null
  matchedPoints?: readonly TravelMatchedPoint[]
}): TravelCardDecisionMeta {
  const duration = readTravelCardDuration(input.numberDays)
  const anchor = readTravelCardAnchor(input)
  const distance = anchor && input.origin ? formatTravelCardDistance(anchor, input.origin) : null
  const line = [duration, distance].filter(Boolean).join(' · ') || null
  const points = Array.isArray(input.matchedPoints) ? input.matchedPoints : []
  const name = points[0]?.name
  const match = typeof name === 'string' && name.trim() ? {
    label: i18nT('travel:components.listTravel.travelCardDecisionMeta.matchedPoint', { name }),
    more: points.length > 1 ? `+${formatNumber(points.length - 1)}` : null,
  } : null
  return { duration, distance, line, match }
}
