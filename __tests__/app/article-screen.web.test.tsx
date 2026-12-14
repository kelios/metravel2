import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { waitFor } from '@testing-library/react-native'
import { createRootRegistry } from '../helpers/rawRootLifecycle'

import ArticleScreen from '@/app/(tabs)/article/[id].web'

const mockUseLocalSearchParams = jest.fn()
const mockUseIsFocused = jest.fn()
const mockRouterPush = jest.fn()
const mockFetchArticle = jest.fn()
const mockFetchArticleBySlug = jest.fn()
const mockSeo = jest.fn(() => null)

jest.mock('expo-router', () => ({
  Stack: {
    Screen: () => null,
  },
  useLocalSearchParams: () => mockUseLocalSearchParams(),
  useIsFocused: () => mockUseIsFocused(),
  useRouter: () => ({ push: mockRouterPush }),
}))

jest.mock('@/api/articles', () => ({
  extractArticleIdFromParam: (value: string) => Number(value) || null,
  fetchArticle: (...args: unknown[]) => mockFetchArticle(...args),
  fetchArticleBySlug: (...args: unknown[]) => mockFetchArticleBySlug(...args),
}))

jest.mock('@/components/seo/LazyInstantSEO', () => ({
  __esModule: true,
  default: (props: unknown) => {
    mockSeo(props)
    return null
  },
}))

jest.mock('@/components/article/SafeHtml', () => {
  const React = require('react')
  return {
    SafeHtml: ({ html }: { html: string }) => React.createElement('div', { 'data-testid': 'article-test-body', html }),
  }
})

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    background: '#fff',
    surface: '#fff',
    border: '#ddd',
    primary: '#ff7043',
    primaryDark: '#e64a19',
    primarySoft: '#fff3e0',
    primaryAlpha30: '#ff70434d',
    text: '#111',
    textSecondary: '#666',
    textOnPrimary: '#fff',
  }),
}))

jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: false }),
}))

jest.mock('@/context/FavoritesContext', () => ({
  useFavorites: () => ({
    isFavorite: jest.fn(() => false),
    addFavorite: jest.fn(),
    addToHistory: jest.fn(),
  }),
}))

jest.mock('@/ui/paper', () => {
  const React = require('react')
  const { View, Text } = require('react-native')
  const Card = ({ children }: any) => React.createElement(View, null, children)
  Card.Content = ({ children }: any) => React.createElement(View, null, children)
  const Title = ({ children }: any) => React.createElement(Text, null, children)
  return { Card, Title }
})

// The .web route deliberately contains HTML headings. Keep the real web
// subtree under the generic renderer; native tests retain strict RNTL rules.
const webRoots = createRootRegistry()
afterEach(() => webRoots.cleanup())

describe('ArticleScreen web SEO focus behavior', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockUseLocalSearchParams.mockReturnValue({ id: '1' })
    mockUseIsFocused.mockReturnValue(false)
    mockFetchArticle.mockResolvedValue({
      id: 1,
      name: 'Розыгрыш трех термосов.',
      description: '<p>Описание статьи</p>',
      article_image_thumb_url: 'https://metravel.by/uploads/article.jpg',
    })
  })

  it('renders SEO on web even when navigation focus is false', async () => {
    const root = webRoots.createRoot()
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
    await React.act(() => root.render(<QueryClientProvider client={client}><ArticleScreen /></QueryClientProvider>))

    await waitFor(() => {
      expect(mockSeo).toHaveBeenCalled()
    })

    const lastCall = mockSeo.mock.calls.at(-1)?.[0] as Record<string, unknown>
    expect(lastCall?.headKey).toBe('article-1')
    expect(lastCall?.canonical).toBe('https://metravel.by/article/1')
    expect(lastCall?.title).toBe('Розыгрыш трех термосов. | MeTravel')
  })
  it.each([
    ['rozygrysh-trekh-termosov-1', 'ru'],
    ['rozygrysh-trekh-termosov-2', undefined],
  ])('marks only the known Russian archive title and body (%s)', async (slug, language) => {
    const name = 'Розыгрыш трёх термосов'
    const description = '<p>Акция завершена.</p>'
    mockFetchArticle.mockResolvedValue({ id: 1, slug, name, description })
    const root = webRoots.createRoot()
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
    await React.act(() => root.render(<QueryClientProvider client={client}><ArticleScreen /></QueryClientProvider>))

    await waitFor(() => {
      const [heading] = root.container.queryAll(node => node.type === 'h1')
      const [body] = root.container.queryAll(node => node.props['data-testid'] === 'article-test-body')
      expect(heading?.children).toContain(name)
      expect(body?.props.html).toBe(description)
      expect(heading?.props.lang).toBe(language)
      expect(body?.parent?.props.lang).toBe(language)
      expect(heading?.parent?.props.lang).toBeUndefined()
    })
  })

})
