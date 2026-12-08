import React from 'react'
import { Platform } from 'react-native'
import { render } from '@testing-library/react-native'

import { TravelCatalogResultsLink } from '@/components/travel/details/TravelCatalogResultsLink'

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({ primary: '#1d4ed8', text: '#111' }),
}))

jest.mock('@/components/ui/LinkPressable', () => {
  const React = require('react')
  const { Pressable } = require('react-native')
  return {
    __esModule: true,
    default: ({ href, children, testID, accessibilityLabel }: any) =>
      React.createElement(
        Pressable,
        { testID, accessibilityLabel, accessibilityRole: 'link', href, accessibilityHint: 'SPA' },
        children,
      ),
  }
})

describe('TravelCatalogResultsLink (#3625)', () => {
  it('renders the results link when the article was opened from the catalog', async () => {
    const screen = await render(
      <TravelCatalogResultsLink href="/search?countries=2&companions=4" />,
    )
    expect(screen.getByTestId('catalog-results-link').props.href).toBe(
      '/search?countries=2&companions=4',
    )
    expect(screen.getByText('К результатам')).toBeTruthy()
  })

  it('uses a plain link for clean SSR search and retains SPA for filters', async () => {
    const os = Platform.OS
    const ssr = process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR
    try {
      Platform.OS = 'web'
      process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR = 'true'
      const clean = await render(<TravelCatalogResultsLink href="/search?page=2" />)
      expect(clean.getByTestId('catalog-results-link').props).toMatchObject({
        href: '/search?page=2', accessibilityRole: 'link',
      })
      expect(clean.getByTestId('catalog-results-link').props.accessibilityHint).toBeUndefined()
      await clean.rerender(<TravelCatalogResultsLink href="/search?countries=2" />)
      expect(clean.getByTestId('catalog-results-link').props.accessibilityHint).toBe('SPA')
    } finally {
      Platform.OS = os
      if (ssr === undefined) delete process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR
      else process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR = ssr
    }
  })

  it('does not render a return link on a direct article entry', async () => {
    const screen = await render(<TravelCatalogResultsLink href={null} />)
    expect(screen.queryByTestId('catalog-results-link')).toBeNull()
    expect(screen.queryByText('К результатам')).toBeNull()
  })
})
