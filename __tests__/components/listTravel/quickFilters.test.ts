import { normalizeFilterDictionaries } from '@/api/filterDictionaries'
import { buildListTravelInitialFilter } from '@/components/listTravel/listTravelBaseModel'
import { buildActiveConditionChips, normalizeFilterOptions } from '@/components/listTravel/ListTravelBase.helpers'
import { getModernFiltersActiveCount } from '@/components/listTravel/filters/filterSelectionDefaults'
import { applyCatalogStateToSearchParams } from '@/components/listTravel/utils/catalogUrlQuery'
import type { FilterState } from '@/components/listTravel/utils/listTravelTypes'
import {
  isQuickFilterActive,
  normalizeQuickFilters,
  toggleQuickFilter,
  type QuickFilterPreset,
} from '@/components/listTravel/utils/quickFilters'

// Форма `quick_filters` из /api/getFiltersTravel/ (#3571): одинакова для любого lang.
const RAW_QUICK_FILTERS = [
  { id: 'with_dog', where: { companions: [9] } },
  { id: 'half_day', where: { duration: 'half_day' } },
  { id: 'day', where: { duration: 'day' } },
  { id: 'without_car', where: { without_car: true } },
  { id: 'walking', where: { categories: [2, 21, 22] } },
]

const presets = normalizeQuickFilters(RAW_QUICK_FILTERS)
const preset = (id: QuickFilterPreset['id']) => presets.find((item) => item.id === id)!

/** Нажатие на чип так, как его выполняет каталог: патч уходит в `onSelect`. */
const press = (filter: FilterState, id: QuickFilterPreset['id']): FilterState => {
  const [field, value] = toggleQuickFilter(filter, preset(id))
  const next: FilterState = { ...filter }
  if (value === undefined) delete next[field]
  else (next as Record<string, unknown>)[field] = value
  return next
}

describe('normalizeQuickFilters (#3576)', () => {
  it('сохраняет порядок справочника и все пять чипов', () => {
    expect(presets.map((item) => item.id)).toEqual(['with_dog', 'half_day', 'day', 'without_car', 'walking'])
    expect(preset('walking').where).toEqual({ kind: 'ids', key: 'categories', ids: [2, 21, 22] })
  })

  it('отбрасывает незнакомые id, повторы, составные и битые условия', () => {
    expect(
      normalizeQuickFilters([
        { id: 'unknown', where: { companions: [1] } },
        { id: 'with_dog', where: { companions: [] } },
        { id: 'with_dog', where: { companions: [9], categories: [2] } },
        { id: 'half_day', where: { duration: 'week' } },
        { id: 'without_car', where: { without_car: 'yes' } },
        { id: 'day', where: { duration: 'day' } },
        { id: 'day', where: { duration: 'half_day' } },
        null,
      ]).map((item) => item.id),
    ).toEqual(['day'])
    expect(normalizeQuickFilters(undefined)).toEqual([])
  })

  it('справочник фильтров отдаёт разобранные чипы каталогу', () => {
    expect(normalizeFilterOptions({ quick_filters: RAW_QUICK_FILTERS })?.quick_filters).toEqual(presets)
  })

  it('чипы проходят весь путь ответа API: нормализатор справочника → каталог', () => {
    const response = {
      categories: [], categoryTravelAddress: [], companions: [], complexity: [], month: [],
      over_nights_stay: [], sortings: [], transports: [], quick_filters: RAW_QUICK_FILTERS,
    }
    expect(normalizeFilterOptions(normalizeFilterDictionaries(response))?.quick_filters).toEqual(presets)
  })
})

describe('чип = значения полного фильтра (#3576)', () => {
  it('«Пешком» выбирает Хайкинг, Поход и Треккинг сразу и снимает только их', () => {
    const selected = press({ categories: [5] }, 'walking')
    expect(selected.categories).toEqual([5, 2, 21, 22])
    expect(isQuickFilterActive(selected, preset('walking'))).toBe(true)

    expect(press(selected, 'walking').categories).toEqual([5])
    expect(press({ categories: [2, 21, 22] }, 'walking').categories).toBeUndefined()
  })

  it('«С собакой» = companions «Собака», соседние спутники сохраняются', () => {
    expect(press({}, 'with_dog')).toEqual({ companions: [9] })
    expect(press({ companions: [3, 9] }, 'with_dog')).toEqual({ companions: [3] })
  })

  it('отметка в полном фильтре зажигает чип, снятие — гасит', () => {
    expect(isQuickFilterActive({ companions: [3, 9] }, preset('with_dog'))).toBe(true)
    expect(isQuickFilterActive({ companions: ['9'] as unknown as number[] }, preset('with_dog'))).toBe(true)
    expect(isQuickFilterActive({ companions: [3] }, preset('with_dog'))).toBe(false)
    // Часть «Пешком» в полном списке чип не зажигает: он обещает все три категории.
    expect(isQuickFilterActive({ categories: [21] }, preset('walking'))).toBe(false)
    expect(press({ categories: [21] }, 'walking').categories).toEqual([21, 2, 22])
  })

  it('«На полдня» и «На день» копят значения duration, «Без машины» — флаг', () => {
    const both = press(press({}, 'half_day'), 'day')
    expect(both.duration).toEqual(['half_day', 'day'])
    expect(press(both, 'half_day').duration).toEqual(['day'])
    expect(press({ duration: ['day'] }, 'day').duration).toBeUndefined()

    const noCar = press({}, 'without_car')
    expect(noCar).toEqual({ without_car: true })
    expect(press(noCar, 'without_car')).toEqual({})
  })
})

describe('условия чипов в адресе и в сводке каталога (#3576)', () => {
  it('round-trip адреса: duration и without_car переживают перезагрузку и стираются сбросом', () => {
    const params = new URLSearchParams('page=2')
    applyCatalogStateToSearchParams(params, { filter: { duration: ['half_day', 'day'], without_car: true }, search: '' })

    expect(params.get('duration')).toBe('half_day,day')
    expect(params.get('without_car')).toBe('1')
    expect(buildListTravelInitialFilter(Object.fromEntries(params.entries())))
      .toEqual({ duration: ['half_day', 'day'], without_car: true })

    applyCatalogStateToSearchParams(params, { filter: {}, search: '' })
    expect(params.toString()).toBe('page=2')
  })

  it('мусор в адресе не становится условием', () => {
    expect(buildListTravelInitialFilter({ duration: 'week,,day', without_car: '0' })).toEqual({ duration: ['day'] })
    expect(buildListTravelInitialFilter({ without_car: 'yes' })).toBeUndefined()
  })

  it('выбранные чипы считаются активными условиями и снимаются из сводки', () => {
    const filter: FilterState = { duration: ['half_day', 'day'], without_car: true }
    // Панель фильтров показывает «Сбросить», даже если выбраны только чипы.
    expect(getModernFiltersActiveCount(filter)).toBe(3)

    const onSelect = jest.fn()
    const chips = buildActiveConditionChips({ debSearch: '', filter, onSelect, setSearch: jest.fn() })
    const keys = chips.map((chip) => chip.key)
    expect(keys).toEqual(expect.arrayContaining(['duration:half_day', 'duration:day', 'without_car']))

    chips.find((chip) => chip.key === 'duration:half_day')!.onRemove()
    expect(onSelect).toHaveBeenLastCalledWith('duration', ['day'])
    const remaining = buildActiveConditionChips({ debSearch: '', filter: { duration: ['day'] }, onSelect, setSearch: jest.fn() })
    remaining[0].onRemove()
    expect(onSelect).toHaveBeenLastCalledWith('duration', undefined)

    chips.find((chip) => chip.key === 'without_car')!.onRemove()
    expect(onSelect).toHaveBeenCalledWith('without_car', undefined)
  })
})
