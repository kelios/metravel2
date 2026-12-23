import type { SupportedLocale } from '@/i18n/config'
import { travelArticleWhen } from '@/utils/travelArticleWhen'
import { readTravelTripDate } from '@/utils/travelTripDate'

const article = {
  trip_date: '2026-03-14',
  monthName: 'Март',
  year: 2026,
}

describe('travelArticleWhen (#5308)', () => {
  it('formats the exact day in every locale without reading created_at', () => {
    const expected: Record<SupportedLocale, string> = {
      ru: '14 марта 2026 г.',
      be: '14 сакавіка 2026 г.',
      uk: '14 березня 2026 р.',
      pl: '14 marca 2026',
      en: 'March 14, 2026',
    }
    ;(Object.keys(expected) as SupportedLocale[]).forEach((locale) => {
      expect(travelArticleWhen({ ...article, created_at: '2020-01-01T00:00:00Z' } as never, locale)).toEqual({
        kind: 'date',
        text: expected[locale],
      })
    })
  })

  it('keeps 14 March when UTC midnight would be the 13th in a negative offset', () => {
    const shifted = new Intl.DateTimeFormat('ru-RU', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'America/Los_Angeles',
    }).format(new Date('2026-03-14T00:00:00Z'))
    expect(shifted).toContain('13')
    expect(travelArticleWhen(article, 'ru').text).toBe('14 марта 2026 г.')
  })

  it('falls back to the month and year, then to the year alone', () => {
    expect(travelArticleWhen({ monthName: 'Март', year: '2026' }, 'ru')).toEqual({
      kind: 'month',
      text: 'Март 2026',
    })
    expect(travelArticleWhen({ monthName: 'Март', year: '2026' }, 'en')).toEqual({
      kind: 'month',
      text: 'March 2026',
    })
    expect(travelArticleWhen({ monthName: '', year: 2026 }, 'ru')).toEqual({ kind: 'year', text: '2026' })
    expect(travelArticleWhen({ monthName: null, year: null }, 'ru')).toEqual({ kind: 'none', text: '' })
  })

  it.each([null, '', '2026-03-14T00:00:00Z', '2026-02-31', '14.03.2026'])(
    'does not treat %p as a calendar day',
    (tripDate) => {
      expect(readTravelTripDate(tripDate)).toBeNull()
      expect(travelArticleWhen({ trip_date: tripDate, monthName: 'Март', year: 2026 }, 'ru')).toEqual({
        kind: 'month',
        text: 'Март 2026',
      })
    },
  )

  it('accepts a leap day and ignores surrounding spaces', () => {
    expect(readTravelTripDate(' 2024-02-29 ')).toBe('2024-02-29')
    expect(travelArticleWhen({ trip_date: '2024-02-29', monthName: 'Февраль', year: 2024 }, 'ru').text)
      .toBe('29 февраля 2024 г.')
  })
})
