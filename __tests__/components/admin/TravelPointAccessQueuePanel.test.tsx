/**
 * #4357: очередь сообщений о доступе к точкам на экране администратора.
 * Роль решает сервер: 403 (и 401) — панели нет; 404 — приём выключен.
 */

import React from 'react'
import { fireEvent, render, waitFor } from '@testing-library/react-native'
import { QueryClientProvider } from '@tanstack/react-query'

import TravelPointAccessQueuePanel from '@/components/admin/TravelPointAccessQueuePanel'

import { createTestQueryClient } from '../../helpers/testQueryClient'

const mockFetchQueue = jest.fn()
const mockResolve = jest.fn()
const mockContext = jest.fn()
const mockPush = jest.fn()

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
}))

jest.mock('@/api/travelPointAccessReportQueue', () => {
  const actual = jest.requireActual<typeof import('@/api/travelPointAccessReportQueue')>('@/api/travelPointAccessReportQueue')
  return {
    ...actual,
    fetchTravelPointAccessQueue: (...args: unknown[]) => mockFetchQueue(...args),
    resolveTravelPointAccessReport: (...args: unknown[]) => mockResolve(...args),
    fetchTravelPointAccessContext: (...args: unknown[]) => mockContext(...args),
  }
})

const row = {
  id: 3,
  pointId: 7,
  travelId: 41,
  issue: 'access_unclear' as const,
  observationDate: '2026-11-01',
  observationPrecision: 'month' as const,
  createdAt: '2026-12-21T10:00:00Z',
}

const renderPanel = async () => {
  const client = createTestQueryClient()
  return await render(
    <QueryClientProvider client={client}>
      <TravelPointAccessQueuePanel />
    </QueryClientProvider>,
  )
}

describe('TravelPointAccessQueuePanel', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockFetchQueue.mockResolvedValue({ access: 'granted', count: 1, nextPage: null, previousPage: null, rows: [row] })
    mockResolve.mockResolvedValue(true)
    mockContext.mockResolvedValue({
      title: 'Гольшаны за один день',
      slug: 'golshany',
      addresses: new Map([[7, 'Замок Гольшаны, Гольшаны']]),
    })
  })

  it('shows pending reports to an editor with the article link and both decisions', async () => {
    const view = await renderPanel()

    await waitFor(() => expect(view.getByTestId('travel-point-access-queue-row-3')).toBeTruthy())
    expect(view.getByText('Доступ неясен')).toBeTruthy()
    expect(view.getByText('Статья 41, точка 7')).toBeTruthy()
    expect(view.getByTestId('travel-point-access-queue-reviewed-3')).toBeTruthy()
    expect(view.getByTestId('travel-point-access-queue-dismissed-3')).toBeTruthy()
    expect(mockFetchQueue).toHaveBeenCalledWith(1, expect.anything())
  })

  it('names the article and the point from the article detail, without the reporter', async () => {
    const view = await renderPanel()

    await waitFor(() => expect(view.getByText('Статья: Гольшаны за один день')).toBeTruthy())
    expect(view.getByText('Точка: Замок Гольшаны, Гольшаны')).toBeTruthy()
    expect(mockContext).toHaveBeenCalledWith(41, expect.anything())
    await fireEvent.press(view.getByTestId('travel-point-access-queue-open-3'))
    expect(mockPush).toHaveBeenCalledWith('/travels/golshany')
  })

  it('keeps the ids visible when the article detail cannot be loaded', async () => {
    mockContext.mockRejectedValue(new Error('404'))
    const view = await renderPanel()

    await waitFor(() => expect(view.getByTestId('travel-point-access-queue-row-3')).toBeTruthy())
    await waitFor(() => expect(mockContext).toHaveBeenCalled())
    expect(view.getByText('Статья 41, точка 7')).toBeTruthy()
    expect(view.queryByText(/^Статья: /)).toBeNull()
  })

  it.each([
    ['reviewed', 'travel-point-access-queue-reviewed-3'],
    ['dismissed', 'travel-point-access-queue-dismissed-3'],
  ])('sends the %s decision and reloads the queue', async (decision, testID) => {
    const view = await renderPanel()
    await waitFor(() => expect(view.getByTestId(testID)).toBeTruthy())
    mockFetchQueue.mockResolvedValue({ access: 'granted', count: 0, nextPage: null, previousPage: null, rows: [] })

    await fireEvent.press(view.getByTestId(testID))

    await waitFor(() => expect(mockResolve).toHaveBeenCalledWith(3, decision))
    await waitFor(() => expect(view.getByText('Новых сообщений нет')).toBeTruthy())
    expect(view.queryByTestId('travel-point-access-queue-row-3')).toBeNull()
  })

  it('tells the editor when another admin already handled the report', async () => {
    mockResolve.mockResolvedValue(false)
    const view = await renderPanel()
    await waitFor(() => expect(view.getByTestId('travel-point-access-queue-reviewed-3')).toBeTruthy())

    await fireEvent.press(view.getByTestId('travel-point-access-queue-reviewed-3'))

    await waitFor(() => expect(view.getByText('Это сообщение уже разобрано')).toBeTruthy())
  })

  it('renders nothing for an ordinary account (server answered 403)', async () => {
    mockFetchQueue.mockResolvedValue({ access: 'denied' })
    const view = await renderPanel()

    await waitFor(() => expect(mockFetchQueue).toHaveBeenCalled())
    await waitFor(() => expect(view.queryByTestId('travel-point-access-queue-loading')).toBeNull())
    expect(view.queryByTestId('travel-point-access-queue')).toBeNull()
    expect(view.queryByText('Сообщения о доступе к точкам')).toBeNull()
  })

  it('renders nothing while reporting is switched off (404)', async () => {
    mockFetchQueue.mockResolvedValue({ access: 'disabled' })
    const view = await renderPanel()

    await waitFor(() => expect(view.queryByTestId('travel-point-access-queue-loading')).toBeNull())
    expect(view.queryByTestId('travel-point-access-queue')).toBeNull()
  })

  it('goes back to the first page when the last report of a later page is resolved', async () => {
    const pageTwoRow = { ...row, id: 30 }
    mockFetchQueue.mockImplementation(async (page: number) => page === 1
      ? { access: 'granted', count: 26, nextPage: 2, previousPage: null, rows: [row] }
      : { access: 'granted', count: 26, nextPage: null, previousPage: 1, rows: [pageTwoRow] })
    const view = await renderPanel()
    await waitFor(() => expect(view.getByTestId('travel-point-access-queue-next')).toBeTruthy())
    await fireEvent.press(view.getByTestId('travel-point-access-queue-next'))
    await waitFor(() => expect(view.getByTestId('travel-point-access-queue-row-30')).toBeTruthy())

    // Страница 2 опустела: DRF отвечает на неё 404, клиент видит `disabled`.
    mockFetchQueue.mockImplementation(async (page: number) => page === 1
      ? { access: 'granted', count: 25, nextPage: null, previousPage: null, rows: [row] }
      : { access: 'disabled' })
    await fireEvent.press(view.getByTestId('travel-point-access-queue-reviewed-30'))

    await waitFor(() => expect(view.getByTestId('travel-point-access-queue-row-3')).toBeTruthy())
    expect(view.getByTestId('travel-point-access-queue')).toBeTruthy()
  })

  it('offers a retry when the queue fails to load', async () => {
    mockFetchQueue.mockRejectedValueOnce(new Error('500'))
    const view = await renderPanel()

    await waitFor(() => expect(view.getByTestId('travel-point-access-queue-error')).toBeTruthy())
    await fireEvent.press(view.getByTestId('travel-point-access-queue-retry'))
    await waitFor(() => expect(view.getByTestId('travel-point-access-queue-row-3')).toBeTruthy())
  })
})
