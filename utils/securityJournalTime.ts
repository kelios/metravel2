import { getFormatLocale } from '@/i18n'

/** One event instant; the displayed offset is computed at the event date,
 * not at the current date (DST/zone changes). */
export function formatSecurityJournalTime(raw: string, timeZone?: string, locale = getFormatLocale()) {
  // An ISO wall-clock without a zone is not a recorded instant. Validate the
  // date components before Date can normalize an impossible calendar day.
  const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.exec(raw)
  if (!parts) return { label: raw, exact: raw }
  const [, year, month, day, hour, minute, second] = parts.map(Number)
  const calendar = new Date(0)
  calendar.setUTCFullYear(year, month - 1, day)
  if (calendar.getUTCFullYear() !== year || calendar.getUTCMonth() !== month - 1 ||
      calendar.getUTCDate() !== day || hour > 23 || minute > 59 || second > 59) return { label: raw, exact: raw }
  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) return { label: raw, exact: raw }
  // Retain original precision and offset, including microseconds if supplied.
  const exact = raw
  try {
    const label = new Intl.DateTimeFormat(locale, {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
      timeZone, timeZoneName: 'shortOffset',
    }).format(date)
    return { label, exact }
  } catch {
    // Older runtimes without offset support still display the unambiguous original offset.
    return { label: exact, exact }
  }
}
