/**
 * #3576: счётчики и видимость быстрых чипов из фасетов каталога. Живёт отдельно
 * от `quickFilters`, чтобы общие модели каталога не тянули модуль фасетов.
 */
import { getFacetCount, type FacetCounts } from './filterGroups'
import type { FilterState } from './listTravelTypes'
import { isQuickFilterActive, type QuickFilterPreset } from './quickFilters'

/**
 * Сколько путешествий даст чип при остальных выбранных условиях, если это
 * известно из фасетов; `undefined` — неизвестно (фасеты не пришли или чип
 * объединяет несколько значений, чьи счётчики нельзя сложить).
 */
export function getQuickFilterCount(preset: QuickFilterPreset, facetCounts: FacetCounts): number | undefined {
  const { where } = preset
  if (where.kind === 'duration') return getFacetCount(facetCounts, 'duration', where.value)
  if (where.kind === 'without_car') return getFacetCount(facetCounts, 'without_car', 'without_car')
  if (where.ids.length === 1) return getFacetCount(facetCounts, where.key, where.ids[0])
  return undefined
}

/** Пустой чип прячется, пока он не выбран: снять выбранный чип можно всегда. */
export function getVisibleQuickFilters(
  presets: QuickFilterPreset[],
  filter: FilterState,
  facetCounts: FacetCounts,
): QuickFilterPreset[] {
  return presets.filter((preset) => isQuickFilterActive(filter, preset) || getQuickFilterCount(preset, facetCounts) !== 0)
}
