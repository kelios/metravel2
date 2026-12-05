/**
 * @jest-environment jsdom
 */

// #3687: «Показать ещё» с клавиатуры. Пока страница грузится, кнопка остаётся
// сфокусированной (общий Button при `loading` не ставит `disabled`, иначе
// браузер сбрасывает фокус на <body>); после последней страницы фокус уходит
// на строку итога на месте кнопки, а итог объявляется живой областью.
import type React from 'react'
import type { Root } from 'react-dom/client'

let act: typeof import('react').act
let createElement: typeof import('react').createElement
let createRoot: typeof import('react-dom/client').createRoot
let Button: React.ComponentType<any>
let LoadMoreFooter: React.ComponentType<any>

jest.mock('@expo/vector-icons/Feather', () => () => null)

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ act, createElement } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  Button = require('@/components/ui/Button').default
  ;({ LoadMoreFooter } = require('@/screens/tabs/PlacesLoadMoreFooter'))
})

let container: HTMLDivElement
let root: Root
const render = (element: React.ReactElement) => act(async () => { root.render(element) })
const button = (label: string) => [...container.querySelectorAll<HTMLElement>('[role="button"]')]
  .find((node) => node.textContent?.includes(label)) ?? null

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => { root.unmount() })
  container.remove()
})

describe('Button while loading', () => {
  it('stays an enabled, focused element that announces busy and ignores activation', async () => {
    const onPress = jest.fn()
    await render(createElement(Button, { label: 'Показать ещё', onPress }))
    const node = button('Показать ещё')!
    node.focus()
    await render(createElement(Button, { label: 'Показать ещё', onPress, loading: true }))

    expect(button('Показать ещё')).toBe(node)
    expect(node.hasAttribute('disabled')).toBe(false)
    expect(node.getAttribute('aria-busy')).toBe('true')
    expect(node.getAttribute('tabindex')).not.toBe('-1')
    expect(document.activeElement).toBe(node)
    await act(async () => { node.click() })
    expect(onPress).not.toHaveBeenCalled()
  })

  it('an explicit disabled still disables the element', async () => {
    await render(createElement(Button, { label: 'Готово', disabled: true }))
    expect(button('Готово')!.hasAttribute('disabled')).toBe(true)
  })
})

describe('LoadMoreFooter', () => {
  const footer = (props: Record<string, unknown>) => createElement(LoadMoreFooter, {
    styles: {}, shown: 20, total: 22, failed: false, loading: false, hasMore: true, onPress: () => {}, ...props,
  })
  const status = () => container.querySelector<HTMLElement>('[data-testid="places-load-more-status"]')

  it('announces the shown count politely', async () => {
    await render(footer({}))
    expect(status()?.getAttribute('aria-live')).toBe('polite')
    expect(status()?.textContent).toBe('Показано 20 из 22')
  })

  it('keeps focus on the button while the page loads and moves it to the summary after the last page', async () => {
    await render(footer({}))
    button('Показать ещё')!.focus()
    await render(footer({ loading: true }))
    expect(document.activeElement).toBe(button('Показать ещё'))

    await render(footer({ shown: 22, hasMore: false }))
    expect(button('Показать ещё')).toBeNull()
    expect(document.activeElement).toBe(status())
    expect(status()?.textContent).toBe('Показано 22 из 22')
  })

  it('does not pull focus to the summary when the button was not focused', async () => {
    await render(footer({}))
    await render(footer({ shown: 22, hasMore: false }))
    expect(document.activeElement).toBe(document.body)
  })
})
