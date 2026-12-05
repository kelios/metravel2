import type React from 'react'
import type Feather from '@expo/vector-icons/Feather'
import { isServerStillWorkingAfter } from '@/api/clientErrors'
import type { PlacesCatalogSort } from '@/api/places'
import { translatePlural, translate as i18nT, type TranslationKey } from '@/i18n'
import { getUserFriendlyError } from '@/utils/userFriendlyErrors'


export const MAP_FOCUS_RADIUS_KM = '5'
export const PLACES_PAGE_SIZE = 20
// Пауза ввода перед запросом каталога: каждый запрос — серверный расчёт (#2184).
export const PLACES_SEARCH_DEBOUNCE_MS = 400
export const LOAD_MORE_SCROLL_THRESHOLD = 420
export const PRESSED_OPACITY = { opacity: 0.72 } as const

export const DEFAULT_CATEGORY_SELECTION = [
  'Замок',
  'Руины замка',
  'Дворец',
  'Руины дворца',
  'Экологическая тропа',
  'Колесо обозрения',
  'Водохранилище',
  'Озеро',
  'Река',
  'Ручей',
] as const
export type CategoryCollection = {
  id: string
  title: string
  hint: string
  icon: React.ComponentProps<typeof Feather>['name']
  categories: readonly string[]
}

type CategoryCollectionDefinition = Omit<CategoryCollection, 'title' | 'hint'> & {
  titleKey: TranslationKey
  hintKey: TranslationKey
}

const INTERESTING_CATEGORY_COLLECTION_DEFINITIONS: readonly CategoryCollectionDefinition[] = [
  {
    id: 'featured',
    titleKey: 'map:screens.tabs.PlacesScreen_helpers.zamki_dvortsy_ekotropy_i_voda_c7838ce4',
    hintKey: 'map:screens.tabs.PlacesScreen_helpers.dlya_pervoy_poezdki_d662bb10',
    icon: 'star',
    categories: DEFAULT_CATEGORY_SELECTION,
  },
  {
    id: 'history',
    titleKey: 'map:screens.tabs.PlacesScreen_helpers.istoriya_i_ruiny_5fd385ee',
    hintKey: 'map:screens.tabs.PlacesScreen_helpers.zamki_forty_usadby_87966db5',
    icon: 'archive',
    categories: [
      'Замок',
      'Руины замка',
      'Дворец',
      'Руины дворца',
      'Усадьба',
      'Руины усадьбы',
      'Форт',
      'Крепость',
      'Башня',
      'Брама',
    ],
  },
  {
    id: 'nature',
    titleKey: 'map:screens.tabs.PlacesScreen_helpers.priroda_i_voda_06ce145c',
    hintKey: 'map:screens.tabs.PlacesScreen_helpers.ozera_reki_tropy_ed469009',
    icon: 'droplet',
    categories: [
      'Озеро',
      'Водохранилище',
      'Река',
      'Ручей',
      'Водопад',
      'Родник',
      'Экологическая тропа',
      'Заповедник',
      'Национальный парк',
      'Гора',
      'Скала',
    ],
  },
  {
    id: 'family',
    titleKey: 'map:screens.tabs.PlacesScreen_helpers.dlya_progulki_s_semey_fa28da7c',
    hintKey: 'map:screens.tabs.PlacesScreen_helpers.parki_zooparki_obzornye_a127add5',
    icon: 'users',
    categories: [
      'Парк',
      'Детский парк',
      'Зоопарк',
      'Парк развлечений',
      'Обзорная точка',
      'Колесо обозрения',
      'Музей',
      'Площадь',
      'Место отдыха',
    ],
  },
] as const

export const getInterestingCategoryCollections = (): readonly CategoryCollection[] =>
  INTERESTING_CATEGORY_COLLECTION_DEFINITIONS.map(({ titleKey, hintKey, ...collection }) => ({
    ...collection,
    title: i18nT(titleKey),
    hint: i18nT(hintKey),
  }))

export const parseCategoryParam = (value: unknown): string[] => {
  if (typeof value !== 'string') return []
  return value
    .split(',')
    .map((item) => {
      // Router parameters may already contain a literal percent sign. Preserve
      // malformed escapes as a selectable token instead of crashing the screen.
      try { return decodeURIComponent(item).trim() }
      catch { return item.trim() }
    })
    .filter(Boolean)
}

// An absent category delegates scope to the search; an empty one explicitly
// selects the full catalog.
export const resolvePlacesCategorySelection = (value: unknown): string[] | undefined =>
  value === undefined ? undefined : parseCategoryParam(value)

/**
 * Материал места, выбранный перелистыванием в карточке каталога (#3705).
 * «На карте» передаёт именно его статью и фото: карта получает точку по
 * адресу и своего перелистывания для неё не открывает.
 */
export type CatalogPlaceMapSource = {
  travelUrl: string
  travelId: number | null
  imageUrl: string
}

const PLACES_CATALOG_SORTS: readonly PlacesCatalogSort[] = ['default', 'rating', 'name', 'rating_count', 'source_count']

/**
 * Порядок каталога из адреса (#3688). Порядок — такое же условие выдачи, как
 * поиск, категория и страна, поэтому живёт в `?sort=` и переживает обновление
 * страницы. Неизвестное значение означает порядок по умолчанию, а не ошибку.
 */
export const parsePlacesCatalogSort = (value: unknown): PlacesCatalogSort =>
  PLACES_CATALOG_SORTS.find((sort) => sort === value) ?? 'default'

/** Порядок по умолчанию в адрес не пишется: обычный `/places` остаётся чистым. */
export const toPlacesCatalogSortParam = (sort: PlacesCatalogSort): string | undefined =>
  sort === 'default' ? undefined : sort

/**
 * Фасеты для панели категорий под поиском по названию (#3719).
 *
 * Поиск сужает только список чипов, а не число мест: выбранная категория
 * остаётся первой и с тем же числом, что без поиска, даже когда её название
 * не совпало с введённым текстом. Ноль ставится, только если категории нет в
 * объёме каталога совсем.
 */
export const filterPlacesCategoryFacets = <T extends { id: number | null; name: string; count: number }>(
  facets: readonly T[],
  query: string,
  selected: readonly string[],
): (T | { id: null; name: string; count: number })[] => {
  const normalized = query.trim().toLocaleLowerCase()
  const selectedSet = new Set(selected)
  const pinned = selected.map((name) => facets.find((facet) => facet.name === name) ?? { id: null, name, count: 0 })
  const matches = facets.filter((facet) =>
    !selectedSet.has(facet.name) && (!normalized || facet.name.toLocaleLowerCase().includes(normalized)),
  )
  return [...pinned, ...matches]
}

export const isSameCategorySet = (left: string[], right: readonly string[]): boolean => {
  if (left.length !== right.length) return false
  const rightSet = new Set(right)
  return left.every((item) => rightSet.has(item))
}

const getMatchingCollection = (categories: string[]): CategoryCollectionDefinition | null =>
  INTERESTING_CATEGORY_COLLECTION_DEFINITIONS.find((collection) =>
    isSameCategorySet(categories, collection.categories),
  ) ?? null

export const getActiveCategoryTitle = (categories: string[]): string => {
  if (categories.length === 0) return i18nT('map:screens.tabs.PlacesScreen_helpers.vse_mesta_353b6d51')
  const collection = getMatchingCollection(categories)
  if (collection) return i18nT(collection.titleKey)
  if (categories.length <= 2) return categories.join(', ')
  return translatePlural('map:screens.tabs.PlacesScreen_helpers.value1_kategoriy_57a6c780', categories.length)
}

/**
 * Описание в блоке ошибки каталога. Сервер молчит или отказал (таймаут, 5xx) —
 * общий текст ошибок проекта; остальное — подсказка про соединение.
 */
export function getCatalogLoadErrorDescription(error: unknown): string {
  const status = (error as { status?: unknown } | null)?.status
  const serverFailed = isServerStillWorkingAfter(error) || (typeof status === 'number' && status >= 500)
  return serverFailed
    ? getUserFriendlyError(error)
    : i18nT('map:screens.tabs.PlacesScreen.proverte_soedinenie_i_poprobuyte_snova_198a2bc9')
}

export function getPlacesCountLabel(count: number): string {
  return translatePlural('map:screens.tabs.PlacesScreen_helpers.placeNoun', count)
}
