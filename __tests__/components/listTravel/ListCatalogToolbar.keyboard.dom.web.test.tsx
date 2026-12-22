import type { Root } from 'react-dom/client'

// #3590: the catalog sort must be operable from the keyboard on web through the
// shared Menu contract (focus enters, arrows, Escape, focus returns, aria-checked).
let ReactActual: typeof import('react')
let createRoot: typeof import('react-dom/client').createRoot
let ListCatalogToolbar: typeof import('@/components/listTravel/ListCatalogToolbar').default

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@expo/vector-icons/Feather', () => {
    const React = require('react')
    return ({ name }: { name: string }) => React.createElement('span', null, name)
  })
  jest.doMock('@/ui/paper', () => jest.requireActual('@/ui/paper.web'))
  jest.doMock('@/hooks/useTheme', () => ({
    useThemedColors: () => new Proxy({}, { get: () => '#123456' }),
  }))
  ReactActual = require('react')
  ;({ createRoot } = require('react-dom/client'))
  ListCatalogToolbar = require('@/components/listTravel/ListCatalogToolbar').default
  return import('@/components/ui/ConfirmDialog')
})

it('opens the sort from the keyboard, walks options, closes on Escape and marks the selected one (#3590)', async () => {
  const { act, createElement } = ReactActual
  jest.useFakeTimers()
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)
  const onSortChange = jest.fn()

  const key = async (target: HTMLElement, value: string) => act(async () => {
    for (const type of ['keydown', 'keyup']) target.dispatchEvent(new KeyboardEvent(type, { key: value, bubbles: true, cancelable: true }))
    await jest.advanceTimersByTimeAsync(34)
  })
  const active = () => document.activeElement as HTMLElement
  const open = async (trigger: HTMLElement) => {
    trigger.focus()
    await act(async () => { trigger.click(); await jest.advanceTimersByTimeAsync(34) })
    await act(async () => { await jest.advanceTimersByTimeAsync(34) })
  }

  try {
    await act(() => root.render(createElement(ListCatalogToolbar, {
      sortOptions: [
        { id: 'newest', name: 'Сначала новые' },
        { id: 'oldest', name: 'Сначала старые' },
        { id: 'popular_desc', name: 'Популярные' },
      ],
      sortValue: 'oldest',
      onSortChange,
      density: 'comfortable',
      onDensityChange: jest.fn(),
      compactLayout: false,
      inline: true,
    })))
    const trigger = container.querySelector<HTMLElement>('[data-testid="catalog-sort-trigger"]')!
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu')

    await open(trigger)
    expect(active().getAttribute('role')).toBe('menuitemradio')
    const option = (id: string) => document.querySelector<HTMLElement>(`[data-testid="sort-option-${id}"]`)!
    expect(option('oldest').getAttribute('aria-checked')).toBe('true')
    expect(option('newest').getAttribute('aria-checked')).toBe('false')
    expect(active()).toBe(option('oldest'))

    await key(active(), 'ArrowDown')
    expect(active()).toBe(option('popular_desc'))
    await key(active(), 'Home')
    expect(active()).toBe(option('newest'))
    await key(active(), 'End')
    expect(active()).toBe(option('popular_desc'))

    await key(active(), 'Escape')
    expect(document.querySelector('[data-testid="web-menu-panel"]')).toBeNull()
    expect(active()).toBe(trigger)
    expect(onSortChange).not.toHaveBeenCalled()

    await open(trigger)
    expect(active()).toBe(option('oldest'))
    await key(active(), 'ArrowUp')
    expect(active()).toBe(option('newest'))
    await key(active(), 'ArrowUp')
    expect(active()).toBe(option('popular_desc'))
    await act(async () => { active().click(); await jest.advanceTimersByTimeAsync(34) })
    expect(onSortChange).toHaveBeenCalledWith('popular_desc')
    expect(document.querySelector('[data-testid="web-menu-panel"]')).toBeNull()
    expect(active()).toBe(trigger)
  } finally {
    await act(() => root.unmount())
    container.remove()
    jest.useRealTimers()
  }
})

// #3694: «Компактный вид / Крупные карточки» меняли только стиль — у кнопок не было
// состояния выбора, и скринридер не озвучивал, какой вид выбран.
it('exposes the chosen card view and travel status as pressed toggle buttons in labelled groups (#3694)', async () => {
  const { act, createElement } = ReactActual
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)
  const onDensityChange = jest.fn()
  const onStatusModeChange = jest.fn()
  const render = (density: 'comfortable' | 'compact') => act(() => root.render(createElement(ListCatalogToolbar, {
    sortOptions: [],
    sortValue: 'newest',
    onSortChange: jest.fn(),
    density,
    onDensityChange,
    statusMode: 'drafts',
    onStatusModeChange,
    showStatusModeToggle: true,
    compactLayout: false,
    inline: true,
  })))
  const button = (testID: string) => container.querySelector<HTMLElement>(`[data-testid="${testID}"]`)!

  try {
    await render('compact')
    expect(button('density-compact').getAttribute('aria-pressed')).toBe('true')
    expect(button('density-comfortable').getAttribute('aria-pressed')).toBe('false')
    expect(button('density-compact').getAttribute('role')).toBe('button')
    const groups = Array.from(container.querySelectorAll<HTMLElement>('[role="group"]'))
    expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual([
      'Статус моих путешествий',
      'Плотность списка',
    ])
    expect(button('travel-status-drafts').getAttribute('aria-pressed')).toBe('true')
    expect(button('travel-status-all').getAttribute('aria-pressed')).toBe('false')

    // Native <button>: Tab reaches it and the browser turns Enter/Space into a click.
    const comfortable = button('density-comfortable')
    expect(comfortable.tagName).toBe('BUTTON')
    comfortable.focus()
    expect(document.activeElement).toBe(comfortable)
    await act(async () => comfortable.click())
    expect(onDensityChange).toHaveBeenLastCalledWith('comfortable')
    await act(async () => button('travel-status-all').click())
    expect(onStatusModeChange).toHaveBeenLastCalledWith('all')

    await render('comfortable')
    expect(button('density-comfortable').getAttribute('aria-pressed')).toBe('true')
    expect(button('density-compact').getAttribute('aria-pressed')).toBe('false')
  } finally {
    await act(() => root.unmount())
    container.remove()
  }
})
