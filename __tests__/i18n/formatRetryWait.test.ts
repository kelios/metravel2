import { formatRelativeTime, formatRetryWait } from '@/i18n/format'

describe.each(['ru', 'be', 'uk', 'pl', 'en'] as const)('retry delay display %s', locale => {
  it.each([
    [1, 1, 'second'], [59, 59, 'second'], [60, 1, 'minute'],
    [61, 2, 'minute'], [3599, 60, 'minute'], [3600, 1, 'hour'],
    [3601, 2, 'hour'],
  ] as const)('formats %d seconds as %d %s', (seconds, count, unit) => {
    expect(formatRetryWait(seconds, locale)).toBe(formatRelativeTime(count, unit, { numeric: 'always' }, locale))
  })
})
