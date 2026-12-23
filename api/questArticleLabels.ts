import { apiClient } from '@/api/client'
import { withQuestLang } from '@/api/questContentLocale'
import type { ApiQuestMeta } from '@/api/questTypes'
import type { SupportedLocale } from '@/i18n/config'

export type ArticleQuestLabel = {
  numericId: number
  questId: string
  cityId: string
  title: string
  cityName?: string
  locale: SupportedLocale
}

/** Live anonymous city metadata only, never a gameplay bundle or offline
 * catalogue. Retain the minimal display projection and explicit serving proof. */
export async function fetchQuestArticleCityLabels(cityId: number, locale: SupportedLocale, signal?: AbortSignal): Promise<ArticleQuestLabel[]> {
  if (!Number.isSafeInteger(cityId) || cityId <= 0) throw new Error('Invalid quest city identity')
  const rows = await apiClient.get<ApiQuestMeta[]>(withQuestLang(`/quests/by-city/${cityId}/`, locale), undefined,
    { skipAuth: true, cache: 'no-store', signal })
  if (!Array.isArray(rows)) throw new Error('Invalid quest city metadata')
  return rows.flatMap(row => {
    if (!row || !Number.isSafeInteger(row.id) || row.id <= 0 || String(row.city_id) !== String(cityId)
      || typeof row.quest_id !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,159}$/.test(row.quest_id)
      || row.content_locale !== locale || !Array.isArray(row.served_locales) || !row.served_locales.includes(locale)
      || typeof row.title !== 'string' || !row.title.trim() || row.title.length > 500) return []
    const cityName = typeof row.city_name_localized === 'string' && row.city_name_localized.trim() && row.city_name_localized.length <= 500
      ? row.city_name_localized.trim() : undefined
    return [{ numericId: row.id, questId: row.quest_id, cityId: String(cityId), title: row.title.trim(), cityName, locale }]
  })
}
