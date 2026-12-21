import type { TravelPointAccessObservation } from '@/api/travelPointAccessReports'

export const OBSERVATION_CHOICES = ['today', 'yesterday', 'thisMonth', 'lastMonth', 'other'] as const
export type ObservationChoice = (typeof OBSERVATION_CHOICES)[number]

export type ObservationResult =
  | { ok: true; observation: TravelPointAccessObservation }
  | { ok: false; reason: 'format' | 'future' }

const pad = (value: number) => String(value).padStart(2, '0')
const dayValue = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
const monthValue = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}`

/** Месяц — это месяц, а не его первое число: сервер хранит точность отдельно. */
const parseCustom = (raw: string, now: Date): ObservationResult => {
  const value = raw.trim()
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  const month = /^(\d{4})-(\d{2})$/.exec(value)
  if (day) {
    const [year, monthIndex, date] = [Number(day[1]), Number(day[2]) - 1, Number(day[3])]
    const parsed = new Date(year, monthIndex, date)
    if (parsed.getFullYear() !== year || parsed.getMonth() !== monthIndex || parsed.getDate() !== date) {
      return { ok: false, reason: 'format' }
    }
    if (value > dayValue(now)) return { ok: false, reason: 'future' }
    return { ok: true, observation: { precision: 'day', value } }
  }
  if (month) {
    const monthNumber = Number(month[2])
    if (monthNumber < 1 || monthNumber > 12) return { ok: false, reason: 'format' }
    if (value > monthValue(now)) return { ok: false, reason: 'future' }
    return { ok: true, observation: { precision: 'month', value } }
  }
  return { ok: false, reason: 'format' }
}

export function resolveObservation(choice: ObservationChoice, custom: string, now: Date = new Date()): ObservationResult {
  switch (choice) {
    case 'today':
      return { ok: true, observation: { precision: 'day', value: dayValue(now) } }
    case 'yesterday':
      return {
        ok: true,
        observation: { precision: 'day', value: dayValue(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)) },
      }
    case 'thisMonth':
      return { ok: true, observation: { precision: 'month', value: monthValue(now) } }
    case 'lastMonth':
      return { ok: true, observation: { precision: 'month', value: monthValue(new Date(now.getFullYear(), now.getMonth() - 1, 1)) } }
    case 'other':
      return parseCustom(custom, now)
  }
}

/** Локальная полночь дня (или первого числа месяца) — только для подписи в подтверждении. */
export function observationDate(observation: TravelPointAccessObservation): Date {
  const [year, month, day = '1'] = observation.value.split('-')
  return new Date(Number(year), Number(month) - 1, Number(day))
}
