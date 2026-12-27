/**
 * @jest-environment jsdom
 */
import fs from 'node:fs'
import path from 'node:path'

import { act, fireEvent, render } from '@testing-library/react-native'
import { createContext, type ComponentType } from 'react'
import { Platform } from 'react-native'

import { resources } from '@/i18n/resources'
import { readConsent, writeConsent } from '@/utils/consent'
import {
  getBottomChromeReserve,
  resetBottomChromeReserve,
  setBottomChromeReserve,
  setCriticalBottomChromeOwner,
} from '@/utils/bottomChromeReserve'

// #3894: сообщение короткое во всех пяти локалях, две строки остаются
// запасом для увеличенного шрифта и узкого окна.
const MAX_BANNER_TEXT_LENGTH = 42
const LOCALES = ['ru', 'be', 'uk', 'pl', 'en'] as const

type NavigationBundle = Record<string, string>

const navigationOf = (locale: (typeof LOCALES)[number]): NavigationBundle =>
  resources[locale].navigation as NavigationBundle

// Ключ читается из самого компонента: тест следует за сменой ключа и не даёт
// подставить в компактный баннер длинную строку мимо порога.
const readBannerTextKey = (): string => {
  const source = fs.readFileSync(
    path.join(process.cwd(), 'components/layout/ConsentBanner.tsx'),
    'utf8',
  )
  const match = source.match(
    /numberOfLines=\{isMobile \? 2 : undefined\}[\s\S]*?i18nT\('navigation:([^']+)'\)/,
  )
  if (!match) {
    throw new Error('ConsentBanner: не найден текст с numberOfLines={isMobile ? 2 : undefined}')
  }
  return match[1]
}

const MockPathnameContext = createContext('/')

jest.mock('expo-router', () => ({
  __esModule: true,
  usePathname: () => jest.requireActual('react').useContext(MockPathnameContext),
  Link: ({ children }: { children: unknown }) => children,
}))

jest.mock('@/hooks/useResponsive', () => ({
  __esModule: true,
  useResponsive: () => ({ isMobile: true, width: 320 }),
}))

jest.mock('@/components/layout/bottomChromeInset', () => ({
  ...jest.requireActual('@/components/layout/bottomChromeInset'),
  __esModule: true,
  useFloatingAnchorPx: () => 0,
}))

jest.mock('@/hooks/useWebKeyboardInset', () => ({
  ...jest.requireActual('@/hooks/useWebKeyboardInset'),
  __esModule: true,
  useFooterOverlayOpen: () => false,
}))

jest.mock('@/utils/consent', () => ({
  __esModule: true,
  readConsent: jest.fn(() => null),
  writeConsent: jest.fn(),
}))

afterEach(() => {
  jest.mocked(readConsent).mockReset().mockReturnValue(null)
  document.body.removeAttribute('data-consent-choice-made')
})

describe('ConsentBanner text (#2135)', () => {
  const bannerTextKey = readBannerTextKey()

  it.each(LOCALES)('fits the compact two-line banner at 320 px (%s)', (locale) => {
    const value = navigationOf(locale)[bannerTextKey]

    expect(typeof value).toBe('string')
    expect(value.trim()).not.toBe('')
    expect({ locale, value, fits: value.length <= MAX_BANNER_TEXT_LENGTH }).toEqual({
      locale,
      value,
      fits: true,
    })
  })

  it('translates the banner text in every non-default locale', () => {
    const ru = navigationOf('ru')[bannerTextKey]
    for (const locale of LOCALES.filter((item) => item !== 'ru')) {
      expect({ locale, sameAsRu: navigationOf(locale)[bannerTextKey] === ru }).toEqual({
        locale,
        sameAsRu: false,
      })
    }
  })

  describe('mobile web render', () => {
    const originalPlatform = Platform.OS

    afterEach(() => {
      Platform.OS = originalPlatform
    })

    it('renders the short text under the two-line clamp at 320 px', async () => {
      // `isWeb` в компоненте вычисляется при загрузке модуля: модуль грузится
      // здесь, уже под web, а не статическим импортом наверху файла.
      Platform.OS = 'web'
      const ConsentBanner: ComponentType = require('@/components/layout/ConsentBanner').default

      const screen = await render(<ConsentBanner />)
      const expected = navigationOf('ru')[bannerTextKey]
      const textNode = screen.getByText(expected)

      expect(screen.getByTestId('consent-banner')).toBeTruthy()
      expect(textNode).toBeDefined()
      expect(textNode?.props.numberOfLines).toBe(2)
    })
  })
})

// #2162: e2e закрывают баннер только по testID (`e2e/helpers/consentBanner.ts`),
// поэтому testID кнопок — контракт, а не деталь вёрстки.
describe('ConsentBanner choice buttons are addressable by testID (#2162)', () => {
  const originalPlatform = Platform.OS

  afterEach(() => {
    Platform.OS = originalPlatform
    ;(writeConsent as jest.Mock).mockClear()
  })

  it.each([
    ['consent-accept', true],
    ['consent-decline', false],
  ] as const)('%s saves the matching consent', async (testID, analytics) => {
    Platform.OS = 'web'
    const ConsentBanner: ComponentType = require('@/components/layout/ConsentBanner').default
    const screen = await render(<ConsentBanner />)

    // Обёртка баннера несёт `pointerEvents: 'none'` (CSS-семантика web: клики
    // проходят к кнопкам с `auto`), а RNTL по RN-семантике гасит такой press —
    // поэтому связку testID → обработчик проверяем через сам компонент кнопки.
    await act(() => screen.getByTestId(testID).props.onPress())

    expect(writeConsent).toHaveBeenCalledWith(expect.objectContaining({ necessary: true, analytics }))
    expect(document.body.getAttribute('data-consent-choice-made')).toBe('true')
  })

  it('respects a decision saved in cookie settings on return to the map', async () => {
    Platform.OS = 'web'
    const ConsentBanner: ComponentType = require('@/components/layout/ConsentBanner').default
    const renderPath = (pathname: string) => (
      <MockPathnameContext.Provider value={pathname}><ConsentBanner /></MockPathnameContext.Provider>
    )
    const screen = await render(renderPath('/map'))
    expect(screen.getByTestId('consent-banner')).toBeTruthy()

    await screen.rerender(renderPath('/cookies'))
    expect(screen.queryByTestId('consent-banner')).toBeNull()
    expect(document.body.hasAttribute('data-consent-banner-open')).toBe(false)

    jest.mocked(readConsent).mockReturnValue({ necessary: true, analytics: false, date: 'test' })
    await screen.rerender(renderPath('/map'))
    expect(screen.queryByTestId('consent-banner')).toBeNull()
    expect(document.body.hasAttribute('data-consent-banner-open')).toBe(false)
    expect(writeConsent).not.toHaveBeenCalled()
  })
})

describe('ConsentBanner measured bottom reserve', () => {
  const originalPlatform = Platform.OS

  beforeEach(() => {
    Platform.OS = 'web'
    resetBottomChromeReserve()
  })

  afterEach(() => {
    Platform.OS = originalPlatform
    resetBottomChromeReserve()
  })

  it('replaces the estimate with the rendered height so another panel can stack above consent', async () => {
    const ConsentBanner: ComponentType = require('@/components/layout/ConsentBanner').default
    const screen = await render(<ConsentBanner />)
    expect(getBottomChromeReserve()).toBe(112)

    await fireEvent(screen.getByTestId('consent-banner'), 'layout', {
      nativeEvent: { layout: { height: 156, width: 288, x: 0, y: 0 } },
    })
    expect(getBottomChromeReserve()).toBe(172)

    await fireEvent(screen.getByTestId('consent-banner'), 'layout', {
      nativeEvent: { layout: { height: 128, width: 400, x: 0, y: 0 } },
    })
    expect(getBottomChromeReserve()).toBe(144)

    setBottomChromeReserve('app-install-bar', 240)
    expect(getBottomChromeReserve('app-install-bar')).toBe(144)
    await act(() => screen.getByTestId('consent-decline').props.onPress())
    expect(getBottomChromeReserve('app-install-bar')).toBe(0)
    expect(getBottomChromeReserve()).toBe(240)
  })

  it('keeps its estimate until a valid layout is available and releases it on unmount', async () => {
    const ConsentBanner: ComponentType = require('@/components/layout/ConsentBanner').default
    const screen = await render(<ConsentBanner />)

    await fireEvent(screen.getByTestId('consent-banner'), 'layout', {
      nativeEvent: { layout: { height: 0, width: 0, x: 0, y: 0 } },
    })
    expect(getBottomChromeReserve()).toBe(112)

    await screen.unmount()
    expect(getBottomChromeReserve()).toBe(0)
  })

  it('yields to critical network status and restores the same pending choice and measurement without granting consent', async () => {
    const ConsentBanner: ComponentType = require('@/components/layout/ConsentBanner').default
    const screen = await render(<ConsentBanner />)
    const banner = screen.getByTestId('consent-banner')
    await fireEvent(banner, 'layout', { nativeEvent: { layout: { height: 156 } } })
    expect(getBottomChromeReserve()).toBe(172)
    const writesBefore = jest.mocked(writeConsent).mock.calls.length
    await act(() => setCriticalBottomChromeOwner('network-status'))
    expect(screen.queryByTestId('consent-banner')).toBeNull()
    expect(document.body.hasAttribute('data-consent-banner-open')).toBe(false)
    expect(getBottomChromeReserve()).toBe(0)
    await act(() => setCriticalBottomChromeOwner(null))
    expect(screen.getByTestId('consent-banner')).toBe(banner)
    expect(document.body.getAttribute('data-consent-banner-open')).toBe('true')
    expect(getBottomChromeReserve()).toBe(172)
    expect(jest.mocked(writeConsent).mock.calls).toHaveLength(writesBefore)
  })
})
