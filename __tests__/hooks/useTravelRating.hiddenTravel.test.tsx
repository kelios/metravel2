// #4237: путешествие скрыли или сняли с публикации — оценка (#4232) отвечает 404.
// Экран не зависает и не предлагает повтор: «недоступно», звёзды больше не активны.

import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react-native'

import { useTravelRating } from '@/hooks/useTravelRating'
import { rateTravel } from '@/api/travelRating'
import { showToast } from '@/utils/toast'

jest.mock('@/api/travelRating', () => ({
  rateTravel: jest.fn(),
  getUserTravelRating: jest.fn().mockResolvedValue(null),
}))
jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true }) }))
jest.mock('@/hooks/useRequireAuth', () => ({ useRequireAuth: () => ({ requireAuth: jest.fn() }) }))
jest.mock('@/utils/toast', () => ({ showToast: jest.fn() }))

const mockedRateTravel = jest.mocked(rateTravel)
const toast = jest.mocked(showToast)

const renderRating = (travelId: number) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return renderHook(({ id }: { id: number }) => useTravelRating({ travelId: id, initialRating: 4, initialCount: 3 }), {
    wrapper,
    initialProps: { id: travelId },
  })
}

describe('useTravelRating — скрытое путешествие', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('404: «недоступно», оценка откатывается и больше не отправляется', async () => {
    mockedRateTravel.mockRejectedValue(Object.assign(new Error('Not found'), { status: 404 }))
    const { result, rerender } = await renderRating(77)
    expect(result.current.canRate).toBe(true)

    await act(async () => {
      result.current.handleRate(5)
    })

    await waitFor(() => expect(result.current.isSubmitting).toBe(false))
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({
      type: 'error',
      text1: 'Путешествие недоступно: его скрыли или сняли с публикации.',
    }))
    expect(result.current.userRating).toBeNull()
    expect(result.current.canRate).toBe(false)

    await act(async () => {
      result.current.handleRate(4)
    })
    expect(mockedRateTravel).toHaveBeenCalledTimes(1)

    // Другое путешествие в том же экземпляре хука снова оценивается.
    await rerender({ id: 78 })
    expect(result.current.canRate).toBe(true)
  })

  it('прочие ошибки — прежний текст, оценка остаётся доступной', async () => {
    mockedRateTravel.mockRejectedValue(Object.assign(new Error('boom'), { status: 500 }))
    const { result } = await renderRating(77)

    await act(async () => {
      result.current.handleRate(5)
    })

    await waitFor(() => expect(toast).toHaveBeenCalled())
    expect(toast.mock.calls[0][0].text1).not.toMatch(/недоступно/)
    expect(result.current.canRate).toBe(true)
  })
})
