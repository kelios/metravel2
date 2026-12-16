import React from 'react'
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
