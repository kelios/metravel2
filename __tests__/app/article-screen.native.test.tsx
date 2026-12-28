import React from 'react'
import { render, waitFor } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fetchArticle } from '@/api/articles'
import NativeArticle from '@/app/(tabs)/article/[id].native'
import type { Article } from '@/types/types'

let mockId = '8'
const mockHistory = jest.fn()
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: [mockId] }), useRouter: () => ({}), Stack: { Screen: () => null },
}))
jest.mock('@/context/FavoritesContext', () => ({ useFavorites: () => ({ addToHistory: mockHistory }) }))
jest.mock('@/api/articles', () => ({ fetchArticle: jest.fn(), fetchArticleBySlug: jest.fn() }))
jest.mock('@/hooks/useResponsive', () => ({ useResponsive: () => ({ width: 360 }) }))
jest.mock('@/hooks/useTheme', () => ({ useThemedColors: () => ({}) }))
jest.mock('@/hooks/useContentScrollAnalytics', () => ({ useContentScrollAnalytics: () => jest.fn() }))
jest.mock('@/hooks/useAndroidBackHandler', () => ({ useAndroidBackHandler: jest.fn() }))
jest.mock('@/components/travel/StableContent', () => () => null)
jest.mock('@/components/article/ArticleAuthorBanner', () => () => null)
jest.mock('@/components/article/ArticleNextStepSection', () => () => null)
jest.mock('@/components/article/ArticleActivationCtaSection', () => () => null)
jest.mock('@/components/offline/OfflineSaveControl', () => () => null)
jest.mock('@/ui/paper', () => {
  const { Text, View } = jest.requireActual('react-native')
  return { Card: Object.assign(({ children }: React.PropsWithChildren) => <View>{children}</View>, { Content: View }), Title: Text }
})

it('loads native details through the shared policy and drops the former route during navigation', async () => {
  const client = new QueryClient()
  const detail = jest.mocked(fetchArticle)
  detail.mockResolvedValueOnce({ id: 8, slug: 'old-8', name: 'Old story', description: '<p>Story</p>' } as Article)
    .mockImplementationOnce(() => new Promise(() => {}))
  const tree = () => <QueryClientProvider client={client}><NativeArticle /></QueryClientProvider>
  const view = await render(tree())
  try {
    expect(await view.findByText('Old story')).toBeTruthy()
    expect(mockHistory).toHaveBeenCalledWith(expect.objectContaining({ url: '/article/old-8' }))
    mockId = 'new%2D9'
    await view.rerender(tree())
    await waitFor(() => expect(detail).toHaveBeenCalledWith(9, expect.objectContaining({ throwOnError: true })))
    expect(view.queryByText('Old story')).toBeNull()
  } finally { await view.unmount(); client.clear() }
  expect(detail.mock.calls[1][1]?.signal?.aborted).toBe(true)
})
