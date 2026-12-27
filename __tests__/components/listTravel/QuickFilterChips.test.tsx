import React from 'react'
import { StyleSheet, Text } from 'react-native'
import { fireEvent, render, within } from '@testing-library/react-native'

import QuickFilterChips from '@/components/listTravel/QuickFilterChips'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { normalizeQuickFilters, QUICK_FILTER_IDS } from '@/components/listTravel/utils/quickFilters'

const presets = normalizeQuickFilters([
  { id: 'with_dog', where: { companions: [9] } },
  { id: 'half_day', where: { duration: 'half_day' } },
  { id: 'day', where: { duration: 'day' } },
  { id: 'without_car', where: { without_car: true } },
  { id: 'walking', where: { categories: [17, 26, 34] } },
])

describe('QuickFilterChips (#3576)', () => {
  it('держит высоту ряда, пока справочник грузится, и ничего не рисует без чипов после загрузки', async () => {
    const pending = await render(
      <QuickFilterChips presets={undefined} filter={{}} onSelect={jest.fn()} pending />,
    )
    const reserve = pending.getByTestId('catalog-quick-filters-pending', { includeHiddenElements: true })
    expect(StyleSheet.flatten(reserve.props.children.props.style)).toMatchObject({
      height: DESIGN_TOKENS.touchTarget.minHeight,
    })

    const loaded = await render(
      <QuickFilterChips presets={[]} filter={{}} onSelect={jest.fn()} />,
    )
    expect(loaded.queryByTestId('catalog-quick-filters')).toBeNull()
    expect(loaded.queryByTestId('catalog-quick-filters-pending', { includeHiddenElements: true })).toBeNull()
  })

  it('keeps catalog links in the same rail before and after the presets arrive', async () => {
    const link = <Text accessibilityRole="link">Места</Text>
    const onSelect = jest.fn()
    const screen = await render(<QuickFilterChips presets={undefined} filter={{}} onSelect={onSelect} pending trailing={link} />)
    const rail = screen.getByTestId('catalog-quick-filters')
    expect(within(rail).getByRole('link', { name: 'Места' })).toBeTruthy()

    await screen.rerender(<QuickFilterChips presets={presets} filter={{}} onSelect={onSelect} trailing={link} />)
    expect(within(screen.getByTestId('catalog-quick-filters')).getByRole('link', { name: 'Места' })).toBeTruthy()
    await fireEvent.press(screen.getByTestId('catalog-quick-filter-with_dog'))
    expect(onSelect).toHaveBeenLastCalledWith('companions', [9])
  })

  it('показывает каждый пресет справочника и использует состояние полного фильтра', async () => {
    const onSelect = jest.fn()
    const screen = await render(
      <QuickFilterChips
        presets={presets}
        filter={{ companions: [3, 9] }}
        onSelect={onSelect}
      />,
    )

    expect(screen.getByTestId('catalog-quick-filters').props.accessibilityRole).toBe('toolbar')
    for (const id of QUICK_FILTER_IDS) {
      expect(screen.getByTestId(`catalog-quick-filter-${id}`)).toBeTruthy()
    }
    expect(screen.getByTestId('catalog-quick-filter-with_dog').props.accessibilityState).toMatchObject({ selected: true })
    expect(screen.getByTestId('catalog-quick-filter-without_car').props.accessibilityState).toMatchObject({ selected: false })

    await fireEvent.press(screen.getByTestId('catalog-quick-filter-with_dog'))
    expect(onSelect).toHaveBeenLastCalledWith('companions', [3])
    await fireEvent.press(screen.getByTestId('catalog-quick-filter-without_car'))
    expect(onSelect).toHaveBeenLastCalledWith('without_car', true)
    await fireEvent.press(screen.getByTestId('catalog-quick-filter-half_day'))
    expect(onSelect).toHaveBeenLastCalledWith('duration', ['half_day'])
  })
})

it('keeps the count slot while pending and shows a confirmed zero for all ages (#5473)', async () => {
  const onSelect = jest.fn()
  const items = normalizeQuickFilters([], [{ id: '3' }, { id: '4' }])
  const row = (childrenTotal?: number) => (
    <QuickFilterChips presets={items} filter={{ companions: [3] }} onSelect={onSelect} childrenTotal={childrenTotal} />
  )
  const screen = await render(row())
  expect(screen.getByTestId('catalog-quick-filter-with_children-count-pending', { includeHiddenElements: true })).toBeTruthy()
  await screen.rerender(row(0))
  expect(screen.getByText('(0)')).toBeTruthy()
  await fireEvent.press(screen.getByRole('button', { name: 'С детьми' }))
  expect(onSelect).toHaveBeenCalledWith('companions', [3, 4])
})
