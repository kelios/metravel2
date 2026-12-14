/**
 * Напоминание адвента в календаре пользователя (#3517): один повторяющийся
 * `VEVENT` на оставшиеся дни основной серии. Пушей и рассылок для адвента нет,
 * поэтому календарь пользователя — единственный канал «не забыть вернуться».
 *
 * Время «плавающее» (без TZID и Z): дверца открывается в полночь по местному
 * времени, и напоминание в 09:00 тоже должно приходить по местному времени, где
 * бы человек ни был. RFC 5545: CRLF, экранирование текста, перенос строк по
 * 75 октетам (кириллица — 2 байта на букву).
 */

export const ADVENT_REMINDER_HOUR = 9
export const adventReminderFilename = (year: number): string => `metravel-advent-${year}.ics`

type ReminderInput = {
  /** Первый и последний день основной серии, `YYYY-MM-DD`. */
  firstIso: string
  lastIso: string
  /** Сегодня по местному времени, `YYYY-MM-DD`: прошедшие дни в напоминание не попадают. */
  todayIso: string
  /** Текущее местное время: по часу решается, успеет ли сегодняшнее напоминание. */
  now: Date
  year: number
  summary: string
  description: string
  url: string
}

const compactDate = (iso: string): string => iso.replace(/-/g, '')
const pad = (value: number): string => String(value).padStart(2, '0')

const utcStamp = (date: Date): string =>
  `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`

export const escapeIcsText = (value: string): string =>
  value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')

const utf8Length = (char: string): number => {
  const code = char.codePointAt(0) ?? 0
  if (code < 0x80) return 1
  if (code < 0x800) return 2
  if (code < 0x10000) return 3
  return 4
}

/** Перенос по 75 октетам, не разрывая символ; продолжение начинается с пробела. */
export const foldIcsLine = (line: string): string => {
  const parts: string[] = []
  let current = ''
  let size = 0
  for (const char of line) {
    const length = utf8Length(char)
    const limit = parts.length === 0 ? 75 : 74
    if (size + length > limit) {
      parts.push(current)
      current = ''
      size = 0
    }
    current += char
    size += length
  }
  parts.push(current)
  return parts.join('\r\n ')
}

const nextIsoDay = (iso: string): string => {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day + 1))
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

/**
 * `null` — серия закончилась, напоминать не о чем. Сегодняшние 09:00 уже прошли —
 * серия начинается завтра: иначе вечером 24.12 файл нёс бы одно прошедшее событие.
 */
export function getAdventReminderSchedule(input: Pick<ReminderInput, 'firstIso' | 'lastIso' | 'todayIso' | 'now'>) {
  const today = input.now.getHours() >= ADVENT_REMINDER_HOUR ? nextIsoDay(input.todayIso) : input.todayIso
  const startIso = today > input.firstIso ? today : input.firstIso
  if (startIso > input.lastIso) return null
  return {
    startIso,
    lastIso: input.lastIso,
    count: (Date.parse(input.lastIso) - Date.parse(startIso)) / 86_400_000 + 1,
    localTime: `${pad(ADVENT_REMINDER_HOUR)}:00`,
  }
}

export function buildAdventReminderIcs(input: ReminderInput): string | null {
  const schedule = getAdventReminderSchedule(input)
  if (!schedule) return null
  const { startIso, lastIso } = schedule
  const hour = schedule.localTime.slice(0, 2)
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MeTravel//Advent//RU',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:advent-${input.year}-daily-reminder@metravel.by`,
    `DTSTAMP:${utcStamp(input.now)}`,
    `DTSTART:${compactDate(startIso)}T${hour}0000`,
    `DTEND:${compactDate(startIso)}T${hour}1500`,
    `RRULE:FREQ=DAILY;UNTIL=${compactDate(lastIso)}T235959`,
    `SUMMARY:${escapeIcsText(input.summary)}`,
    `DESCRIPTION:${escapeIcsText(`${input.description}\n${input.url}`)}`,
    `URL:${input.url}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'TRIGGER:PT0M',
    `DESCRIPTION:${escapeIcsText(input.summary)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`
}
