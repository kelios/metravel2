/**
 * #4391: `/games/<сегмент>`, который занятием быть не может (регистр, чужие символы,
 * зарезервированное слово). Шлюз и loader пропускают только `[a-z0-9-]`, поэтому запрос
 * loader'а для `/games/Kids` уходил в общую 404-оболочку, а экран оставался пустым. Маршрут
 * сам ставит маркер «не найдено» и loader не зовёт — то же дерево, что у оболочки
 * `games/[slug].html` (её `slug` — «[slug]»).
 */
import React from 'react'
import { render } from '@testing-library/react-native'

let mockSlug: string | string[] | undefined
const mockUseLoaderData = jest.fn()
const mockCategoryScreens: unknown[] = []
const mockScreens: { slug: unknown; loaderData: unknown }[] = []

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ slug: mockSlug }),
  useLoaderData: () => mockUseLoaderData(),
}))
jest.mock('@/components/ui/LoaderScreenErrorBoundary', () => () => null)
jest.mock('@/components/games/GameActivityScreen', () => ({
  __esModule: true,
  default: (props: { slug: unknown; loaderData: unknown }) => {
    mockScreens.push(props)
    return null
  },
}))

jest.mock('@/components/games/GameCategoryScreen', () => ({
  __esModule: true,
  default: (props: unknown) => { mockCategoryScreens.push(props); return null },
}))

const Route = require('@/app/(tabs)/games/[slug].web').default as React.ComponentType
const previousSsr = process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR

beforeAll(() => {
  process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR = 'true'
})
afterAll(() => {
  process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR = previousSsr
})
beforeEach(() => {
  mockCategoryScreens.length = 0
  mockScreens.length = 0
  mockUseLoaderData.mockReset()
  mockUseLoaderData.mockReturnValue(null)
})

describe('game activity route for a segment that cannot be an activity (#4391)', () => {
  it.each(['Kids', 'QUIZ-BELARUS', 'Quiz-Belarus', 'foo_bar', 'museum', '[slug]'])(
    '%s renders «not found» without asking the loader',
    async (segment) => {
      mockSlug = segment
      await render(<Route />)
      expect(mockUseLoaderData).not.toHaveBeenCalled()
      expect(mockScreens.at(-1)).toEqual({ slug: segment, loaderData: { kind: 'not_found', slug: segment } })
    },
  )

  it('renders the reserved category without treating it as an activity', async () => {
    const data = { kind: 'category', activities: [], available: true }
    mockUseLoaderData.mockReturnValue(data)
    mockSlug = 'kids'
    await render(<Route />)
    expect(mockCategoryScreens).toEqual([{ category: 'kids', loaderData: data }])
    expect(mockScreens).toEqual([])
  })

  it('cuts an overlong segment in the marker to the slug length', async () => {
    mockSlug = 'A'.repeat(300)
    await render(<Route />)
    expect(mockUseLoaderData).not.toHaveBeenCalled()
    expect(mockScreens.at(-1)?.loaderData).toEqual({ kind: 'not_found', slug: 'A'.repeat(100) })
  })

  it('still reads the loader for a slug in the catalog format', async () => {
    const activity = { kind: 'activity', activity: { id: 'quiz-belarus' } }
    mockUseLoaderData.mockReturnValue(activity)
    mockSlug = 'quiz-belarus'
    await render(<Route />)
    expect(mockUseLoaderData).toHaveBeenCalled()
    expect(mockScreens.at(-1)).toEqual({ slug: 'quiz-belarus', loaderData: activity })
  })
})
