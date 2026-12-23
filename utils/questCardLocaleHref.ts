import type { SupportedLocale } from '@/i18n/config'
import { areQuestLocaleHubsPublished } from '@/utils/questLocaleHubs'
import { buildQuestLocalePath } from '@/utils/questLocaleRouting'
import { buildQuestPath } from '@/utils/routePaths'

/** A localized detail can be addressed directly only when the serving catalog
 * explicitly names that locale. A translated title/availableLocales alone is
 * not proof of a public page. Preserve existing base route otherwise. */
export function questCardHref(quest: { cityId?: string | number | null; id?: string | null; servedLocales?: string[] }, locale?: SupportedLocale): string | null {
  const base = buildQuestPath(quest.cityId, quest.id)
  if (!base || !locale || locale === 'ru' || !areQuestLocaleHubsPublished() || !quest.servedLocales?.includes(locale)) return base
  return buildQuestLocalePath(Number(quest.cityId), quest.id, locale) ?? base
}
