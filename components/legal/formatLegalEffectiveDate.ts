import { formatDate } from '@/i18n/format'
import type { SupportedLocale } from '@/i18n/config'

/** A published civil date is not a local midnight instant. Preserve the
 * existing DD.MM.YYYY contract without introducing a timezone shift. */
export function formatLegalEffectiveDate(value: string, locale: SupportedLocale): string {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value)
  if (!match) return value
  const [, day, month, year] = match
  const date = new Date(`${year}-${month}-${day}T00:00:00.000Z`)
  if (!Number.isFinite(date.getTime()) || date.getUTCDate() !== Number(day) || date.getUTCMonth() + 1 !== Number(month)) return value
  return formatDate(date, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }, locale)
}
