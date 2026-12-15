import type React from 'react'

let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let CommentsSection: typeof import('@/components/travel/CommentsSection').CommentsSection
let i18n: typeof import('@/i18n').i18n
let mockLoading = false
const observed = new Set<Element>()
const previousObserver = Object.getOwnPropertyDescriptor(window, 'ResizeObserver')

jest.mock('@/hooks/useCommentsData', () => ({
  useCommentsData: () => ({
    isLoading: mockLoading,
    isAuthenticated: false,
    comments: [],
    topLevel: [],
    replies: {},
  }),
}))

jest.mock('@/components/travel/CommentForm', () => ({ CommentForm: () => null }))
jest.mock('@/components/travel/CommentThread', () => ({ CommentThread: () => null }))

beforeAll(() => {
  class FrameObserver {
    observe(node: Element) { observed.add(node) }
    unobserve(node: Element) { observed.delete(node) }
    disconnect() { observed.clear() }
  }
  Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: FrameObserver })
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ createElement } = require('react'))
  testDom = require('@testing-library/react/pure')
  ;({ CommentsSection } = require('@/components/travel/CommentsSection'))
  ;({ i18n } = require('@/i18n'))
})

afterEach(() => {
  testDom.cleanup()
  mockLoading = false
  observed.clear()
})

afterAll(() => {
  if (previousObserver) Object.defineProperty(window, 'ResizeObserver', previousObserver)
  else Reflect.deleteProperty(window, 'ResizeObserver')
})

test('keeps the real comments frame observed after the loading skeleton is replaced', () => {
  const frame = () => createElement(CommentsSection, { travelId: 999, lazyLoad: true, autoload: true })
  mockLoading = true
  const { rerender, getByTestId, getByRole } = testDom.render(frame())
  const skeleton = getByTestId('comments-skeleton')
  expect(observed.has(skeleton)).toBe(true)

  mockLoading = false
  rerender(frame())
  const region = getByRole('region')
  expect(region).toBe(document.getElementById('comments'))
  expect(observed.has(region)).toBe(true)
  expect(observed.has(skeleton)).toBe(false)
})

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
