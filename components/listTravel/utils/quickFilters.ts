/**
 * #3576: быстрые фильтры каталога («С собакой», «На полдня», «На день»,
 * «Без машины», «Пешком»).
 *
 * Набор и значения чипов приходят из справочника `/api/getFiltersTravel/`
 * (`quick_filters`, #3571): бэкенд находит «Собаку», «Хайкинг/Поход/Треккинг»
 * и «Машину» по коду, а не по названию, поэтому чип одинаков во всех локалях и
 * id не захардкожены. Модуль без зависимостей от фасетов: его читают общие
 * модели каталога (адрес, сводка условий).
 * Чип не хранит своего состояния: он вычисляется из того же
 * `filter`, что и полный список, и переключается теми же `onSelect`, поэтому
 * чип и полный фильтр синхронны в обе стороны, а выдача и счётчик совпадают.
 */
import { translate as i18nT } from '@/i18n'
import { travelCompanionKinds } from '@/utils/travelCompanions'
import type { FilterState } from './listTravelTypes'

export const QUICK_FILTER_IDS = ['with_dog', 'half_day', 'day', 'without_car', 'walking'] as const
export type QuickFilterId = (typeof QUICK_FILTER_IDS)[number] | 'with_children'

export const QUICK_FILTER_DURATION_VALUES = ['half_day', 'day'] as const
export type QuickFilterDuration = (typeof QUICK_FILTER_DURATION_VALUES)[number]

/** Поля фильтра-списка id, которые чип может отмечать. */
const QUICK_FILTER_ID_LIST_KEYS = ['companions', 'categories'] as const
type QuickFilterIdListKey = (typeof QUICK_FILTER_ID_LIST_KEYS)[number]

export type QuickFilterWhere =
  | { kind: 'ids'; key: QuickFilterIdListKey; ids: number[] }
  | { kind: 'duration'; value: QuickFilterDuration }
  | { kind: 'without_car' }

export interface QuickFilterPreset {
  id: QuickFilterId
  where: QuickFilterWhere
}

/** Пара для `onSelect(field, value)`; `undefined` снимает ключ фильтра. */
export type QuickFilterPatch = [field: keyof FilterState, value: FilterState[keyof FilterState] | undefined]

const isQuickFilterId = (value: unknown): value is QuickFilterId =>
  typeof value === 'string' && (QUICK_FILTER_IDS as readonly string[]).includes(value)

export const isQuickFilterDuration = (value: unknown): value is QuickFilterDuration =>
  typeof value === 'string' && (QUICK_FILTER_DURATION_VALUES as readonly string[]).includes(value)

const toIdList = (value: unknown): number[] => {
  if (!Array.isArray(value)) return []
  const ids = value
    .map((item) => (typeof item === 'number' ? item : Number(String(item ?? '').trim())))
    .filter((item) => Number.isInteger(item) && item > 0)
  return Array.from(new Set(ids)).sort((a, b) => a - b)
}

const parseWhere = (raw: unknown): QuickFilterWhere | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const entries = Object.entries(raw as Record<string, unknown>)
  // Один чип — одно условие: составной `where` фронт не умеет честно показать.
  if (entries.length !== 1) return null
  const [key, value] = entries[0]
  if ((QUICK_FILTER_ID_LIST_KEYS as readonly string[]).includes(key)) {
    const ids = toIdList(value)
    return ids.length ? { kind: 'ids', key: key as QuickFilterIdListKey, ids } : null
  }
  if (key === 'duration') return isQuickFilterDuration(value) ? { kind: 'duration', value } : null
  if (key === 'without_car') return value === true ? { kind: 'without_car' } : null
  return null
}

/** Разбор `quick_filters` справочника: незнакомое и битое отбрасывается, порядок — как у бэкенда. */
export function normalizeQuickFilters(
  raw: unknown,
  companions: readonly { id: string }[] = [],
): QuickFilterPreset[] {
  const seen = new Set<QuickFilterId>()
  const presets: QuickFilterPreset[] = []
  for (const item of Array.isArray(raw) ? raw : []) {
    if (!item || typeof item !== 'object') continue
    const { id, where } = item as { id?: unknown; where?: unknown }
    if (!isQuickFilterId(id) || seen.has(id)) continue
    const parsed = parseWhere(where)
    if (!parsed) continue
    seen.add(id)
    presets.push({ id, where: parsed })
  }
  // #5473: the dictionary has age options but no combined preset. Use the same
  // public IDs as the travel badges, restricted to available options in any locale.
  const ids = toIdList(companions.filter(({ id }) => travelCompanionKinds([id]).child).map(({ id }) => id))
  if (ids.length) {
    const afterDog = presets.findIndex(preset => preset.id === 'with_dog') + 1
    presets.splice(afterDog, 0, { id: 'with_children', where: { kind: 'ids', key: 'companions', ids } })
  }
  return presets
}

const selectedIds = (filter: FilterState, key: QuickFilterIdListKey): Array<string | number> => {
  const value = filter[key]
  return Array.isArray(value) ? value : []
}

const selectedDurations = (filter: FilterState): QuickFilterDuration[] =>
  Array.isArray(filter.duration) ? filter.duration.filter(isQuickFilterDuration) : []

export function isQuickFilterActive(filter: FilterState, preset: QuickFilterPreset): boolean {
  const { where } = preset
  if (where.kind === 'ids') {
    const current = new Set(selectedIds(filter, where.key).map((value) => String(value)))
    return where.ids.every((id) => current.has(String(id)))
  }
  if (where.kind === 'duration') return selectedDurations(filter).includes(where.value)
  return filter.without_car === true
}

/**
 * Патч фильтра для нажатия на чип. Включение добавляет значения чипа к уже
 * выбранным в полном списке, выключение снимает только их: соседние отметки
 * пользователя сохраняются.
 */
export function toggleQuickFilter(filter: FilterState, preset: QuickFilterPreset): QuickFilterPatch {
  const active = isQuickFilterActive(filter, preset)
  const { where } = preset
  if (where.kind === 'ids') {
    const current = selectedIds(filter, where.key)
    const chipIds = new Set(where.ids.map(String))
    const next = active
      ? current.filter((value) => !chipIds.has(String(value)))
      : [...current, ...where.ids.filter((id) => !current.some((value) => String(value) === String(id)))]
    return [where.key, next.length ? next : undefined]
  }
  if (where.kind === 'duration') {
    const current = selectedDurations(filter)
    const next = active ? current.filter((value) => value !== where.value) : [...current, where.value]
    return ['duration', next.length ? next : undefined]
  }
  return ['without_car', active ? undefined : true]
}

// Веб-компилятор встраивает только литеральные ключи перевода.
export function getQuickFilterLabel(id: QuickFilterId): string {
  switch (id) {
    case 'with_children':
      return i18nT('travel:components.listTravel.QuickFilterChips.withChildren')
    case 'with_dog':
      return i18nT('travel:components.listTravel.QuickFilterChips.withDog')
    case 'half_day':
      return i18nT('travel:components.listTravel.QuickFilterChips.halfDay')
    case 'day':
      return i18nT('travel:components.listTravel.QuickFilterChips.day')
    case 'without_car':
      return i18nT('travel:components.listTravel.QuickFilterChips.withoutCar')
    case 'walking':
      return i18nT('travel:components.listTravel.QuickFilterChips.walking')
  }
}
