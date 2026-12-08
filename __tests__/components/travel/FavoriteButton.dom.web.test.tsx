import type React from 'react'
import type { Root } from 'react-dom/client'

let act: typeof import('react').act
let createElement: typeof import('react').createElement
let createRoot: typeof import('react-dom/client').createRoot
let FavoriteButton: React.ComponentType<any>
let favorite = false
const toggle = jest.fn()

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@/hooks/useFavoriteToggle', () => ({
    useFavoriteToggle: () => ({ isFavorite: () => favorite, toggle, pending: false }),
  }))
  jest.doMock('@expo/vector-icons/Feather', () => ({ __esModule: true, default: () => null }))
  ;({ act, createElement } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  FavoriteButton = require('@/components/travel/FavoriteButton').default
})

it.each(['overlay', 'plain'])('%s favorite action carries its current label as a DOM title (#2284)', async (variant) => {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)
  favorite = false
  const renderButton = () => root.render(createElement(FavoriteButton, {
    id: 5, type: 'travel', title: 'Мост', url: '/travels/most', variant, size: favorite ? 25 : 24,
  }))
  try {
    await act(async () => renderButton())
    const button = container.querySelector('[role="button"]') as HTMLElement
    expect(button.getAttribute('title')).toBe(button.getAttribute('aria-label'))
    expect(button.getAttribute('title')).toMatch(/Добавить/)
    favorite = true
    await act(async () => renderButton())
    expect(button.getAttribute('title')).toBe(button.getAttribute('aria-label'))
    expect(button.getAttribute('title')).toMatch(/Удалить/)
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})

it('adds distinct names to catalog favorites without changing the tooltip or action', async () => {
  const parent = document.createElement('div')
  const root = createRoot(parent)
  favorite = false
  toggle.mockClear()
  const travels = [ { id: 501, title: 'Парк' }, { id: 502, title: 'Мост' } ]
  try {
    await act(async () => root.render(travels.map(travel => createElement(FavoriteButton, {
      key: travel.id, ...travel, type: 'travel', url: `/travels/${travel.id}`, variant: 'overlay',
      nameInWebAccessibility: true,
    }))))
    const buttons = Array.from(parent.querySelectorAll<HTMLElement>('[role="button"]'))
    expect(buttons).toHaveLength(2)
    for (const [index, button] of buttons.entries()) {
      const tooltip = button.getAttribute('title')
      expect(tooltip).toMatch(/Добавить/)
      expect(button.getAttribute('aria-label')).toBe(`${tooltip}: ${travels[index].title}`)
    }
    await act(async () => buttons[1].click())
    expect(toggle).toHaveBeenCalledWith(expect.objectContaining(travels[1]))
  } finally {
    await act(async () => root.unmount())
  }
})
