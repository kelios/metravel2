import AsyncStorage from '@react-native-async-storage/async-storage'
import { clearQuestUpgradeDrafts, flushQuestUpgradeDrafts, readQuestUpgradeDrafts, removeQuestUpgradeDraft, mergeQuestUpgradeDrafts, isQuestUpgradeDraftScope } from '@/utils/questUpgradeDraft'
beforeEach(async () => { await AsyncStorage.clear() })
it('restores raw drafts separately for each quest owner, clears only the submitted draft', async () => {
  const a = 'quest__u1'
  const b = 'quest__u2'
  await mergeQuestUpgradeDrafts(a, new Map([['1:other', 'draft']]), '1:step', '  my unverified answer ')
  expect(await readQuestUpgradeDrafts(b)).toEqual(new Map())
  expect((await readQuestUpgradeDrafts(a)).get('1:step')).toBe('  my unverified answer ')
  await removeQuestUpgradeDraft(a, '1:other')
  expect(await readQuestUpgradeDrafts(a)).toEqual(new Map([['1:step', '  my unverified answer ']]))
  await clearQuestUpgradeDrafts(a)
  expect(await readQuestUpgradeDrafts(a)).toEqual(new Map())
})

it('merges recovery drafts by scope and serializes explicit reset', async () => {
  expect(isQuestUpgradeDraftScope('quest__u:pending')).toBe(false)
  expect(isQuestUpgradeDraftScope('guest_quest')).toBe(true)
  const scope = 'quest__u1'
  await mergeQuestUpgradeDrafts(scope, new Map(), 'old', 'keep')
  const pending = mergeQuestUpgradeDrafts(scope, new Map([['second', 'next']]), 'current', 'raw')
  await pending
  expect(await readQuestUpgradeDrafts(scope)).toEqual(new Map([['old', 'keep'], ['second', 'next'], ['current', 'raw']]))
  const write = mergeQuestUpgradeDrafts(scope, new Map(), 'current', 'new')
  await Promise.all([write, clearQuestUpgradeDrafts(scope)])
  expect(await readQuestUpgradeDrafts(scope)).toEqual(new Map())
})

it.each(['quest_progress', 'quest__u:pending', 'guest_', 'guest_quest__u1'])('does not access storage for ambiguous scope %s', async scope => {
  const key = `quest-upgrade-draft-v1:${scope}`
  const existing = JSON.stringify([['step', 'old']])
  await AsyncStorage.setItem(key, existing)
  await expect(mergeQuestUpgradeDrafts(scope, new Map(), 'step', 'new')).rejects.toThrow('owner')
  expect(await readQuestUpgradeDrafts(scope)).toEqual(new Map())
  await clearQuestUpgradeDrafts(scope)
  await removeQuestUpgradeDraft(scope, 'step')
  expect(await AsyncStorage.getItem(key)).toBe(existing)
})

it('isolates guest from an authenticated owner of the same quest', async () => {
  await mergeQuestUpgradeDrafts('guest_quest', new Map(), 'step', 'guest')
  await mergeQuestUpgradeDrafts('quest__u1', new Map(), 'step', 'owner')
  expect((await readQuestUpgradeDrafts('guest_quest')).get('step')).toBe('guest')
  expect((await readQuestUpgradeDrafts('quest__u1')).get('step')).toBe('owner')
})


it('coalesces the latest exact scoped input when a background 426 must await disk or retry failed persistence', async () => {
  const a = 'background__u41'
  const b = 'background__u42'
  const original = AsyncStorage.setItem
  const implementation = jest.isMockFunction(original) ? original.getMockImplementation() : undefined
  const fail = jest.spyOn(AsyncStorage, 'setItem').mockRejectedValue(new Error('quota'))
  try {
    await expect(mergeQuestUpgradeDrafts(a, new Map(), 'step', 'first')).rejects.toThrow('quota')
    await expect(mergeQuestUpgradeDrafts(a, new Map(), 'step', ' latest raw ')).rejects.toThrow('quota')
    await expect(flushQuestUpgradeDrafts(a)).rejects.toThrow('quota')
    expect(await readQuestUpgradeDrafts(b)).toEqual(new Map())
  } finally {
    fail.mockRestore()
    if (implementation && jest.isMockFunction(AsyncStorage.setItem)) AsyncStorage.setItem.mockImplementation(implementation)
  }
  await flushQuestUpgradeDrafts(a)
  expect((await readQuestUpgradeDrafts(a)).get('step')).toBe(' latest raw ')
  expect(await readQuestUpgradeDrafts(b)).toEqual(new Map())
  await removeQuestUpgradeDraft(a, 'step')
  expect(await readQuestUpgradeDrafts(a)).toEqual(new Map())
})
