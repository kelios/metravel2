import type { Travel } from '@/types/types'

/**
 * #4356: `access_decision_v1` — проверенные человеком сведения о доступе к одному
 * участку статьи (бэкенд #4414). Клиент показывает только то, что прошло весь
 * разбор: любое отклонение от контракта гасит блок целиком, потому что половина
 * правил читалась бы как «остальное можно».
 */
export const ACCESS_RULE_KINDS = ['dog', 'access', 'season', 'ticket'] as const
export const ACCESS_RULE_STATES = ['allowed', 'restricted', 'closed', 'not_applicable', 'unknown'] as const
export const ACCESS_ARRIVAL_MODES = ['walk', 'bike', 'bus', 'tram', 'rail', 'car'] as const

export type AccessRuleKind = (typeof ACCESS_RULE_KINDS)[number]
export type AccessRuleState = (typeof ACCESS_RULE_STATES)[number]
export type AccessArrivalMode = (typeof ACCESS_ARRIVAL_MODES)[number]

export type AccessEvidence =
  | { basis: 'official'; asOf: string; sourceLabel: string; sourceUrl: string }
  | { basis: 'personal'; asOf: string | null }

export type AccessRule = { kind: AccessRuleKind; scope: string } & (
  | { state: 'unknown'; note: string }
  | { state: Exclude<AccessRuleState, 'unknown'>; claim: string; evidence: Extract<AccessEvidence, { basis: 'official' }> }
)

export type AccessStartPoint = { id: number; coord: string }

export type TravelAccessDecision = {
  scope: string
  start: { name: string; point: AccessStartPoint; evidence: AccessEvidence }
  arrival: { mode: AccessArrivalMode; claim: string; evidence: AccessEvidence }
  visit: { date: string; precision: 'day' | 'month'; note: string } | null
  rules: AccessRule[]
}

type UnknownRecord = Record<string, unknown>

class ContractError extends Error {}

function check(condition: unknown): asserts condition {
  if (!condition) throw new ContractError('access_decision_v1')
}

function record(value: unknown): UnknownRecord {
  check(value && typeof value === 'object' && !Array.isArray(value))
  return value as UnknownRecord
}

function text(value: unknown): string {
  check(typeof value === 'string' && value.trim())
  return value.trim()
}

function member<T extends string>(value: unknown, choices: readonly T[]): T {
  check(choices.some((choice) => choice === value))
  return value as T
}

function calendarDate(value: unknown, precision: 'day' | 'month' = 'day'): string {
  check(typeof value === 'string' && (precision === 'day' ? /^\d{4}-\d{2}-\d{2}$/ : /^\d{4}-\d{2}$/).test(value))
  const iso = precision === 'day' ? value : `${value}-01`
  const parsed = new Date(`${iso}T00:00:00Z`)
  check(!Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(iso))
  return value
}

function httpsUrl(value: unknown): string {
  const raw = text(value)
  let url: URL | null = null
  try {
    url = new URL(raw)
  } catch {
    // Непригодный адрес — нарушение контракта, как и любое другое.
  }
  check(url?.protocol === 'https:' && !url.username && !url.password)
  return raw
}

function officialEvidence(value: unknown): Extract<AccessEvidence, { basis: 'official' }> {
  const evidence = record(value)
  check(evidence.basis === 'official')
  return {
    basis: 'official',
    asOf: calendarDate(evidence.as_of),
    sourceLabel: text(evidence.source_label),
    sourceUrl: httpsUrl(evidence.source_url),
  }
}

function evidenceOf(value: unknown): AccessEvidence {
  const evidence = record(value)
  if (evidence.basis !== 'personal') return officialEvidence(evidence)
  return { basis: 'personal', asOf: evidence.as_of == null ? null : calendarDate(evidence.as_of) }
}

function rule(value: unknown): AccessRule {
  const raw = record(value)
  const kind = member(raw.kind, ACCESS_RULE_KINDS)
  const scope = text(raw.scope)
  const state = member(raw.state, ACCESS_RULE_STATES)
  if (state === 'unknown') {
    const evidence = record(raw.evidence)
    check(raw.claim === null && evidence.basis === 'unknown')
    return { kind, scope, state, note: text(evidence.note) }
  }
  return { kind, scope, state, claim: text(raw.claim), evidence: officialEvidence(raw.evidence) }
}

function startPoint(travel: Pick<Travel, 'travelAddress'>, pointId: unknown): AccessStartPoint {
  check(typeof pointId === 'number' && Number.isSafeInteger(pointId) && pointId > 0)
  const points: unknown[] = Array.isArray(travel.travelAddress) ? travel.travelAddress : []
  const point = points.find((item): item is UnknownRecord => (
    !!item && typeof item === 'object' && Number((item as UnknownRecord).id) === pointId
  ))
  return { id: pointId, coord: text(point?.coord) }
}

const byKind = (left: AccessRule, right: AccessRule) => (
  ACCESS_RULE_KINDS.indexOf(left.kind) - ACCESS_RULE_KINDS.indexOf(right.kind)
  || Number(left.state === 'unknown') - Number(right.state === 'unknown')
)

export function readTravelAccessDecision(
  travel: Pick<Travel, 'id' | 'travelAddress' | 'access_decision_v1'>,
): TravelAccessDecision | null {
  if (travel.access_decision_v1 == null) return null
  try {
    const raw = record(travel.access_decision_v1)
    check(raw.schema_version === 1)
    const start = record(raw.start)
    check(raw.id === `travel-${travel.id}-point-${String(start.point_id)}-v1`)
    const arrival = record(raw.arrival)
    const rawRules = raw.rules
    check(Array.isArray(rawRules))
    const rules = rawRules.map(rule).sort(byKind)
    // Сервер обязан высказаться по каждому виду ограничений, хотя бы «не подтверждено».
    check(ACCESS_RULE_KINDS.every((kind) => rules.some((item) => item.kind === kind)))

    let visit: TravelAccessDecision['visit'] = null
    if (raw.visit !== null) {
      const rawVisit = record(raw.visit)
      const precision = member(rawVisit.precision, ['day', 'month'] as const)
      visit = { date: calendarDate(rawVisit.date, precision), precision, note: text(rawVisit.scope_note) }
    }
    return {
      scope: text(raw.scope),
      start: {
        name: text(start.display_name),
        point: startPoint(travel, start.point_id),
        evidence: evidenceOf(start.evidence),
      },
      arrival: {
        mode: member(arrival.mode, ACCESS_ARRIVAL_MODES),
        claim: text(arrival.claim),
        evidence: evidenceOf(arrival.evidence),
      },
      visit,
      rules,
    }
  } catch (error) {
    if (error instanceof ContractError) return null
    throw error
  }
}
