import { useMemo } from 'react'

import { getActiveLocale } from '@/i18n/format'
import { useTranslation } from '@/i18n/LocaleProvider'
import { manifestToGameActivities, mergeGameActivities, type GameActivity } from '../gameActivity'
import { useColoringSheets, useGamesMediaManifest } from '../gamesMedia'
import { useGameActivitiesFor } from '../useGameActivities'
import { manifestActivitiesForTravel, selectSlotActivities } from './activitySlotRules'
import type { ArticleSlotSource } from './articleSlotSource'

export type ArticleSlotActivities =
  | { status: 'pending' }
  /** Пустой список — показать нечего: блок не рисуется. */
  | { status: 'ready'; activities: GameActivity[] }

/**
 * Занятия статьи для блока «В дорогу» (#4275): каталог `for/?travel=` и первый выпуск из
 * манифеста одним списком, уже отобранные по правилам статьи и без ограничения числа.
 * Каждый источник запрашивается, только когда `articleSlotSource` его назвал: статья с
 * одними занятиями каталога не читает манифест, статья первого выпуска не ходит в каталог.
 * Сбой одного источника оставляет занятия другого; сбой обоих — пустой список.
 */
export function useArticleSlotActivities(source: ArticleSlotSource, pageLocale: string | null | undefined): ArticleSlotActivities {
  useTranslation()
  const uiLocale = getActiveLocale()
  const fromCatalog = source.catalogCount > 0
  const fromManifest = source.firstRelease.length > 0
  const catalog = useGameActivitiesFor(fromCatalog ? { type: 'travel', id: String(source.travelId) } : null)
  const manifest = useGamesMediaManifest({ enabled: fromManifest })
  const sheets = useColoringSheets({ enabled: fromManifest })

  const catalogSettled = !fromCatalog || !catalog.isPending
  // Индекс листов читается после манифеста; без манифеста его запрос не начинается вовсе.
  const manifestSettled = !fromManifest || manifest.isError || (Boolean(manifest.data) && !sheets.isPending)
  const settled = catalogSettled && manifestSettled
  const manifestData = manifest.data
  const sheetData = sheets.data
  const catalogData = catalog.data
  const travelId = source.travelId

  return useMemo<ArticleSlotActivities>(() => {
    if (!settled) return { status: 'pending' }
    const firstRelease = fromManifest && manifestData
      ? manifestActivitiesForTravel(manifestToGameActivities(manifestData, sheetData ?? []), travelId)
      : []
    const merged = mergeGameActivities(firstRelease, fromCatalog ? catalogData?.activities ?? [] : [])
    const { items } = selectSlotActivities(merged, {
      surface: 'article',
      uiLocale,
      pageLocale,
      max: Number.POSITIVE_INFINITY,
      quiet: fromCatalog && catalogData?.quiet === true,
    })
    return { status: 'ready', activities: items }
  }, [settled, fromManifest, fromCatalog, manifestData, sheetData, catalogData, travelId, uiLocale, pageLocale])
}
