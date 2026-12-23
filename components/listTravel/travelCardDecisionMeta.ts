import { translate as i18nT } from '@/i18n'
import { formatDate, formatList, formatNumber } from '@/i18n/format'
import { readCatalogMatchReason } from '@/utils/catalogMatchReason'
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
  /** Полная подпись «Краков — 120 км»: для озвучки и текстовых сводок. */
  distance: string | null
  /**
   * Видимое на карточке значение «120 км» (#3918): точка отсчёта уже названа в
   * переключателе «Расстояния от» рядом с выдачей, а значок навигации на
   * карточке связывает число с ним. Повтор города в каждой карточке убран.
   */
  distanceValue: string | null
  distanceBasis?: string | null
  distanceBasisShort?: string | null
  months: string | null
  line: string | null
  match: { label: string; more: string | null } | null
  searchMatchReason?: string | null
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

function readTravelCardDistanceValue(anchor: { lat: number; lng: number }, origin: CardDistanceOrigin): string | null {
  const km = calculateDistance(anchor, { lat: origin.lat, lng: origin.lng })
  return Number.isFinite(km) && km > 0 ? formatDistance(km) : null
}

function formatTravelCardDistanceLabel(value: string, origin: CardDistanceOrigin): string {
  // «Краков — 120 км»: подпись без падежа названия города во всех локалях.
  return origin.kind === 'city'
    ? i18nT('travel:components.listTravel.travelCardDecisionMeta.distanceFromCity', { city: origin.name, value1: value })
    : i18nT('map:components.MapPage.TravelListPanel.nearbyOrder.distanceFromYou', { value1: value })
}

export function formatTravelCardDistance(
  anchor: { lat: number; lng: number },
  origin: CardDistanceOrigin,
): string | null {
  const value = readTravelCardDistanceValue(anchor, origin)
  return value ? formatTravelCardDistanceLabel(value, origin) : null
}

function readTravelCardMonths(rawMonths: readonly number[] | undefined): string | null {
  if (!Array.isArray(rawMonths)) return null
  const months = [...new Set(rawMonths.filter((month) => Number.isInteger(month) && month >= 1 && month <= 12))]
  if (months.length === 0 || months.length > 3) return null
  const names = months.sort((a, b) => a - b).map((month) =>
    formatDate(Date.UTC(2020, month - 1, 1), { month: 'short', timeZone: 'UTC' }),
  )
  return i18nT('travel:components.listTravel.travelCardDecisionMeta.taggedMonths', {
    months: formatList(names, { style: 'short', type: 'unit' }),
  })
}

export function buildTravelCardDecisionMeta(input: {
  numberDays?: unknown
  monthTags?: readonly number[]
  lat?: unknown
  lng?: unknown
  origin?: CardDistanceOrigin | null
  matchedPoints?: readonly TravelMatchedPoint[]
  matchReason?: unknown
}): TravelCardDecisionMeta {
  const duration = readTravelCardDuration(input.numberDays)
  const anchor = readTravelCardAnchor(input)
  const distanceValue = anchor && input.origin ? readTravelCardDistanceValue(anchor, input.origin) : null
  const distance = distanceValue && input.origin ? formatTravelCardDistanceLabel(distanceValue, input.origin) : null
  const months = readTravelCardMonths(input.monthTags)
  const line = [duration, distance, months].filter(Boolean).join(' · ') || null
  const points = Array.isArray(input.matchedPoints) ? input.matchedPoints : []
  const name = points[0]?.name
  const match = typeof name === 'string' && name.trim() ? {
    label: i18nT('travel:components.listTravel.travelCardDecisionMeta.matchedPoint', { name }),
    more: points.length > 1 ? `+${formatNumber(points.length - 1)}` : null,
  } : null
  // The backend card anchor is the first persisted address with usable
  // coordinates, ordered by ID; matched_points is a separate filter result.
  const distanceBasis = distance && match
    ? i18nT('travel:components.listTravel.travelCardDecisionMeta.distanceToFirstSavedPoint')
    : null
  const distanceBasisShort = distanceBasis
    ? i18nT('travel:components.listTravel.travelCardDecisionMeta.distanceToFirstSavedPointShort')
    : null
  const reason = readCatalogMatchReason(input.matchReason)
  const searchMatchReason = reason?.kind === 'title'
    ? i18nT('travel:components.listTravel.catalogMatchReason.title')
    : reason?.kind === 'point'
      ? i18nT('travel:components.listTravel.catalogMatchReason.point', { name: reason.point_name }) : null
  // When category and text identify exactly the same point, keep the old +N
  // category summary but render one labelled row, not duplicate the name.
  if (match && reason?.kind === 'point' && points[0]?.id === reason.point_id && name?.trim() === reason.point_name) {
    return { duration, distance, distanceValue, distanceBasis, distanceBasisShort, months, line, match: { ...match, label: searchMatchReason ?? match.label } }
  }
  return { duration, distance, distanceValue, distanceBasis, distanceBasisShort, months, line, match, ...(searchMatchReason ? { searchMatchReason } : {}) }
}
