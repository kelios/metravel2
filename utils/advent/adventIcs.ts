/**
 * Напоминание адвента в календаре пользователя (#3517): один повторяющийся
 * `VEVENT` на оставшиеся дни основной серии. Пушей и рассылок для адвента нет,
 * поэтому календарь пользователя — единственный канал «не забыть вернуться».
 *
 * Время «плавающее» (без TZID и Z): дверца открывается в полночь по местному
 * времени, и напоминание в выбранное время (по умолчанию 09:00) тоже должно приходить по местному времени, где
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
  /** Optional user-chosen floating local time, HH:mm. */
  localTime?: string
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
 * `null` — нет оставшихся событий в выбранное время; сегодняшнее прошедшее
 * напоминание исключается. По умолчанию по-прежнему 09:00.
 */
export function parseAdventReminderTime(value: string = `${pad(ADVENT_REMINDER_HOUR)}:00`): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value)
  if (!match) return null
  const hour = Number(match[1]); const minute = Number(match[2])
  return hour < 24 && minute < 60 ? hour * 60 + minute : null
}

export function getAdventReminderSchedule(input: Pick<ReminderInput, 'firstIso' | 'lastIso' | 'todayIso' | 'now' | 'localTime'>) {
  const time = parseAdventReminderTime(input.localTime)
  if (time === null) return null
  const today = input.now.getHours() * 60 + input.now.getMinutes() >= time ? nextIsoDay(input.todayIso) : input.todayIso
  const startIso = today > input.firstIso ? today : input.firstIso
  if (startIso > input.lastIso) return null
  return {
    startIso,
    lastIso: input.lastIso,
    count: (Date.parse(input.lastIso) - Date.parse(startIso)) / 86_400_000 + 1,
    localTime: `${pad(Math.floor(time / 60))}:${pad(time % 60)}`,
  }
}

export function buildAdventReminderIcs(input: ReminderInput): string | null {
  const schedule = getAdventReminderSchedule(input)
  if (!schedule) return null
  const { startIso, lastIso } = schedule
  const minutes = parseAdventReminderTime(schedule.localTime)!
  const end = minutes + 15
  const endIso = end >= 24 * 60 ? nextIsoDay(startIso) : startIso
  const endTime = `${pad(Math.floor((end % (24 * 60)) / 60))}${pad(end % 60)}`
  const startTime = schedule.localTime.replace(':', '')
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MeTravel//Advent//RU',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:advent-${input.year}-daily-reminder@metravel.by`,
    `DTSTAMP:${utcStamp(input.now)}`,
    `DTSTART:${compactDate(startIso)}T${startTime}00`,
    `DTEND:${compactDate(endIso)}T${endTime}00`,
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
