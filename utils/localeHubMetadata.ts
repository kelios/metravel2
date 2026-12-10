import { staticRouteMetadata } from '@/utils/seoRoutes/routeMetadata'

export type QuestHubLocale = 'be' | 'uk' | 'pl' | 'en'

export function localeHubMetadata(locale: QuestHubLocale) {
  return staticRouteMetadata('/quests', {
    canonical: `/${locale}/quests`,
    robots: 'noindex, follow',
  })
}
