/** @jest-environment jsdom */
import type { Root } from 'react-dom/client'

let createElement: typeof import('react').createElement
let act: typeof import('react').act
let createRoot: typeof import('react-dom/client').createRoot
let Contact: typeof import('@/app/contact').default

const mockPush = jest.fn()
const mockSubmit = jest.fn()
type AuthSnapshot = { authReady: boolean; isAuthenticated: boolean; isSuperuser: boolean }
let auth: AuthSnapshot
const listeners = new Set<() => void>()

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  // The jest-expo preset resolves `.native` files; the browser gets these variants.
  jest.doMock('@/components/ui/KeyboardAvoidingContainer', () => jest.requireActual('@/components/ui/KeyboardAvoidingContainer.tsx'))
  jest.doMock('@/components/ui/KeyboardFormScrollView', () => jest.requireActual('@/components/ui/KeyboardFormScrollView.tsx'))
  jest.doMock('@/hooks/nativeKeyboardFrame', () => jest.requireActual('@/hooks/nativeKeyboardFrame.ts'))
  jest.doMock('expo-router', () => ({
    Link: ({ children }: { children: React.ReactNode }) => children,
    useRouter: () => ({ push: mockPush }),
    useIsFocused: () => true,
    useFocusEffect: (effect: () => void | (() => void)) => require('react').useEffect(effect, [effect]),
    usePathname: () => '/contact',
  }))
  jest.doMock('@/hooks/useLocalizedNavHref', () => ({
    useLocalizedNavHref: () => (href: string) => href,
  }))
  jest.doMock('@/components/layout/CustomHeader', () => () => null)
  jest.doMock('@/utils/contactFeedback', () => ({ submitContactFeedback: mockSubmit }))
  jest.doMock('@/stores/authStore', () => ({
    useAuthStore: (select: (state: AuthSnapshot) => boolean) => require('react').useSyncExternalStore(
      (listener: () => void) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
      () => select(auth),
    ),
  }))
  ;({ createElement, act } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  Contact = require('@/app/contact').default
})

it('waits for auth resolution and uses a real link to the right destination without writing form data', async () => {
  auth = { authReady: false, isAuthenticated: false, isSuperuser: false }
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)
  const cta = () => container.querySelector<HTMLAnchorElement>('[data-testid="contact-share-travel-link"]')
  const updateAuth = (next: AuthSnapshot) => act(async () => {
    auth = next
    listeners.forEach((listener) => listener())
  })

  try {
    await act(async () => root.render(createElement(Contact)))
    expect(cta()).toBeNull()

    await updateAuth({ authReady: false, isAuthenticated: true, isSuperuser: false })
    expect(cta()).toBeNull()

    await updateAuth({ authReady: true, isAuthenticated: true, isSuperuser: false })
    expect(cta()?.tagName).toBe('A')
    expect(cta()?.getAttribute('href')).toBe('/travel/new')
    expect(mockPush).not.toHaveBeenCalled()

    await act(async () => cta()?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
    expect(mockPush).toHaveBeenCalledTimes(1)
    expect(mockPush).toHaveBeenCalledWith('/travel/new')

    await updateAuth({ authReady: true, isAuthenticated: false, isSuperuser: false })
    expect(cta()?.tagName).toBe('A')
    expect(cta()?.getAttribute('href')).toBe('/become-author')
    await act(async () => cta()?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
    expect(mockPush).toHaveBeenCalledTimes(2)
    expect(mockPush).toHaveBeenLastCalledWith('/become-author')
    expect(mockSubmit).not.toHaveBeenCalled()
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})
