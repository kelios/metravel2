import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { fetchTravelsOfMonth } from '@/api/map'
import { queryKeys } from '@/api/queryKeys'
import WeeklyHighlights from '@/components/travel/WeeklyHighlights'
import type { TravelsMap } from '@/types/types'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }))
jest.mock('@/api/map', () => ({ fetchTravelsOfMonth: jest.fn() }))
jest.mock('@/context/FavoritesContext', () => ({ useFavorites: () => ({ viewHistory: [] }) }))

it('keeps an empty Belarus collection separate from populated global cache and guest navigation', async () => {
  const globalCollection: TravelsMap = {
    55: {
      id: 55,
      name: 'Global route',
      slug: 'global-route',
      url: '/travels/global-route',
      publish: true,
      moderation: true,
      countryName: 'Polska',
      travel_image_thumb_url: '',
      travel_image_thumb_small_url: '',
    },
  }
  const fetchCollection = jest.mocked(fetchTravelsOfMonth)
  fetchCollection.mockImplementation(async (options) => options?.countryId === 3 ? {} : globalCollection)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const collection = (countryId?: number) => (
    <QueryClientProvider client={client}>
      <WeeklyHighlights countryId={countryId} forceVisible showStatus />
    </QueryClientProvider>
  )
  const view = await render(collection())

  try {
    const route = await screen.findByLabelText(/Global route/)
    await fireEvent.press(route)
    expect(mockPush).toHaveBeenLastCalledWith('/travels/global-route')

    await view.rerender(collection(3))
    expect(await screen.findByText('В подборке пока нет маршрутов')).toBeTruthy()
    expect(screen.queryByLabelText(/Global route/)).toBeNull()
    expect(fetchCollection).toHaveBeenNthCalledWith(1, { signal: expect.anything(), throwOnError: true })
    expect(fetchCollection).toHaveBeenNthCalledWith(2, { signal: expect.anything(), throwOnError: true, countryId: 3 })
    expect(client.getQueryData(queryKeys.travelsOfMonth())).toEqual(globalCollection)
    expect(client.getQueryData(queryKeys.travelsOfMonth(3))).toEqual({})

    await view.rerender(collection())
    expect(await screen.findByLabelText(/Global route/)).toBeTruthy()
    expect(fetchCollection).toHaveBeenCalledTimes(2)
  } finally {
    await view.unmount()
    client.clear()
  }
})

it('distinguishes a pending regional collection from a failed request', async () => {
  let rejectRequest!: (error: Error) => void
  jest.mocked(fetchTravelsOfMonth).mockImplementationOnce(() => new Promise<TravelsMap>((_resolve, reject) => {
    rejectRequest = reject
  }))
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = await render(
    <QueryClientProvider client={client}>
      <WeeklyHighlights countryId={3} />
    </QueryClientProvider>,
  )

  try {
    expect(screen.getByText('Загружаем подборку…')).toBeTruthy()
    await act(() => rejectRequest(new Error('Service unavailable')))
    expect(await screen.findByText('Не удалось загрузить подборку')).toBeTruthy()
    expect(screen.queryByText('В подборке пока нет маршрутов')).toBeNull()
  } finally {
    await view.unmount()
    client.clear()
  }
})
