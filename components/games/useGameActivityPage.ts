import { useMemo } from 'react'

import type { GameActivity } from './gameActivity'
import { parseGameActivitySlug } from './gameActivityAddress'
import { isGameActivityNotFound } from './gameActivityNotFound'
import type { GameActivityLoaderPayload } from './gameActivityRouteLoader'
import { useGameActivity, useGameCatalog } from './useGameActivities'

export type GameActivityPageState =
  | { status: 'loading' }
  | { status: 'found'; activity: GameActivity }
  | { status: 'not_found' }
  | { status: 'error' }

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

export function useGameActivityPage(rawSlug: unknown, loader: GameActivityLoaderPayload) {
  const slug = parseGameActivitySlug(rawSlug)
  const known = Boolean(slug) && !isGameActivityNotFound(loader)
  const catalog = useGameCatalog()
  const detail = useGameActivity(known ? slug ?? undefined : undefined)
  const state = useMemo(() => resolveGameActivityPage({
    slug: known ? slug : null,
    loader,
    catalog: { data: catalog.data, isPending: catalog.isPending, isError: catalog.isError },
    // Деталь отвечает 404 занятию только из манифеста: её ошибка не мешает списку решить.
    detail: { data: detail.data, isPending: known && detail.isPending && !detail.isError },
  }), [known, slug, loader, catalog.data, catalog.isPending, catalog.isError, detail.data, detail.isPending, detail.isError])
  return { state, catalog: catalog.data, refetch: catalog.refetch }
}
