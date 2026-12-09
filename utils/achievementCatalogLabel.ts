import { getActiveLocale, type SupportedLocale } from '@/i18n'
import { achievementCatalogPl } from '@/i18n/locales/pl/achievementCatalog'

export function achievementCatalogLabel(label: string, locale: SupportedLocale = getActiveLocale()): string {
  return locale === 'pl' ? achievementCatalogPl.get(label.trim()) ?? label : label
}
