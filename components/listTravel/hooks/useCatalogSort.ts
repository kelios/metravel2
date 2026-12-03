import { useCallback, useEffect, useMemo, useRef } from 'react'

import { queueAnalyticsEvent } from '@/utils/analytics'
import {
  DISTANCE_SORT_ID,
  RELEVANCE_SORT_ID,
  normalizeCatalogSortValue,
  rememberCatalogSort,
  resolveInitialCatalogSort,
} from '../utils/catalogSort'
import { getCatalogHeaderSortingOptions, getDistanceSortLabel, type DistanceSortLabelOrigin } from '../utils/sortings'

type UseCatalogSortOptions = {
  /** Публичный каталог (поиск, «Беларусь»); в своих поездках и экспорте — выкл. */
  enabled: boolean
  /** Запомненный выбор поднимается только после гидратации: статический HTML один на все сессии. */
  hydrationReady: boolean
  /** `sort` из адреса входа (чипы «выходного дня» приносят `distance`). */
  urlSort: string
  /** Текст запроса из адреса входа: у текстового поиска по умолчанию релевантность. */
  search: string
  /** Вход в каталог: меняется вместе с параметрами адреса. */
  entry: unknown
  /** Серверный список сортировок (опции фильтров; до их загрузки — пусто). */
  sortings?: Array<{ id?: unknown; name?: unknown }>
  /** Текущий `filter.sort`. */
  sortValue?: unknown
  onSelect: (field: string, value: unknown) => void
  /** #3567: точка отсчёта «Ближе…» — позиция, выбранный город или нет (сервер считает от Минска). */
  distanceOrigin?: DistanceSortLabelOrigin
}

const NOT_APPLIED = Symbol('catalog-sort-not-applied')

/**
 * #2903: явный выбор сортировки каталога — тулбар, шторка фильтров, снятие
 * чипа — запоминается на сессию и уходит событием `search_sort_change{sort}`.
 * Вход без `sort` в адресе и без текста поднимает запомненный выбор.
 * Переключатель в шапке берёт серверный список сортировок и тот же путь
 * `filter.sort` (без лишнего запроса).
 */
export function useCatalogSort({
  enabled,
  hydrationReady,
  urlSort,
  search,
  entry,
  sortings,
  sortValue: rawSortValue,
  onSelect,
  distanceOrigin,
}: UseCatalogSortOptions) {
  const appliedEntryRef = useRef<unknown>(NOT_APPLIED)

  useEffect(() => {
    if (!enabled || !hydrationReady || appliedEntryRef.current === entry) return
    appliedEntryRef.current = entry
    const initial = resolveInitialCatalogSort({ urlSort, search })
    if (initial) onSelect('sort', initial)
  }, [enabled, entry, hydrationReady, onSelect, search, urlSort])

  const handleFilterSelect = useCallback(
    (field: string, value: unknown) => {
      if (enabled && field === 'sort') {
        const sort = normalizeCatalogSortValue(value)
        rememberCatalogSort(sort)
        queueAnalyticsEvent('search_sort_change', {
          sort: sort || RELEVANCE_SORT_ID,
          source: 'travel_catalog',
        })
      }
      onSelect(field, value)
    },
    [enabled, onSelect],
  )

  const distanceKind = distanceOrigin?.kind ?? null
  const distanceCity = distanceOrigin?.kind === 'city' ? distanceOrigin.name : ''
  const sortOptions = useMemo(() => {
    const options = getCatalogHeaderSortingOptions(sortings ?? [], { includeProximity: enabled })
    if (!enabled) return options
    const origin: DistanceSortLabelOrigin =
      distanceKind === 'city' ? { kind: 'city', name: distanceCity } : distanceKind === 'user' ? { kind: 'user' } : null
    const distanceLabel = getDistanceSortLabel(origin)
    return options.map((option) => (option.id === DISTANCE_SORT_ID ? { ...option, name: distanceLabel } : option))
  }, [distanceCity, distanceKind, enabled, sortings])
  const sortValue = typeof rawSortValue === 'string' ? rawSortValue : ''
  const handleSortChange = useCallback(
    (id: string) => handleFilterSelect('sort', sortValue === id ? '' : id),
    [handleFilterSelect, sortValue],
  )

  return { handleFilterSelect, handleSortChange, sortOptions, sortValue }
}
