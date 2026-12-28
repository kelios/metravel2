/** @jest-environment jsdom */
import type { Root } from 'react-dom/client'

let act: typeof import('react').act
let createElement: typeof import('react').createElement
let createRoot: typeof import('react-dom/client').createRoot
let Login: typeof import('@/app/(tabs)/login').default
let Registration: typeof import('@/app/(tabs)/registration').default

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('expo-router', () => ({
    Link: ({ children }: { children: React.ReactNode }) => children,
    useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
    usePathname: () => '/',
    useLocalSearchParams: () => ({}),
    useIsFocused: () => true,
  }))
  jest.doMock('@/hooks/useKeyboardFieldReveal', () => jest.requireActual('@/hooks/useKeyboardFieldReveal.ts'))
  jest.doMock('@/context/AuthContext', () => ({
    useAuth: () => ({ isAuthenticated: false }),
  }))
  ;({ act, createElement } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  Login = require('@/app/(tabs)/login').default
  Registration = require('@/app/(tabs)/registration').default
})

it.each(['/login', '/registration'])('announces required fields without browser constraint validation on %s', async (route) => {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)

  try {
    await act(async () => root.render(createElement(route === '/login' ? Login : Registration)))

    const email = container.querySelector<HTMLInputElement>('input[autocomplete="email"]')
    const password = container.querySelector<HTMLInputElement>('input[type="password"]')

    for (const input of [email, password]) {
      expect(input).not.toBeNull()
      expect(input?.getAttribute('aria-required')).toBe('true')
      expect(input?.required).toBe(false)
    }
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})
