import React from 'react'
import { Platform } from 'react-native'
import { fireEvent, render } from '@testing-library/react-native'

const mockPush = jest.fn()

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
}))

jest.mock('@/context/AuthContext', () => ({
  useAuth: (selector?: (auth: { isAuthenticated: boolean; authReady: boolean }) => unknown) => {
    const auth = { isAuthenticated: false, authReady: true }
    return typeof selector === 'function' ? selector(auth) : auth
  },
}))

jest.mock('@/context/FavoritesContext', () => ({
  useFavorites: () => ({
    addFavorite: jest.fn(),
    removeFavorite: jest.fn(),
    isFavorite: jest.fn(() => false),
  }),
}))

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    surface: '#fff',
    borderStrong: '#ddd',
    brandSoft: '#eef',
    text: '#111',
    textSecondary: '#555',
    textOnPrimary: '#fff',
    primary: '#267',
    primaryDark: '#145',
    primaryText: '#145',
    primarySoft: '#def',
    danger: '#b00',
  }),
}))

import CTASection from '@/components/travel/CTASection'

const travel = {
  id: 640,
  slug: 'solianaia-shakhta-velichka-podzemnaia-chasovnia-i-poezdka-iz-krakova',
  name: 'Величка',
} as never

describe('CTASection guest route auth (#4198)', () => {
  beforeEach(() => {
    mockPush.mockClear()
  })

  it('offers explicit web sync with registration and preserves the return URL (#5470, #5477)', async () => {
    const originalOS = Object.getOwnPropertyDescriptor(Platform, 'OS')!
    const originalPath = window.location.pathname + window.location.search + window.location.hash
    const articlePath = '/travels/route?from=search#expenses'
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'web' })
    try {
      window.history.replaceState(null, '', articlePath)
      const view = await render(<CTASection travel={travel} />)
      await fireEvent.press(view.getByTestId('travel-guest-route-auth'))
      expect(mockPush).toHaveBeenCalledTimes(1)
      const destination = new URL(mockPush.mock.calls[0][0], 'https://metravel.by')
      expect(destination.pathname).toBe('/login')
      expect(Object.fromEntries(destination.searchParams)).toEqual({
        intent: 'favorite', redirect: articlePath, choose: '1',
      })
    } finally {
      window.history.replaceState(null, '', originalPath)
      Object.defineProperty(Platform, 'OS', originalOS)
    }
  })

  it('opens the login screen for a route, not registration for a book', async () => {
    const view = await render(<CTASection travel={travel} />)
    await fireEvent.press(view.getByTestId('travel-guest-route-auth'))
    expect(mockPush).toHaveBeenCalledTimes(1)
    const href = String(mockPush.mock.calls[0][0])
    expect(href.startsWith('/login?')).toBe(true)
    const params = new URLSearchParams(href.slice(href.indexOf('?') + 1))
    expect(params.get('intent')).toBe('create-travel')
    expect(href).not.toContain('create-book')
    expect(href.startsWith('/registration')).toBe(false)
  })
})
