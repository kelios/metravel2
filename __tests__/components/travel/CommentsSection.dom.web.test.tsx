import type React from 'react'

let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let CommentsSection: typeof import('@/components/travel/CommentsSection').CommentsSection
let i18n: typeof import('@/i18n').i18n

jest.mock('@/hooks/useCommentsData', () => ({
  useCommentsData: () => ({
    isAuthenticated: false,
    comments: [],
    topLevel: [],
    replies: {},
  }),
}))

jest.mock('@/components/travel/CommentForm', () => ({ CommentForm: () => null }))
jest.mock('@/components/travel/CommentThread', () => ({ CommentThread: () => null }))

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ createElement } = require('react'))
  testDom = require('@testing-library/react/pure')
  ;({ CommentsSection } = require('@/components/travel/CommentsSection'))
  ;({ i18n } = require('@/i18n'))
})

afterEach(() => testDom.cleanup())

test.each([
  ['en', 'Comments'],
  ['pl', 'Komentarze'],
])('exposes an accessible heading and named #comments anchor for a guest in %s', async (locale, title) => {
  await i18n.changeLanguage(locale)
  const { render, screen, within } = testDom
  render(createElement(CommentsSection, { travelId: 999, lazyLoad: true }))

  const region = screen.getByRole('region', { name: title })
  const heading = within(region).getByRole('heading', { name: title, level: 2 })
  expect(heading.tagName).toBe('H2')
  expect(region).toBe(document.getElementById('comments'))
  expect(document.querySelectorAll('#comments')).toHaveLength(1)
})
