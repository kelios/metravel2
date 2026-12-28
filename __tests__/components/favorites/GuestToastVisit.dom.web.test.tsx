import type React from 'react'
import type { useFavoriteToggle as useToggle } from '@/hooks/useFavoriteToggle'

type Root = { render(node: React.ReactNode): void; unmount(): void }

jest.resetModules()
let pathname = '/travels/grodno'
let ready = true
const add = jest.fn()
jest.doMock('react-native', () => jest.requireActual('react-native-web'))
jest.doMock('expo-router', () => ({ usePathname: () => pathname }))
jest.doMock('@expo/vector-icons/Feather', () => ({ __esModule: true, default: () => null }))
jest.doMock('@/utils/toast', () => jest.requireActual('@/utils/toast.web'))
jest.doMock('@/utils/haptics', () => ({ hapticImpact: jest.fn(), hapticNotification: jest.fn() }))
jest.doMock('@/context/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: false, authReady: ready }) }))
jest.doMock('@/hooks/useRequireAuth', () => ({ useRequireAuth: () => ({}) }))
jest.doMock('@/hooks/useFavoritesData', () => ({ isFavoriteMutationInFlight: () => false }))
jest.doMock('@/context/FavoritesContext', () => ({
  useFavorites: () => ({ isFavorite: () => false, addFavorite: add }),
}))

const { act, createElement: h } = require('react') as typeof import('react')
const { createRoot } = require('react-dom/client') as { createRoot: (container: HTMLElement) => Root }
const ToastHost = require('@/components/ui/ToastHost.web').default
const { useFavoriteToggle } = require('@/hooks/useFavoriteToggle') as typeof import('@/hooks/useFavoriteToggle')
const { showToast } = require('@/utils/toast.web') as typeof import('@/utils/toast.web')

let root: Root
let container: HTMLDivElement
let toggle: ReturnType<typeof useToggle>['toggle']
const Favorite = () => { toggle = useFavoriteToggle().toggle; return null }
const target = { id: 42, type: 'travel' as const, title: 'Гродно', url: '/travels/grodno' }
const draw = (path: string) => act(() => {
  pathname = path
  root.render(h('main', null, path === target.url ? h(Favorite) : h('input', { type: 'password' }), h(ToastHost)))
})
const status = () => document.querySelector('[role=status]')

beforeEach(() => {
  jest.useFakeTimers()
  ready = true
  add.mockReset().mockResolvedValue(undefined)
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  jest.useRealTimers()
})

it('removes the guest undo portal immediately before registration, including the pending animation', async () => {
  draw(target.url)
  await act(async () => { expect(await toggle(target)).toBe('success') })
  expect(document.querySelector('[data-testid=toast-action]')).not.toBeNull()
  draw('/login')
  expect(status()).toBeNull()
  draw('/registration')
  expect(status()).toBeNull()
  act(() => { jest.advanceTimersByTime(500) })
  expect(status()).toBeNull()
})

it('preserves a replacement toast and its expiration across navigation', async () => {
  draw(target.url)
  await act(async () => { await toggle(target) })
  await act(async () => { await showToast({ text1: 'Готово', visibilityTime: 500 }) })
  draw('/registration')
  expect(status()?.textContent).toBe('Готово')
  act(() => { jest.advanceTimersByTime(751) })
  expect(status()).toBeNull()
})

it('rejects a late guest completion after A → B → A without clearing the new timer', async () => {
  let finish!: () => void
  add.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve }))
  draw(target.url)
  let saving!: ReturnType<typeof toggle>
  act(() => { saving = toggle(target) })
  draw('/login')
  draw(target.url)
  await act(async () => { await showToast({ text1: 'Готово', visibilityTime: 500 }) })
  await act(async () => { finish(); expect(await saving).toBe('success') })
  expect(status()?.textContent).toBe('Готово')
  act(() => { jest.advanceTimersByTime(751) })
  expect(status()).toBeNull()
})

it('keeps the original visit for a deferred guest tap', async () => {
  ready = false
  draw(target.url)
  await act(async () => { expect(await toggle(target)).toBe('deferred') })
  // A retained screen may replay after the root host has changed routes.
  pathname = '/login'
  act(() => { root.render(h('main', null, h(Favorite), h(ToastHost))) })
  ready = true
  await act(async () => { root.render(h('main', null, h(Favorite), h(ToastHost))) })
  expect(add).toHaveBeenCalledTimes(1)
  expect(status()).toBeNull()
})
