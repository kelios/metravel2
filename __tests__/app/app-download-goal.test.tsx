import React from 'react'
import { Platform } from 'react-native'
import { render, fireEvent } from '@testing-library/react-native'
import AppDownloadScreen from '@/app/app'
import { sendAnalyticsEvent } from '@/utils/analytics'
import { openExternalUrl } from '@/utils/externalLinks'
import { APP_STORE_APP_URL, GOOGLE_PLAY_APP_URL } from '@/constants/appStore'

// `/app` рендерит `LinkPressable` на офлайн-библиотеку: ему нужны `Link` и `router` (#4389).
jest.mock('expo-router', () => ({
  useIsFocused: () => true,
  Link: require('../helpers/expoRouterMock').mockExpoRouterLink,
  router: require('../helpers/expoRouterMock').mockExpoRouterSingleton,
}))

jest.mock('@/components/seo/LazyInstantSEO', () => () => null)
jest.mock('@/components/layout/CustomHeader', () => () => null)

jest.mock('@/hooks/useResponsive', () => ({
  useResponsive: () => ({ width: 1200, isPhone: false, isLargePhone: false }),
}))

jest.mock('@/i18n', () => ({
  translate: (key: string) => key,
}))

jest.mock('@/utils/analytics', () => ({
  sendAnalyticsEvent: jest.fn(() => Promise.resolve()),
  queueAnalyticsEvent: jest.fn(),
}))

jest.mock('@/utils/externalLinks', () => ({
  // Button checks a store `href` with the real helper (#3231).
  normalizeExternalUrl: jest.requireActual('@/utils/externalLinks').normalizeExternalUrl,
  openExternalUrl: jest.fn(() => Promise.resolve(true)),
}))

const mockedSendAnalyticsEvent = sendAnalyticsEvent as jest.MockedFunction<typeof sendAnalyticsEvent>
const mockedOpenExternalUrl = openExternalUrl as jest.MockedFunction<typeof openExternalUrl>

describe('AppDownloadScreen', () => {
  const originalOS = Platform.OS

  beforeAll(() => {
    // Лендинг проверяется как web-страница: на native кнопка только одна, своя.
    ;(Platform as { OS: string }).OS = 'web'
  })

  afterAll(() => {
    ;(Platform as { OS: string }).OS = originalOS
  })

  beforeEach(() => {
    jest.clearAllMocks()
  })

  // Лендинг `/app` — единственная поверхность установки, которая раньше не
  // отправляла ни одного события, поэтому цель Метрики «Скачали приложение»
  // (ID 599654242, идентификатор `app_download_click`) её не видела.
  it.each([
    ['ios', APP_STORE_APP_URL],
    ['android', GOOGLE_PLAY_APP_URL],
  ] as const)('reports the app_download_click goal before opening the %s listing', async (platform, url) => {
    const { getByTestId } = await render(<AppDownloadScreen />)

    await fireEvent.press(getByTestId(`app-page-store-buttons-${platform}`))

    expect(mockedSendAnalyticsEvent).toHaveBeenCalledWith('app_download_click', {
      source: 'app_page',
      platform,
    })
    expect(mockedOpenExternalUrl).toHaveBeenCalledWith(url, expect.anything())
  })

  it('links the web offline help to the /offline library (#4120)', async () => {
    const { container } = await render(<AppDownloadScreen />)

    const links = container.queryAll((node) => node.props.href === '/offline')
    expect(links.length).toBeGreaterThanOrEqual(1)
    expect(links[0].props.accessibilityRole).toBe('link')
  })
})
