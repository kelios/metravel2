import { getOnlyHost } from '@/__tests__/helpers/hostQueries'
import { fireEvent, render } from '@testing-library/react-native'
import { Platform, StyleSheet } from 'react-native'
import { webBottomChromeInset } from '@/components/layout/bottomChromeInset'

// #1617: /cookies rendered zero <h1> tags (confirmed via raw prod HTML,
// 2026-08-30). The page already had a suffix-free heading string sitting
// right next to the SEO title; it just wasn't marked as a heading at all.
jest.mock('expo-router', () => ({
  usePathname: () => '/cookies',
  Link: ({ href, children }: React.PropsWithChildren<{ href: string }>) => {
    const { Text } = jest.requireActual('react-native')
    return <Text accessibilityRole="link" href={href}>{children}</Text>
  },
  useIsFocused: () => true,
}))
jest.mock('@/components/seo/LazyInstantSEO', () => () => null)

// `app/(tabs)/cookies.tsx` reads Platform.OS into a module-level `isWeb`
// constant at import time (same pattern as app/(tabs)/index.tsx), so it must
// be loaded lazily after flipping Platform.OS, not via a static top-level
// import evaluated before this file's own setup runs.
function loadCookiesScreen() {
  (Platform as { OS: string }).OS = 'web'
  return require('@/app/(tabs)/cookies').default
}

describe('CookieSettingsScreen H1 (#1617)', () => {
  it('has exactly one visible level-1 heading with the suffix-free text', async () => {
    const CookiesScreen = loadCookiesScreen()
    const { getByText } = await render(<CookiesScreen />)

    const heading = getByText('Настройки cookies и аналитики')
    expect(heading.props.accessibilityRole).toBe('header')
    expect(heading.props['aria-level']).toBe(1)
  })

  it('reserves the web dock space below the final privacy link (#4008)', async () => {
    const CookiesScreen = loadCookiesScreen()
    const { container } = await render(<CookiesScreen />)
    const scroll = getOnlyHost(container, node => node.type === "RCTScrollView")
    expect(StyleSheet.flatten(scroll.props.contentContainerStyle).paddingBottom).toBe(webBottomChromeInset(24))
  })

  it('links directly from the privacy explanation to the actual policy (#4008)', async () => {
    const CookiesScreen = loadCookiesScreen()
    const { getByRole } = await render(<CookiesScreen />)
    const link = getByRole('link', { name: /как мы обрабатываем данные/ })
    expect(link.props.href).toBe('/privacy')
  })

  it('exposes one checked radio and preserves the explicit save boundary (#3636)', async () => {
    const key = 'metravel_consent_v1'
    const stored = JSON.stringify({ necessary: true, analytics: false, date: '2026-01-01T00:00:00.000Z' })
    localStorage.setItem(key, stored)
    const CookiesScreen = loadCookiesScreen()
    const view = await render(<CookiesScreen />)
    try {
      const only = view.getByRole('radio', { name: 'Только необходимые' })
      const analytics = view.getByRole('radio', { name: 'Необходимые и аналитические' })
      const save = view.getByRole('button', { name: 'Сохранить настройки' })
      expect(only.props['aria-checked']).toBe(true)
      expect(analytics.props['aria-checked']).toBe(false)
      await fireEvent.press(analytics)
      expect(only.props['aria-checked']).toBe(false)
      expect(analytics.props['aria-checked']).toBe(true)
      expect(localStorage.getItem(key)).toBe(stored)
      await fireEvent.press(save)
      expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({ necessary: true, analytics: true })
    } finally {
      localStorage.removeItem(key)
      await view.unmount()
    }
  })

})
