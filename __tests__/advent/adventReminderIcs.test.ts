import { createElement } from 'react'
import { Platform } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'

import AdventReminderButton from '@/components/advent/AdventReminderButton'
import { buildAdventReminderIcs, escapeIcsText, foldIcsLine, getAdventReminderSchedule } from '@/utils/advent/adventIcs'
import type { AdventDoorView } from '@/hooks/useAdventCampaign'
import { i18n } from '@/i18n'
import { sendAnalyticsEvent } from '@/utils/analytics'
import { downloadBlobOnWeb } from '@/utils/downloadUrlOnWeb'

jest.mock('@/utils/analytics', () => ({ sendAnalyticsEvent: jest.fn(), queueAnalyticsEvent: jest.fn() }))
jest.mock('@/utils/downloadUrlOnWeb', () => ({ downloadBlobOnWeb: jest.fn(() => true) }))

// #3517: напоминание адвента в календаре пользователя — формат RFC 5545.
const base = {
  firstIso: '2026-12-01',
  lastIso: '2026-12-24',
  // Утро по местному времени: сегодняшнее напоминание в 09:00 ещё впереди.
  now: new Date(2026, 10, 29, 8, 30, 0),
  year: 2026,
  summary: 'Адвент MeTravel: новая дверца',
  description: 'Сегодня в адвент-календаре путешественника открылась новая дверца; заходите, друзья',
  url: 'https://metravel.by/advent',
}

const unfold = (ics: string) => ics.replace(/\r\n /g, '')
const byteLength = (line: string) => Buffer.byteLength(line, 'utf8')

describe('advent reminder .ics (#3517)', () => {
  it('starts on the first door before launch and repeats daily until the last main door at 09:00 local time', () => {
    const ics = buildAdventReminderIcs({ ...base, todayIso: '2026-11-29' })!
    const lines = unfold(ics).split('\r\n')
    expect(lines[0]).toBe('BEGIN:VCALENDAR')
    expect(lines).toContain('DTSTART:20261201T090000')
    expect(lines).toContain('DTEND:20261201T091500')
    expect(lines).toContain('RRULE:FREQ=DAILY;UNTIL=20261224T235959')
    expect(lines).toContain(`DTSTAMP:${base.now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`)
    expect(lines).toContain('URL:https://metravel.by/advent')
    expect(lines).toContain('UID:advent-2026-daily-reminder@metravel.by')
    expect(lines.filter((line) => line === 'BEGIN:VEVENT')).toHaveLength(1)
    expect(lines.some((line) => line.startsWith('DTSTART;TZID') || /DTSTART:\d+T\d+Z/.test(line))).toBe(false)
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/)
  })

  it('skips days that already passed and returns nothing once the series is over', () => {
    expect(unfold(buildAdventReminderIcs({ ...base, todayIso: '2026-12-10' })!)).toContain('DTSTART:20261210T090000')
    expect(buildAdventReminderIcs({ ...base, todayIso: '2026-12-24' })).not.toBeNull()
    // После 09:00 сегодняшнее напоминание уже прошло: серия начинается завтра, 24.12 вечером — нечего добавлять.
    const evening = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d, 10, 0) }
    expect(unfold(buildAdventReminderIcs({ ...base, todayIso: '2026-12-10', now: evening('2026-12-10') })!)).toContain('DTSTART:20261211T090000')
    expect(unfold(buildAdventReminderIcs({ ...base, todayIso: '2026-12-31', now: evening('2026-12-31') }) ?? '')).toBe('')
    expect(buildAdventReminderIcs({ ...base, todayIso: '2026-12-24', now: evening('2026-12-24') })).toBeNull()
    expect(buildAdventReminderIcs({ ...base, todayIso: '2026-12-25' })).toBeNull()
  })

  it('matches the displayed local-time occurrences to the unchanged ICS at the exact cutoff', () => {
    const input = { ...base, todayIso: '2026-12-24', now: new Date(2026, 11, 24, 8, 59, 59) }
    expect(getAdventReminderSchedule(input)).toEqual({
      startIso: '2026-12-24', lastIso: '2026-12-24', count: 1, localTime: '09:00',
    })
    expect(unfold(buildAdventReminderIcs(input)!)).toContain('TRIGGER:PT0M')
    const cutoff = { ...input, now: new Date(2026, 11, 24, 9) }
    expect(getAdventReminderSchedule(cutoff)).toBeNull()
    expect(buildAdventReminderIcs(cutoff)).toBeNull()
  })

  it('escapes text and folds long Cyrillic lines at 75 octets without splitting a letter', () => {
    expect(escapeIcsText('a;b,c\\d\ne')).toBe('a\\;b\\,c\\\\d\\ne')
    const ics = buildAdventReminderIcs({ ...base, todayIso: '2026-11-29' })!
    for (const line of ics.split('\r\n')) expect(byteLength(line)).toBeLessThanOrEqual(75)
    expect(unfold(ics)).toContain('DESCRIPTION:Сегодня в адвент-календаре путешественника открылась новая дверца\\; заходите\\, друзья\\nhttps://metravel.by/advent')
    const folded = foldIcsLine(`SUMMARY:${'д'.repeat(80)}`)
    expect(folded.split('\r\n ').join('')).toBe(`SUMMARY:${'д'.repeat(80)}`)
    expect(folded.split('\r\n').every((line) => byteLength(line) <= 75)).toBe(true)
  })
})

// Кнопка: только web, скачивает файл и шлёт событие; после серии и на native её нет.
const mainDoors = ['2026-12-01', '2026-12-24'].map((date, index) => ({ day: index + 1, date, bonus: false })) as unknown as AdventDoorView[]
const doorsWithBonus = [...mainDoors, { day: 25, date: '2026-12-31', bonus: true } as unknown as AdventDoorView]
const renderButton = (todayIso: string) =>
  render(createElement(AdventReminderButton, { doors: doorsWithBonus, todayIso, now: base.now, year: 2026, placement: 'next' }))

describe('AdventReminderButton (#3517)', () => {
  const originalOS = Platform.OS
  beforeEach(async () => {
    jest.clearAllMocks()
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
    await i18n.changeLanguage('ru')
  })
  afterEach(() => Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS }))

  it('downloads the .ics as text/calendar, reports the placement and confirms the download', async () => {
    const screen = await renderButton('2026-12-05')
    expect(screen.queryByTestId('advent-reminder-next-saved')).toBeNull()
    // Помощник скачивания подгружается лениво при появлении кнопки (бюджет eager главной).
    await act(async () => { await Promise.resolve() })
    await fireEvent.press(screen.getByTestId('advent-reminder-next'))
    const [blob, filename] = (downloadBlobOnWeb as jest.Mock).mock.calls[0]
    expect(filename).toBe('metravel-advent-2026.ics')
    expect((blob as Blob).type).toBe('text/calendar;charset=utf-8')
    expect(sendAnalyticsEvent).toHaveBeenCalledWith('Advent_ReminderAdd', { placement: 'next' })
    expect(screen.getByTestId('advent-reminder-next-saved')).toBeTruthy()
  })

  it.each(['dock', 'next'] as const)('shows the remaining dates in %s and updates without a click at 09:00', async (placement) => {
    jest.useFakeTimers()
    jest.setSystemTime(new Date(2026, 11, 23, 8, 59, 59))
    const screen = await render(createElement(AdventReminderButton, {
      doors: doorsWithBonus, todayIso: '2026-12-23', now: new Date(2026, 11, 23), year: 2026, placement,
    }))
    try {
      expect(screen.getByTestId(`advent-reminder-${placement}-schedule`).props.children).toMatch(
        /23 декабря – 24 декабря.*Напоминаний: 2.*09:00 по местному времени.*Бонусные даты не включены/,
      )
      await act(async () => { jest.advanceTimersByTime(1000) })
      const last = screen.getByTestId(`advent-reminder-${placement}-schedule`).props.children
      expect(last).toMatch(/24 декабря.*Напоминаний: 1.*09:00/)
      expect(last).not.toMatch(/23 декабря|31 декабря/)
      expect(downloadBlobOnWeb).not.toHaveBeenCalled()
      await screen.unmount()
      jest.setSystemTime(new Date(2026, 11, 24, 9))
      const ended = await renderButton('2026-12-24')
      expect(ended.queryByTestId('advent-reminder-next')).toBeNull()
      expect(ended.queryByTestId('advent-reminder-next-schedule')).toBeNull()
      await ended.unmount()
    } finally {
      jest.useRealTimers()
    }
  })

  it('renders nothing after the last main door (bonus doors do not extend the series) and on native', async () => {
    expect((await renderButton('2026-12-25')).queryByTestId('advent-reminder-next')).toBeNull()
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' })
    expect((await renderButton('2026-12-05')).queryByTestId('advent-reminder-next')).toBeNull()
  })
})

it('#4664 selected 18:00 floating time recomputes dates at exact cutoff and preserves default', () => {
  const input = { ...base, todayIso: '2026-12-24', now: new Date(2026, 11, 24, 17, 59, 59), localTime: '18:00' }
  expect(getAdventReminderSchedule(input)).toEqual({ startIso: '2026-12-24', lastIso: '2026-12-24', count: 1, localTime: '18:00' })
  const ics = unfold(buildAdventReminderIcs(input)!)
  expect(ics).toContain('DTSTART:20261224T180000')
  expect(ics).toContain('DTEND:20261224T181500')
  expect(ics).toContain('RRULE:FREQ=DAILY;UNTIL=20261224T235959')
  expect(buildAdventReminderIcs({ ...input, now: new Date(2026, 11, 24, 18) })).toBeNull()
  expect(buildAdventReminderIcs({ ...input, todayIso: '2026-12-25', now: new Date(2026, 11, 25) })).toBeNull()
  expect(buildAdventReminderIcs({ ...input, localTime: '24:00' })).toBeNull()
  const late = unfold(buildAdventReminderIcs({ ...input, localTime: '23:59' })!)
  expect(late).toContain('DTEND:20261225T001400')
})

it('#4664 last-day guest may choose evening after default morning cutoff; no automatic download and hides at midnight', async () => {
  const previous = Platform.OS
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
  jest.useFakeTimers()
  jest.clearAllMocks()
  const now = new Date(2026, 11, 24, 17, 59, 59)
  jest.setSystemTime(now)
  const screen = await render(createElement(AdventReminderButton, { doors: doorsWithBonus, todayIso: '2026-12-24', now, year: 2026, placement: 'next' }))
  try {
    expect(screen.queryByTestId('advent-reminder-next')).toBeNull()
    await fireEvent.changeText(screen.getByTestId('advent-reminder-next-time'), '18:00')
    expect(screen.getByTestId('advent-reminder-next-schedule').props.children).toContain('18:00')
    expect(screen.getByTestId('advent-reminder-next')).toBeTruthy()
    expect(downloadBlobOnWeb).not.toHaveBeenCalled()
    await act(async () => { jest.advanceTimersByTime(1000) })
    expect(screen.queryByTestId('advent-reminder-next')).toBeNull()
    await act(async () => { jest.advanceTimersByTime(6 * 60 * 60 * 1000) })
    expect(screen.queryByTestId('advent-reminder-next-time')).toBeNull()
    expect(downloadBlobOnWeb).not.toHaveBeenCalled()
  } finally { await screen.unmount(); jest.useRealTimers(); Object.defineProperty(Platform, 'OS', { configurable: true, value: previous }) }
})
