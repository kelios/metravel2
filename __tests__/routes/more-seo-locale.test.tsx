/** @jest-environment jsdom */
import React from 'react'
import { Platform } from 'react-native'
import { act, render, waitFor } from '@testing-library/react-native'
import MoreScreen, { generateMetadata } from '@/app/(tabs)/more'
import { i18n } from '@/i18n'
import { resetHeadManagerForTests } from '@/utils/webHeadManager'

let mockFocused = true
jest.mock('expo-router', () => ({
  useIsFocused: () => mockFocused,
  useFocusEffect: jest.fn(),
  Link: ({ children }: { children: React.ReactNode }) => {
    const { Text } = require('react-native')
    return <Text>{children}</Text>
  },
}))
jest.mock('expo-router/head', () => ({ __esModule: true, default: () => null }))
jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: false, userId: null, authReady: true }) }))

const originalPlatform = Platform.OS

describe('#4626 localized More document metadata', () => {
  beforeEach(async () => {
    Platform.OS = 'web'
    mockFocused = true
    resetHeadManagerForTests()
    document.head.innerHTML = '<title>Ещё | MeTravel</title><link rel="canonical" href="https://metravel.by/more"><meta name="robots" content="noindex, follow">'
    window.history.replaceState(null, '', '/more')
    await i18n.changeLanguage('ru')
  })
  afterEach(async () => {
    Platform.OS = originalPlatform
    resetHeadManagerForTests()
    document.head.innerHTML = ''
    await i18n.changeLanguage('ru')
  })

  function assertHead(title: string) {
    expect(document.title).toBe(title)
    expect(document.querySelectorAll('title')).toHaveLength(1)
    expect(document.querySelectorAll('meta[name="robots"]')).toHaveLength(1)
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, follow')
    expect(document.querySelectorAll('link[rel="canonical"]')).toHaveLength(1)
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://metravel.by/more')
    expect(document.querySelector('meta[property="og:title"]')?.getAttribute('content')).toBe(title)
    expect(document.querySelector('meta[name="twitter:title"]')?.getAttribute('content')).toBe(title)
    expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(generateMetadata().description)
  }

  it('hydrates RU export in active EN, follows locale switches without route remount, and keeps noindex', async () => {
    await i18n.changeLanguage('en')
    const view = await render(<MoreScreen />)
    await waitFor(() => assertHead('More | MeTravel'))
    for (const [locale, title] of [['pl', 'Więcej'], ['be', 'Яшчэ'], ['uk', 'Ще'], ['ru', 'Ещё']] as const) {
      await act(async () => { await i18n.changeLanguage(locale) })
      await waitFor(() => assertHead(`${title} | MeTravel`))
      expect(view.getByLabelText(title)).toBeTruthy()
    }
    expect(generateMetadata()).toMatchObject({ title: 'Ещё | MeTravel', robots: 'noindex, follow', alternates: { canonical: 'https://metravel.by/more' } })
    view.unmount()
  })

  it('does not publish More metadata while a retained tab is unfocused', async () => {
    mockFocused = false
    document.title = 'Other route | MeTravel'
    const view = await render(<MoreScreen />)
    await act(async () => { await i18n.changeLanguage('pl') })
    expect(document.title).toBe('Other route | MeTravel')
    view.unmount()
  })
})
