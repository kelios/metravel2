import { getActiveLocale, type SupportedLocale } from '@/i18n'
import { achievementCatalog } from '@/i18n/achievementCatalog'

export function achievementCatalogLabel(label: string, locale: SupportedLocale = getActiveLocale()): string {
  if (locale === 'ru') return label
  return achievementCatalog.get(label.trim())?.[locale === 'pl' ? 0 : locale === 'en' ? 1 : locale === 'be' ? 2 : 3] ?? label
}
