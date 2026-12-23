import { formatSecurityJournalTime } from '@/utils/securityJournalTime'

describe('security journal instant display', () => {
  it('uses the offset for the actual event in two zones and both DST seasons', () => {
    const winter = '2024-01-15T12:00:00.123Z', summer = '2024-07-15T12:00:00.456Z'
    const warsawWinter = formatSecurityJournalTime(winter, 'Europe/Warsaw', 'en-GB')
    const warsawSummer = formatSecurityJournalTime(summer, 'Europe/Warsaw', 'en-GB')
    expect(warsawWinter.label).toContain('13:00:00')
    expect(warsawWinter.label).toContain('GMT+1')
    expect(warsawSummer.label).toContain('14:00:00')
    expect(warsawSummer.label).toContain('GMT+2')
    const newYork = formatSecurityJournalTime(summer, 'America/New_York', 'en-GB')
    expect(newYork.label).toContain('08:00:00')
    expect(newYork.label).toContain('GMT-4')
    expect(newYork.exact).toBe(summer)
    expect(warsawWinter.exact).toBe(winter)
  })
  it('fallback remains unambiguous UTC and malformed timestamps are not invented', () => {
    expect(formatSecurityJournalTime('2024-01-15T12:00:00Z', 'invalid-zone', 'en-GB')).toEqual({
      label: '2024-01-15T12:00:00Z', exact: '2024-01-15T12:00:00Z',
    })
    expect(formatSecurityJournalTime('invalid', 'UTC')).toEqual({ label: 'invalid', exact: 'invalid' })
  })
  it.each(['2024-01-15T12:00:00', '2024-02-30T12:00:00Z', '2024-01-15T24:00:00Z'])('does not invent an instant from %s', invalid => {
    expect(formatSecurityJournalTime(invalid, 'Europe/Warsaw', 'en-GB')).toEqual({ label: invalid, exact: invalid })
  })
  it('retains the original precise timestamp and explicit offset', () => {
    const timestamp = '2024-07-15T14:00:00.123456+02:00'
    expect(formatSecurityJournalTime(timestamp, 'Europe/Warsaw', 'en-GB').exact).toBe(timestamp)
  })

})
