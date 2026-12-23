import { escapeIcsText, foldIcsLine } from '@/utils/advent/adventIcs'
import { parseTravelStatusDateParts, type TravelStatusEntry } from '@/stores/travelStatusStore'

export function confirmedPlannedDate(entry: TravelStatusEntry): string | null {
  const date = entry.plannedDate
  const parts = parseTravelStatusDateParts(date)
  return entry.status === 'planned' && parts && parts.year >= 1000 && date !== '9999-12-31'
    ? date! : null
}

const compactDate = (date: string) => date.replace(/-/g, '')
const escapeTitle = (title: string) => escapeIcsText(title.replace(/\r\n?/g, '\n'))

function tomorrow(date: string): string | null {
  const parts = parseTravelStatusDateParts(date)
  if (!parts || parts.year < 1000) return null
  const next = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + 1))
  const iso = next.toISOString().slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : null
}

/** RFC 5545 all-day events; never synthesize an unconfirmed date from month/year. */
export function buildPlannedCalendarIcs(entries: readonly TravelStatusEntry[], selected: ReadonlySet<string>, now: Date): string | null {
  if (!Number.isFinite(now.getTime())) return null
  const dtstamp = now.toISOString().replace(/[-:]|\.\d{3}/g, '')
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MeTravel//Planned trips//EN', 'CALSCALE:GREGORIAN']
  const seen = new Set<string>()
  for (const entry of entries) {
    const id = String(entry.id)
    if (!selected.has(id) || seen.has(id)) continue
    const date = confirmedPlannedDate(entry)
    const end = date && tomorrow(date)
    if (!date || !end) continue
    let uid: string
    try { uid = encodeURIComponent(id) } catch { continue }
    seen.add(id)
    lines.push('BEGIN:VEVENT', `UID:planned-${uid}-${date}@metravel.by`, `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${compactDate(date)}`, `DTEND;VALUE=DATE:${compactDate(end)}`,
      `SUMMARY:${escapeTitle(entry.title)}`, 'END:VEVENT')
  }
  if (!seen.size) return null
  return [...lines, 'END:VCALENDAR', ''].map(foldIcsLine).join('\r\n')
}
