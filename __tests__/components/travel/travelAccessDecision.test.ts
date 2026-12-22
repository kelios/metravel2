import { readTravelAccessDecision } from '@/components/travel/details/sections/travelAccessDecision'
import tyniec from '@/__tests__/fixtures/accessDecisions/422.json'
import tatry from '@/__tests__/fixtures/accessDecisions/1000.json'
import { accessDecisionPayload, accessDecisionTravel } from '@/__tests__/fixtures/travelAccessDecision'
import type { Travel } from '@/types/types'

type Payload = ReturnType<typeof accessDecisionPayload>
const read = (change: (payload: any) => void) => {
  const payload: Payload = accessDecisionPayload()
  change(payload)
  return readTravelAccessDecision(accessDecisionTravel(payload))
}

describe('readTravelAccessDecision', () => {
  it('reads a valid record, resolves the start point and orders rules by kind with unknown last', () => {
    const decision = read(() => {})
    expect(decision?.start.point).toEqual({ id: 16977, coord: '49.13,20.22' })
    expect(decision?.start.evidence).toEqual({ basis: 'personal', asOf: null })
    expect(decision?.rules.map(({ kind, state }) => `${kind}:${state}`)).toEqual([
      'dog:closed', 'dog:unknown', 'access:restricted', 'season:closed', 'ticket:unknown',
    ])
  })

  it.each([[422, tyniec], [1000, tatry]])('keeps every rule of the published record of article %i', (id, record) => {
    const decision = readTravelAccessDecision({
      ...accessDecisionTravel(record),
      id,
      travelAddress: [{ id: record.start.point_id, coord: '50.01,19.80' }],
    } as unknown as Travel)
    expect(decision?.rules).toHaveLength(record.rules.length)
    expect(decision?.rules.map(({ scope }) => scope).sort()).toEqual(record.rules.map(({ scope }) => scope).sort())
  })

  it('has nothing to show without the field', () => {
    expect(readTravelAccessDecision(accessDecisionTravel(null))).toBeNull()
    expect(readTravelAccessDecision({ ...accessDecisionTravel(), access_decision_v1: undefined })).toBeNull()
  })

  it.each<[string, (payload: any) => void]>([
    ['another schema version', (p) => { p.schema_version = 2 }],
    ['a record of another article', (p) => { p.id = 'travel-999-point-16977-v1' }],
    ['a point outside this article', (p) => { p.start.point_id = 5; p.id = 'travel-1000-point-5-v1' }],
    ['a rule without its source', (p) => { p.rules[1].evidence.source_url = null }],
    ['a rule without a check date', (p) => { p.rules[1].evidence.as_of = null }],
    ['an impossible check date', (p) => { p.rules[1].evidence.as_of = '2026-02-31' }],
    ['a script address', (p) => { p.rules[1].evidence.source_url = 'javascript:alert(1)' }],
    ['a plain http address', (p) => { p.rules[1].evidence.source_url = 'http://www.tanap.sk/x' }],
    ['a rule proved only by our visit', (p) => { p.rules[1].evidence.basis = 'personal' }],
    ['an unknown rule that still makes a claim', (p) => { p.rules[0].claim = 'Можно' }],
    ['an unknown state value', (p) => { p.rules[1].state = 'probably' }],
    ['a missing restriction kind', (p) => { p.rules = p.rules.filter((r: any) => r.kind !== 'ticket') }],
    ['an unknown way to arrive', (p) => { p.arrival.mode = 'plane' }],
    ['a broken visit', (p) => { p.visit.date = 'August' }],
    ['rules of a wrong type', (p) => { p.rules = {} }],
  ])('hides the whole block for %s', (_name, change) => {
    expect(read(change)).toBeNull()
  })

  it('accepts a record without a visit', () => {
    expect(read((p) => { p.visit = null })?.visit).toBeNull()
  })
})
