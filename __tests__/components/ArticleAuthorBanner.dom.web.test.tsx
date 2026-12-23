/** @jest-environment jsdom */
import type React from 'react'

let createElement: typeof import('react').createElement
let render: typeof import('@testing-library/react/pure').render
let cleanup: typeof import('@testing-library/react/pure').cleanup
let fireEvent: typeof import('@testing-library/react/pure').fireEvent
let renderToString: typeof import('react-dom/server').renderToString
let ArticleAuthorBanner: React.ComponentType<any>
const mockPush = jest.fn()

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }))
  jest.doMock('@/hooks/useTheme', () => ({
    useThemedColors: () => ({
      surface: '#fff', primaryDark: '#174d2c', primaryText: '#174d2c',
      primarySoft: '#edf5ee', primaryAlpha30: '#c9dccb', text: '#111', textSecondary: '#444',
    }),
  }))
  ;({ createElement } = require('react'))
  ;({ render, cleanup, fireEvent } = require('@testing-library/react/pure'))
  ;({ renderToString } = require('react-dom/server.node'))
  ArticleAuthorBanner = require('@/components/article/ArticleAuthorBanner').default
})

afterEach(() => { cleanup(); mockPush.mockClear() })

const article = { name: 'News', author_name: 'Anna', author_id: 'a/b c' }

it('SSR emits a real anchor with the encoded author search href; web click uses the same SPA destination', () => {
  const markup = renderToString(createElement(ArticleAuthorBanner, { article }))
  const doc = document.createElement('div')
  doc.innerHTML = markup
  expect(doc.querySelector('a')?.getAttribute('href')).toBe('/search?user_id=a%2Fb%20c')
  const view = render(createElement(ArticleAuthorBanner, { article }))
  const link = view.getByRole('link')
  expect(link.tagName).toBe('A')
  expect(link.getAttribute('href')).toBe('/search?user_id=a%2Fb%20c')
  // Native browser keyboard action is provided by the anchor itself; ordinary
  // click remains an in-app route. Modified clicks are not intercepted.
  fireEvent.click(link, { button: 0, ctrlKey: true })
  expect(mockPush).not.toHaveBeenCalled()
  fireEvent.click(link, { button: 0 })
  expect(mockPush).toHaveBeenCalledWith('/search?user_id=a%2Fb%20c')
})

it('an author known only by name remains visible but has no fake anchor', () => {
  const view = render(createElement(ArticleAuthorBanner, { article: { name: 'News', author_name: 'Anna' } }))
  expect(view.getByText('Anna')).toBeTruthy()
  expect(view.queryByRole('link')).toBeNull()
})
