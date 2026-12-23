import type { SupportedLocale } from '@/i18n/config'
import type { QuestMeta } from './questsShared'

export type QuestDirectoryLink = { title: string; path: string }

/** Number of valid links on the first non-language-hub catalogue page. */
export const QUEST_DIRECTORY_QUEST_LIMIT = 24

export type QuestDirectoryProps = {
  countries: readonly QuestDirectoryLink[]
  cities: readonly QuestDirectoryLink[]
  quests: readonly Pick<QuestMeta, 'id' | 'cityId' | 'title'>[]
  /** #3360: links to every member in the hub language. */
  localeHub?: Exclude<SupportedLocale, 'ru'> | null
}

/** Preserve order; only addressable, titled quests consume the link budget. */
export function buildQuestDirectoryLinks(
  quests: QuestDirectoryProps['quests'],
  localeHub: QuestDirectoryProps['localeHub'],
  resolvePath: (quest: QuestDirectoryProps['quests'][number]) => string | null,
): QuestDirectoryLink[] {
  const limit = localeHub ? Number.POSITIVE_INFINITY : QUEST_DIRECTORY_QUEST_LIMIT
  const links: QuestDirectoryLink[] = []
  for (const quest of quests) {
    if (links.length >= limit) break
    const path = resolvePath(quest)
    if (path && quest.title) links.push({ title: quest.title, path })
  }
  return links
}
