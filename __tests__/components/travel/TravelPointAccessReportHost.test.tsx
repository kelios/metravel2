/**
 * #4357: действие на точке статьи появляется только после capability бэкенда
 * (до выката — 404) и только для точек из `point_ids`. Гость уходит на вход с
 * возвратом к точке; после входа диалог этой точки открывается сам.
 */

import React from 'react'
import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import { QueryClientProvider } from '@tanstack/react-query'

import TravelPointAccessReportHost, {
  buildAccessReportReturnPath,
  type PointAccessActionsBuilder,
} from '@/components/travel/details/sections/TravelPointAccessReportHost'

import { createTestQueryClient } from '../../helpers/testQueryClient'

const mockCapability = jest.fn()
const mockSubmit = jest.fn()
const mockPush = jest.fn()
const mockSetParams = jest.fn()
let mockParams: Record<string, string | undefined> = {}
let mockAuth = { isAuthenticated: true, authReady: true }

jest.mock('@/api/travelPointAccessReports', () => {
  const actual = jest.requireActual<typeof import('@/api/travelPointAccessReports')>('@/api/travelPointAccessReports')
  return {
    ...actual,
    fetchTravelPointAccessCapability: (...args: unknown[]) => mockCapability(...args),
    submitTravelPointAccessReport: (...args: unknown[]) => mockSubmit(...args),
  }
})

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, setParams: mockSetParams }),
  useLocalSearchParams: () => mockParams,
}))

jest.mock('@/stores/authStore', () => ({
  useAuthStore: (select: (auth: typeof mockAuth) => unknown) => select(mockAuth),
}))

const points = [
  { id: '7', address: 'Замок Гольшаны, Гольшаны' },
  { id: '8', address: 'Костёл' },
]

const renderHost = async () => {
  const onReady = jest.fn<void, [PointAccessActionsBuilder | null]>()
  const client = createTestQueryClient()
  const view = await render(
    <QueryClientProvider client={client}>
      <TravelPointAccessReportHost travel={{ id: 41, slug: 'golshany' }} points={points} onReady={onReady} />
    </QueryClientProvider>,
  )
  return { view, onReady }
}

const lastBuilder = (onReady: jest.Mock) => onReady.mock.calls.at(-1)?.[0] as PointAccessActionsBuilder | null

describe('TravelPointAccessReportHost', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockParams = {}
    mockAuth = { isAuthenticated: true, authReady: true }
    mockCapability.mockResolvedValue(new Set([7]))
  })

  it('keeps the action hidden while the capability is disabled (404 before rollout)', async () => {
    mockCapability.mockResolvedValue(new Set())
    const { onReady } = await renderHost()

    await waitFor(() => expect(mockCapability).toHaveBeenCalledWith(41, expect.anything()))
    expect(onReady.mock.calls.every(([builder]) => builder === null)).toBe(true)
  })

  it('keeps the action hidden when the capability request fails', async () => {
    mockCapability.mockRejectedValue(new Error('503'))
    const { onReady } = await renderHost()

    await waitFor(() => expect(mockCapability).toHaveBeenCalled())
    expect(onReady.mock.calls.every(([builder]) => builder === null)).toBe(true)
  })

  it('offers the action only on points listed by the server', async () => {
    const { onReady } = await renderHost()
    await waitFor(() => expect(lastBuilder(onReady)).toEqual(expect.any(Function)))
    const builder = lastBuilder(onReady)!

    expect(builder(points[1])).toEqual([])
    const [action] = builder(points[0])
    expect(action).toEqual(expect.objectContaining({
      key: 'access-report',
      icon: 'flag',
      label: 'Сообщить об изменении доступа',
      accessibilityLabel: 'Сообщить об изменении доступа к месту «Замок Гольшаны»',
    }))
  })

  it('opens the dialog for a signed-in reader without sending anything', async () => {
    const { view, onReady } = await renderHost()
    await waitFor(() => expect(lastBuilder(onReady)).toEqual(expect.any(Function)))

    await act(async () => lastBuilder(onReady)!(points[0])[0].onPress())

    expect(view.getByTestId('travel-point-access-report-dialog')).toBeTruthy()
    expect(view.getByText('Место: Замок Гольшаны')).toBeTruthy()
    await fireEvent.press(view.getByTestId('travel-point-access-report-cancel'))
    expect(view.queryByTestId('travel-point-access-report-dialog')).toBeNull()
    expect(mockSubmit).not.toHaveBeenCalled()
  })

  it('sends a guest to login with a return to the same point', async () => {
    mockAuth = { isAuthenticated: false, authReady: true }
    const { view, onReady } = await renderHost()
    await waitFor(() => expect(lastBuilder(onReady)).toEqual(expect.any(Function)))

    await act(async () => lastBuilder(onReady)!(points[0])[0].onPress())

    expect(view.queryByTestId('travel-point-access-report-dialog')).toBeNull()
    expect(mockPush).toHaveBeenCalledTimes(1)
    const href = new URL(String(mockPush.mock.calls[0][0]), 'https://metravel.by')
    expect(href.pathname).toBe('/login')
    expect(href.searchParams.get('intent')).toBe('travel-point-report')
    expect(href.searchParams.get('redirect')).toBe('/travels/golshany?accessReport=7')
    expect(mockSubmit).not.toHaveBeenCalled()
  })

  it('reopens the dialog of the returned point after login and drops the parameter', async () => {
    mockParams = { accessReport: '7' }
    const { view } = await renderHost()

    await waitFor(() => expect(view.getByTestId('travel-point-access-report-dialog')).toBeTruthy())
    expect(view.getByText('Место: Замок Гольшаны')).toBeTruthy()
    expect(mockSetParams).toHaveBeenCalledWith({ accessReport: undefined })
    expect(mockSubmit).not.toHaveBeenCalled()
  })

  it('ignores a returned point the server does not accept', async () => {
    mockParams = { accessReport: '8' }
    const { view } = await renderHost()

    await waitFor(() => expect(mockSetParams).toHaveBeenCalledWith({ accessReport: undefined }))
    expect(view.queryByTestId('travel-point-access-report-dialog')).toBeNull()
  })

  it('keeps the existing query and hash of the article in the return path', () => {
    expect(buildAccessReportReturnPath('/travels/golshany?tab=map#points', 7)).toBe(
      '/travels/golshany?tab=map&accessReport=7#points',
    )
  })
})
