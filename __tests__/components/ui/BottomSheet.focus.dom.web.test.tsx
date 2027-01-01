import type React from 'react'
import type { Root } from 'react-dom/client'

// #4082: диалог нижнего листа на web в настоящем DOM react-native-web. Фокус
// уходил на подложку «Закрыть меню действий», окно без имени до `animationend`.
let act: typeof import('react').act
let createElement: typeof import('react').createElement
let useState: typeof import('react').useState
let createRoot: typeof import('react-dom/client').createRoot
let RN: typeof import('react-native')
let ActionListSheet: React.ComponentType<any>
let BottomSheet: React.ComponentType<any>
let InfoSheet: React.ComponentType<any>

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@expo/vector-icons/Feather', () => {
    const ReactActual = jest.requireActual('react')
    const { Text } = require('react-native')
    const Feather = ({ name, size: _size, color, style, ...props }: any) =>
      ReactActual.createElement(Text, { ...props, style: [{ color }, style] }, String(name))
    return { __esModule: true, default: Feather }
  })
  ;({ act, createElement, useState } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  RN = require('react-native')
  ActionListSheet = require('@/components/ui/ActionListSheet').default
  BottomSheet = require('@/components/ui/BottomSheet').default
  InfoSheet = require('@/components/ui/InfoSheet').default
})

describe('BottomSheet на web: диалог, фокус и Escape (#4082)', () => {
  let container: HTMLDivElement
  let root: Root
  const onClose = jest.fn()

  const byTestId = (testID: string) => document.body.querySelector<HTMLElement>(`[data-testid="${testID}"]`)
  const dialog = () => document.body.querySelector<HTMLElement>('[role="dialog"]')
  const modalInDom = () => document.body.querySelector('[aria-modal="true"]')

  const Host = ({ placement }: { placement?: 'bottom' | 'center' }) => {
    const [visible, setVisible] = useState(false)
    const close = () => {
      onClose()
      setVisible(false)
    }
    const opener = createElement(
      RN.Pressable,
      { testID: 'opener', accessibilityRole: 'button', onPress: () => setVisible(true) },
      createElement(RN.Text, null, 'Открыть'),
    )
    const sheet = placement
      ? createElement(BottomSheet, { visible, onClose: close, title: 'Сохранить офлайн', placement })
      : createElement(ActionListSheet, {
          visible,
          onClose: close,
          title: 'Навигация и действия',
          actions: [{ key: 'map', label: 'Google Maps', icon: 'map', onPress: jest.fn(), testID: 'row-map' }],
        })
    return createElement(RN.View, null, opener, sheet)
  }

  const open = async (placement?: 'bottom' | 'center') => {
    await act(async () => root.render(createElement(Host, { placement })))
    const opener = byTestId('opener')!
    opener.focus()
    await act(async () => opener.click())
    return opener
  }

  beforeEach(() => {
    onClose.mockClear()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
  })

  it.each([
    ['список действий', undefined, 'Навигация и действия'],
    ['центрированный лист', 'center', 'Сохранить офлайн'],
  ] as const)('%s: диалог назван заголовком сразу при открытии, фокус внутри панели, не на подложке', async (_name, placement, title) => {
    await open(placement)
    const node = dialog()
    expect(node?.getAttribute('aria-modal')).toBe('true')
    const labelledBy = node?.getAttribute('aria-labelledby')
    expect(labelledBy).toBeTruthy()
    expect(document.getElementById(labelledBy!)?.textContent).toBe(title)

    const backdrop = byTestId('bottom-sheet-backdrop')!
    expect(backdrop.getAttribute('aria-hidden')).toBe('true')
    expect(backdrop.hasAttribute('tabindex')).toBe(false)
    expect(byTestId('bottom-sheet-panel')!.contains(document.activeElement)).toBe(true)
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Закрыть')
  })

  it('Escape закрывает окно и возвращает фокус на кнопку открытия', async () => {
    const opener = await open()
    await act(async () => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', bubbles: true }))
    })
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(modalInDom()).toBeNull()
    expect(document.activeElement).toBe(opener)
  })

  it('action sheet wraps only boundary Tab through enabled, painted controls (#5082)', async () => {
    const labels = ['Google Maps', 'Apple Maps', 'Organic Maps', 'Waze', 'Яндекс Карты',
      'Яндекс Навигатор', 'OpenStreetMap', 'Поделиться в Telegram']
    const Fixture = () => {
      const [visible, setVisible] = useState(false)
      return createElement(RN.View, null,
        createElement(RN.Pressable, { testID: 'wrap-opener', accessibilityRole: 'button', onPress: () => setVisible(true) },
          createElement(RN.Text, null, 'Открыть')),
        createElement(ActionListSheet, {
          visible,
          onClose: () => setVisible(false),
          title: 'Навигация и действия',
          actions: labels.map((label, index) => ({ key: String(index), label, icon: 'map', onPress: jest.fn() })),
        }, createElement('button', { disabled: true }, 'Disabled fixture'),
        createElement('button', { style: { display: 'none' } }, 'Hidden fixture')))
    }
    await act(async () => root.render(createElement(Fixture)))
    const opener = byTestId('wrap-opener')!
    opener.focus()
    await act(async () => opener.click())
    const node = dialog()!
    const close = node.querySelector<HTMLElement>('[aria-label="Закрыть"]')!
    const last = node.querySelector<HTMLElement>('[aria-label="Поделиться в Telegram"]')!
    const google = node.querySelector<HTMLElement>('[aria-label="Google Maps"]')!
    expect(document.activeElement).toBe(close)

    const pressTab = async (target: HTMLElement, shiftKey = false) => {
      const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true })
      await act(async () => target.dispatchEvent(event))
      return event.defaultPrevented
    }
    expect(await pressTab(close, true)).toBe(true)
    expect(document.activeElement).toBe(last)
    expect(await pressTab(last)).toBe(true)
    expect(document.activeElement).toBe(close)

    google.focus()
    expect(await pressTab(google)).toBe(false)
    expect(document.activeElement).toBe(google)
    await act(async () => document.activeElement!.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', bubbles: true })))
    expect(dialog()).toBeNull()
    expect(document.activeElement).toBe(opener)
  })

  it('a generic BottomSheet does not take over boundary Tab', async () => {
    await open('center')
    const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true })
    await act(async () => document.activeElement!.dispatchEvent(event))
    expect(event.defaultPrevented).toBe(false)
  })

  it('a paragraph-only InfoSheet preserves RNW keyboard access to its body', async () => {
    await act(async () => root.render(createElement(InfoSheet, {
      visible: true,
      onClose,
      title: 'Подробнее',
      paragraphs: Array.from({ length: 20 }, (_, i) => `Paragraph ${i}`),
    })))
    const close = dialog()!.querySelector<HTMLElement>('[aria-label="Закрыть"]')!
    const scrollBody = byTestId('bottom-sheet-body')!
    expect(document.activeElement).toBe(close)
    expect(scrollBody.contains(byTestId('info-sheet-body'))).toBe(true)
    for (const shiftKey of [true, false]) {
      const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true })
      await act(async () => close.dispatchEvent(event))
      expect(event.defaultPrevented).toBe(false)
    }
  })

  it('клик по подложке закрывает окно, как раньше', async () => {
    const opener = await open()
    await act(async () => {
      byTestId('bottom-sheet-backdrop')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(modalInDom()).toBeNull()
    expect(document.activeElement).toBe(opener)
  })
})
