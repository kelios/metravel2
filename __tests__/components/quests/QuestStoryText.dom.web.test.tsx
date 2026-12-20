import type { Root } from 'react-dom/client'

let act: typeof import('react').act
let createElement: typeof import('react').createElement
let createRoot: typeof import('react-dom/client').createRoot
let Story: typeof import('@/components/quests/QuestStoryText').default

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@/hooks/useResponsive', () => ({ useResponsive: () => ({ isMobile: true }) }))
  ;({ act, createElement } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  Story = require('@/components/quests/QuestStoryText').default
})

it('exposes only the mounted excerpt until the story is expanded (#4384)', async () => {
  const host = document.createElement('div')
  document.body.append(host)
  const root: Root = createRoot(host)
  const story = 'Коложская церковь стоит над Неманом. '.repeat(15) + 'Последняя фраза.'
  try {
    await act(async () => root.render(createElement(Story, { story, style: undefined, collapsible: true })))
    const toggle = host.querySelector<HTMLElement>('[data-testid="quest-step-story-toggle"]')!
    const section = host.querySelector<HTMLElement>('[data-testid="quest-step-story"]')!
    expect(toggle.getAttribute('aria-controls')).toBe(section.id)
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(section.textContent).not.toContain('Последняя фраза.')
    expect(section.textContent!.length).toBeLessThanOrEqual(141)
    expect(getComputedStyle(section).display).not.toBe('-webkit-box')
    expect(getComputedStyle(section).webkitLineClamp).not.toBe('4')
    toggle.focus()
    await act(async () => toggle.click())
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(section.textContent).toBe(story)
    expect(document.activeElement).toBe(toggle)
  } finally {
    await act(async () => root.unmount())
    host.remove()
  }
})
