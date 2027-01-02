// #4705: личный архив прежнего владельца не остаётся в кэше телефона.
import { act, renderHook, waitFor } from '@testing-library/react-native'

import { usePrivateShareRetirement } from '@/hooks/usePrivateShareRetirement.native'
import { resetAuthStoreForTests, useAuthStore } from '@/stores/authStore'
import { beginAuthPublication } from '@/utils/authTransition'

const mockClear = jest.fn(async (_scope: string) => undefined)
jest.mock('@/utils/routeExport/shareRouteFile', () => ({ clearPrivateShares: (scope: string) => mockClear(scope) }))

const settle = (userId: string | null) => act(async () => {
  useAuthStore.setState({ authReady: true, isAuthenticated: userId !== null, userId })
})
const scopes = () => mockClear.mock.calls.map(([scope]) => scope)
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve() })

beforeEach(() => { resetAuthStoreForTests(); mockClear.mockClear() })
afterEach(() => resetAuthStoreForTests())

it('waits for a settled session, then a cold start as a guest removes everything', async () => {
  useAuthStore.setState({ authReady: false, isAuthenticated: false, userId: null })
  await renderHook(() => usePrivateShareRetirement())
  await flush()
  expect(scopes()).toEqual([])
  await settle(null)
  await waitFor(() => expect(scopes()).toEqual(['all']))
})

it('keeps a fresh handoff for a returning owner and clears it once the owner changes', async () => {
  useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: '1' })
  await renderHook(() => usePrivateShareRetirement())
  await waitFor(() => expect(scopes()).toEqual(['expired']))
  await settle('1')
  await settle('2')
  await waitFor(() => expect(scopes()).toEqual(['expired', 'all']))
  await settle(null)
  await waitFor(() => expect(scopes()).toEqual(['expired', 'all', 'all']))
})

it('does not treat a temporary mask as a logout and stops after unmount', async () => {
  useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: '1' })
  const view = await renderHook(() => usePrivateShareRetirement())
  await waitFor(() => expect(scopes()).toEqual(['expired']))
  let lease!: NonNullable<ReturnType<typeof beginAuthPublication>>
  await act(async () => { lease = beginAuthPublication()! })
  expect(useAuthStore.getState().userId).toBeNull()
  // Сервер не подтвердил сессию: фасад показывает готового «гостя», но это не выход.
  await act(async () => { lease.finish(false) })
  expect(useAuthStore.getState()).toMatchObject({ authReady: true, userId: null })
  await flush()
  expect(scopes()).toEqual(['expired'])
  await act(async () => { lease = beginAuthPublication()!; lease.finish(true) })
  expect(useAuthStore.getState().userId).toBe('1')
  await flush()
  expect(scopes()).toEqual(['expired'])
  await view.unmount()
  await settle('2')
  await flush()
  expect(scopes()).toEqual(['expired'])
})
