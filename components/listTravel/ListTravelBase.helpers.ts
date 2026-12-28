import { catalogRadiusLabel } from '@/utils/catalogCityRadiusLabels'
import { verifiedTrackOptions } from '@/utils/catalogVerifiedTrackLabels'
import { durationRangeOptions } from '@/utils/catalogDurationRangeLabels'
import { contentLocaleFilterOptions } from '@/utils/contentLocaleFilter'
import type { InfiniteData, QueryClient } from '@tanstack/react-query'
import type { Travel } from '@/types/types'
import { queryKeys } from '@/api/queryKeys'
import type { FilterOptions, FilterState } from './utils/listTravelTypes'
import { getQuickFilterLabel, isQuickFilterActive, isQuickFilterDuration, normalizeQuickFilters } from './utils/quickFilters'
import { getModernFiltersActiveCount } from './filters/filterSelectionDefaults'
import { translate as i18nT } from '@/i18n'


type TravelListPage = {
  data?: Travel[]
  items?: Travel[]
  total?: number | string
  count?: number | string
}

type InfiniteTravelsData = InfiniteData<TravelListPage>

const isInfiniteTravelsData = (value: unknown): value is InfiniteTravelsData =>
  !!value &&
  typeof value === 'object' &&
  Array.isArray((value as { pages?: unknown }).pages)

export type ActiveConditionChip = {
  key: string
  filterKey?: keyof FilterState
  label: string
  onRemove: () => void
}

export type EmptyStateMessage =
  | {
      icon: string
      title: string
      description: string
      variant: 'empty'
      action?: { label: string; onPress: () => void }
    }
  | {
      icon: string
      title: string
      description: string
      variant: 'search'
      suggestions: string[]
      /** #2895: under the message, popular routes keep an empty site search from being a dead end. */
      popularFallback?: boolean
    }

export const normalizeNamedOptions = (items: unknown): Array<{ id: string; name: string }> => {
  if (!Array.isArray(items)) return []
  return items
    .map((item) => {
      if (typeof item === 'string' || typeof item === 'number') {
        const value = String(item)
        return { id: value, name: value }
      }
      if (item && typeof item === 'object') {
        const record = item as Record<string, unknown>
        const rawId = record.id
        const rawName = record.name
        if ((typeof rawId === 'string' || typeof rawId === 'number') && typeof rawName === 'string') {
          return { id: String(rawId), name: rawName }
        }
      }
      return null
    })
    .filter((item): item is { id: string; name: string } => item !== null)
}

export const normalizeCountryOptions = (items: unknown): Array<{ country_id?: number; id?: string | number; title_ru?: string; name?: string; country_code?: string }> => {
  if (!Array.isArray(items)) return []
  return items
    .map((item) => {
      if (typeof item === 'string' || typeof item === 'number') {
        const value = String(item)
        return {
          id: value,
          name: value,
          title_ru: value,
        }
      }
      if (item && typeof item === 'object') {
        const record = item as Record<string, unknown>
        const countryId = typeof record.country_id === 'number' ? record.country_id : undefined
        const id = typeof record.id === 'string' || typeof record.id === 'number' ? record.id : undefined
        const titleRu = typeof record.title_ru === 'string' ? record.title_ru : undefined
        const name = typeof record.name === 'string' ? record.name : undefined
        const countryCode = typeof record.country_code === 'string' && /^[a-z]{2}$/i.test(record.country_code.trim())
          ? record.country_code.trim().toUpperCase()
          : undefined
        if (countryId !== undefined || id !== undefined || titleRu || name) {
          return { country_id: countryId, id, title_ru: titleRu, name, country_code: countryCode }
        }
      }
      return null
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
}

export const normalizeFilterOptions = (rawOptions: any, includeChildren = false): FilterOptions | undefined => {
  if (!rawOptions) return undefined
  const companions = normalizeNamedOptions(rawOptions.companions)

  return {
    countries: normalizeCountryOptions(rawOptions.countries),
    categories: normalizeNamedOptions(rawOptions.categories),
    transports: normalizeNamedOptions(rawOptions.transports),
    categoryTravelAddress: normalizeNamedOptions(rawOptions.categoryTravelAddress),
    companions,
    complexity: normalizeNamedOptions(rawOptions.complexity),
    month: normalizeNamedOptions(rawOptions.month),
    over_nights_stay: normalizeNamedOptions(rawOptions.over_nights_stay),
    quick_filters: normalizeQuickFilters(rawOptions.quick_filters, includeChildren ? companions : undefined),
    sortings: rawOptions.sortings || [],
  }
}

export const removeTravelFromInfiniteTravelsCache = (
  queryClient: Pick<QueryClient, 'setQueriesData'>,
  travelId: number
) => {
  queryClient.setQueriesData({ queryKey: queryKeys.travels() }, (oldData: unknown) => {
    if (!isInfiniteTravelsData(oldData)) {
      return oldData
    }

    let removed = false
    const pages = oldData.pages.map((page) => {
      if (!page || typeof page !== 'object') {
        return page
      }

      const nextPage: TravelListPage = { ...page }
      const previousDataLength = Array.isArray(nextPage.data) ? nextPage.data.length : null
      const previousItemsLength = Array.isArray(nextPage.items) ? nextPage.items.length : null

      if (Array.isArray(nextPage.data)) {
        nextPage.data = nextPage.data.filter((item) => Number(item?.id) !== travelId)
      }

      if (Array.isArray(nextPage.items)) {
        nextPage.items = nextPage.items.filter((item) => Number(item?.id) !== travelId)
      }

      const dataRemoved = previousDataLength !== null && nextPage.data?.length !== previousDataLength
      const itemsRemoved = previousItemsLength !== null && nextPage.items?.length !== previousItemsLength

      if (!dataRemoved && !itemsRemoved) {
        return page
      }

      removed = true

      if (typeof nextPage.total === 'number') {
        nextPage.total = Math.max(0, nextPage.total - 1)
      } else if (typeof nextPage.total !== 'undefined') {
        const parsedTotal = Number(nextPage.total)
        nextPage.total = Number.isFinite(parsedTotal) ? Math.max(0, parsedTotal - 1) : nextPage.total
      }

      if (typeof nextPage.count === 'number') {
        nextPage.count = Math.max(0, nextPage.count - 1)
      } else if (typeof nextPage.count !== 'undefined') {
        const parsedCount = Number(nextPage.count)
        nextPage.count = Number.isFinite(parsedCount) ? Math.max(0, parsedCount - 1) : nextPage.count
      }

      return nextPage
    })

    if (!removed) {
      return oldData
    }

    return {
      ...oldData,
      pages,
    }
  })
}

const includesLocalizedErrorToken = (
  message: string,
  key: Parameters<typeof i18nT>[0],
): boolean =>
  i18nT(key)
    .split('|')
    .map((token) => token.trim().toLocaleLowerCase())
    .filter(Boolean)
    .some((token) => message.includes(token))

export const isTravelAlreadyDeletedError = (error: unknown): boolean => {
  const errorStatus =
    error && typeof error === 'object' && 'status' in error
      ? Number((error as { status?: unknown }).status)
      : null
  const errorMessageText =
    error instanceof Error ? error.message.toLowerCase() : String(error || '').toLowerCase()
  return (
    errorStatus === 404 ||
    errorMessageText.includes('404') ||
    errorMessageText.includes('not found') ||
    includesLocalizedErrorToken(
      errorMessageText,
      'travel:components.listTravel.ListTravelBaseHelpers.notFoundErrorTokens',
    )
  )
}

export const describeTravelDeleteError = (
  error: unknown,
): { errorMessage: string; errorDetails: string } => {
  let errorMessage = i18nT('travel:components.listTravel.ListTravelBase_helpers.ne_udalos_udalit_puteshestvie_4a44f6e4')
  let errorDetails = i18nT('travel:components.listTravel.ListTravelBase_helpers.poprobuyte_pozzhe_c8da8052')

  if (error instanceof Error) {
    const normalizedMessage = error.message.toLocaleLowerCase()
    if (normalizedMessage.includes('timeout') || includesLocalizedErrorToken(normalizedMessage, 'travel:components.listTravel.ListTravelBaseHelpers.timeoutErrorTokens')) {
      errorMessage = i18nT('travel:components.listTravel.ListTravelBaseHelpers.timeoutTitle')
      errorDetails = i18nT('travel:components.listTravel.ListTravelBaseHelpers.connectionDetails')
    } else if (normalizedMessage.includes('network') || includesLocalizedErrorToken(normalizedMessage, 'travel:components.listTravel.ListTravelBaseHelpers.networkErrorTokens')) {
      errorMessage = i18nT('travel:components.listTravel.ListTravelBaseHelpers.networkTitle')
      errorDetails = i18nT('travel:components.listTravel.ListTravelBaseHelpers.connectionDetails')
    } else if (normalizedMessage.includes('404') || includesLocalizedErrorToken(normalizedMessage, 'travel:components.listTravel.ListTravelBaseHelpers.notFoundErrorTokens')) {
      errorMessage = i18nT('travel:components.listTravel.ListTravelBaseHelpers.notFoundTitle')
      errorDetails = i18nT('travel:components.listTravel.ListTravelBaseHelpers.notFoundDetails')
    } else if (normalizedMessage.includes('403') || includesLocalizedErrorToken(normalizedMessage, 'travel:components.listTravel.ListTravelBaseHelpers.accessErrorTokens')) {
      errorMessage = i18nT('travel:components.listTravel.ListTravelBaseHelpers.accessTitle')
      errorDetails = i18nT('travel:components.listTravel.ListTravelBaseHelpers.accessDetails')
    } else {
      errorDetails = error.message
    }
  }

  return { errorMessage, errorDetails }
}

export const getOptionName = (
  options:
    | Array<{ id?: string | number; country_id?: string | number; name?: string; title_ru?: string }>
    | undefined,
  value: string | number,
) => {
  const normalizedValue = String(value)
  const match = options?.find((option) => {
    const optionId = option.country_id ?? option.id
    return optionId != null && String(optionId) === normalizedValue
  })

  return match?.title_ru || match?.name || ''
}

export const summarizeFilterValues = (
  title: string,
  values: Array<string | number> | undefined,
  options?: Array<{ id?: string | number; country_id?: string | number; name?: string; title_ru?: string }>,
  optionsOverride: { includeTitle?: boolean } = {},
) => {
  if (!values?.length) return null

  const labels = values.map((value) => getOptionName(options, value)).filter(Boolean)
  if (!labels.length) return null

  const shownLabels = labels.slice(0, 2).join(', ')
  const extraCount = labels.length - 2
  const suffix = `${shownLabels}${extraCount > 0 ? ` +${extraCount}` : ''}`

  return optionsOverride.includeTitle === false ? suffix : `${title}: ${suffix}`
}

const CHIP_FILTER_KEYS = [
  'countries', 'categories', 'categoryTravelAddress', 'transports', 'companions', 'complexity',
  'month', 'over_nights_stay', 'content_locale', 'duration_range', 'has_verified_track', 'duration', 'without_car', 'year', 'draftsOnly', 'publishedOnly',
  'allAuthorsUnpublishedOnly', 'max_distance_km', 'radius_origin',
] as const satisfies readonly (keyof FilterState)[]
const CHIP_OPTION_KEYS = ['countries', 'categories', 'categoryTravelAddress', 'transports',
  'companions', 'complexity', 'month', 'over_nights_stay', 'quick_filters'] as const satisfies readonly (keyof FilterOptions)[]

type ChipFilterInput = Pick<FilterState, typeof CHIP_FILTER_KEYS[number]>
type ChipOptionInput = Pick<FilterOptions, typeof CHIP_OPTION_KEYS[number]>
type ChipDescriptorInput = { debSearch: string; filter: ChipFilterInput; options?: ChipOptionInput; locale: unknown }
type ActiveConditionDescriptor = Omit<ActiveConditionChip, 'onRemove'> & {
  remove: { key: string; value?: unknown }
}

const selectDescriptors = ({
  debSearch,
  filter,
  options,
}: {
  debSearch: string
  filter: ChipFilterInput
  options?: ChipOptionInput
}): ActiveConditionDescriptor[] => {
  const chips: ActiveConditionDescriptor[] = []
  const addArrayChip = (
    key: keyof FilterState,
    title: string,
    values: Array<string | number> | undefined,
    optionList?: Array<{ id?: string | number; country_id?: string | number; name?: string; title_ru?: string }>,
    optionsOverride?: { includeTitle?: boolean },
  ) => {
    const label = summarizeFilterValues(title, values, optionList, optionsOverride)
    if (!label) return
    chips.push({
      key: String(key),
      label,
      remove: { key: String(key) },
    })
  }

  if (debSearch.trim()) {
    chips.push({
      key: 'search',
      label: i18nT('travel:components.listTravel.ListTravelBase_helpers.poisk_value1_698bdda2', { value1: debSearch.trim() }),
      remove: { key: 'search' },
    })
  }

  // #3918: сортировка — не условие отбора, её показывает и меняет переключатель
  // в тулбаре; отдельный чип «Сортировка: …» дублировал его рядом с ним.

  addArrayChip('countries', i18nT('travel:components.listTravel.ListTravelBase_helpers.strany_66fde7cb'), filter.countries, options?.countries)
  addArrayChip('categories', i18nT('travel:components.listTravel.ListTravelBase_helpers.kategorii_bfc0cf0b'), filter.categories, options?.categories)
  addArrayChip('categoryTravelAddress', i18nT('travel:components.listTravel.ListTravelBase_helpers.chto_posmotret_5c23fb65'), filter.categoryTravelAddress, options?.categoryTravelAddress, {
    includeTitle: false,
  })
  addArrayChip('transports', i18nT('travel:components.listTravel.ListTravelBase_helpers.transport_4e9bce69'), filter.transports, options?.transports)
  const children = options?.quick_filters?.find(preset => preset.id === 'with_children')
  const companionTitle = i18nT('travel:components.listTravel.ListTravelBase_helpers.sputniki_0b9def2a')
  if (children?.where.kind === 'ids' && isQuickFilterActive(filter, children)) {
    const ages = children.where.ids
    const others = filter.companions?.filter(id => !ages.includes(Number(id)))
    chips.push({ key: 'companions:children', filterKey: 'companions', label: getQuickFilterLabel(children.id),
      remove: { key: 'companions', value: others?.length ? others : undefined } })
    const label = summarizeFilterValues(companionTitle, others, options?.companions)
    if (label) chips.push({ key: 'companions', label, remove: { key: 'companions', value: ages } })
  } else {
    addArrayChip('companions', companionTitle, filter.companions, options?.companions)
  }
  addArrayChip('complexity', i18nT('travel:components.listTravel.ListTravelBase_helpers.slozhnost_91d3c863'), filter.complexity, options?.complexity)
  addArrayChip('month', i18nT('travel:components.listTravel.ListTravelBase_helpers.mesyats_4afe8979'), filter.month, options?.month)
  if (filter.max_distance_km && filter.radius_origin) chips.push({ key: 'max_distance_km', label: catalogRadiusLabel(filter.max_distance_km), remove: { key: 'max_distance_km' } })
  const trackOption = verifiedTrackOptions().find(option => option.id === filter.has_verified_track)
  if (trackOption) chips.push({key:'has_verified_track',label:trackOption.name,remove:{key:'has_verified_track'}})
  addArrayChip('duration_range', i18nT('travel:components.listTravel.utils.filterGroups.durationRange'), filter.duration_range, durationRangeOptions())
  addArrayChip('content_locale', i18nT('travel:components.listTravel.utils.filterGroups.contentLanguage'), filter.content_locale, contentLocaleFilterOptions())
  addArrayChip('over_nights_stay', i18nT('travel:components.listTravel.ListTravelBase_helpers.nochleg_7fd93f36'), filter.over_nights_stay, options?.over_nights_stay)

  // #3576: условия быстрых чипов называются так же, как сами чипы.
  const durations = Array.isArray(filter.duration) ? [...new Set(filter.duration.filter(isQuickFilterDuration))] : []
  for (const duration of durations) {
    const remaining = durations.filter((value) => value !== duration)
    chips.push({
      key: `duration:${duration}`,
      filterKey: 'duration',
      label: getQuickFilterLabel(duration),
      remove: { key: 'duration', value: remaining.length ? remaining : undefined },
    })
  }

  if (filter.without_car === true) {
    chips.push({
      key: 'without_car',
      label: getQuickFilterLabel('without_car'),
      remove: { key: 'without_car' },
    })
  }

  if (filter.year) {
    chips.push({
      key: 'year',
      label: i18nT('travel:components.listTravel.ListTravelBase_helpers.god_value1_cd0926cd', { value1: filter.year }),
      remove: { key: 'year' },
    })
  }

  if (filter.draftsOnly === true) {
    chips.push({
      key: 'draftsOnly',
      label: i18nT('travel:components.listTravel.ListTravelBase_helpers.chernoviki_18f19ca2'),
      remove: { key: 'draftsOnly' },
    })
  }

  if (filter.publishedOnly === true) {
    chips.push({
      key: 'publishedOnly',
      label: i18nT('travel:components.listTravel.ListTravelBase_helpers.opublikovannye_b91561a1'),
      remove: { key: 'publishedOnly' },
    })
  }

  if (filter.allAuthorsUnpublishedOnly === true) {
    chips.push({
      key: 'allAuthorsUnpublishedOnly',
      label: i18nT('travel:components.listTravel.ModernFilters.status.allAuthorsUnpublishedOnly'),
      remove: { key: 'allAuthorsUnpublishedOnly' },
    })
  }

  return chips
}

/** One memoized selector per mounted list: inert changes to sort/moderation or
 * wrapper identity cannot invalidate descriptors. Full hook dependencies remain
 * declared, so no captured option/filter field is silently stale. */
export function createActiveConditionSelector() {
  let previous: ChipDescriptorInput | undefined
  let descriptors: ActiveConditionDescriptor[] = []
  return (input: ChipDescriptorInput): ActiveConditionDescriptor[] => {
    if (previous && previous.debSearch === input.debSearch && previous.locale === input.locale &&
        CHIP_FILTER_KEYS.every(key => previous?.filter[key] === input.filter[key]) &&
        CHIP_OPTION_KEYS.every(key => previous?.options?.[key] === input.options?.[key])) {
      return descriptors
    }
    previous = input
    descriptors = selectDescriptors(input)
    return descriptors
  }
}

export function attachActiveConditionActions(
  descriptors: readonly ActiveConditionDescriptor[],
  onSelect: (key: string, value: unknown) => void,
  setSearch: (value: string) => void,
): ActiveConditionChip[] {
  return descriptors.map(({ remove, ...chip }) => ({
    ...chip,
    onRemove: () => remove.key === 'search' ? setSearch('') : onSelect(remove.key, remove.value),
  }))
}

/** The search input already exposes/removes its text; reserve the first
 * confirmed-empty web viewport for recovery, not a second copy of the query.
 * Compact site search keeps its existing behavior in every state. */
export const getVisibleActiveConditionChips = (chips: ActiveConditionChip[], {
  isSiteSearch, isWeb, compact, showEmptyState, isError,
}: { isSiteSearch: boolean; isWeb: boolean; compact: boolean; showEmptyState: boolean; isError: boolean }): ActiveConditionChip[] => {
  if (!isSiteSearch || (!compact && !(isWeb && showEmptyState && !isError))) return chips
  return chips.filter(({ key }) => key !== 'search')
}

/** Compatibility wrapper for non-hook callers. UI attaches current actions
 * separately to the memoized immutable descriptors. */
export const buildActiveConditionChips = ({ onSelect, setSearch, ...input }: {
  debSearch: string
  filter: FilterState
  options?: FilterOptions
  onSelect: (key: string, value: unknown) => void
  setSearch: (value: string) => void
}): ActiveConditionChip[] => attachActiveConditionActions(selectDescriptors(input), onSelect, setSearch)

export const buildEmptyStateMessage = ({
  showEmptyState,
  filter,
  options,
  debSearch,
  isMeTravel,
  showPopularFallback = false,
  onCreateTravel,
}: {
  showEmptyState: boolean
  filter: FilterState
  options?: FilterOptions
  debSearch: string
  isMeTravel: boolean
  showPopularFallback?: boolean
  onCreateTravel: () => void
}): EmptyStateMessage | null => {
  if (!showEmptyState) return null

  const activeFilters: string[] = []

  const countryNames = summarizeFilterValues('', filter.countries, options?.countries, { includeTitle: false })
  if (countryNames) {
    activeFilters.push(i18nT('travel:components.listTravel.ListTravelBaseHelpers.countriesEmptyFilter', { value1: countryNames }))
  }

  // Определяем активные фильтры - оптимизированная версия с проверками типов
  if (Array.isArray(filter.categories) && filter.categories.length > 0) {
    const categoryNames = (options?.categories || [])
      .filter((cat: any) => cat?.name && filter.categories?.includes(cat.id))
      .map((cat: any) => cat.name)
      .slice(0, 2)
    if (categoryNames.length > 0) {
      activeFilters.push(categoryNames.length < filter.categories.length ? i18nT('travel:components.listTravel.ListTravelBase_helpers.kategorii_value1_value2_f79c6656WithOthers', { value1: categoryNames.join('", "') }) : i18nT('travel:components.listTravel.ListTravelBase_helpers.kategorii_value1_value2_f79c6656', { value1: categoryNames.join('", "'), value2: '' }))
    }
  }

  if (Array.isArray(filter.transports) && filter.transports.length > 0 && options?.transports) {
    const transportNames = (options.transports || [])
      .filter((t: any) => t?.name && filter.transports?.some((fid: any) => String(fid) === String(t.id)))
      .map((t: any) => t.name)
      .slice(0, 2)
    if (transportNames.length > 0) {
      activeFilters.push(transportNames.length < filter.transports.length ? i18nT('travel:components.listTravel.ListTravelBase_helpers.transport_value1_value2_6990bba2WithOthers', { value1: transportNames.join('", "') }) : i18nT('travel:components.listTravel.ListTravelBase_helpers.transport_value1_value2_6990bba2', { value1: transportNames.join('", "'), value2: '' }))
    }
  }

  if (Array.isArray(filter.categoryTravelAddress) && filter.categoryTravelAddress.length > 0 && options?.categoryTravelAddress) {
    const objectNames = (options.categoryTravelAddress || [])
      .filter((obj: any) => obj?.name && filter.categoryTravelAddress?.some((fid: any) => String(fid) === String(obj.id)))
      .map((obj: any) => obj.name)
      .slice(0, 2)
    if (objectNames.length > 0) {
      const shownNames = objectNames.join(', ')
      activeFilters.push(objectNames.length < filter.categoryTravelAddress.length
        ? i18nT('travel:components.listTravel.ListTravelBase_helpers.chto_posmotret_value1_value2_d8d4cfc2WithOthers', { value1: shownNames })
        : i18nT('travel:components.listTravel.ListTravelBase_helpers.chto_posmotret_value1_value2_d8d4cfc2', { value1: shownNames, value2: '' }))
    }
  }

  // Остальные фильтры - простые проверки с type guards
  if (Array.isArray(filter.companions) && filter.companions.length > 0) activeFilters.push(i18nT('travel:components.listTravel.ListTravelBase_helpers.sputniki_22bc408f'))
  if (Array.isArray(filter.complexity) && filter.complexity.length > 0) activeFilters.push(i18nT('travel:components.listTravel.ListTravelBase_helpers.slozhnost_86555384'))
  if (Array.isArray(filter.month) && filter.month.length > 0) activeFilters.push(i18nT('travel:components.listTravel.ListTravelBase_helpers.mesyats_91f374e2'))
  if (Array.isArray(filter.over_nights_stay) && filter.over_nights_stay.length > 0) activeFilters.push(i18nT('travel:components.listTravel.ListTravelBase_helpers.nochleg_26da5f51'))
  if (filter.max_distance_km && filter.radius_origin) activeFilters.push(catalogRadiusLabel(filter.max_distance_km))
  if (filter.has_verified_track) activeFilters.push(i18nT('travel:components.listTravel.utils.filterGroups.verifiedTrack'))
  if (filter.duration_range?.length) activeFilters.push(i18nT('travel:components.listTravel.utils.filterGroups.durationRange'))
  if (filter.content_locale?.length) activeFilters.push(i18nT('travel:components.listTravel.utils.filterGroups.contentLanguage'))
  if (filter.year) activeFilters.push(i18nT('travel:components.listTravel.ListTravelBase_helpers.god_value1_779486da', { value1: filter.year }))
  if (filter.draftsOnly === true) activeFilters.push(i18nT('travel:components.listTravel.ListTravelBase_helpers.chernoviki_f3bb503d'))
  if (filter.publishedOnly === true) activeFilters.push(i18nT('travel:components.listTravel.ListTravelBase_helpers.opublikovannye_2c3a77ca'))
  if (filter.allAuthorsUnpublishedOnly === true) activeFilters.push(i18nT('travel:components.listTravel.ModernFilters.status.allAuthorsUnpublishedOnly'))
  const searchOnly = activeFilters.length === 0 && !!debSearch
  if (debSearch) activeFilters.push(i18nT('travel:components.listTravel.ListTravelBase_helpers.poisk_value1_844fca95', { value1: debSearch }))

  // Формируем сообщение
  if (activeFilters.length === 0) {
    if (isMeTravel) {
      return {
        icon: 'map',
        title: i18nT('travel:components.listTravel.ListTravelBase_helpers.u_vas_poka_net_puteshestviy_2c20497b'),
        description:
          i18nT('travel:components.listTravel.ListTravelBase_helpers.sozdayte_pervoe_rasskazhite_o_marshrute_doba_41871790'),
        variant: 'empty' as const,
        action: {
          label: i18nT('travel:components.listTravel.ListTravelBase_helpers.sozdat_puteshestvie_1ae72747'),
          onPress: onCreateTravel,
        },
      }
    }
    return {
      icon: 'inbox',
      title: i18nT('travel:components.listTravel.ListTravelBase_helpers.emptyCatalogTitle'),
      description: i18nT('travel:components.listTravel.ListTravelBase_helpers.emptyCatalogDescription'),
      variant: 'empty' as const,
    }
  }

  // Формируем красивое описание
  let description: string
  if (searchOnly) {
    // #2895: единственное условие — сам запрос: «По запросу «…» маршрутов нет», без «убрать фильтры».
    description = i18nT('travel:components.listTravel.ListTravelBaseHelpers.searchOnlyEmpty', { value1: debSearch })
  } else if (activeFilters.length === 1) {
    description = i18nT('travel:components.listTravel.ListTravelBaseHelpers.oneFilterEmpty', { value1: activeFilters[0] })
  } else if (activeFilters.length === 2) {
    description = i18nT('travel:components.listTravel.ListTravelBaseHelpers.twoFiltersEmpty', { value1: activeFilters[0], value2: activeFilters[1] })
  } else {
    const lastFilter = activeFilters[activeFilters.length - 1]
    const otherFilters = activeFilters.slice(0, -1).join(', ')
    description = i18nT('travel:components.listTravel.ListTravelBaseHelpers.manyFiltersEmpty', { value1: otherFilters, value2: lastFilter })
  }

  if (!searchOnly) {
    description = i18nT('travel:components.listTravel.ListTravelBaseHelpers.filterSuggestionSuffix', { value1: description })
  }

  const suggestions = debSearch
    ? [i18nT('travel:components.listTravel.ListTravelBase_helpers.proverte_napisanie_4b385427'), i18nT('travel:components.listTravel.ListTravelBase_helpers.poprobuyte_drugie_klyuchevye_slova_981edc0e')]
    : [i18nT('travel:components.listTravel.ListTravelBase_helpers.uberite_odin_iz_filtrov_fde1af60'), i18nT('travel:components.listTravel.ListTravelBase_helpers.vyberite_druguyu_kategoriyu_84384258')]

  return {
    icon: 'search',
    title: i18nT('travel:components.listTravel.ListTravelBase_helpers.nichego_ne_naydeno_1ef9b55a'),
    description,
    variant: 'search' as const,
    suggestions,
    popularFallback: showPopularFallback,
  }
}

/**
 * #2908: what makes a catalog search "new" for analytics. Sorting reorders the same
 * results, so it neither starts a new search nor counts as a narrowing filter.
 */
export const buildSearchAnalyticsFilters = (
  queryParams: Record<string, unknown>,
  filter: FilterState,
): { filtersKey: string; hasFilters: boolean } => {
  // Порядок выдачи и его точка отсчёта (#2903) — не фильтр: смена сортировки не новый поиск.
  const { sort: _sort, lat: _lat, lng: _lng, from: _city, from_lat: _cityLat, from_lng: _cityLng, ...params } = queryParams
  return {
    filtersKey: JSON.stringify(params),
    hasFilters: getModernFiltersActiveCount({ ...filter, sort: undefined }) > 0,
  }
}
