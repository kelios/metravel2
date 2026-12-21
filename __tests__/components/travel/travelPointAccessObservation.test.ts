import { observationDate, resolveObservation } from '@/components/travel/details/sections/travelPointAccessObservation'

// 01.03.2026, локальное время: «вчера» и «прошлый месяц» переходят границы месяца.
const now = new Date(2026, 2, 1, 9, 30)

describe('resolveObservation (#4357)', () => {
  it.each([
    ['today', { precision: 'day', value: '2026-03-01' }],
    ['yesterday', { precision: 'day', value: '2026-02-28' }],
    ['thisMonth', { precision: 'month', value: '2026-03' }],
    ['lastMonth', { precision: 'month', value: '2026-02' }],
  ] as const)('%s keeps its own precision', (choice, observation) => {
    expect(resolveObservation(choice, '', now)).toEqual({ ok: true, observation })
  })

  it('keeps a month as a month, not as its first day', () => {
    expect(resolveObservation('other', ' 2025-12 ', now)).toEqual({
      ok: true,
      observation: { precision: 'month', value: '2025-12' },
    })
  })

  it.each(['2026-02-30', '2026-13', '01.03.2026', '2026-3-1', ''])('rejects %p as a format error', (value) => {
    expect(resolveObservation('other', value, now)).toEqual({ ok: false, reason: 'format' })
  })

  it.each(['2026-03-02', '2026-04'])('rejects a future %p', (value) => {
    expect(resolveObservation('other', value, now)).toEqual({ ok: false, reason: 'future' })
  })

  it('accepts today and the current month as the latest values', () => {
    expect(resolveObservation('other', '2026-03-01', now)).toMatchObject({ ok: true })
    expect(resolveObservation('other', '2026-03', now)).toMatchObject({ ok: true })
  })

  it('builds a local date for the confirmation label', () => {
    expect(observationDate({ precision: 'month', value: '2026-02' })).toEqual(new Date(2026, 1, 1))
    expect(observationDate({ precision: 'day', value: '2026-02-28' })).toEqual(new Date(2026, 1, 28))
  })
})
