import type { Root } from 'react-dom/client'

// #3722 (/search) и #3614 (/roulette): обе панели рендерят ModernFilters. RNW
// активирует Pressable пробелом только для роли button, поэтому флажок страны
// переключался Enter-ом, а Space оставлял aria-checked=false.
let ReactActual: typeof import('react')
let createRoot: typeof import('react-dom/client').createRoot
let ModernFilters: typeof import('@/components/listTravel/ModernFilters').default
let SortOptionItem: typeof import('@/components/listTravel/filters/SortOptionItem').default
let createModernFiltersStyles: typeof import('@/components/listTravel/filters/modernFiltersStyles').createModernFiltersStyles
let getThemedColors: typeof import('@/constants/designSystem').getThemedColors

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  // The jest-expo preset resolves `.native` files; the browser gets this variant.
  jest.doMock('@/components/ui/KeyboardFormScrollView', () => jest.requireActual('@/components/ui/KeyboardFormScrollView.tsx'))
  jest.doMock('@expo/vector-icons/Feather', () => {
    const React = require('react')
    return ({ name }: { name: string }) => React.createElement('span', null, name)
  })
  jest.doMock('@/hooks/useTheme', () => ({
    useThemedColors: () => require('@/constants/designSystem').getThemedColors(false),
  }))
  ReactActual = require('react')
  ;({ createRoot } = require('react-dom/client'))
  ModernFilters = require('@/components/listTravel/ModernFilters').default
  SortOptionItem = require('@/components/listTravel/filters/SortOptionItem').default
  ;({ createModernFiltersStyles } = require('@/components/listTravel/filters/modernFiltersStyles'))
  ;({ getThemedColors } = require('@/constants/designSystem'))
})

describe('filter panel rows react to Space like Enter (#3722)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await ReactActual.act(async () => root.unmount())
    container.remove()
  })

  const press = async (node: HTMLElement, value: string) => {
    const down = new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true })
    await ReactActual.act(async () => {
      node.dispatchEvent(down)
      node.dispatchEvent(new KeyboardEvent('keyup', { key: value, bubbles: true, cancelable: true }))
    })
    return down
  }

  const renderPanel = async (props: Partial<React.ComponentProps<typeof ModernFilters>> = {}) => {
    const onFilterChange = jest.fn()
    await ReactActual.act(async () => root.render(ReactActual.createElement(ModernFilters, {
      initialViewportWidth: 1440,
      filterGroups: [
        { key: 'countries', title: 'Kraje', options: [{ id: '160', name: 'Polska' }], multiSelect: true },
        { key: 'over_nights_stay', title: 'Nocleg', options: [{ id: '2', name: 'Hotel' }], multiSelect: false },
      ],
      selectedFilters: {},
      onFilterChange,
      onResetGroup: jest.fn(),
      onClearAll: jest.fn(),
      ...props,
    })))
    const row = (role: string, name: string) =>
      container.querySelector<HTMLElement>(`[role="${role}"][aria-label="${name}"]`)!
    return { onFilterChange, row }
  }

  it.each([' ', 'Enter'])('toggles the country checkbox once with %j and keeps aria-checked in the DOM', async (value) => {
    const { onFilterChange, row } = await renderPanel()
    const country = row('checkbox', 'Polska')
    expect(country.getAttribute('aria-checked')).toBe('false')

    country.focus()
    const down = await press(country, value)

    expect(onFilterChange).toHaveBeenCalledTimes(1)
    expect(onFilterChange).toHaveBeenCalledWith('countries', '160')
    if (value === ' ') expect(down.defaultPrevented).toBe(true)
  })

  it('marks a selected country as checked and keeps mouse activation', async () => {
    const { onFilterChange, row } = await renderPanel({ selectedFilters: { countries: ['160'] } })
    const country = row('checkbox', 'Polska')
    expect(country.getAttribute('aria-checked')).toBe('true')

    await ReactActual.act(async () => country.click())
    expect(onFilterChange).toHaveBeenCalledWith('countries', '160')
  })

  it('selects a single-choice option and toggles a status row with Space', async () => {
    const onToggleDraftsOnly = jest.fn()
    const { onFilterChange, row } = await renderPanel({ showDraftsOnly: true, draftsOnlyValue: false, onToggleDraftsOnly })

    const hotel = row('radio', 'Hotel')
    hotel.focus()
    await press(hotel, ' ')
    expect(onFilterChange).toHaveBeenCalledWith('over_nights_stay', '2')

    const drafts = container.querySelector<HTMLElement>('[data-testid="filter-drafts-only"]')!
    expect(drafts.getAttribute('role')).toBe('checkbox')
    expect(drafts.getAttribute('aria-checked')).toBe('false')
    drafts.focus()
    await press(drafts, ' ')
    expect(onToggleDraftsOnly).toHaveBeenCalledTimes(1)
  })

  it('selects a sort option with Space and exposes its checked state', async () => {
    const onPress = jest.fn()
    const colors = getThemedColors(false)
    await ReactActual.act(async () => root.render(ReactActual.createElement(SortOptionItem, {
      option: { id: 'new', name: 'Nowe' },
      isSelected: true,
      onPress,
      styles: createModernFiltersStyles(colors),
      colors,
    })))
    const option = container.querySelector<HTMLElement>('[role="radio"]')!
    expect(option.getAttribute('aria-checked')).toBe('true')

    option.focus()
    await press(option, ' ')
    expect(onPress).toHaveBeenCalledTimes(1)
  })
})
