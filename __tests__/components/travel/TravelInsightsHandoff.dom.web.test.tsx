import type { Root } from 'react-dom/client'
import type { CollapsibleSectionProps } from '@/components/travel/details/sections/CollapsibleSection'

let act: typeof import('react').act
let createElement: typeof import('react').createElement
let hydrateRoot: typeof import('react-dom/client').hydrateRoot
let renderToString: typeof import('react-dom/server.node').renderToString
let CollapsibleSection: typeof import('@/components/travel/details/sections/CollapsibleSection').CollapsibleSection

jest.mock('@/components/travel/details/TravelDetailsStyles', () => ({ useTravelDetailsStyles: () => ({}) }))
jest.mock('@/components/travel/details/TravelDetailsIcons', () => ({ Icon: () => null }))
jest.mock('@/hooks/useTheme', () => ({ useThemedColors: () => ({ primaryDark: '#000' }) }))
jest.mock('@/components/ui/ImageCardMedia', () => () => null)

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ act, createElement } = require('react'))
  ;({ hydrateRoot } = require('react-dom/client'))
  ;({ renderToString } = require('react-dom/server.node'))
  ;({ CollapsibleSection } = require('@/components/travel/details/sections/CollapsibleSection'))
})

// JSDOM's HTMLElement.click() timestamps can coincide to the millisecond.
// CardActionPressable intentionally ignores the same activation timestamp,
// so model distinct user clicks explicitly while keeping real DOM dispatch.
function clickAt(button: HTMLElement, timeStamp: number) {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
  Object.defineProperty(event, 'timeStamp', { value: timeStamp })
  button.dispatchEvent(event)
}

it('preserves the actually painted controlled disclosure when the desktop takes ownership', async () => {
  const title = 'Рекомендации'
  const makeTree = (controlled: boolean | undefined, initiallyOpen: boolean, onToggle?: (value: boolean) => void) =>
    createElement(CollapsibleSection, { title, initiallyOpen, open: controlled, onToggle } as CollapsibleSectionProps,
      createElement('p', { 'data-testid': 'article-advice' }, 'Travel advice'))
  const container = document.createElement('div')
  container.innerHTML = renderToString(makeTree(true, false))
  document.body.appendChild(container)
  const button = container.querySelector<HTMLElement>('[role="button"]')!
  const article = container.querySelector('[data-testid="article-advice"]')
  const errors: unknown[] = []
  let root: Root | undefined
  try {
    expect(button.getAttribute('aria-expanded')).toBe('true')
    expect(article).not.toBeNull()
    await act(async () => { root = hydrateRoot(container, makeTree(true, false), { onRecoverableError: e => errors.push(e) }) })
    button.focus()
    // The width store resolves after SSR. Neither the open panel nor its control
    // should disappear while changing from a mobile controller to desktop local state.
    await act(async () => root!.render(makeTree(undefined, true)))
    expect(container.querySelector('[role="button"]')).toBe(button)
    expect(container.querySelector('[data-testid="article-advice"]')).toBe(article)
    expect(button.getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(button)
    await act(async () => clickAt(button, 100))
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(container.querySelector('[data-testid="article-advice"]')).toBeNull()
    // The exact same activation must not toggle twice.
    await act(async () => clickAt(button, 100))
    expect(button.getAttribute('aria-expanded')).toBe('false')
    await act(async () => clickAt(button, 300))
    expect(button.getAttribute('aria-expanded')).toBe('true')
    expect(container.querySelector('[data-testid="article-advice"]')).not.toBeNull()
    expect(errors).toEqual([])
  } finally {
    await act(async () => root?.unmount())
    container.remove()
  }
})

it('preserves the last controlled closed state and mobile toggles across the handoff', async () => {
  const onToggle = jest.fn()
  const makeTree = (open: boolean | undefined) => createElement(CollapsibleSection, {
    title: 'Впечатления', initiallyOpen: true, open, onToggle: open === undefined ? undefined : onToggle,
  } as CollapsibleSectionProps, createElement('span', { 'data-testid': 'insight' }, 'A useful insight'))
  const container = document.createElement('div')
  container.innerHTML = renderToString(makeTree(true))
  document.body.appendChild(container)
  const button = container.querySelector<HTMLElement>('[role="button"]')!
  let root: Root | undefined
  try {
    await act(async () => { root = hydrateRoot(container, makeTree(true)) })
    await act(async () => clickAt(button, 100))
    expect(onToggle).toHaveBeenLastCalledWith(false)
    expect(button.getAttribute('aria-expanded')).toBe('true') // mobile controller remains authoritative
    await act(async () => root!.render(makeTree(false)))
    expect(button.getAttribute('aria-expanded')).toBe('false')
    await act(async () => root!.render(makeTree(undefined)))
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(container.querySelector('[data-testid="insight"]')).toBeNull()
    await act(async () => clickAt(button, 300))
    expect(button.getAttribute('aria-expanded')).toBe('true')
    expect(container.querySelector('[data-testid="insight"]')).not.toBeNull()
  } finally {
    await act(async () => root?.unmount())
    container.remove()
  }
})
