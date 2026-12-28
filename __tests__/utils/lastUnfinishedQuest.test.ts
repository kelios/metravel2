import AsyncStorage from '@react-native-async-storage/async-storage'
import { rememberActiveQuestRoute, readActiveQuestRouteForResume } from '@/utils/activeQuestResume'
import { loadGuestQuestProgress, saveGuestQuestProgress, clearGuestQuestProgress } from '@/utils/guestQuestProgress'
import { buildQuestProgressStorageKey } from '@/utils/questProgressStorage'
import {
  recordUnfinishedQuest,
  readUnfinishedQuest,
  forgetUnfinishedQuest,
  resolveResumeOwner,
  questResumeEdition,
} from '@/utils/lastUnfinishedQuest'

const NOW = 1700000000000
const hour = 3600000
const bundle = {
  id: 17,
  questId: 'synthetic-quest',
  storageKey: 'synthetic-v1',
  contentLocale: 'ru',
  steps: [{ id: 'first' }],
}
const identity = {
  cityId: 'synthetic-city',
  questId: bundle.questId,
  storageBase: bundle.storageKey,
  edition: questResumeEdition(bundle),
}
const progress = {
  currentIndex: 1,
  unlockedIndex: 1,
  answers: { intro: 'start' },
  attempts: {},
  hints: {},
  showMap: true,
  completed: false,
  updatedAt: NOW,
}
beforeEach(async () => AsyncStorage.clear())

it('11h keeps legacy automatic TTL, 13/48h offers only explicit metadata without consuming progress', async () => {
  await saveGuestQuestProgress(identity.questId, progress)
  await rememberActiveQuestRoute('/quests/synthetic-city/synthetic-quest', NOW)
  await recordUnfinishedQuest('guest', identity, progress, () => true, NOW)
  expect(await readActiveQuestRouteForResume(NOW + 11 * hour)).toBe('/quests/synthetic-city/synthetic-quest')
  expect(await readUnfinishedQuest('guest', NOW + 11 * hour)).toBeNull()
  expect(await readActiveQuestRouteForResume(NOW + 13 * hour)).toBeNull()
  expect(await readUnfinishedQuest('guest', NOW + 13 * hour)).toMatchObject(identity)
  expect(await readUnfinishedQuest('guest', NOW + 48 * hour)).toMatchObject(identity)
  expect(await readUnfinishedQuest('guest', NOW + 12 * hour)).toBeNull()
  expect(await readUnfinishedQuest('guest', NOW + 12 * hour + 1)).toMatchObject(identity)
  expect(await readUnfinishedQuest('guest', NOW + 7 * 24 * hour)).toMatchObject(identity)
  expect(await readUnfinishedQuest('guest', NOW + 7 * 24 * hour + 1)).toBeNull()
  expect(await loadGuestQuestProgress(identity.questId)).toMatchObject(progress)
})

it('isolates account A/B/guest and hides reset, completed or migrated progress', async () => {
  expect(resolveResumeOwner(false, true, '42')).toBeNull()
  expect(resolveResumeOwner(true, true, undefined)).toBeNull()
  expect(resolveResumeOwner(true, false, '42')).toBe('guest')
  const storage = buildQuestProgressStorageKey(identity.storageBase, { isAuthenticated: true, userId: '42' })
  await AsyncStorage.setItem(storage, JSON.stringify({ ...progress, index: 1, unlocked: 1, serverId: 7 }))
  await recordUnfinishedQuest('user:42', identity, progress, () => true, NOW)
  expect(await readUnfinishedQuest('user:43', NOW + 13 * hour)).toBeNull()
  expect(await readUnfinishedQuest('guest', NOW + 13 * hour)).toBeNull()
  expect(await readUnfinishedQuest('user:42', NOW + 13 * hour)).toMatchObject({ serverId: 7 })
  await AsyncStorage.setItem(storage, JSON.stringify({ ...progress, index: 1, completed: true }))
  expect(await readUnfinishedQuest('user:42', NOW + 13 * hour)).toBeNull()
  await forgetUnfinishedQuest('user:42', identity, () => true)
  await saveGuestQuestProgress(identity.questId, progress)
  await recordUnfinishedQuest('guest', identity, progress, () => true, NOW)
  await clearGuestQuestProgress(identity.questId)
  expect(await readUnfinishedQuest('guest', NOW + 13 * hour)).toBeNull()
})

it('stale callback and unrelated completion cannot erase the latest unfinished pointer', async () => {
  await saveGuestQuestProgress(identity.questId, progress)
  await recordUnfinishedQuest('guest', identity, progress, () => true, NOW)
  await recordUnfinishedQuest('guest', { ...identity, questId: 'other' }, progress, () => false, NOW + 1)
  await forgetUnfinishedQuest('guest', { ...identity, edition: 'other-version' }, () => true)
  expect(await readUnfinishedQuest('guest', NOW + 48 * hour)).toMatchObject(identity)
  await recordUnfinishedQuest('guest', identity, { ...progress, earlyFinish: true }, () => true, NOW + 1)
  expect(await readUnfinishedQuest('guest', NOW + 48 * hour)).toBeNull()
})

it('edition fingerprint changes for order, locale and a revised prompt with stable step id', () => {
  const initial = {
    ...bundle,
    steps: [
      { id: 'one', task: 'first prompt' },
      { id: 'two', task: 'second prompt' },
    ],
  }
  expect(questResumeEdition(initial)).not.toBe(
    questResumeEdition({ ...initial, steps: [{ id: 'one', task: 'new prompt' }, initial.steps[1]] }),
  )
  expect(questResumeEdition(initial)).not.toBe(
    questResumeEdition({ ...initial, steps: [...initial.steps].reverse() }),
  )
  expect(questResumeEdition(initial)).not.toBe(questResumeEdition({ ...initial, contentLocale: 'pl' }))
})

it('edition changes for intro, hint or location alone do not retain raw text/answers', () => {
  const initial = {
    ...bundle,
    intro: { id: 'intro', task: 'secret-prompt-for-intro' },
    steps: [{ id: 'one', hint: 'old-hint', location: 'old-location', answerDisplay: 'private-answer' }],
  }
  const fingerprint = questResumeEdition(initial)
  expect(fingerprint).not.toContain('secret-prompt')
  expect(fingerprint).not.toContain('old-hint')
  expect(fingerprint).not.toContain('private-answer')
  expect(questResumeEdition({ ...initial, intro: { id: 'intro', task: 'changed-intro' } })).not.toBe(fingerprint)
  expect(
    questResumeEdition({ ...initial, steps: [{ id: 'one', hint: 'new-hint', location: 'old-location' }] }),
  ).not.toBe(fingerprint)
  expect(
    questResumeEdition({ ...initial, steps: [{ id: 'one', hint: 'old-hint', location: 'new-location' }] }),
  ).not.toBe(fingerprint)
})
