import { buildQuestDirectoryLinks, QUEST_DIRECTORY_QUEST_LIMIT, type QuestDirectoryProps } from '@/screens/tabs/questsCatalogDirectoryContract'
import * as fallback from '@/screens/tabs/QuestsCatalogDirectory'
import type { ComponentProps } from 'react'
import type WebDirectory from '@/screens/tabs/QuestsCatalogDirectory.web'

// Type-only checks keep both platform implementations assignable to the shared contract.
const props: QuestDirectoryProps & ComponentProps<typeof fallback.default> & ComponentProps<typeof WebDirectory> = {
  countries: [], cities: [], quests: [], localeHub: 'pl',
}

it('keeps the common limit and excludes invalid rows before consuming it', () => {
  const quests = [{ id: 'missing', cityId: '', title: 'Missing' }, ...Array.from({ length: 30 }, (_, i) => ({ id: String(i), cityId: '1', title: `Quest ${i}` }))]
  const resolve = (quest: QuestDirectoryProps['quests'][number]) => quest.cityId ? `/quests/${quest.cityId}/${quest.id}` : null
  expect(fallback.QUEST_DIRECTORY_QUEST_LIMIT).toBe(QUEST_DIRECTORY_QUEST_LIMIT)
  expect(buildQuestDirectoryLinks(quests, null, resolve)).toHaveLength(24)
  expect(buildQuestDirectoryLinks(quests, props.localeHub, resolve)).toHaveLength(30)
  expect(buildQuestDirectoryLinks([{ id: 'q', cityId: '1', title: '' }], null, resolve)).toEqual([])
  expect(fallback.default(props)).toBeNull()
})
