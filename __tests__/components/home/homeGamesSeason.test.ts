import { HOME_GAMES_SEASONS, homeGamesSeason } from '@/components/home/homeGamesSeason'

const day = (month: number, date: number, year = 2026) => new Date(year, month - 1, date, 12)

describe('seasonal title of the home «Игры в дорогу» section (#4283)', () => {
  it.each([
    ['winter holidays start', day(12, 20), 'winter'],
    ['winter holidays across the New Year', day(1, 1, 2027), 'winter'],
    ['winter holidays end', day(1, 11, 2027), 'winter'],
    ['spring break', day(3, 25), 'spring'],
    ['May long weekend', day(5, 1), 'may'],
    ['May long weekend end', day(5, 11), 'may'],
    ['summer holidays start', day(6, 1), 'summer'],
    ['summer holidays end', day(8, 31), 'summer'],
    ['autumn break', day(11, 1), 'autumn'],
  ] as const)('%s → %s', (_label, date, season) => {
    expect(homeGamesSeason(date)).toBe(season)
  })

  it.each([
    ['the day after the winter holidays', day(1, 12)],
    ['an ordinary February day', day(2, 14)],
    ['between spring break and May', day(4, 15)],
    ['the day before summer', day(5, 31)],
    ['September', day(9, 15)],
    ['the day before the winter window', day(12, 19)],
  ] as const)('%s keeps the general title', (_label, date) => {
    expect(homeGamesSeason(date)).toBeNull()
  })

  it('windows do not overlap: every day of a leap year has at most one season', () => {
    for (let time = day(1, 1, 2028).getTime(); time < day(1, 1, 2029).getTime(); time += 86_400_000) {
      const date = new Date(time)
      const ordinal = (date.getMonth() + 1) * 100 + date.getDate()
      const matches = HOME_GAMES_SEASONS.filter(({ from, to }) => {
        const start = from[0] * 100 + from[1]
        const end = to[0] * 100 + to[1]
        return start <= end ? ordinal >= start && ordinal <= end : ordinal >= start || ordinal <= end
      })
      expect(matches.length).toBeLessThanOrEqual(1)
    }
  })

  it('reads the local calendar day, not the UTC one', () => {
    // 19.12 23:30 по местному времени — ещё не каникулы, сколько бы ни было в UTC.
    expect(homeGamesSeason(new Date(2026, 11, 19, 23, 30))).toBeNull()
    expect(homeGamesSeason(new Date(2026, 11, 20, 0, 10))).toBe('winter')
  })
})
