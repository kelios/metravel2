import React, { type PropsWithChildren } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { ApiError } from '@/api/client'
import { queryKeys } from '@/api/queryKeys'
import type { TripGearItem } from '@/api/plannedTripsGear'
import {
  useApplyTripGearTemplate,
  useDeleteTripGearItem,
  useEditTripGearItem,
  useTripGear,
  useUpdateTripGearItem,
} from '@/hooks/useTripGearApi'

const mockFetchTripGear = jest.fn()
const mockApplyTripGearTemplate = jest.fn()
const mockUpdateTripGearItem = jest.fn()
const mockEditTripGearItem = jest.fn()
const mockDeleteTripGearItem = jest.fn()

jest.mock('@/api/plannedTripsGear', () => ({
  ...jest.requireActual('@/api/plannedTripsGear'),
  fetchTripGear: (...args: unknown[]) => mockFetchTripGear(...args),
  applyTripGearTemplate: (...args: unknown[]) => mockApplyTripGearTemplate(...args),
  editTripGearItem: (...args: unknown[]) => mockEditTripGearItem(...args),
  updateTripGearItem: (...args: unknown[]) => mockUpdateTripGearItem(...args),
  deleteTripGearItem: (...args: unknown[]) => mockDeleteTripGearItem(...args),
}))

const item = (overrides: Partial<TripGearItem> = {}): TripGearItem => ({
  id: 1,
  title: 'Паспорт',
  category: 'documents',
  status: 'buy',
  sortOrder: 0,
  ...overrides,
})

const makeClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })

const wrapperFor = (client: QueryClient) =>
  function Wrapper({ children }: PropsWithChildren) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }

beforeEach(() => {
  jest.clearAllMocks()
})

describe('useTripGear (#1839)', () => {
  it('не ходит в сеть, пока читать нельзя', async () => {
    const client = makeClient()
    await renderHook(() => useTripGear(8001, false), { wrapper: wrapperFor(client) })

    expect(mockFetchTripGear).not.toHaveBeenCalled()
  })

  it('не повторяет запрос, которому отказано в доступе', async () => {
    mockFetchTripGear.mockRejectedValue(new ApiError(403, 'forbidden'))
    // Дефолт клиента здесь ни при чём: свой `retry` хука перебивает его, и
    // единственный вызов доказывает именно предикат хука.
    const client = makeClient()
    const { result } = await renderHook(() => useTripGear(8001), { wrapper: wrapperFor(client) })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(mockFetchTripGear).toHaveBeenCalledTimes(1)
  })
})

describe('useUpdateTripGearItem — оптимистичный статус', () => {
  it('перекрашивает чип до ответа сервера и оставляет ответ сервера в кэше', async () => {
    const client = makeClient()
    const key = queryKeys.plannedTripGear(8001)
    client.setQueryData<TripGearItem[]>(key, [item({ id: 7, status: 'owned' })])
    let resolveServer: (value: TripGearItem) => void = () => {}
    mockUpdateTripGearItem.mockReturnValue(
      new Promise<TripGearItem>((resolve) => {
        resolveServer = resolve
      }),
    )

    const { result } = await renderHook(() => useUpdateTripGearItem(), { wrapper: wrapperFor(client) })

    await act(() => {
      result.current.mutate({ tripId: 8001, itemId: 7, status: 'packed' })
    })

    await waitFor(() =>
      expect(client.getQueryData<TripGearItem[]>(key)?.[0].status).toBe('packed'),
    )

    await act(async () => {
      resolveServer(item({ id: 7, status: 'packed', title: 'Паспорт / ID' }))
    })

    await waitFor(() =>
      expect(client.getQueryData<TripGearItem[]>(key)?.[0].title).toBe('Паспорт / ID'),
    )
  })

  it('возвращает прежний статус, если сервер отказал', async () => {
    const client = makeClient()
    const key = queryKeys.plannedTripGear(8001)
    client.setQueryData<TripGearItem[]>(key, [item({ id: 7, status: 'owned' })])
    mockUpdateTripGearItem.mockRejectedValue(new ApiError(500, 'boom'))

    const { result } = await renderHook(() => useUpdateTripGearItem(), { wrapper: wrapperFor(client) })

    await act(() => {
      result.current.mutate({ tripId: 8001, itemId: 7, status: 'packed' })
    })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(client.getQueryData<TripGearItem[]>(key)?.[0].status).toBe('owned')
  })
})

describe('useApplyTripGearTemplate', () => {
  it('дописывает только созданные позиции', async () => {
    const client = makeClient()
    const key = queryKeys.plannedTripGear(8001)
    client.setQueryData<TripGearItem[]>(key, [item({ id: 1 })])
    mockApplyTripGearTemplate.mockResolvedValue([item({ id: 2, title: 'Дождевик', category: 'clothing' })])

    const { result } = await renderHook(() => useApplyTripGearTemplate(), { wrapper: wrapperFor(client) })

    await act(() => {
      result.current.mutate({ tripId: 8001 })
    })

    await waitFor(() => expect(client.getQueryData<TripGearItem[]>(key)).toHaveLength(2))
  })

  it('на повторе шаблона не трогает список: бэк вернул пусто, дублировать нечего', async () => {
    const client = makeClient()
    const key = queryKeys.plannedTripGear(8001)
    const before = [item({ id: 1 })]
    client.setQueryData<TripGearItem[]>(key, before)
    mockApplyTripGearTemplate.mockResolvedValue([])

    const { result } = await renderHook(() => useApplyTripGearTemplate(), { wrapper: wrapperFor(client) })

    await act(() => {
      result.current.mutate({ tripId: 8001 })
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(client.getQueryData<TripGearItem[]>(key)).toBe(before)
  })
})

describe('useDeleteTripGearItem', () => {
  it('убирает строку сразу и возвращает её, если удаление не прошло', async () => {
    const client = makeClient()
    const key = queryKeys.plannedTripGear(8001)
    client.setQueryData<TripGearItem[]>(key, [item({ id: 1 }), item({ id: 2 })])
    mockDeleteTripGearItem.mockRejectedValue(new ApiError(500, 'boom'))

    const { result } = await renderHook(() => useDeleteTripGearItem(), { wrapper: wrapperFor(client) })

    await act(() => {
      result.current.mutate({ tripId: 8001, itemId: 2 })
    })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(client.getQueryData<TripGearItem[]>(key)).toHaveLength(2)
  })
})


test('#4704 commits accepted metadata only, never writes a stale owner result', async () => {
  const client = makeClient()
  const key = queryKeys.plannedTripGear(8001)
  client.setQueryData<TripGearItem[]>(key, [item({ id: 7, status: 'packed' })])
  let current = true
  const scope = { owner: '1', isCurrent: () => current, beforeFetch: jest.fn() }
  const { result } = await renderHook(() => useEditTripGearItem(), { wrapper: wrapperFor(client) })
  const input = { tripId: 8001, itemId: 7, title: 'Helmet', category: 'other' as const, scope }
  mockEditTripGearItem.mockResolvedValueOnce(item({ id: 7, title: 'Helmet', category: 'other', status: 'buy' }))
  await act(async () => { await result.current.mutateAsync(input) })
  expect(client.getQueryData(key)).toEqual([item({ id: 7, title: 'Helmet', category: 'other', status: 'packed' })])
  mockEditTripGearItem.mockImplementationOnce(async () => { current = false; return item({ id: 7, title: 'Stale' }) })
  await act(async () => { await result.current.mutateAsync(input) })
  expect(client.getQueryData(key)).toEqual([item({ id: 7, title: 'Helmet', category: 'other', status: 'packed' })])
})


it('separates private gear cache by committed session and never restores obsolete owner rows', async () => {
  const client = makeClient()
  const a = { owner: '1', cacheKey: 'session-A', isCurrent: () => false, beforeFetch: jest.fn() }
  const b = { owner: '2', cacheKey: 'session-B', isCurrent: () => true, beforeFetch: jest.fn() }
  client.setQueryData([...queryKeys.plannedTripGear(8001), a.cacheKey], [item({ title: 'A private' })])
  mockFetchTripGear.mockResolvedValueOnce([item({ title: 'B private' })])
  const { result } = await renderHook(() => useTripGear(8001, true, b), { wrapper: wrapperFor(client) })
  expect(result.current.data?.[0]?.title).not.toBe('A private')
  await waitFor(() => expect(result.current.data?.[0]?.title).toBe('B private'))
  expect(mockFetchTripGear).toHaveBeenCalledWith(8001, b, expect.any(AbortSignal))
})


it('does not publish a late scoped edit or rollback into another committed gear cache', async () => {
  const client = makeClient()
  let current = true
  const scope = { owner: '1', cacheKey: 'session-A', isCurrent: () => current, beforeFetch: () => { if (!current) throw new Error('obsolete') } }
  const a = [...queryKeys.plannedTripGear(8001), scope.cacheKey]
  const b = [...queryKeys.plannedTripGear(8001), 'session-B']
  client.setQueryData(a, [item({ id: 7, title: 'A private' })])
  client.setQueryData(b, [item({ id: 7, title: 'B private' })])
  let resolve!: (row: TripGearItem) => void
  mockEditTripGearItem.mockImplementationOnce(() => new Promise<TripGearItem>(r => { resolve = r }))
  const { result } = await renderHook(() => useEditTripGearItem(), { wrapper: wrapperFor(client) })
  await act(() => { result.current.mutate({ tripId: 8001, itemId: 7, title: 'edit', category: 'other', scope }) })
  await waitFor(() => expect(mockEditTripGearItem).toHaveBeenCalledTimes(1))
  current = false
  await act(async () => { resolve(item({ id: 7, title: 'stale edit' })) })
  await waitFor(() => expect(result.current.isSuccess).toBe(true))
  expect(client.getQueryData(a)).toEqual([item({ id: 7, title: 'A private' })])
  expect(client.getQueryData(b)).toEqual([item({ id: 7, title: 'B private' })])
})
