import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { useQueryOwner } from '@/hooks/useQueryOwner'
import { isProfileTravelTab } from './profileTabGroups'
import type { OwnTravelFilterProps } from './OwnTravelFilters'
import type { ProfileTabKey } from '@/components/profile/ProfileTabs'
import { useMyTravels, type UseMyTravelsResult } from '@/hooks/useMyTravels'
import type { Travel } from '@/types/types'
import {
  DRAFT_PUBLICATION_STATUSES,
  PUBLISHED_PUBLICATION_STATUSES,
} from '@/utils/travelPublicationStatus'

type UseProfileTravelTabListInput = {
  activeTab: ProfileTabKey
  userId?: string | null
  perPage: number
  allowSearch?: boolean
  /** Общий список автора: источник для всех вкладок, кроме срезов по статусу. */
  allTravels: UseMyTravelsResult
  /** Счётчики профиля живут в общем списке — после удаления в срезе он устарел. */
  onAfterRemove: (afterDelete?: boolean) => void
}

export type ProfileTravelListSource = {
  controls: OwnTravelFilterProps | null
  searchingTitle: boolean
  isFiltered: boolean
  travels: Travel[]
  isLoading: boolean
  isLoadingMore: boolean
  hasMore: boolean
  error: string | null
  nextPageError: string | null
  retryNextPage: () => Promise<void>
  removingTravelId: number | null
  reload: () => Promise<void>
  loadMore: () => Promise<void>
  remove: (travelId: number) => Promise<void>
}

const isBlank = (value: string) => !value
const titleKey = (value: string) => value.trim().normalize('NFC').replace(/\s+/g, ' ').toLowerCase()
const isStatusTab = (tab: ProfileTabKey) => tab === 'publishedTravels' || tab === 'draftTravels'

// #1833: вкладки «Опубл.» и «Черновики» были клиентским срезом общего списка, и
// ради полноты фильтра профиль догружал весь каталог автора (365 маршрутов —
// ~18 запросов подряд). Теперь у каждой из них свой пагинированный запрос с
// `where.publication_status`, а общий список остаётся тем вкладкам, которым он
// действительно нужен целиком: «Страны», «Карта», метрики и счётчики.
export function useProfileTravelTabList({
  activeTab,
  userId,
  perPage,
  allowSearch = true,
  allTravels,
  onAfterRemove,
}: UseProfileTravelTabListInput): ProfileTravelListSource {
  // Свой экземпляр на каждый статус, а не один с меняющимся фильтром: иначе
  // переключение вкладок туда-обратно каждый раз перезапрашивало бы страницу 1,
  // а между сменой фильтра и загрузкой на экране был бы чужой срез.
  const published = useMyTravels({
    userId,
    perPage,
    includeDrafts: true,
    publicationStatus: PUBLISHED_PUBLICATION_STATUSES,
  })
  const drafts = useMyTravels({
    userId,
    perPage,
    includeDrafts: true,
    publicationStatus: DRAFT_PUBLICATION_STATUSES,
  })

  const viewer = useQueryOwner()
  const owner = userId && viewer === userId ? userId : null
  const [filters, setFilters] = useState({ owner, text: '', recent: false })
  if (filters.owner !== owner) setFilters({ owner, text: '', recent: false })
  const { text, recent } = filters.owner === owner ? filters : { text: '', recent: false }
  const visible = Boolean(allowSearch && owner && isProfileTravelTab(activeTab))
  const controls = useMemo<OwnTravelFilterProps | null>(() => visible ? {
    text,
    recent,
    onChangeText: value => setFilters({ owner, text: value, recent }),
    onToggleRecent: () => setFilters({ owner, text, recent: !recent }),
    onReset: () => setFilters({ owner, text: '', recent: false }),
  } : null, [visible, owner, text, recent])

  const input = visible ? text.trim() : ''
  const settled = useDebouncedValue(input, 300, isBlank)
  const pending = input !== settled
  const selecting = visible && Boolean(input || recent)
  const ready = selecting && !pending
  const status = activeTab === 'publishedTravels' ? PUBLISHED_PUBLICATION_STATUSES
    : activeTab === 'draftTravels' ? DRAFT_PUBLICATION_STATUSES : undefined
  // Keep the ordinary tab observers and the profile totals independent of search.
  const selection = useMyTravels({
    userId: ready ? owner : null,
    perPage,
    includeDrafts: true,
    publicationStatus: ready ? status : undefined,
    query: ready && input ? input : undefined,
    sort: ready && recent ? 'updated_desc' : undefined,
    probeDraftsCount: false,
  })
  const loadSelection = selection.load
  const [deletionRevision, setDeletionRevision] = useState(0)
  const appliedRevision = useRef(0)

  const filtered = activeTab === 'publishedTravels'
    ? published
    : activeTab === 'draftTravels'
      ? drafts
      : null

  const loadedTabsRef = useRef<Set<ProfileTabKey>>(new Set())
  // Смена пользователя обнуляет память о загруженных вкладках раньше, чем
  // сработает загрузчик ниже: у нового аккаунта свои срезы.
  useEffect(() => {
    loadedTabsRef.current = new Set()
  }, [userId])

  const loadPublished = published.load
  const loadDrafts = drafts.load
  useEffect(() => {
    // После DELETE обновляем текущую выборку, даже если за время операции
    // пользователь успел переключить вкладку, поиск или сортировку.
    const afterDelete = appliedRevision.current !== deletionRevision
    appliedRevision.current = deletionRevision
    if (ready) {
      void loadSelection({ afterDelete })
      return
    }
    // Срез читается по первому открытию своей вкладки: возврат на уже открытую
    // не должен стоить ещё одного запроса. Ретрай после ошибки идёт мимо guard
    // через reload, как и у общего списка.
    if (selecting || !userId || !isStatusTab(activeTab)) return
    if (loadedTabsRef.current.has(activeTab)) return
    loadedTabsRef.current.add(activeTab)
    const loadStatus = activeTab === 'publishedTravels' ? loadPublished : loadDrafts
    void loadStatus({ afterDelete })
  }, [activeTab, loadDrafts, loadPublished, loadSelection, ready, selecting, userId, deletionRevision])

  // Удаление принадлежит постоянному источнику владельца. Смена строки
  // поиска уничтожает временную выборку, но не прерывает отправленный DELETE.
  const base = filtered ?? allTravels
  const source = selecting ? selection : base
  const removingTravelId = drafts.removingTravelId ?? published.removingTravelId ?? allTravels.removingTravelId
  const activeStatusTab = !selecting && filtered ? activeTab : null
  // Catalog search also matches descriptions. Keep the server cursor intact,
  // but do not stop at an intermediate page containing no matching titles.
  const needle = titleKey(input)
  const matches = useCallback((travel: Travel) => travel.id !== removingTravelId &&
    (!needle || titleKey(travel.name ?? '').includes(needle)), [needle, removingTravelId])
  const travels = useMemo(() => needle || removingTravelId != null ? source.myTravels.filter(matches) : source.myTravels,
    [matches, needle, removingTravelId, source.myTravels])
  const skipPage = Boolean(ready && needle && source.hasMore && source.lastPageItems &&
    !source.lastPageItems.some(matches) && !source.error && !source.nextPageError && removingTravelId == null)
  const { loadMore, isLoading, isLoadingMore, lastPageItems, retryNextPage } = source
  useEffect(() => {
    if (skipPage && !isLoading && !isLoadingMore) void loadMore()
  }, [skipPage, isLoading, isLoadingMore, lastPageItems, loadMore])
  const emptyPageError = travels.length === 0 && needle ? source.nextPageError : null
  const loadSource = source.load
  const removeFromSource = base.remove

  // Данные профиля изменились — соседний срез о них не знает и показал бы
  // удалённый или устаревший маршрут. Активный перечитывается тут же, поэтому
  // остаётся отмеченным загруженным.
  const markOtherTabsStale = useCallback(() => {
    loadedTabsRef.current = new Set(activeStatusTab ? [activeStatusTab] : [])
  }, [activeStatusTab])

  const reload = useCallback(async () => {
    if (emptyPageError) return retryNextPage()
    markOtherTabsStale()
    if (selecting) onAfterRemove()
    await loadSource()
  }, [emptyPageError, retryNextPage, loadSource, markOtherTabsStale, onAfterRemove, selecting])

  const remove = useCallback(async (travelId: number) => {
    const removed = await removeFromSource(travelId)
    if (!removed) return
    loadedTabsRef.current = new Set(isStatusTab(activeTab) ? [activeTab] : [])
    if (isStatusTab(activeTab)) onAfterRemove(true)
    setDeletionRevision(revision => revision + 1)
  }, [activeTab, onAfterRemove, removeFromSource])

  return {
    controls,
    searchingTitle: Boolean(needle),
    isFiltered: selecting || activeStatusTab !== null || removingTravelId != null,
    travels,
    isLoading: pending || isLoading || (!travels.length && (skipPage || isLoadingMore)),
    isLoadingMore: source.isLoadingMore,
    hasMore: source.hasMore,
    error: source.error ?? emptyPageError,
    nextPageError: source.nextPageError,
    retryNextPage,
    removingTravelId,
    reload,
    loadMore: source.loadMore,
    remove,
  }
}
