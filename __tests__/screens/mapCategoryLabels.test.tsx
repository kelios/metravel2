import { renderHook } from '@testing-library/react-native'

import { buildActiveFilterItems, buildQuickFiltersData } from '@/screens/tabs/mapScreenHelpers'
import { useMapFiltersPanelProps } from '@/hooks/map/useMapFiltersPanelProps'
import { createCategoryLabelLookup } from '@/components/MapPage/categoryName'

// #3864 (MAP-FILTER-CATEGORY-LABELS-001): подпись выбранного типа места — на языке
// интерфейса во всех местах показа, ключ снятия и запросов — русский токен.
const dictionary = [
  { id: '76', name: 'Музей', localizedName: 'Muzeum' },
  { id: '136', name: 'Усадьба' },
]

describe('map category labels', () => {
  it('maps tokens to labels case-insensitively and keeps unknown tokens', () => {
    const labelOf = createCategoryLabelLookup(dictionary)
    expect(labelOf('Музей')).toBe('Muzeum')
    expect(labelOf('музей')).toBe('Muzeum')
    expect(labelOf('Усадьба')).toBe('Усадьба')
    expect(labelOf('76')).toBe('76')
  })

  it('labels active filter chips while keeping the Russian removal key', () => {
    const quick = buildQuickFiltersData({
      contextValue: { filters: { categoryTravelAddress: dictionary, radius: [] }, filterValue: { categoryTravelAddress: ['Музей', 'Усадьба'] } },
    }, '60')

    const items = buildActiveFilterItems(quick.selected, '60', 'radius', 'car', quick.categoryLabel)

    expect(items.slice(0, 2)).toEqual([
      { key: 'cat:Музей', label: 'Muzeum' },
      { key: 'cat:Усадьба', label: 'Усадьба' },
    ])
  })

  it('keeps raw labels for callers without a dictionary', () => {
    expect(buildActiveFilterItems(['Музей'], '60', 'radius', 'car')[0]).toEqual({ key: 'cat:Музей', label: 'Музей' })
  })

  it('passes localizedName through the panel dictionary', async () => {
    const { result } = await renderHook(() => useMapFiltersPanelProps({
      filters: { categories: [], radius: [], address: '', categoryTravelAddress: dictionary },
      filterValues: { categoryTravelAddress: [] },
      allTravelsData: [],
      travelsData: [],
      mapUiApi: null,
    } as any))

    expect(result.current.filtersValuesSlice.filters.categoryTravelAddress).toEqual(dictionary)
  })
})
