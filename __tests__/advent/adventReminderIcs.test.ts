import { createElement } from 'react'
import { Platform } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'

import AdventReminderButton from '@/components/advent/AdventReminderButton'
import { buildAdventReminderIcs, escapeIcsText, foldIcsLine } from '@/utils/advent/adventIcs'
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

  it('renders nothing after the last main door (bonus doors do not extend the series) and on native', async () => {
    expect((await renderButton('2026-12-25')).queryByTestId('advent-reminder-next')).toBeNull()
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' })
    expect((await renderButton('2026-12-05')).queryByTestId('advent-reminder-next')).toBeNull()
  })
})
