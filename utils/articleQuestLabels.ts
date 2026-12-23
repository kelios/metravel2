import type { ArticleQuestLabel } from '@/api/questArticleLabels'
import type { SupportedLocale } from '@/i18n/config'
import type { QuestMeta } from '@/utils/questAdapters'

export type ArticleQuestMatch = { quest: QuestMeta; distanceKm: number; routeLocale?: SupportedLocale; russianFallback?: boolean }

/** The editor-selected graph owns identity, order, distance, duration and
 * media. Enrich only the localized display fields for an exact live match. */
export function localizeArticleQuestMatches(matches: ArticleQuestMatch[], labels: ArticleQuestLabel[], locale: SupportedLocale): ArticleQuestMatch[] {
  if (locale === 'ru') return matches
  return matches.map(match => {
    const { quest } = match
    const candidates = labels.filter(label => label.locale === locale && label.numericId === quest.numericId
      && label.questId === quest.id && label.cityId === String(quest.cityId))
    if (candidates.length !== 1) return { ...match, russianFallback: true }
    const label = candidates[0]
    return { ...match, russianFallback: false, routeLocale: locale, quest: {
      ...quest, title: label.title, cityName: label.cityName ?? quest.cityName,
      contentLocale: locale, servedLocales: [locale],
    } }
  })
}
