import type React from 'react'
import { getByRole, queryByRole } from '@testing-library/dom'
import '@testing-library/jest-dom'
import type { Href } from 'expo-router'

function setup(locale: string) {
  jest.resetModules()
  const react: typeof import('react') = require('react')
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@/hooks/useQuestContentLocale', () => ({ useQuestContentLocale: () => locale }))
  jest.doMock('@/hooks/useTheme', () => ({ useThemedColors: () => ({ brandText: '#123' }) }))
  jest.doMock('expo-router', () => ({
    router: { push: jest.fn() },
    Link: ({ href, children }: { href: Href; children: React.ReactElement<{ href: Href }> }) =>
      react.cloneElement(children, { href }),
  }))
  const Component: React.ComponentType<{ questId: string }> = require('@/components/quests/QuestIntroRelatedLink').default
  const { createRoot } = require('react-dom/client') as typeof import('react-dom/client')
  return { react, Component, createRoot }
}

async function withLink(locale: string, questId: string, check: (container: HTMLElement) => void) {
  const { react, Component, createRoot } = setup(locale)
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  try {
    await react.act(async () => { root.render(react.createElement(Component, { questId })) })
    check(container)
  } finally {
    await react.act(async () => { root.unmount() })
    container.remove()
  }
}

beforeAll(() => { setup('ru') }, 60_000)

describe('Brest intro related quest link', () => {
  it.each([
    ['ru', '', 'Приказ № 1: расследование в Брестской крепости'],
    ['pl', '/pl', 'Rozkaz nr 1: śledztwo w Twierdzy Brzeskiej'],
    ['en', '/en', 'Order No. 1: An Investigation in the Brest Fortress'],
    ['be', '/be', 'Загад № 1: расследаванне ў Брэсцкай крэпасці'],
    ['uk', '/uk', 'Наказ № 1: розслідування в Брестській фортеці'],
  ])('renders an ordinary accessible anchor for %s', async (locale, prefix, title) => {
    await withLink(locale, 'brest-lantern', (container) => {
      const link = getByRole(container, 'link', { name: new RegExp(title, 'u') })
      expect(link.tagName).toBe('A')
      expect(link).toHaveAttribute('href', `${prefix}/quests/12/brest-fortress`)
      expect(link).not.toHaveAttribute('target')
    })
  })

  it.each([
    ['ru', 'Все квесты Хеля'],
    ['pl', 'Wszystkie questy w Helu (po rosyjsku)'],
  ])('#4192 links directly to the supported Hel hub for %s', async (locale, title) => {
    await withLink(locale, 'hel-fishermen', container => {
      const link = getByRole(container, 'link', { name: title })
      expect(link.tagName).toBe('A')
      expect(link).toHaveAttribute('href', '/quests/hel')
      expect(link).toHaveAttribute('hreflang', 'ru')
      expect(link).not.toHaveAttribute('target')
    })
  })

  it('does not expose the link on other quests', async () => {
    await withLink('ru', 'brest-fortress', (container) => {
      expect(queryByRole(container, 'link')).toBeNull()
    })
  })
})
