import type { SupportedLocale } from '@/i18n/config'
import { formatDate } from '@/i18n/format'
import { travelMonthLabel } from '@/utils/travelReferenceLabels'
import { readTravelTripDate } from '@/utils/travelTripDate'

/** Same long-date options as the locale contract, pinned to UTC. */
const TRIP_DATE_FORMAT: Intl.DateTimeFormatOptions = {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
}

export type TravelArticleWhenKind = 'date' | 'month' | 'year' | 'none'

export type TravelArticleWhen = {
  text: string
  kind: TravelArticleWhenKind
}

export type TravelArticleWhenSource = {
  trip_date?: string | null
  monthName?: string | null
  year?: string | number | null
}

const yearText = (year: TravelArticleWhenSource['year']): string => {
  if (typeof year === 'number' && Number.isFinite(year)) return String(year)
  if (typeof year === 'string') return year.trim()
  return ''
}

/** Exact trip day, otherwise the month and year already on the article. */
export function travelArticleWhen(
  travel: TravelArticleWhenSource,
  locale: SupportedLocale,
): TravelArticleWhen {
  const iso = readTravelTripDate(travel.trip_date)
  if (iso) {
    const year = Number(iso.slice(0, 4))
    const month = Number(iso.slice(5, 7))
    const day = Number(iso.slice(8, 10))
    return {
      kind: 'date',
      text: formatDate(Date.UTC(year, month - 1, day), TRIP_DATE_FORMAT, locale),
    }
  }
  const rawMonth = typeof travel.monthName === 'string' ? travel.monthName.trim() : ''
  const month = rawMonth ? travelMonthLabel(rawMonth, locale).trim() : ''
  const year = yearText(travel.year)
  if (month) return { kind: 'month', text: [month, year].filter(Boolean).join(' ') }
  if (year) return { kind: 'year', text: year }
  return { kind: 'none', text: '' }
}
