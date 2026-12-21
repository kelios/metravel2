import { useMemo } from 'react'

import { getActiveLocale } from '@/i18n/format'
import { useTranslation } from '@/i18n/LocaleProvider'
import type { Travel } from '@/types/types'
import { manifestToGameActivities, mergeGameActivities, type GameActivity } from '../gameActivity'
import type { GameActivityContext } from '../gameActivityApi'
import { useColoringSheets, useGamesMediaManifest } from '../gamesMedia'
import { useGameActivitiesFor } from '../useGameActivities'
import { manifestActivitiesForTravel, selectSlotActivities } from './activitySlotRules'
import type { ArticleSlotSource } from './articleSlotSource'
import { SLOT_PLACEMENTS, type ActivitySlotPlacement, type SlotTarget } from './slotPlacement'

/**
 * Контекст блока занятий. Статья знает о своих занятиях без сети (`articleSlotSource`) и
 * читает ещё манифест первого выпуска; квест, город, место и поездка — только каталог по
 * своему контексту запроса.
 */
export type ActivitySlotContext =
  | {
    kind: 'travel'
    source: ArticleSlotSource
    /** Точки статьи: по ним задания маршрута находят свои остановки. */
    points?: Travel['travelAddress']
    /** Уже отобранные при сохранении занятия статьи, с локальными файлами. */
    savedActivities?: GameActivity[]
    /** Язык содержания статьи. */
    pageLocale?: string | null
  }
  | {
    kind: 'target'
    target: SlotTarget
    /** Язык содержания поверхности (квеста); `null` — только язык интерфейса. */
    pageLocale?: string | null
  }

export type SlotActivities =
  | { status: 'pending' }
  /**
   * Пустой список — показать нечего: блок не рисуется. `failed` — каталог не ответил и
   * других источников нет; планировщик говорит об этом честно, чужие поверхности молчат.
   * `quiet` — контекст тихий (мемориал, храм): блока нет нигде, и планировщик не говорит
   * «недоступен» (макет, 3.2.5).
   */
  | { status: 'ready'; activities: GameActivity[]; failed: boolean; quiet: boolean }

/** Тот же контекст для запроса и для событий блока. */
export function slotContextTarget(context: ActivitySlotContext): SlotTarget {
  return context.kind === 'travel' ? { type: 'travel', id: String(context.source.travelId) } : context.target
}

/**
 * Занятия блока для любого места показа (#4275, #4278, #4281, #4282): каталог
 * `for/?<контекст>=` и — только у статьи первого выпуска — манифест одним списком, уже
 * отобранные правилами поверхности и без ограничения числа. Каждый источник запрашивается,
 * только когда он назван: статья без занятий каталога не ходит в каталог, а не статья не
 * читает манифест. Сбой одного источника оставляет занятия другого; сбой всех — пустой список.
 */
export function useSlotActivities(context: ActivitySlotContext, placement: ActivitySlotPlacement): SlotActivities {
  useTranslation()
  const uiLocale = getActiveLocale()
  const rules = SLOT_PLACEMENTS[placement]
  const travelSource = context.kind === 'travel' ? context.source : null
  const saved = context.kind === 'travel' ? context.savedActivities : undefined
  const fromManifest = Boolean(!saved && travelSource && travelSource.firstRelease.length > 0)
  let catalogTarget: GameActivityContext | null
  if (context.kind === 'target') catalogTarget = context.target
  else catalogTarget = !saved && context.source.catalogCount > 0 ? slotContextTarget(context) : null
  const fromCatalog = catalogTarget !== null

  const catalog = useGameActivitiesFor(catalogTarget, { universal: rules.universal })
  const manifest = useGamesMediaManifest({ enabled: fromManifest })
  const sheets = useColoringSheets({ enabled: fromManifest })

  const catalogSettled = !fromCatalog || !catalog.isPending
  // Индекс листов читается после манифеста; без манифеста его запрос не начинается вовсе.
  const manifestSettled = !fromManifest || manifest.isError || (Boolean(manifest.data) && !sheets.isPending)
  const settled = catalogSettled && manifestSettled
  const manifestData = manifest.data
  const sheetData = sheets.data
  const catalogData = catalog.data
  const catalogFailed = fromCatalog && catalog.isError
  const quiet = fromCatalog && catalogData?.quiet === true
  const travelId = travelSource?.travelId ?? null
  const pageLocale = context.pageLocale

  return useMemo<SlotActivities>(() => {
    if (saved) return { status: 'ready', activities: saved, failed: false, quiet: false }
    if (!settled) return { status: 'pending' }
    const firstRelease = fromManifest && manifestData && travelId !== null
      ? manifestActivitiesForTravel(manifestToGameActivities(manifestData, sheetData ?? []), travelId)
      : []
    const merged = mergeGameActivities(firstRelease, fromCatalog ? catalogData?.activities ?? [] : [])
    const { items } = selectSlotActivities(merged, {
      surface: rules.surface,
      uiLocale,
      pageLocale,
      max: Number.POSITIVE_INFINITY,
      quiet,
    })
    return { status: 'ready', activities: items, failed: catalogFailed && firstRelease.length === 0, quiet }
  }, [saved, settled, fromManifest, fromCatalog, manifestData, sheetData, catalogData, catalogFailed, quiet, travelId, rules.surface, uiLocale, pageLocale])
}
