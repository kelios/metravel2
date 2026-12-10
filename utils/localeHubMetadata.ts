import { Platform } from 'react-native'

import { staticRouteMetadata } from '@/utils/seoRoutes/routeMetadata'

export type QuestHubLocale = 'be' | 'uk' | 'pl' | 'en'

export function localeHubMetadata(locale: QuestHubLocale) {
  return staticRouteMetadata('/quests', {
    canonical: `/${locale}/quests`,
    robots: 'noindex, follow',
  })
}

/** Куда ведёт голый корень языка. В приложении нет `/<locale>/…` — там каталог квестов. */
export function localeHubHref(locale: QuestHubLocale): `/${string}` {
  return Platform.OS === 'web' ? `/${locale}/quests` : '/quests'
}
