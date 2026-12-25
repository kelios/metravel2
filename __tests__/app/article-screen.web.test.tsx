import React from 'react'
import fs from 'node:fs'
import path from 'node:path'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { waitFor } from '@testing-library/react-native'
import { createRootRegistry } from '../helpers/rawRootLifecycle'

import ArticleScreen, { generateMetadata } from '@/app/(tabs)/article/[id].web'
import type { ImmutableRequest } from 'expo-server'

const mockUseLocalSearchParams = jest.fn()
const mockUseLoaderData = jest.fn()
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
  useLoaderData: () => mockUseLoaderData(),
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
      slug: 'rozygrysh-trekh-termosov-1',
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
    expect(lastCall?.canonical).toBe('https://metravel.by/article/rozygrysh-trekh-termosov-1')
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

  it('uses the authoritative guest body and slug before the session query resolves, then retains canonical on hydration', async () => {
    const old = process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR
    process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR = 'true'
    const article = { id: 1, slug: 'rozygrysh-trekh-termosov-1', name: 'Public archive', description: '<p>Public body</p>' }
    let resolveDetail: (value: typeof article) => void = () => undefined
    mockFetchArticle.mockReturnValue(new Promise(resolve => { resolveDetail = resolve }))
    mockUseLocalSearchParams.mockReturnValue({ id: article.slug })
    mockUseLoaderData.mockReturnValue({ routeKey: article.slug, article })
    const root = webRoots.createRoot()
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
    try {
      await React.act(() => root.render(<QueryClientProvider client={client}><ArticleScreen /></QueryClientProvider>))
      expect(root.container.queryAll(node => node.type === 'h1')[0]?.children).toContain(article.name)
      expect(root.container.queryAll(node => node.props['data-testid'] === 'article-test-body')[0]?.props.html).toBe(article.description)
      expect(mockSeo.mock.calls.at(-1)?.[0]).toMatchObject({ title: `${article.name} | MeTravel`, canonical: `https://metravel.by/article/${article.slug}`, robots: 'noindex, nofollow' })
      expect(client.getQueryData(['article', article.slug])).toBeUndefined()
      await React.act(async () => { resolveDetail(article) })
      await waitFor(() => expect(mockFetchArticle).toHaveBeenCalledWith(1, expect.objectContaining({ throwOnError: true })))
      expect(mockSeo.mock.calls.at(-1)?.[0]).toMatchObject({ canonical: `https://metravel.by/article/${article.slug}` })
    } finally {
      if (old === undefined) delete process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR
      else process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR = old
    }
  })

  it('generates truthful no-JS metadata from the same authoritative canonical', async () => {
    const old = { ...process.env }
    const originalFetch = global.fetch
    process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR = 'true'
    process.env.EXPO_PUBLIC_API_URL = 'https://metravel.by'
    delete process.env.SSR_API_ORIGIN
    const slug = 'rozygrysh-trekh-termosov-1'
    const canonical = `https://metravel.by/article/${slug}`
    global.fetch = jest.fn().mockResolvedValueOnce({ status: 204, ok: true, headers: { get: () => `/article/${slug}` } }).mockResolvedValueOnce({
      status: 200, ok: true, json: async () => ({ id: 1, slug, canonical_url: `/article/${slug}`, publish: true, name: 'Public archive', description: '<p>Verified body</p>' }),
    })
    try {
      const metadata = await generateMetadata({ signal: new AbortController().signal } as ImmutableRequest, { id: '1' })
      expect(metadata).toMatchObject({ title: 'Public archive | MeTravel', robots: 'noindex, nofollow', alternates: { canonical }, openGraph: { title: 'Public archive | MeTravel', url: canonical } })
    } finally { global.fetch = originalFetch; process.env = old }
  })

  it('metadata remains independent of the separately extracted loader export, including the static shell', async () => {
    const source = fs.readFileSync(path.join(process.cwd(), 'app/(tabs)/article/[id].web.tsx'), 'utf8')
    const metadataExport = source.slice(source.indexOf('export async function generateMetadata'))
    expect(metadataExport).not.toMatch(/\bloader\s*\(/)
    expect(metadataExport).toContain('loadArticleRoute(request, params)')
    const originalFetch = global.fetch
    global.fetch = jest.fn()
    try {
      expect(await generateMetadata(undefined, { id: '[id]' })).toMatchObject({ title: 'MeTravel' })
      expect(global.fetch).not.toHaveBeenCalled()
    } finally { global.fetch = originalFetch }
  })

})
