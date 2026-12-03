import type { Root } from 'react-dom/client'

let ReactActual: typeof import('react')
let createRoot: typeof import('react-dom/client').createRoot
let RN: typeof import('react-native')
let Menu: typeof import('@/ui/paper').Menu

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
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

it('keeps a nested theme radiogroup out of the initial focus and the arrow order', async () => {
  const { act, createElement, useState } = ReactActual
  jest.useFakeTimers()
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)

  const Harness = () => {
    const [visible, setVisible] = useState(false)
    return createElement(Menu, {
      visible,
      onDismiss: () => setVisible(false),
      accessibilityLabel: 'Account',
      anchor: createElement(RN.Pressable, { testID: 'account-trigger', accessibilityRole: 'button', onPress: () => setVisible(true) },
        createElement(RN.Text, null, 'Account')),
    },
    createElement(Menu.Item, { key: 'profile', title: 'Profile', onPress: () => setVisible(false) }),
    createElement(RN.View, { key: 'theme', accessibilityRole: 'radiogroup' },
      createElement(RN.Pressable, {
        accessibilityRole: 'radio',
        accessibilityState: { checked: true },
        'aria-checked': 'true',
      }, createElement(RN.Text, null, 'Theme'))),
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
