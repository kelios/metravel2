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
