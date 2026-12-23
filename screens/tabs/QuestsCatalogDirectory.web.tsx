import React, { useMemo } from 'react'
import { Link, type Href } from 'expo-router'

import { translate as i18nT } from '@/i18n'
import { buildQuestPath } from '@/utils/routePaths'
import { buildQuestLocalePath } from '@/utils/questLocaleRouting'
import { buildQuestDirectoryLinks, type QuestDirectoryLink, type QuestDirectoryProps } from './questsCatalogDirectoryContract'

export { QUEST_DIRECTORY_QUEST_LIMIT, type QuestDirectoryLink } from './questsCatalogDirectoryContract'

function DirectoryGroup({ title, links }: { title: string; links: readonly QuestDirectoryLink[] }) {
  if (!links.length) return null
  return (
    <details>
      <summary><h2>{title}</h2></summary>
      <ul>
        {links.map((link) => (
          <li key={link.path}>
            <Link href={link.path as Href}>{link.title}</Link>
          </li>
        ))}
      </ul>
    </details>
  )
}

/**
 * #3218: видимый указатель каталога квестов — страны, города и квесты первой
 * страницы обычными ссылками `<a href>`. Данные уже лежат в ответе загрузчика
 * `/quests` (`QuestDiscovery.countries/cities/quests`), поэтому блок попадает в
 * серверный HTML и не добавляет ни одного запроса.
 */
export default function QuestsCatalogDirectory({ countries, cities, quests, localeHub = null }: QuestDirectoryProps) {
  const questLinks = useMemo(() => buildQuestDirectoryLinks(quests, localeHub, (quest) =>
    localeHub ? buildQuestLocalePath(Number(quest.cityId), quest.id, localeHub) : buildQuestPath(quest.cityId, quest.id),
  ), [quests, localeHub])

  if (!countries.length && !cities.length && !questLinks.length) return null

  return (
    <nav
      aria-label={i18nT('quests:screens.tabs.QuestsCatalogDirectory.navLabel')}
      data-quests-directory
      data-testid="quests-catalog-directory"
    >
      <DirectoryGroup title={i18nT('quests:screens.tabs.QuestsCatalogDirectory.countriesTitle')} links={countries} />
      <DirectoryGroup title={i18nT('quests:screens.tabs.QuestsCatalogDirectory.citiesTitle')} links={cities} />
      <DirectoryGroup title={i18nT('quests:screens.tabs.QuestsCatalogDirectory.questsTitle')} links={questLinks} />
    </nav>
  )
}
