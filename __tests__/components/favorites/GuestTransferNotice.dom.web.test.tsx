import type React from 'react'

type Root = { render(node: React.ReactNode): void; unmount(): void }

jest.resetModules()
let pathname = '/login'
const mark = jest.fn()
jest.doMock('react-native', () => jest.requireActual('react-native-web'))
jest.doMock('expo-router', () => ({ usePathname: () => pathname }))
jest.doMock('@expo/vector-icons/Feather', () => ({ __esModule: true, default: () => null }))
jest.doMock('@/utils/toast', () => jest.requireActual('@/utils/toast.web'))
jest.doMock('@/components/layout/rootIdleRuntimes', () => ({ GuestPlanIntentCompletion: () => null }))
jest.doMock('@/api/auth', () => ({
  loginApi: async () => ({ ok: true, user: { id: 42, name: 'tester', token: 'fixture', refresh: 'fixture', is_superuser: false } }),
  fetchAuthSessionIdentityApi: async () => '42',
}))
jest.doMock('@/api/authIdentity', () => ({ fetchAuthSessionIdentityApi: async () => '42' }))
jest.doMock('@/api/travelsFavorites', () => ({ markTravelAsFavorite: mark }))
jest.doMock('@/api/user', () => ({ fetchUserProfile: async () => null, normalizeAvatar: () => null }))
jest.doMock('@/utils/storageBatch', () => ({
  setStorageBatch: async () => {}, removeStorageBatch: async () => {}, getStorageBatch: async () => ({}),
}))



const { act, createElement: h } = require('react') as typeof import('react')
const { createRoot } = require('react-dom/client') as { createRoot: (container: HTMLElement) => Root }
const ToastHost = require('@/components/ui/ToastHost.web').default
const GuestTransferNotice = require('@/components/favorites/GuestTransferNotice').default
const { FavoritesProvider } = require('@/context/FavoritesProvider')
const { AuthContext, AUTH_PROVIDER_PRESENT } = require('@/context/authContextBase')
const { useAuthStore, resetAuthStoreForTests } = require('@/stores/authStore')
const { notifyAuthProgressSaved } = require('@/utils/authProgressToast')
const { guestTransferNotice, forgetGuestRetry } = require('@/hooks/guestTravelTransfer') as typeof import('@/hooks/guestTravelTransfer')

let root: Root
let container: HTMLDivElement
const lockDescriptor = Object.getOwnPropertyDescriptor(navigator, 'locks')
const action = () => container.querySelector<HTMLElement>('[role=button]')
const toastAction = () => document.querySelector<HTMLElement>('[data-testid=toast-action]')
const screen = async (path: string) => {
  pathname = path
  await act(async () => {
    root.render(h(AuthContext.Provider, { value: AUTH_PROVIDER_PRESENT },
      h(FavoritesProvider, null, h(ToastHost),
        path === '/favorites' ? h(GuestTransferNotice, { owner: '42' }) : null)))
  })
}
const login = async () => {
  await act(async () => {
    expect(await useAuthStore.getState().login('fixture@example.invalid', 'fixture')).toEqual({ ok: true })
  })
}

beforeEach(async () => {
  mark.mockReset().mockResolvedValue(undefined)
  resetAuthStoreForTests()
  useAuthStore.setState({ isAuthenticated: false, userId: null, authReady: true })
  Object.defineProperty(navigator, 'locks', { configurable: true, value: {
    request: (_key: string, run: () => void) => Promise.resolve().then(run),
  } })
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
  // The list survived a reload, while the originating runtime did not.
  await jest.isolateModulesAsync(async () => {
    const { editTravelList } = require('@/utils/guestTravelFavorites')
    for (const id of [42, 43]) {
      await editTravelList(id, { id, type: 'travel', title: 'Гродно', url: '/travels/grodno', addedAt: 12 }, () => true)
    }
  })
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  if (lockDescriptor) Object.defineProperty(navigator, 'locks', lockDescriptor)
  else Reflect.deleteProperty(navigator, 'locks')
  window.localStorage.clear()
  window.sessionStorage.clear()
})

it('keeps the import action on /favorites after the login progress toast replaced its transient action', async () => {
  await screen('/login')
  await login()
  expect(toastAction()?.textContent).toBe('Добавить в «Хочу поехать»')
  const staleAccept = guestTransferNotice('42')!.accept
  act(() => { notifyAuthProgressSaved(true) })
  expect(toastAction()).toBeNull()
  await screen('/favorites')
  expect(action()?.getAttribute('aria-label')).toBe('Добавить в «Хочу поехать»')
  expect(mark).not.toHaveBeenCalled()
  await act(async () => { action()!.click(); staleAccept() })
  expect(mark.mock.calls.map(([id]) => id)).toEqual([42, 43])
  expect(action()).toBeNull()
})

it('uses one action on /favorites and retries only the unconfirmed route', async () => {
  await screen('/favorites')
  await login()
  expect(toastAction()).toBeNull()
  const accept = guestTransferNotice('42')!.accept
  mark.mockRejectedValueOnce(new Error('timeout'))
  await act(async () => { action()!.click() })
  expect(container.textContent).toContain('Не все маршруты перенесены')
  expect(action()?.getAttribute('aria-label')).toBe('Повторить перенос маршрутов')
  expect(toastAction()).toBeNull()
  const retry = guestTransferNotice('42')!.accept
  await act(async () => { accept(); action()!.click(); retry() })
  expect(mark.mock.calls.map(([id]) => id)).toEqual([42, 43, 42])
  expect(action()).toBeNull()
})

it('retires the transfer action on owner changes, including A → B → A', async () => {
  await screen('/login')
  await login()
  const accept = guestTransferNotice('42')!.accept
  await act(async () => { useAuthStore.setState({ userId: '44' }) })
  expect(toastAction()).toBeNull()
  await act(async () => { useAuthStore.setState({ userId: '42' }) })
  await screen('/favorites')
  expect(action()).toBeNull()
  accept()
  expect(mark).not.toHaveBeenCalled()
})

it('withdraws a confirmation when another tab edits the list before acceptance', async () => {
  await screen('/favorites')
  await login()
  const accept = guestTransferNotice('42')!.accept
  await act(async () => {
    await jest.isolateModulesAsync(async () => {
      const { editTravelList } = require('@/utils/guestTravelFavorites')
      await editTravelList(42, undefined, () => true)
    })
    window.dispatchEvent(new StorageEvent('storage'))
  })
  expect(action()).toBeNull()
  accept()
  expect(mark).not.toHaveBeenCalled()
})

it('withdraws the last retry after an explicit edit and disables its old action', async () => {
  await screen('/favorites')
  await login()
  mark.mockRejectedValueOnce(new Error('timeout'))
  await act(async () => { action()!.click() })
  const retry = guestTransferNotice('42')!.accept
  act(() => { forgetGuestRetry('42', 42) })
  expect(action()).toBeNull()
  retry()
  expect(mark).toHaveBeenCalledTimes(2)
})
