import type React from 'react'

import { manifestToGameActivities, type GameActivity } from '@/components/games/gameActivity'

// #4308: тема викторины — ссылка в новую вкладку. `<Link asChild>` с нативным `<a>`
// отдавал `<a>` обработчик `onPress`, и React предупреждал «Unknown event handler
// property `onPress`». Мок `Link` повторяет Slot expo-router: ребёнку уходят `href`,
// роль и `onPress` перехода.
let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let RoadQuizSection: typeof import('@/components/games/RoadQuizSection').default
let gameActivityTitle: typeof import('@/components/games/gameActivityText').gameActivityTitle

jest.mock('@/i18n/LocaleProvider', () => ({
  ...jest.requireActual('@/i18n/LocaleProvider'),
  useTranslation: () => ({ t: (key: string) => key }),
}))

const quizzes: GameActivity[] = manifestToGameActivities({
  revision: 'test',
  coloringIndexUrl: '/coloring.json',
  quizzes: [
    { id: 'belarus', dataUrl: '/belarus.json', meta: {} },
    { id: 'poland', dataUrl: '/poland.json', meta: {} },
  ],
  decks: [],
  routeTasks: [],
  collections: [],
})

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('expo-router', () => ({
    router: { push: jest.fn() },
    Link: ({ href, asChild, children, ...props }: { href: string; asChild?: boolean; children: React.ReactNode }) => {
      const ReactLib = require('react')
      const linkProps = { ...props, href, role: 'link', onPress: jest.fn() }
      return asChild
        ? ReactLib.cloneElement(ReactLib.Children.only(children), linkProps)
        : ReactLib.createElement('a', linkProps, children)
    },
  }))
  ;({ createElement } = require('react'))
  testDom = require('@testing-library/react/pure')
  RoadQuizSection = require('@/components/games/RoadQuizSection').default
  ;({ gameActivityTitle } = require('@/components/games/gameActivityText'))
})

afterEach(() => testDom.cleanup())

it('renders each topic as a keyboard-reachable new-tab link without a leaked onPress (#4308)', () => {
  const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined)
  try {
    const { render, screen } = testDom
    const { container } = render(createElement(RoadQuizSection, { quizzes }))

    const anchors = Array.from(container.querySelectorAll('a'))
    expect(anchors).toHaveLength(2)
    const hint = container.querySelector('#games-quiz-hint')
    expect(hint?.textContent).toBe('gamesStatic:quizCatalogNote')

    quizzes.forEach((quiz, index) => {
      const anchor = anchors[index]
      const name = gameActivityTitle(quiz).text
      expect(screen.getByRole('link', { name })).toBe(anchor)
      expect(anchor.getAttribute('href')).toBe(`/games?quiz=${quiz.legacyId}`)
      expect(anchor.getAttribute('target')).toBe('_blank')
      expect(anchor.getAttribute('rel')).toBe('noopener')
      expect(anchor.getAttribute('aria-describedby')).toBe('games-quiz-hint')
      expect(anchor.getAttributeNames().filter(attribute => /^on/i.test(attribute))).toEqual([])
      anchor.focus()
      expect(document.activeElement).toBe(anchor)
    })

    const unknownHandlers = errors.mock.calls.filter(call => call.some(part => String(part).includes('Unknown event handler property')))
    expect(unknownHandlers).toEqual([])
  } finally {
    errors.mockRestore()
  }
})
