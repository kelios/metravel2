import {
  buildCalendarUrlParams,
  parseCalendarUrlState,
  resolveCalendarFocusDate,
} from '@/components/screens/calendar/calendarScreen.helpers'

// #4100: состояние экрана календаря ⇄ query адреса.
describe('calendar URL state', () => {
  it('parses valid params', () => {
    expect(parseCalendarUrlState({ status: 'wishlist', month: '2027-01', date: '2027-01-15' })).toEqual({
      status: 'wishlist',
      month: '2027-01',
      date: '2027-01-15',
    })
  })

  it('takes the first value of a repeated param', () => {
    expect(parseCalendarUrlState({ status: ['visited', 'planned'], month: ['2027-02'], date: ['2027-02-28'] })).toEqual({
      status: 'visited',
      month: '2027-02',
      date: '2027-02-28',
    })
  })

  it.each([
    [{ status: 'archive' }],
    [{ month: '2027-13' }],
    [{ month: '2027-1' }],
    [{ month: '2027-01-15' }],
    [{ month: 'январь' }],
    [{ date: '2027-02-30' }],
    [{ date: '2027-1-5' }],
    [{ date: '15.01.2027' }],
    [{ date: '' }],
    [{ status: 42, month: {}, date: null }],
  ])('silently drops malformed params %p', (params) => {
    expect(parseCalendarUrlState(params)).toEqual({ status: null, month: null, date: null })
  })

  it('treats missing params as a clean entry', () => {
    expect(parseCalendarUrlState(undefined)).toEqual({ status: null, month: null, date: null })
    expect(parseCalendarUrlState({})).toEqual({ status: null, month: null, date: null })
  })

  it('builds params with every key, omitting the default tab and empty values', () => {
    expect(buildCalendarUrlParams({ status: 'planned', month: '2027-01', date: '2027-01-15' })).toEqual({
      status: undefined,
      month: '2027-01',
      date: '2027-01-15',
    })
    expect(buildCalendarUrlParams({ status: 'visited', month: null, date: null })).toEqual({
      status: 'visited',
      month: undefined,
      date: undefined,
    })
    expect(buildCalendarUrlParams({ status: null, month: 'bad', date: '2027-02-30' })).toEqual({
      status: undefined,
      month: undefined,
      date: undefined,
    })
  })

  it('round-trips state through params', () => {
    const state = { status: 'visited' as const, month: '2026-12', date: '2027-01-15' }
    expect(parseCalendarUrlState(buildCalendarUrlParams(state))).toEqual(state)
  })

  it('focuses the grid on the address month, then the selected day, then the entries', () => {
    expect(resolveCalendarFocusDate({ month: '2027-02', date: '2027-01-15' }, '2026-12-20')).toBe('2027-02-01')
    expect(resolveCalendarFocusDate({ month: null, date: '2027-01-15' }, '2026-12-20')).toBe('2027-01-15')
    expect(resolveCalendarFocusDate({ month: null, date: null }, '2026-12-20')).toBe('2026-12-20')
    expect(resolveCalendarFocusDate({ month: null, date: null }, null)).toBeNull()
  })
})
