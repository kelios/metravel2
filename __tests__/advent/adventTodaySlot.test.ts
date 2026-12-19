import vm from 'node:vm'
import calendar from '@/data/advent/2026.json'
import { ADVENT_TODAY_SLOT_CSS, buildAdventTodaySlotScript } from '@/utils/advent/adventTodaySlot'

const dates = calendar.doors.map(({ date }) => date)
const boot = (now: Date, search = '', allowDevOverride = false) => {
  const match = jest.fn()
  class BrowserDate extends Date {
    constructor(...args: [] | [number, number, number, number]) {
      if (args.length === 4) super(args[0], args[1], args[2], args[3])
      else super(now.getTime())
    }
  }
  vm.runInNewContext(buildAdventTodaySlotScript(dates, allowDevOverride), {
    Date: BrowserDate, URLSearchParams, location: { search },
    document: { documentElement: { setAttribute: match } },
  })
  return match
}

describe('Advent first-frame today slot', () => {
  it.each([[2026, 12, 1], [2026, 12, 19], [2026, 12, 25], [2026, 12, 31], [2027, 1, 7]])(
    'marks the bundled door on local civil date %i-%i-%i',
    (y, m, d) => expect(boot(new Date(y, m - 1, d, 0, 5))).toHaveBeenCalledWith('data-advent-today-slot', 'true'),
  )
  it.each([[2026, 11, 30], [2026, 12, 26], [2027, 1, 6], [2027, 1, 8]])(
    'does not reserve when no campaign door exists on %i-%i-%i',
    (y, m, d) => expect(boot(new Date(y, m - 1, d, 23, 55))).not.toHaveBeenCalled(),
  )
  it('only follows the application date override when enabled for development', () => {
    const now = new Date(2026, 10, 30, 12)
    expect(boot(now, '?today=2026-12-05')).not.toHaveBeenCalled()
    expect(boot(now, '?today=2026-12-05', true)).toHaveBeenCalledTimes(1)
  })
  it('targets the responsive slot, not the house or desktop dock', () => {
    expect(ADVENT_TODAY_SLOT_CSS).toContain('[data-bp-layout="advent-screen-todayBar"]')
    expect(ADVENT_TODAY_SLOT_CSS).toContain(':not([data-advent-calendar-ready])')
    expect(ADVENT_TODAY_SLOT_CSS).toContain(':has([data-testid="advent-today-bar"])')
    expect(ADVENT_TODAY_SLOT_CSS).not.toContain('advent-stage')
    expect(ADVENT_TODAY_SLOT_CSS).toContain('max-width:359px')
  })
})
