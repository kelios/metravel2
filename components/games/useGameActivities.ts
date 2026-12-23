import { keepPreviousData, queryOptions, useQuery } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef } from 'react'

import { getActiveLocale } from '@/i18n/format'
import { useTranslation } from '@/i18n/LocaleProvider'
import {
  gameEditionKey, gameProgressKey, keepShownGameOrder, manifestToGameActivities, mergeGameActivities, type GameActivity,
} from './gameActivity'
import {
  fetchGameActivities, fetchGameActivitiesFor, fetchGameActivity, type GameActivityContext,
} from './gameActivityApi'
import { gameQueryKeys } from './gameQueryKeys'
import { rememberDetail } from './passport/passportCache'
import { loadGamesMediaJson, parseRoadQuiz, parseWalkCards, useColoringSheets, useGamesMediaManifest } from './gamesMedia'

/**
 * nginx отдаёт на `/api/` заголовок `no-store`, поэтому свежесть каталога держит кэш запросов:
 * пять минут, как и серверный кэш чтений (design D2 → «Cache headers»).
 */
export const CATALOG_STALE_MS = 5 * 60_000

/** Язык содержания запрашивается по языку интерфейса; смена языка перечитывает каталог. */
function useContentLanguage(): string {
  useTranslation()
  return getActiveLocale()
}

/**
 * Каталог занятий: записи каталога `GET /api/games/activities/` и манифест первого выпуска
 * одним списком. Каталог недоступен или пуст — остаются занятия манифеста; недоступен
 * манифест — занятия каталога. Ошибка — только когда показать нечего.
 *
 * `manifestFirst` (#4306) — для списка без раундов (хаб `/games`): занятия манифеста видны,
 * как только прочитан манифест, а записи каталога вливаются с его ответом. Двойник встаёт на
 * место записи манифеста под тем же адресом (`id`), поэтому карточки и ссылки не меняются.
 * Порядок показанных карточек тоже не меняется (#4402): у каталога свой редакционный порядок,
 * и без этого ответ каталога переставлял бы карточки под пальцем. Список держит порядок своего
 * первого показа (`keepShownGameOrder`), новые записи каталога идут следом; смена языка и
 * повторный запрос его тоже не перемешивают. Если первым показан уже полный список (каталог в
 * кэше), это порядок каталога. Порядок живёт, пока смонтирован экран.
 * Без флага список ждёт оба источника: страница занятия держит на нём раунд, и подмена записи
 * манифеста записью каталога сменила бы редакцию (`gameEditionKey`) и сбросила начатый раунд.
 * `complete` — оба источника ответили; до этого список предварительный.
 */
export function useGameCatalog({ manifestFirst = false, includeColoringSheets = false, enabled = true }: {
  enabled?: boolean
  manifestFirst?: boolean
  includeColoringSheets?: boolean
} = {}) {
  const lang = useContentLanguage()
  const manifest = useGamesMediaManifest({ enabled })
  // Only an individual coloring address needs the extra index in the client fallback.
  // Catalogue, offline and other entry points keep their original requests.
  const coloring = useColoringSheets({ enabled: enabled && includeColoringSheets })
  const catalog = useQuery({
    enabled,
    queryKey: gameQueryKeys.activities(lang),
    queryFn: ({ signal }) => fetchGameActivities(lang, signal),
    staleTime: CATALOG_STALE_MS,
    retry: false,
    // Без сети запрос должен завершиться ошибкой, а не встать на паузу: список ждёт оба источника.
    networkMode: 'always',
    // Смена языка перечитывает каталог: до ответа остаётся прежний список, а не экран загрузки,
    // который размонтировал бы открытые колоду и викторину.
    placeholderData: keepPreviousData,
  })
  const settled = !manifest.isPending && !catalog.isPending &&
    (!includeColoringSheets || !manifest.data || !coloring.isPending)
  const manifestData = manifest.data
  const catalogData = catalog.data
  const coloringSheets = includeColoringSheets ? coloring.data : undefined
  // Манифест прочитан, каталог ещё в пути: предварительный список из одного манифеста.
  const early = manifestFirst && !settled && !manifest.isPending && !!manifestData
  // Пустой каталог без манифеста — не «игр нет», а сбой: манифест первого выпуска не прочитан.
  const isError = settled && !manifestData && !catalogData?.length
  // Ключи списка, который уже на экране: пишутся после отрисовки, читаются при следующем слиянии.
  const shownOrder = useRef<readonly string[]>([])
  const data = useMemo(() => {
    if ((!settled && !early) || isError) return undefined
    const merged = mergeGameActivities(manifestData ? manifestToGameActivities(manifestData, coloringSheets) : [], settled ? catalogData ?? [] : [])
    return manifestFirst ? keepShownGameOrder(merged, shownOrder.current) : merged
  }, [manifestFirst, settled, early, isError, manifestData, catalogData, coloringSheets])
  useEffect(() => {
    if (manifestFirst && data) shownOrder.current = data.map(gameProgressKey)
  }, [manifestFirst, data])
  const refetchManifest = manifest.refetch
  const refetchCatalog = catalog.refetch
  const refetchColoring = coloring.refetch
  const refetch = useCallback(() => {
    void refetchManifest()
    void refetchCatalog()
    if (includeColoringSheets && manifestData) void refetchColoring()
  }, [refetchManifest, refetchCatalog, refetchColoring, includeColoringSheets, manifestData])
  return {
    data, isPending: !settled && !early,
    isError: isError || (includeColoringSheets && coloring.isError),
    complete: settled, refetch,
    // Preserve the existing "settled" contract for game round owners. The hub
    // needs honest coverage for counts, even when a manifest fallback is usable.
    coverage: !settled || catalog.isPlaceholderData ? 'loading' as const
      : catalog.isError || manifest.isError || (includeColoringSheets && coloring.isError) ? 'partial' as const
        : 'complete' as const,
  }
}

/** Одна деталь и один кэш для страницы игры и паспорта в профиле. */
export function gameActivityQueryOptions(slug: string, lang: string) {
  return queryOptions({
    queryKey: gameQueryKeys.activity(slug, lang),
    queryFn: async ({ signal }) => {
      const activity = await fetchGameActivity(slug, lang, signal)
      if (activity && activity.kind !== 'worksheet' && !signal.aborted) rememberDetail(activity, lang)
      return activity
    },
    enabled: Boolean(slug),
    staleTime: query => query.state.data?.kind === 'worksheet' ? 0 : CATALOG_STALE_MS,
    retry: false,
  })
}

/** Занятие с содержанием и привязками по его адресу. `data: null` — занятие этой сборке недоступно. */
export function useGameActivity(slug: string | undefined) {
  const lang = useContentLanguage()
  // Страница мини-игры ждёт деталь. Без сети запрос должен завершиться, как и запрос списка.
  return useQuery({ ...gameActivityQueryOptions(slug ?? '', lang), networkMode: 'always' })
}

/** Занятия для статьи, точки, места, квеста, города или поездки; `universal` добавляет наборы без привязки. */
export function useGameActivitiesFor(context: GameActivityContext | null, { universal = false }: { universal?: boolean } = {}) {
  const lang = useContentLanguage()
  return useQuery({
    queryKey: gameQueryKeys.activitiesFor(context?.type ?? '', context?.id ?? '', lang, universal),
    queryFn: ({ signal }) => fetchGameActivitiesFor(context ?? { type: 'travel', id: '' }, { lang, universal }, signal),
    enabled: Boolean(context?.id),
    staleTime: CATALOG_STALE_MS,
    retry: false,
  })
}

/**
 * Содержание занятия. У записи каталога оно приходит с деталью; если каталог не ответил, а у
 * занятия есть файл выпуска из манифеста, раунд играется по файлу.
 */
async function loadGamePayload(activity: GameActivity, lang: string, signal: AbortSignal): Promise<unknown> {
  if (activity.payload) return activity.payload
  if (activity.origin === 'api') {
    try {
      const detail = await fetchGameActivity(activity.id, lang, signal)
      if (detail?.payload) return detail.payload
    } catch (error) {
      if (!activity.payloadUrl || signal.aborted) throw error
    }
  }
  if (!activity.payloadUrl) throw new Error('Game activity payload is unavailable')
  return loadGamesMediaJson(activity.payloadUrl, signal)
}

function useGamePayload<T>(activity: GameActivity, parse: (payload: unknown, expectedId: string | undefined) => T) {
  const lang = useContentLanguage()
  return useQuery({
    // Файл выпуска манифеста от языка не зависит: смена языка не перечитывает его и не сбрасывает раунд.
    queryKey: gameQueryKeys.payload(activity.kind, activity.id, gameEditionKey(activity), activity.origin === 'api' ? lang : ''),
    // В манифесте содержание опубликовано под идентификатором выпуска — сверяем его; у занятия каталога его нет.
    queryFn: async ({ signal }) => parse(await loadGamePayload(activity, lang, signal), activity.legacyId || undefined),
    staleTime: Infinity,
    retry: false,
    networkMode: 'always',
  })
}

export function useRoadQuiz(quiz: GameActivity) {
  return useGamePayload(quiz, parseRoadQuiz)
}

export function useWalkCards(deck: GameActivity) {
  return useGamePayload(deck, parseWalkCards)
}
