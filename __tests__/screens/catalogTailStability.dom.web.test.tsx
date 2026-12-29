/** @jest-environment jsdom */

// #5531: хвост растущего списка на настоящем react-dom. Кнопка каталога держит фокус
// (#3687), а резерв следующей страницы /places — новый узел после каждого ответа:
// переехавший вниз прежний узел браузер засчитывает сдвигом макета.
import type React from 'react'
import type { Root } from 'react-dom/client'

let act: typeof import('react').act
let createElement: typeof import('react').createElement
let createRoot: typeof import('react-dom/client').createRoot
let CatalogLoadMoreSlot: React.ComponentType<any>
let PlacesWindowedGrid: React.ComponentType<any>

jest.mock('@expo/vector-icons/Feather', () => () => null)
jest.mock('@/screens/tabs/PlacesScreen.parts', () => ({ PlaceCard: () => null, SkeletonGrid: () => null }))

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ act, createElement } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  CatalogLoadMoreSlot = require('@/components/listTravel/CatalogLoadMoreSlot').default
  ;({ PlacesWindowedGrid } = require('@/screens/tabs/PlacesWindowedGrid'))
})

let container: HTMLDivElement
let root: Root
const render = (element: React.ReactElement) => act(async () => { root.render(element) })
const byTestId = (id: string) => container.querySelector<HTMLElement>(`[data-testid="${id}"]`)

beforeEach(() => {
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => { root.unmount() })
  container.remove()
})

describe('CatalogLoadMoreSlot', () => {
  const slot = (props: Record<string, unknown> = {}) => createElement(CatalogLoadMoreSlot, {
    hasMore: true, autoContinue: false, loading: false, failed: false, onPress: () => {}, ...props,
  })

  it('keeps the pressed button focused through loading and recovers focus after the last page', async () => {
    await render(slot())
    const button = byTestId('catalog-show-more-routes')!
    button.focus()
    await render(slot({ loading: true }))
    expect(byTestId('catalog-show-more-routes')).toBe(button)
    expect(document.activeElement).toBe(button)
    await render(slot({ hasMore: false }))
    expect(byTestId('catalog-pagination-slot')).toBeNull()
    expect(document.activeElement).not.toBe(document.body)
    expect(container.contains(document.activeElement)).toBe(true)
  })

  it('does not take focus when the reader never used the button', async () => {
    await render(slot())
    await render(slot({ hasMore: false }))
    expect(document.activeElement).toBe(document.body)
  })
})

describe('PlacesWindowedGrid reserve', () => {
  const grid = (size: number) => createElement(PlacesWindowedGrid, {
    places: Array.from({ length: size }, (_, i) => ({ id: String(i + 1) })),
    columns: 3, parentTop: 0, firstScreenCount: 0, footer: null,
    pendingCount: 20, onOpenMap: () => {}, onOpenTravel: () => {}, styles: {},
  })

  it('mounts a new reserve for every page instead of moving the previous one down', async () => {
    await render(grid(21))
    const reserve = byTestId('places-next-page')
    expect(reserve).not.toBeNull()
    await render(grid(21))
    expect(byTestId('places-next-page')).toBe(reserve)
    await render(grid(41))
    expect(byTestId('places-next-page')).not.toBeNull()
    expect(byTestId('places-next-page')).not.toBe(reserve)
  })
})
