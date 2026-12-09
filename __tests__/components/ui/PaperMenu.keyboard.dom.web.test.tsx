import type { Root } from 'react-dom/client'

let ReactActual: typeof import('react')
let createRoot: typeof import('react-dom/client').createRoot
let RN: typeof import('react-native')
let Menu: typeof import('@/ui/paper').Menu

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@/ui/paper', () => require('@/ui/paper.web'))
  jest.doMock('@expo/vector-icons/Feather', () => () => null)
  ReactActual = require('react')
  ;({ createRoot } = require('react-dom/client'))
  RN = require('react-native')
  ;({ Menu } = require('@/ui/paper.web'))
  // Чанк клавиатуры резолвится из кэша. Иначе fake timers могут не отпустить import().
  return import('@/components/ui/ConfirmDialog')
})

it('opens the existing radio menu from the keyboard, navigates and restores the trigger after selection or Escape', async () => {
  const { act, createElement, useRef, useState } = ReactActual
  jest.useFakeTimers()
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)
  const select = jest.fn()
  const viewportWidth = jest.replaceProperty(window, 'innerWidth', 250)

  const Harness = () => {
    const anchorRef = useRef<import('react-native').ViewInstance>(null)
    const [visible, setVisible] = useState(false)
    const dismiss = () => setVisible(false)
    return createElement(Menu, {
      visible,
      onDismiss: dismiss,
      accessibilityLabel: 'Sort',
      anchor: createElement(RN.Pressable, { ref: anchorRef, testID: 'sort-trigger', accessibilityRole: 'button', onPress: () => setVisible(true) },
        createElement(RN.Text, null, 'Sort')),
    }, ...['Default', 'Name', 'Ratings', 'Articles'].map((title, index) => createElement(Menu.Item, {
      key: title,
      title,
      role: 'menuitemradio',
      accessibilityState: { checked: index === 0 },
      onPress: () => { select(title); dismiss() },
    })))
  }

  const key = async (target: HTMLElement, value: string) => act(async () => {
    for (const type of ['keydown', 'keyup']) target.dispatchEvent(new KeyboardEvent(type, { key: value, bubbles: true, cancelable: true }))
    // jsdom does not synthesize the browser's default Enter click for a button.
    if (value === 'Enter' && target instanceof HTMLButtonElement) target.click()
    await jest.advanceTimersByTimeAsync(34)
  })
  const active = () => document.activeElement as HTMLElement

  try {
    await act(() => root.render(createElement(Harness)))
    const trigger = container.querySelector<HTMLElement>('[data-testid="sort-trigger"]')!
    const anchor = container.querySelector<HTMLElement>('[data-testid="web-menu-anchor"]')!
    const anchorTop = window.innerHeight - 45
    jest.spyOn(anchor, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, anchorTop, 120, 44))
    trigger.focus()
    await key(trigger, 'Enter')
    await act(async () => { await jest.advanceTimersByTimeAsync(34) })
    expect(active().textContent).toBe('Default')
    expect(active().getAttribute('role')).toBe('menuitemradio')
    expect(active().getAttribute('aria-checked')).toBe('true')
    const panel = document.querySelector<HTMLElement>('[data-testid="web-menu-panel"]')!
    expect(panel.style.bottom).toBe('49px')
    expect(panel.style.width).toBe('234px')
    expect(Number.parseFloat(window.getComputedStyle(panel).minWidth) || 0).toBeLessThanOrEqual(234)
    await key(active(), 'ArrowDown')
    expect(active().textContent).toBe('Name')
    await key(active(), 'End')
    expect(active().textContent).toBe('Articles')
    await key(active(), 'Enter')
    expect(select).toHaveBeenCalledWith('Articles')
    expect(active()).toBe(trigger)

    await key(trigger, 'Enter')
    await act(async () => { await jest.advanceTimersByTimeAsync(34) })
    await key(active(), 'Escape')
    expect(document.querySelector('[role="menu"]')).toBeNull()
    expect(active()).toBe(trigger)
  } finally {
    await act(() => root.unmount())
    container.remove()
    viewportWidth.restore()
    jest.useRealTimers()
  }
})

it.each([false, true])('selects a country by code and returns focus to the actual catalog trigger (compact=%s)', async (compact) => {
  const { act, createElement, useState } = ReactActual
  const { default: PlacesCountryMenu }: typeof import('@/screens/tabs/PlacesCountryMenu') = require('@/screens/tabs/PlacesCountryMenu')
  const { createStyles }: typeof import('@/screens/tabs/PlacesScreen.styles') = require('@/screens/tabs/PlacesScreen.styles')
  const colors = require('@/constants/designSystem').getThemedColors(false)
  const styles = createStyles(colors, compact, !compact)
  const country = { id: null, code: 'pl', name: 'Polska', count: 15 }
  const select = jest.fn()
  jest.useFakeTimers()
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)

  const Harness = () => {
    const [selected, setSelected] = useState<string | null>(null)
    const [visible, setVisible] = useState(false)
    return createElement(PlacesCountryMenu, {
      compact, visible, selectedCountry: selected, selectedCountryLabel: selected ? country.name : null,
      countryFacets: [country], catalogTotal: 15, showLoadedCounts: true, scopeStatus: 'ready',
      onRetry: jest.fn(), onShow: () => setVisible(true), onDismiss: () => setVisible(false),
      onSelect: (code) => { select(code); setSelected(code); setVisible(false) },
      styles, colors,
    })
  }
  const active = () => document.activeElement as HTMLElement
  const key = async (target: HTMLElement, value: string) => act(async () => {
    for (const type of ['keydown', 'keyup']) target.dispatchEvent(new KeyboardEvent(type, { key: value, bubbles: true, cancelable: true }))
    if (value === 'Enter' && target instanceof HTMLButtonElement) target.click()
    await jest.advanceTimersByTimeAsync(68)
  })

  try {
    await act(() => root.render(createElement(Harness)))
    const trigger = container.querySelector<HTMLElement>('[data-testid="places-country-select"]')!
    const anchor = container.querySelector<HTMLElement>('[data-testid="web-menu-anchor"]')!
    jest.spyOn(anchor, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 20, 180, 44))
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu')
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    trigger.focus()
    await key(trigger, 'Enter')
    await act(async () => { await jest.advanceTimersByTimeAsync(34) })
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect(active().getAttribute('aria-checked')).toBe('true')
    const panel = document.querySelector<HTMLElement>('[role="menu"]')!
    const { menuOwnItems } = require('@/components/ui/ConfirmDialog')
    expect(menuOwnItems(panel, 'menuitem').map((item: HTMLElement) => item.textContent)).toEqual([
      'Все страны (15)', 'Polska (15)',
    ])
    await key(active(), 'ArrowDown')
    expect(active().textContent).toBe('Polska (15)')
    await key(active(), 'Enter')
    expect(select).toHaveBeenCalledWith('pl')
    expect(select).toHaveBeenCalledTimes(1)
    expect(active()).toBe(trigger)
    expect(trigger.getAttribute('aria-label')).toContain('Polska')

    await key(trigger, 'Enter')
    await act(async () => { await jest.advanceTimersByTimeAsync(34) })
    expect(active().textContent).toBe('Polska (15)')
    expect(active().getAttribute('aria-checked')).toBe('true')
    await key(active(), 'Tab')
    expect(active().closest('[role="menu"]')).not.toBeNull()
    await key(active(), 'Escape')
    expect(active()).toBe(trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(select).toHaveBeenCalledTimes(1)
  } finally {
    await act(() => root.unmount())
    container.remove()
    jest.useRealTimers()
  }
})

it('keeps outer arrow order while arrows select within each focused theme group', async () => {
  const { act, createElement, useState } = ReactActual
  const ThemeOptionGroup: typeof import('@/components/layout/ThemeOptionGroup').default =
    require('@/components/layout/ThemeOptionGroup').default
  const options = (first: string, last: string) => [first, last].map(label => ({
    value: label, label, renderIcon: () => null,
  }))
  jest.useFakeTimers()
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)

  const Harness = () => {
    const [visible, setVisible] = useState(false)
    const [theme, setTheme] = useState('Light')
    const [festive, setFestive] = useState('Spring')
    return createElement(Menu, {
      visible,
      onDismiss: () => setVisible(false),
      accessibilityLabel: 'Account',
      anchor: createElement(RN.Pressable, { testID: 'account-trigger', accessibilityRole: 'button', onPress: () => setVisible(true) },
        createElement(RN.Text, null, 'Account')),
    },
    createElement(Menu.Item, { key: 'profile', title: 'Profile', onPress: () => setVisible(false) }),
    createElement(ThemeOptionGroup<string>, {
      key: 'theme', testID: 'theme', options: options('Light', 'Dark'), value: theme,
      onChange: setTheme, getAccessibilityLabel: option => option.label,
    }),
    createElement(ThemeOptionGroup<string>, {
      key: 'festive', testID: 'festive', options: options('Spring', 'Winter'), value: festive,
      onChange: setFestive, getAccessibilityLabel: option => option.label,
    }),
    createElement(Menu.Item, { key: 'docs', title: 'Documents', onPress: () => setVisible(false) }))
  }

  const key = async (target: HTMLElement, value: string) => act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true }))
    await jest.advanceTimersByTimeAsync(34)
  })
  const active = () => document.activeElement as HTMLElement

  try {
    await act(() => root.render(createElement(Harness)))
    const trigger = container.querySelector<HTMLElement>('[data-testid="account-trigger"]')!
    const anchor = container.querySelector<HTMLElement>('[data-testid="web-menu-anchor"]')!
    jest.spyOn(anchor, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 20, 120, 44))
    trigger.focus()
    await act(async () => { trigger.click(); await jest.advanceTimersByTimeAsync(34) })
    await act(async () => { await jest.advanceTimersByTimeAsync(34) })
    expect(active().textContent).toBe('Profile')
    expect(active().getAttribute('role')).not.toBe('radio')
    await key(active(), 'ArrowDown')
    expect(active().textContent).toBe('Documents')
    await key(active(), 'ArrowDown')
    expect(active().textContent).toBe('Profile')

    for (const [prefix, first, last] of [['theme', 'Light', 'Dark'], ['festive', 'Spring', 'Winter']]) {
      const firstRadio = document.querySelector<HTMLElement>(`[data-testid="${prefix}-${first}"]`)!
      const lastRadio = document.querySelector<HTMLElement>(`[data-testid="${prefix}-${last}"]`)!
      expect(firstRadio.tabIndex).toBe(0)
      expect(lastRadio.tabIndex).toBe(-1)
      firstRadio.focus()
      await key(firstRadio, 'ArrowDown')
      expect(active()).toBe(lastRadio)
      expect(lastRadio.getAttribute('aria-checked')).toBe('true')
      expect(lastRadio.tabIndex).toBe(0)
      await key(lastRadio, 'ArrowUp')
      expect(active()).toBe(firstRadio)
      expect(firstRadio.getAttribute('aria-checked')).toBe('true')
    }
    await key(active(), 'Escape')
    expect(document.querySelector('[role="menu"]')).toBeNull()
    expect(active()).toBe(trigger)
  } finally {
    await act(() => root.unmount())
    container.remove()
    jest.useRealTimers()
  }
})

it('opens a radio menu on the checked item and keeps arrows on radios', async () => {
  const { act, createElement, useState } = ReactActual
  jest.useFakeTimers()
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)
  const select = jest.fn()

  const Harness = () => {
    const [visible, setVisible] = useState(false)
    const radio = (title: string, checked: boolean) => createElement(RN.Pressable, {
      key: title,
      accessibilityRole: 'radio',
      accessibilityState: { checked },
      'aria-checked': checked ? 'true' : 'false',
      onPress: () => { select(title); setVisible(false) },
    }, createElement(RN.Text, null, title))
    return createElement(Menu, {
      visible,
      onDismiss: () => setVisible(false),
      itemRole: 'radio',
      accessibilityLabel: 'Language',
      anchor: createElement(RN.Pressable, { testID: 'lang-trigger', accessibilityRole: 'button', onPress: () => setVisible(true) },
        createElement(RN.Text, null, 'PL')),
    }, radio('RU', false), radio('PL', true), radio('EN', false))
  }

  const key = async (target: HTMLElement, value: string) => act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true }))
    if (value === ' ' && target instanceof HTMLElement) target.click()
    await jest.advanceTimersByTimeAsync(34)
  })
  const active = () => document.activeElement as HTMLElement

  try {
    await act(() => root.render(createElement(Harness)))
    const trigger = container.querySelector<HTMLElement>('[data-testid="lang-trigger"]')!
    const anchor = container.querySelector<HTMLElement>('[data-testid="web-menu-anchor"]')!
    jest.spyOn(anchor, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 20, 80, 44))
    trigger.focus()
    await act(async () => { trigger.click(); await jest.advanceTimersByTimeAsync(34) })
    await act(async () => { await jest.advanceTimersByTimeAsync(34) })
    expect(active().textContent).toBe('PL')
    expect(active().getAttribute('aria-checked')).toBe('true')
    await key(active(), 'ArrowDown')
    expect(active().textContent).toBe('EN')
    await key(active(), 'ArrowUp')
    expect(active().textContent).toBe('PL')
    await key(active(), 'Escape')
    expect(document.querySelector('[data-testid="web-menu-panel"]')).toBeNull()
    expect(active()).toBe(trigger)
    expect(select).not.toHaveBeenCalled()
  } finally {
    await act(() => root.unmount())
    container.remove()
    jest.useRealTimers()
  }
})
