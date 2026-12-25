import type React from 'react'
import type { Href } from 'expo-router'
import type Feather from '@expo/vector-icons/Feather'
import { isServerStillWorkingAfter } from '@/api/clientErrors'
import type { PlacesCatalogSort } from '@/api/places'
import { translatePlural, translate as i18nT, type TranslationKey } from '@/i18n'
import type { CatalogFacet } from '@/utils/placesCatalog'
import { getUserFriendlyError } from '@/utils/userFriendlyErrors'


export const PLACES_PAGE_SIZE = 20
// Пауза ввода перед запросом каталога: каждый запрос — серверный расчёт (#2184).
export { PLACES_SEARCH_DEBOUNCE_MS } from '@/utils/catalogSearchPolicy'
export const LOAD_MORE_SCROLL_THRESHOLD = 420
export const PRESSED_OPACITY = { opacity: 0.72 } as const

// Established URL names are still accepted. Collections use the same IDs in every locale.
const legacyCollectionCategoryIds = {
  'Замок': '43', 'Руины замка': '115', 'Дворец': '33', 'Руины дворца': '118',
  'Экологическая тропа': '147', 'Колесо обозрения': '204', 'Водохранилище': '21',
  'Озеро': '84', 'Река': '110', 'Ручей': '121', 'Усадьба': '136', 'Руины усадьбы': '116',
  'Форт': '138', 'Крепость': '61', 'Башня': '11', 'Брама': '14', 'Водопад': '20',
  'Родник': '113', 'Заповедник': '42', 'Национальный парк': '79', 'Гора': '26',
  'Скала': '126', 'Парк': '90', 'Детский парк': '35', 'Зоопарк': '46',
  'Парк развлечений': '92', 'Обзорная точка': '82', 'Музей': '76', 'Площадь': '187',
  'Место отдыха': '174',
} as const

const collectionCategoryIds = (names: readonly (keyof typeof legacyCollectionCategoryIds)[]) =>
  names.map((name) => legacyCollectionCategoryIds[name])

export const DEFAULT_CATEGORY_SELECTION = collectionCategoryIds([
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
])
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
    categories: collectionCategoryIds([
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
    ]),
  },
  {
    id: 'nature',
    titleKey: 'map:screens.tabs.PlacesScreen_helpers.priroda_i_voda_06ce145c',
    hintKey: 'map:screens.tabs.PlacesScreen_helpers.ozera_reki_tropy_ed469009',
    icon: 'droplet',
    categories: collectionCategoryIds([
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
    ]),
  },
  {
    id: 'family',
    titleKey: 'map:screens.tabs.PlacesScreen_helpers.dlya_progulki_s_semey_fa28da7c',
    hintKey: 'map:screens.tabs.PlacesScreen_helpers.parki_zooparki_obzornye_a127add5',
    icon: 'users',
    categories: collectionCategoryIds([
      'Парк',
      'Детский парк',
      'Зоопарк',
      'Парк развлечений',
      'Обзорная точка',
      'Колесо обозрения',
      'Музей',
      'Площадь',
      'Место отдыха',
    ]),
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
    .map((item) => Object.hasOwn(legacyCollectionCategoryIds, item)
      ? legacyCollectionCategoryIds[item as keyof typeof legacyCollectionCategoryIds]
      : item)
}

// An absent category delegates scope to the search; an empty one explicitly
// selects the full catalog.
export const resolvePlacesCategorySelection = (value: unknown): string[] | undefined =>
  value === undefined ? undefined : parseCategoryParam(value)

const PLACES_CATALOG_SORTS: readonly PlacesCatalogSort[] = ['default', 'rating', 'name', 'rating_count', 'source_count', 'distance']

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
export const placesCategoryValue = ({ id, name }: Pick<CatalogFacet, 'id' | 'name'>): string =>
  id == null ? name : String(id)

export const isPlacesCategoryId = (value: string): boolean => /^\d+$/.test(value)

export const findPlacesCategory = (facets: readonly CatalogFacet[], value: string): CatalogFacet | undefined =>
  facets.find((facet) => placesCategoryValue(facet) === value || facet.name.toLowerCase() === value.toLowerCase())

// Distinct IDs whose public API translations collide. The qualifier is the
// source taxonomy name (lang=ru), not an inferred subtype, count or alias ID.
// Check the translated name too so a later server translation can replace it.
const sourceCategoryNames: Readonly<Record<number, string>> = {
  11: 'Башня', 29: 'Гостиница', 87: 'Отель', 98: 'Пивоварня',
  143: 'Часовня', 148: 'Бровар', 167: 'Амбар', 177: 'Лямус',
  193: 'Термальные ванны', 199: 'Каплица', 200: 'Вежа', 216: 'Термы',
}
const translatedCategoryCollisions: Readonly<Record<string, Readonly<Record<string, readonly number[]>>>> = {
  pl: { Browar: [148, 98], Hotel: [29, 87], Kaplica: [143, 199], Wieża: [11, 200] },
  en: { Brewery: [148, 98], Hotel: [29, 87], Chapel: [143, 199], Tower: [11, 200], 'Thermal baths': [193, 216] },
  be: { Вежа: [11, 200], Капліца: [143, 199] },
  uk: { Вежа: [11, 200], Готель: [29, 87], Каплиця: [143, 199], Комора: [167, 177] },
}
export const placesCategorySourceQualifier = (locale: string, value: string, name: string): string | undefined => {
  const id = Number(value)
  const collision = translatedCategoryCollisions[locale]?.[name]
  if (!Array.isArray(collision) || !collision.includes(id) || sourceCategoryNames[id] === name) return undefined
  return sourceCategoryNames[id]
}

export const placesCategoryDisplayLabel = (name: string, qualifier?: string): string =>
  qualifier ? `${name} (${qualifier})` : name

export const getPlacesCategorySections = (
  facets: readonly CatalogFacet[],
  query: string,
  selected: readonly string[],
  labelFallbacks?: ReadonlyMap<string, string>,
  locale?: string,
) => {
  const normalized = query.trim().toLocaleLowerCase()
  const pinnedByValue = new Map<string, CatalogFacet>()
  for (const value of selected) {
    const scoped = findPlacesCategory(facets, value)
    const fallback = labelFallbacks?.get(value)
    const facet = scoped ?? (!isPlacesCategoryId(value)
      ? { id: null, name: value, count: 0 }
      : fallback ? { id: Number(value), name: fallback, count: 0 } : undefined)
    if (facet) pinnedByValue.set(placesCategoryValue(facet), facet)
  }
  const namesOf = (facet: CatalogFacet) => {
    const qualifier = locale && placesCategorySourceQualifier(locale, placesCategoryValue(facet), facet.name)
    return (qualifier ? [facet.name, qualifier, placesCategoryDisplayLabel(facet.name, qualifier)] : [facet.name])
      .map((name) => name.toLocaleLowerCase())
  }
  const scopedIds = new Set(facets.map(placesCategoryValue))
  const matchingByValue = new Map<string, CatalogFacet>()
  for (const facet of facets) {
    if (!normalized || namesOf(facet).some((name) => name.includes(normalized))) {
      matchingByValue.set(placesCategoryValue(facet), facet)
    }
  }
  // An exact query can describe an active filter recovered from the official
  // dictionary even if the current country/places query excludes that facet.
  // It counts as an already selected match, never as a new available option.
  if (locale && normalized) {
    for (const [value, facet] of pinnedByValue) {
      if (!scopedIds.has(value) && labelFallbacks?.has(value) && namesOf(facet).includes(normalized)) {
        matchingByValue.set(value, facet)
      }
    }
  }
  return {
    pinned: [...pinnedByValue.values()],
    matchCount: matchingByValue.size,
    matches: [...matchingByValue].flatMap(([value, facet]) => pinnedByValue.has(value) ? [] : [facet]),
  }
}

export const isSameCategorySet = (left: string[], right: readonly string[]): boolean => {
  if (left.length !== right.length) return false
  const rightSet = new Set(right)
  return left.every((item) => rightSet.has(item))
}

// Track the keyboard transition by its actual web address: unrelated query
// filters, the pathname and the fragment must not change during the handoff.
type PlacesCategoryFocusLocation = {
  scope: string
  categories: string[]
}

export const placesCategoryFocusLocation = ({ pathname, search, hash }: Pick<Location, 'pathname' | 'search' | 'hash'>): PlacesCategoryFocusLocation => {
  const params = new URLSearchParams(search)
  const categories = resolvePlacesCategorySelection(params.get('category') ?? undefined) ?? []
  params.delete('category')
  params.sort()
  return { scope: JSON.stringify([pathname, params.toString(), hash]), categories: [...new Set(categories)] }
}

export const placesCategoryFocusStage = (
  origin: PlacesCategoryFocusLocation,
  current: PlacesCategoryFocusLocation,
  expectedCategories: string[],
): 'before' | 'committed' | 'other' => {
  if (origin.scope !== current.scope) return 'other'
  if (isSameCategorySet(current.categories, expectedCategories)) return 'committed'
  return isSameCategorySet(current.categories, origin.categories) ? 'before' : 'other'
}

const getMatchingCollection = (categories: string[]): CategoryCollectionDefinition | null =>
  INTERESTING_CATEGORY_COLLECTION_DEFINITIONS.find((collection) =>
    isSameCategorySet(categories, collection.categories),
  ) ?? null

export const getActiveCategoryTitle = (categories: string[], labels: readonly string[] = categories): string => {
  if (categories.length === 0) return i18nT('map:screens.tabs.PlacesScreen_helpers.vse_mesta_353b6d51')
  const collection = getMatchingCollection(categories)
  if (collection) return i18nT(collection.titleKey)
  if (categories.length <= 2 && labels.length === categories.length) return labels.join(', ')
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

// Expo can keep an undefined setParams value in routeInfo, even when its
// history serializer omits it. Replace the complete current address instead.
export function buildPlacesCountryResetHref(href: string, resetAll = false): Href {
  const url = new URL(href)
  url.searchParams.delete('country')
  if (resetAll) {
    // An explicitly empty category means all categories, not the starter set.
    url.searchParams.set('category', '')
    url.searchParams.set('q', '')
  }
  return `${url.pathname}${url.search}${url.hash}` as Href
}
