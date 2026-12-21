import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef } from 'react'

import { getActiveLocale } from '@/i18n/format'
import { useOfflineGames } from '@/services/offline/useOfflineGames'
import { hasCachedGameRound } from './cachedGameRound'
import { gameEditionKey, gameProgressKey, type GameActivity } from './gameActivity'
import { parseGameActivitySlug } from './gameActivityAddress'
import { isGameActivityNotFound } from './gameActivityNotFound'
import type { GameActivityLoaderPayload } from './gameActivityRouteLoader'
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
  detail: { data: GameActivity | null | undefined; isPending: boolean }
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
export function resolveGameActivityPage({ slug, loader, catalog, detail }: Sources): GameActivityPageState {
  if (!slug || isGameActivityNotFound(loader)) return { status: 'not_found' }
  const listed = catalog.data?.find(activity => activity.id === slug)
  const fromLoader = loader?.kind === 'activity' && loader.activity.id === slug ? loader.activity : null
  const activity = withDetail(listed, detail.data ?? null) ?? fromLoader
  if (activity) return { status: 'found', activity }
  if (catalog.isPending || detail.isPending) return { status: 'loading' }
  // Список не собрался ни из каталога, ни из манифеста — это сбой сети, а не «такой игры нет».
  if (catalog.isError) return { status: 'error' }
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
  if (!pinned || pinned.id !== next.id || pinned.kind !== next.kind) return next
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
  const detail = useGameActivity(known && !saved.offline ? slug ?? undefined : undefined)
  const shown = useRef<{ activity: GameActivity; saved: boolean } | null>(null)
  const state = useMemo<GameActivityPageState>(() => {
    const previous = shown.current?.activity.id === slug ? shown.current : null
    if (saved.offline && slug) {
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
      catalog: { data: catalog.data, isPending: catalog.isPending, isError: catalog.isError },
      // Деталь отвечает 404 занятию только из манифеста: её ошибка не мешает списку решить.
      detail: { data: detail.data, isPending: known && detail.isPending && !detail.isError },
    })
    // Keep an active saved round mounted through reconnect while the catalog is still loading.
    if (previous?.saved && (resolved.status === 'loading' || resolved.status === 'error')) {
      return { status: 'found', activity: previous.activity }
    }
    return resolved.status === 'found' ? { status: 'found', activity: keepGameContent(previous?.activity ?? null, resolved.activity) } : resolved
  }, [client, locale, saved.offline, saved.pending, saved.activities, known, slug, loader, catalog.data, catalog.isPending, catalog.isError, detail.data, detail.isPending, detail.isError])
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
    if (!activity.bindings) return
    const entry = passportEntry(activity)
    if (activity.kind !== 'route-tasks' || entry.stops.length) rememberEntry(gameProgressKey(activity), entry)
  }, [detail.data, loader, slug, state])
  return { state, catalog: saved.offline ? saved.activities : catalog.data, refetch: catalog.refetch }
}
