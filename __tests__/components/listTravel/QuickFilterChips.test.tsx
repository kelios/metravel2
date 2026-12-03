import React from 'react'
import { StyleSheet } from 'react-native'
import { fireEvent, render } from '@testing-library/react-native'

import QuickFilterChips from '@/components/listTravel/QuickFilterChips'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { buildFacetCounts } from '@/components/listTravel/utils/filterGroups'
import { normalizeQuickFilters } from '@/components/listTravel/utils/quickFilters'

const presets = normalizeQuickFilters([
  { id: 'with_dog', where: { companions: [9] } },
  { id: 'half_day', where: { duration: 'half_day' } },
  { id: 'without_car', where: { without_car: true } },
])

describe('QuickFilterChips (#3576)', () => {
  it('держит высоту ряда, пока справочник грузится, и ничего не рисует без чипов после загрузки', async () => {
    const pending = await render(
      <QuickFilterChips presets={undefined} filter={{}} facetCounts={{}} onSelect={jest.fn()} pending />,
    )
    const reserve = pending.getByTestId('catalog-quick-filters-pending', { includeHiddenElements: true })
    expect(StyleSheet.flatten(reserve.props.children.props.style)).toMatchObject({
      height: DESIGN_TOKENS.touchTarget.minHeight,
    })

    const loaded = await render(
      <QuickFilterChips presets={[]} filter={{}} facetCounts={{}} onSelect={jest.fn()} />,
    )
    expect(loaded.queryByTestId('catalog-quick-filters')).toBeNull()
    expect(loaded.queryByTestId('catalog-quick-filters-pending', { includeHiddenElements: true })).toBeNull()
  })

  it('состояние чипа — из полного фильтра, нажатие отдаёт патч в onSelect, пустой невыбранный скрыт', async () => {
    const onSelect = jest.fn()
    const facetCounts = buildFacetCounts({ duration: [{ id: 'half_day', count: 0 }] })
    const screen = await render(
      <QuickFilterChips
        presets={presets}
        filter={{ companions: [3, 9] }}
        facetCounts={facetCounts}
        onSelect={onSelect}
      />,
    )

    expect(screen.getByTestId('catalog-quick-filters').props.accessibilityRole).toBe('toolbar')
    expect(screen.queryByTestId('catalog-quick-filter-half_day')).toBeNull()
    expect(screen.getByTestId('catalog-quick-filter-with_dog').props.accessibilityState).toMatchObject({ selected: true })
    expect(screen.getByTestId('catalog-quick-filter-without_car').props.accessibilityState).toMatchObject({ selected: false })

    await fireEvent.press(screen.getByTestId('catalog-quick-filter-with_dog'))
    expect(onSelect).toHaveBeenLastCalledWith('companions', [3])
    await fireEvent.press(screen.getByTestId('catalog-quick-filter-without_car'))
    expect(onSelect).toHaveBeenLastCalledWith('without_car', true)
  })

  it('пока фасеты перезапрашиваются, пустой чип не всплывает: держатся последние счётчики', async () => {
    const facetCounts = buildFacetCounts({ duration: [{ id: 'half_day', count: 0 }] })
    const screen = await render(
      <QuickFilterChips presets={presets} filter={{}} facetCounts={facetCounts} onSelect={jest.fn()} />,
    )
    expect(screen.queryByTestId('catalog-quick-filter-half_day')).toBeNull()

    await screen.rerender(<QuickFilterChips presets={presets} filter={{ without_car: true }} facetCounts={{}} onSelect={jest.fn()} />)
    expect(screen.queryByTestId('catalog-quick-filter-half_day')).toBeNull()
    expect(screen.getByTestId('catalog-quick-filter-without_car').props.accessibilityState).toMatchObject({ selected: true })

    await screen.rerender(
      <QuickFilterChips
        presets={presets}
        filter={{ without_car: true }}
        facetCounts={buildFacetCounts({ duration: [{ id: 'half_day', count: 4 }] })}
        onSelect={jest.fn()}
      />,
    )
    expect(screen.getByTestId('catalog-quick-filter-half_day')).toBeTruthy()
  })
})
