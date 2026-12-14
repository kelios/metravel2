import type { Root } from 'react-dom/client'

let ReactActual: typeof import('react')
let createRoot: typeof import('react-dom/client').createRoot
let Sheet: typeof import('@/components/quests/QuestModalSheet').default

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@expo/vector-icons/Feather', () => () => null)
  jest.doMock('@/components/ui/ModalToastHost', () => () => null)
  jest.doMock('@/hooks/useTheme', () => ({ useThemedColors: () => new Proxy({}, { get: () => '#111' }) }))
  ReactActual = require('react')
  ;({ createRoot } = require('react-dom/client'))
  Sheet = require('@/components/quests/QuestModalSheet').default
})

it('names only the RNW dialog, initially focuses the close action, and preserves Escape and backdrop', async () => {
  const { act, createElement, useState } = ReactActual
  const container = document.body.appendChild(document.createElement('div'))
  const root: Root = createRoot(container)
  const Harness = () => {
    const [open, setOpen] = useState(false)
    return createElement(ReactActual.Fragment, null,
      createElement('button', { 'data-testid': 'review-opener', onClick: () => setOpen(true) }, 'Открыть'),
      createElement(Sheet, {
        visible: open, onClose: () => setOpen(false), title: 'Отзывы о квесте', closeLabel: 'Закрыть',
        overlayLabel: 'Закрыть отзывы', testID: 'reviews', closeTestID: 'reviews-close',
        animationType: 'none', nameWebDialog: true, children: createElement('button', null, 'Фото'),
      }))
  }
  try {
    await act(async () => root.render(createElement(Harness)))
    const opener = container.querySelector<HTMLElement>('[data-testid="review-opener"]')!
    opener.focus()
    await act(async () => opener.click())
    const dialogs = document.querySelectorAll('[role="dialog"]')
    expect(dialogs).toHaveLength(1)
    expect(dialogs[0].getAttribute('aria-label')).toBe('Отзывы о квесте')
    expect(document.activeElement?.getAttribute('data-testid')).toBe('reviews-close')
    const backdrop = document.querySelector<HTMLElement>('[data-testid="reviews-backdrop"]')!
    expect(backdrop.hasAttribute('tabindex')).toBe(false)
    expect(backdrop.getAttribute('aria-hidden')).toBe('true')
    await act(async () => document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape' })))
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(document.activeElement).toBe(opener)
    await act(async () => opener.click())
    await act(async () => document.querySelector<HTMLElement>('[data-testid="reviews-backdrop"]')!.click())
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})
