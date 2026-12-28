import React from 'react'
import { render, waitFor } from '@testing-library/react-native'
import NativeArticle from '@/app/(tabs)/article/[id].native'
import SharedNativeArticle from '@/components/article/ArticleRouteFallback.native'
import { fetchArticle } from '@/api/articles'
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler'
import type { Article } from '@/types/types'

let mockId = '8'
const mockHistory = jest.fn()
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: [mockId] }), useRouter: () => ({}), Stack: { Screen: () => null },
}))
jest.mock('@/context/FavoritesContext', () => ({ useFavorites: () => ({ addToHistory: mockHistory }) }))
jest.mock('@/api/articles', () => ({
  extractArticleIdFromParam: jest.requireActual('@/utils/articleRouteParam').extractArticleIdFromParam,
  fetchArticle: jest.fn(), fetchArticleBySlug: jest.fn(),
}))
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

it('shares the actual native component and preserves detail loading/history across navigation', async () => {
  expect(NativeArticle).toBe(SharedNativeArticle)
  const detail = jest.mocked(fetchArticle)
  detail.mockResolvedValueOnce({ id: 8, slug: 'old-8', name: 'Old story', description: '<p>Story</p>' } as Article)
    .mockResolvedValueOnce({ id: 9, slug: 'new-9', name: 'New story', description: '<p>Story</p>' } as Article)
  const view = await render(<NativeArticle />)
  try {
    expect(await view.findByText('Old story')).toBeTruthy()
    expect(mockHistory).toHaveBeenCalledWith(expect.objectContaining({ url: '/article/old-8' }))
    // A plain handler would leave the article while the bottom sheet is open instead of closing the sheet.
    expect(useAndroidBackHandler).toHaveBeenLastCalledWith(undefined, { resolveBack: expect.any(Function) })
    mockId = 'new-9'
    await view.rerender(<NativeArticle />)
    await waitFor(() => expect(detail).toHaveBeenCalledWith(9, expect.objectContaining({ throwOnError: true })))
    expect(await view.findByText('New story')).toBeTruthy()
    expect(view.queryByText('Old story')).toBeNull()
    expect(mockHistory).toHaveBeenCalledWith(expect.objectContaining({ url: '/article/new-9' }))
  } finally { await view.unmount() }
})
