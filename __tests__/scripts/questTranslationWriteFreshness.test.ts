/** @jest-environment node */
import { GATE_ID, makeBundle, makePolishTranslation } from './questTranslate.fixtures'

const { sourceFromBundle } = require('@/scripts/lib/questTranslation/task')
const { snapshotDigest, verifyFreshBeforePut, reviewedFreshnessProblems } = require('@/scripts/lib/questTranslation/writeFreshness')

const source = sourceFromBundle(makeBundle())
const accepted = { ...makePolishTranslation(), status: 'published' }

describe('translation write freshness #5331', () => {
  it('digest canonicalizes JSON object keys but includes metadata and order', () => {
    expect(snapshotDigest(Object.fromEntries(Object.entries(accepted).reverse()))).toBe(snapshotDigest(accepted))
    expect(snapshotDigest({ ...accepted, status: 'draft' })).not.toBe(snapshotDigest(accepted))
    expect(snapshotDigest({ ...accepted, steps: [...accepted.steps].reverse() })).not.toBe(snapshotDigest(accepted))
    expect(snapshotDigest({ ...accepted, steps: accepted.steps.map((step) => ({ ...step, stale: true })) })).not.toBe(snapshotDigest(accepted))
  })
  it('rejects source change before checking translation', async () => {
    const changed = { ...makeBundle(), title: 'Новый заголовок' }
    const api = { getEditorBundle: jest.fn().mockResolvedValue(changed), getTranslation: jest.fn() }
    await expect(verifyFreshBeforePut({ api, quest: 'demo-quest', locale: 'pl', questPk: 7, accepted, source, check: () => [] }))
      .rejects.toThrow('русский источник изменился перед записью')
    expect(api.getTranslation).not.toHaveBeenCalled()
  })
  it('a stale preserved human step cannot be silently revalidated', () => {
    const row = { ...accepted, steps: accepted.steps.map((step) => step.step_id === GATE_ID ? { ...step, stale: true, origin: 'human' } : step) }
    expect(reviewedFreshnessProblems({ accepted: row, translatedIds: [GATE_ID], force: false })).not.toEqual([])
    expect(reviewedFreshnessProblems({ accepted: row, translatedIds: [GATE_ID], force: true })).toEqual([])
    expect(reviewedFreshnessProblems({ accepted: row, translatedIds: [], force: true })).not.toEqual([])
  })
})
