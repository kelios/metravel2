import { resolveQuestReviewAuthoredLocale } from '@/components/quests/questReviewAuthoredLocale'

const createdAt = '2026-10-31T16:30:59.747663Z'

it('does not infer from script, a known review ID, or a similarly sized edit', async () => {
  for (const liked of ['Прогулка', 'Super!', 'Русский English', '🙂', 'а'.repeat(305)]) {
    await expect(resolveQuestReviewAuthoredLocale('krakow-black-ladies', 25, createdAt, liked)).resolves.toBeUndefined()
  }
  await expect(resolveQuestReviewAuthoredLocale('another-quest', 25, createdAt, 'а'.repeat(305))).resolves.toBeUndefined()
})
