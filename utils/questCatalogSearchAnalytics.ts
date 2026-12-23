import { Platform } from 'react-native'

import { sendAnalyticsEvent } from '@/utils/analytics'

/** Устоявшийся запрос каталога и признаки его выдачи — до постраничного окна сетки. */
export type QuestSearchAnalyticsInput = {
  /** Нормализованный запрос из поля: без краевых пробелов, в нижнем регистре. */
  term: string
  /** Запрос, по которому собрана выдача (после debounce). */
  appliedSearchTerm: string
  resultsCount: number
  /** #3239: выдача — ближайшие по написанию квесты, а не точные совпадения. */
  approximate: boolean
  /** Каталог и движок поиска готовы, экран в фокусе, запрос годится для замера. */
  active: boolean
}

/**
 * Замер поиска в каталоге квестов (`quest_search`): событие уходит один раз на запрос,
 * через 900 мс после того, как выдача совпала с набранным, и только на web.
 * `lastTrackedTerm` — память экрана о последнем отправленном запросе; очищенное поле
 * её сбрасывает. Возвращает отмену отложенной отправки.
 *
 * Работает только после запроса посетителя, поэтому живёт в чанке движков каталога
 * (`utils/questCatalogRuntime.ts`), а не в стартовом `__shared:quests-catalog`.
 * Зависимости — только из стартового бандла: модуль, общий с другим экраном, сменил бы
 * здесь набор потребителей, а с ним раскладку общих чанков (проверку запроса
 * `isAnalyticsSearchTerm` поэтому делает хук каталога).
 */
export function scheduleQuestSearchAnalytics(
  lastTrackedTerm: { current: string | null },
  { term, appliedSearchTerm, resultsCount, approximate, active }: QuestSearchAnalyticsInput,
): (() => void) | undefined {
  if (!term) lastTrackedTerm.current = null
  if (Platform.OS !== 'web' || !active || term !== appliedSearchTerm || term === lastTrackedTerm.current) return undefined

  const timer = setTimeout(() => {
    lastTrackedTerm.current = term
    void sendAnalyticsEvent('quest_search', {
      source: 'quest_catalog',
      search_term: term,
      results_count: resultsCount,
      match_mode: approximate ? 'approximate' : 'exact',
    })
  }, 900)
  return () => clearTimeout(timer)
}
