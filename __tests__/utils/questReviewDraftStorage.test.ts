import { createQuestReviewDraftStorage, newQuestReviewDraftVersion, newQuestReviewStorageRevision } from '@/utils/questReviewDraftStorage'
const ownerA = { owner: '77', current: () => true }
const ownerB = { owner: '78', current: () => true }
const text = (liked: string, rating = 5) => ({ rating, liked, disliked: '' })
function fixture() {
  const values = new Map<string, string>()
  const storage = {
    getItem: jest.fn(async (key: string) => values.get(key) ?? null),
    setItem: jest.fn(async (key: string, val: string) => { values.set(key, val) }),
    removeItem: jest.fn(async (key: string) => { values.delete(key) }),
  }
  let tail = Promise.resolve()
  const lock = <T>(_key: string, run: () => Promise<T>) => {
    const next = tail.then(run); tail = next.then(() => undefined, () => undefined); return next
  }
  return { values, storage, lock, a: createQuestReviewDraftStorage(storage, lock), b: createQuestReviewDraftStorage(storage, lock) }
}
const stamp = (x: Awaited<ReturnType<ReturnType<typeof createQuestReviewDraftStorage>['read']>>) =>
  ({ record: x.draft?.revision ?? null, envelope: x.envelopeRevision })
describe('quest review draft persistence #4847', () => {
  it('restores own rating/text only, exact quest and no media metadata', async () => {
    const { a, b, values } = fixture()
    const next = newQuestReviewDraftVersion(4, { ...text('Сюжет'), photos: [{ uri: 'secret' }] } as ReturnType<typeof text>)
    expect(await a.replace(ownerA, 4, stamp(await a.read(ownerA, 4)), next, newQuestReviewStorageRevision())).toBe(true)
    expect((await b.read(ownerA, 4)).draft).toEqual(next)
    expect((await b.read(ownerB, 4)).draft).toBeNull()
    expect((await b.read(ownerA, 5)).draft).toBeNull()
    expect([...values.values()].join('')).not.toMatch(/photos|secret|uri|token|session/)
  })
  it('compares exact revision across tabs, including same text B after A; failed clear never deletes B', async () => {
    const { a, b } = fixture()
    const first = newQuestReviewDraftVersion(4, text('same'))
    expect(await a.replace(ownerA, 4, stamp(await a.read(ownerA, 4)), first, newQuestReviewStorageRevision())).toBe(true)
    const old = stamp(await a.read(ownerA, 4))
    const newer = newQuestReviewDraftVersion(4, text('same'))
    expect(await b.replace(ownerA, 4, old, newer, newQuestReviewStorageRevision())).toBe(true)
    expect(await a.clear(ownerA, 4, first.revision, newQuestReviewStorageRevision())).toBe(false)
    expect((await a.read(ownerA, 4)).draft).toEqual(newer)
    expect(await a.clear(ownerA, 4, newer.revision, newQuestReviewStorageRevision())).toBe(true)
    expect((await b.read(ownerA, 4)).draft).toBeNull()
  })
  it('rejects stale absent stamp after another tab writes and clears the same quest (absence ABA)', async () => {
    const { a, b } = fixture()
    const absent = stamp(await a.read(ownerA, 4))
    const rec = newQuestReviewDraftVersion(4, text('newer'))
    expect(await b.replace(ownerA, 4, absent, rec, newQuestReviewStorageRevision())).toBe(true)
    expect(await b.clear(ownerA, 4, rec.revision, newQuestReviewStorageRevision())).toBe(true)
    expect(await a.replace(ownerA, 4, absent, newQuestReviewDraftVersion(4, text('stale')), newQuestReviewStorageRevision())).toBe(false)
    expect((await a.read(ownerA, 4)).draft).toBeNull()
  })
  it('rejects delayed scope retirement before storage write and other owners', async () => {
    const { a, storage } = fixture()
    let alive = true
    let finish!: (raw: string | null) => void
    storage.getItem.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const pending = a.replace({ owner: '77', current: () => alive }, 4, { record: null, envelope: null }, newQuestReviewDraftVersion(4, text('old')), newQuestReviewStorageRevision())
    while (!finish) await Promise.resolve()
    alive = false;finish(null)
    await expect(pending).rejects.toThrow('scope retired')
    expect(storage.setItem).not.toHaveBeenCalled()
  })
  it('refuses oversized or corrupted envelopes and retains existing valid drafts', async () => {
    const { a, storage, values } = fixture()
    const initial = newQuestReviewDraftVersion(4, text('valid'))
    expect(await a.replace(ownerA, 4, stamp(await a.read(ownerA, 4)), initial, newQuestReviewStorageRevision())).toBe(true)
    const before = [...values.values()][0]
    await expect(a.replace(ownerA, 4, stamp(await a.read(ownerA, 4)), newQuestReviewDraftVersion(4, text('🔥'.repeat(35000))), newQuestReviewStorageRevision())).rejects.toThrow('storage limit')
    expect([...values.values()][0]).toBe(before)
    values.set([...values.keys()][0], JSON.stringify({ version: 1, owner: '78', revision: newQuestReviewStorageRevision(), drafts: [initial] }))
    await expect(a.read(ownerA, 4)).rejects.toThrow('Invalid review draft envelope')
    expect(storage.setItem).toHaveBeenCalledTimes(1)
  })
  it('does not evict records at the 20 quest bound', async () => {
    const { a } = fixture()
    for (let i=1;i<=20;i++) expect(await a.replace(ownerA, i, stamp(await a.read(ownerA, i)), newQuestReviewDraftVersion(i, text('q'+i)), newQuestReviewStorageRevision())).toBe(true)
    await expect(a.replace(ownerA, 21, stamp(await a.read(ownerA, 21)), newQuestReviewDraftVersion(21, text('extra')), newQuestReviewStorageRevision())).rejects.toThrow('storage limit')
    expect((await a.read(ownerA, 1)).draft?.liked).toBe('q1')
  })
  it('fails closed without shared mutation lock and does not destroy previously read data', async () => {
    const { a, storage } = fixture()
    const row = newQuestReviewDraftVersion(4, text('keep'))
    expect(await a.replace(ownerA, 4, stamp(await a.read(ownerA, 4)), row, newQuestReviewStorageRevision())).toBe(true)
    const blocked = createQuestReviewDraftStorage(storage, () => Promise.reject(Error('lock unavailable')))
    expect((await blocked.read(ownerA, 4)).draft).toEqual(row)
    await expect(blocked.clear(ownerA, 4, row.revision, newQuestReviewStorageRevision())).rejects.toThrow('lock unavailable')
    expect((await a.read(ownerA, 4)).draft).toEqual(row)
  })
})
