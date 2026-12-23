import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'

import { isNotFoundError } from '@/api/clientErrors'
import { getActiveLocale } from '@/i18n/format'
import { useOfflineGames } from '@/services/offline/useOfflineGames'
import { subscribeWorksheetOnline, worksheetOnline } from '@/utils/games/worksheetOnline'
import { hasCachedGameRound } from './cachedGameRound'
import { gameEditionKey, gameProgressKey, type GameActivity } from './gameActivity'
import { parseGameActivitySlug } from './gameActivityAddress'
import { gameQueryKeys } from './gameQueryKeys'
import { isGameActivityNotFound } from './gameActivityNotFound'
import type { GameActivityLoaderPayload } from './gameActivityRouteLoader'
import { parseMiniGameEdition } from './gameQuestionData'
import { passportEntry } from './passport/passport'
import { rememberEntry } from './passport/passportCache'
import { useGameActivity, useGameCatalog } from './useGameActivities'

export type GameActivityPageState =
  | { status: 'loading' }
  | { status: 'found'; activity: GameActivity }
  | { status: 'not_found' }
  | { status: 'error' }
  | { status: 'needs_network' }

type Sources = {
  slug: string | null
  loader: GameActivityLoaderPayload
  catalog: { data: GameActivity[] | undefined; isPending: boolean; isError: boolean }
  allowWorksheetLoader?: boolean
  detail: { data: GameActivity | null | undefined; isPending: boolean; isFetching?: boolean; isPaused?: boolean; error?: unknown }
}

/**
 * Карточка списка (уже дополненная двойником из манифеста) плюс то, что несёт только деталь:
 * содержание раунда и привязки. Нет записи в списке — сама деталь.
 */
function withDetail(listed: GameActivity | undefined, detail: GameActivity | null): GameActivity | null {
  if (!listed) return detail
  if (!detail) return listed
  return { ...listed, payload: detail.payload, bindings: detail.bindings ?? listed.bindings, sheetCount: listed.sheetCount ?? detail.sheetCount }
}

/**
 * Что показывает страница `/games/<slug>` (#4272). Маркер loader'а «не найдено» решает сразу;
 * `null` от loader'а ничего не решает. Данные клиента (список и деталь на языке интерфейса)
 * сильнее данных loader'а; пока их нет, страница стоит на занятии из loader'а — так же, как
 * в серверном HTML. «Не найдено» — когда оба источника ответили и занятия нет ни в одном.
 */
export function resolveGameActivityPage({ slug, loader, catalog, detail, allowWorksheetLoader = true }: Sources): GameActivityPageState {
  if (!slug || isGameActivityNotFound(loader)) return { status: 'not_found' }
  const listed = catalog.data?.find(activity => activity.id === slug)
  const fromLoader = loader?.kind === 'activity' && loader.activity.id === slug ? loader.activity : null
  // A worksheet is a print document tied to a public source, not a pinned round.
  // A stale list card or previous release must never restore a withdrawn PDF.
  if ([listed, fromLoader, detail.data].some(activity => activity?.kind === 'worksheet')) {
    if (detail.error) return { status: isNotFoundError(detail.error) ? 'not_found' : 'error' }
    if (detail.isPaused) return { status: 'error' }
    if (detail.isPending || detail.isFetching) return allowWorksheetLoader && !detail.data && fromLoader?.kind === 'worksheet'
      ? { status: 'found', activity: fromLoader } : { status: 'loading' }
    return detail.data?.kind === 'worksheet' ? { status: 'found', activity: detail.data } : { status: 'not_found' }
  }
  const missing = isNotFoundError(detail.error) || (detail.error as { status?: number } | null)?.status === 410
  // У мини-игры нет запасного файла. Механика, привязки и редакция берутся из одной детали.
  if (listed?.kind === 'mini-game' || detail.data?.kind === 'mini-game' || fromLoader?.kind === 'mini-game') {
    if (detail.data === null || missing) return { status: 'not_found' }
    const edition = detail.data ?? fromLoader
    if (edition?.id === slug && parseMiniGameEdition(edition)) return { status: 'found', activity: edition }
    if (detail.isPaused) return { status: 'error' }
    if (detail.isPending) return { status: 'loading' }
    return { status: detail.error ? 'error' : 'not_found' }
  }
  const activity = withDetail(listed, detail.data ?? null) ?? fromLoader
  if (activity) return { status: 'found', activity }
  if (catalog.isPending || detail.isPending) return { status: 'loading' }
  // Список не собрался ни из каталога, ни из манифеста — это сбой сети, а не «такой игры нет».
  if (catalog.isError || (detail.error && !missing)) return { status: 'error' }
  return { status: 'not_found' }
}

/**
 * Содержание, которое играет раунд, закреплено за показом страницы (#4306): происхождение,
 * редакция, файл выпуска, содержание детали и идентификатор манифеста — из первой записи
 * занятия. Источники отвечают в разное время и по-разному: деталь каталога, loader, список
 * (при таймауте каталога — только из манифеста). Позже пришедшая запись того же занятия
 * уточняет карточку (название, условия, привязки), но не меняет `gameEditionKey` и ключ
 * прогресса: иначе раунд перемонтировался бы и начинался заново. Новая редакция
 * подхватывается при следующем открытии страницы.
 */
export function keepGameContent(pinned: GameActivity | null, next: GameActivity): GameActivity {
  if (next.kind === 'worksheet') return next
  if (!pinned || pinned.id !== next.id || pinned.kind !== next.kind) return next
  if (pinned.kind === 'mini-game' && (pinned.engine !== next.engine || pinned.edition !== next.edition)) return pinned
  if (pinned.origin === next.origin && gameEditionKey(pinned) === gameEditionKey(next)) return next
  return {
    ...next,
    origin: pinned.origin,
    edition: pinned.edition,
    payloadUrl: pinned.payloadUrl,
    payload: pinned.payload,
    legacyId: pinned.legacyId,
  }
}

const worksheetServerOnline = () => true

export function useGameActivityPage(rawSlug: unknown, loader: GameActivityLoaderPayload) {
  const slug = parseGameActivitySlug(rawSlug)
  const client = useQueryClient()
  const locale = getActiveLocale()
  const known = Boolean(slug) && !isGameActivityNotFound(loader)
  const saved = useOfflineGames(undefined, slug ?? undefined)
  const catalog = useGameCatalog({
    enabled: !saved.offline,
    includeColoringSheets: known && !loader && slug?.startsWith('raskraska-') === true,
  })
  const shown = useRef<{ activity: GameActivity; saved: boolean } | null>(null)
  const worksheetOffline = useRef<{ slug: string; updatedAt: number } | null>(null)
  const webOnline = useSyncExternalStore(subscribeWorksheetOnline, worksheetOnline, worksheetServerOnline)
  const cached = slug ? client.getQueryState<GameActivity | null>(gameQueryKeys.activity(slug, locale)) : undefined
  if (worksheetOffline.current && worksheetOffline.current.slug !== slug) worksheetOffline.current = null
  const knownWorksheet = !!slug && (worksheetOffline.current?.slug === slug ||
    (loader?.kind === 'activity' && loader.activity.id === slug && loader.activity.kind === 'worksheet') ||
    (shown.current?.activity.id === slug && shown.current.activity.kind === 'worksheet') ||
    cached?.data?.kind === 'worksheet' || catalog.data?.some(game => game.id === slug && game.kind === 'worksheet'))
  const webWorksheetOffline = !webOnline && knownWorksheet
  if (webWorksheetOffline && slug) worksheetOffline.current = { slug, updatedAt: cached?.dataUpdatedAt ?? 0 }
  const detail = useGameActivity(known && !saved.offline && !webWorksheetOffline ? slug ?? undefined : undefined)
  // Re-enabling the exact detail query refetches (worksheet staleTime=0). Do not
  // expose the previous PDF during the reconnect render before that fetch settles.
  const offlineWorksheet = worksheetOffline.current
  const awaitingWorksheetReconnect = offlineWorksheet !== null && offlineWorksheet.slug === slug &&
    detail.dataUpdatedAt <= offlineWorksheet.updatedAt && !detail.error
  const seenOffline = useRef(false)
  useEffect(() => { if (saved.offline) seenOffline.current = true }, [saved.offline])
  const state = useMemo<GameActivityPageState>(() => {
    const previous = shown.current?.activity.id === slug ? shown.current : null
    if (webWorksheetOffline) return { status: 'needs_network' }
    if (awaitingWorksheetReconnect) return { status: 'loading' }
    if (saved.offline && slug) {
      // A printed worksheet is never a saved game or an active offline round.
      const fromLoader = loader?.kind === 'activity' && loader.activity.id === slug ? loader.activity : null
      if (previous?.activity.kind === 'worksheet' || fromLoader?.kind === 'worksheet' ||
        catalog.data?.some(game => game.id === slug && game.kind === 'worksheet')) return { status: 'needs_network' }
      if (saved.pending) return previous ? { status: 'found', activity: previous.activity } : { status: 'loading' }
      const activity = saved.activities.find(game => game.id === slug)
      const active = previous?.activity ?? catalog.data?.find(game => game.id === slug)
      if (active && hasCachedGameRound(client, active, locale) && (!activity || gameEditionKey(activity) !== gameEditionKey(active))) {
        return { status: 'found', activity: active }
      }
      return activity ? { status: 'found', activity } : { status: 'needs_network' }
    }
    const resolved = resolveGameActivityPage({
      slug: known ? slug : null,
      loader,
      allowWorksheetLoader: !seenOffline.current && worksheetOffline.current?.slug !== slug,
      catalog: { data: catalog.data, isPending: catalog.isPending, isError: catalog.isError },
      // Деталь отвечает 404 занятию только из манифеста: её ошибка не мешает списку решить.
      detail: { data: detail.data, isPending: known && detail.isPending && !detail.isError,
        isFetching: detail.isFetching, isPaused: detail.fetchStatus === 'paused', error: detail.error },
    })
    // Keep an active saved round mounted through reconnect while the catalog is still loading.
    if (previous?.saved && previous.activity.kind !== 'worksheet' && (resolved.status === 'loading' || resolved.status === 'error')) {
      return { status: 'found', activity: previous.activity }
    }
    return resolved.status === 'found' ? { status: 'found', activity: keepGameContent(previous?.activity ?? null, resolved.activity) } : resolved
  }, [client, locale, webWorksheetOffline, awaitingWorksheetReconnect, saved.offline, saved.pending, saved.activities, known, slug, loader, catalog.data, catalog.isPending, catalog.isError, detail.data, detail.isPending, detail.isError, detail.isFetching, detail.fetchStatus, detail.error])
  useEffect(() => {
    if (state.status === 'found') {
      if (shown.current?.activity !== state.activity) shown.current = { activity: state.activity, saved: saved.offline }
    } else {
      shown.current = null
    }
  }, [state, saved.offline])
  // До ответа клиента и без сети сохраняем данные loader или манифеста.
  // Ранее полученная деталь API сильнее обоих источников.
  useEffect(() => {
    if (detail.data || state.status !== 'found') return
    const activity = loader?.kind === 'activity' && loader.activity.id === slug ? loader.activity : state.activity
    if (!activity.bindings || activity.kind === 'worksheet') return
    const entry = passportEntry(activity)
    if (activity.kind !== 'route-tasks' || entry.stops.length) rememberEntry(gameProgressKey(activity), entry)
  }, [detail.data, loader, slug, state])
  const recommendationOnline = !saved.offline && webOnline
  // Prefer authoritative detail fields over a list/manifest twin, including
  // the age range and place binding, while keeping playback's pinned edition.
  const recommendationActivity = detail.data?.id === slug && detail.data?.origin === 'api' ? detail.data
    : loader?.kind === 'activity' && loader.activity.id === slug && loader.activity.origin === 'api' ? loader.activity : null
  const recommendationMetadataPending = recommendationOnline && !recommendationActivity && known
    && detail.isPending && !detail.isError && detail.fetchStatus !== 'paused'
  return { state, catalog: saved.offline ? saved.activities : catalog.data, recommendationOnline,
    recommendationActivity, recommendationMetadataPending,
    refetch: !saved.offline && (detail.isError || detail.fetchStatus === 'paused')
      ? () => { void detail.refetch?.(); catalog.refetch() } : catalog.refetch }
}
