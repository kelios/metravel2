import React from 'react'
import { Platform } from 'react-native'
import { render, fireEvent, waitFor } from '@testing-library/react-native'
import * as Clipboard from 'expo-clipboard'

import AppVersionSection from '@/components/settings/AppVersionSection'
import { getFixedTranslator } from '@/i18n'
import type { SupportedLocale } from '@/i18n/config'
import { showToast } from '@/utils/toast'

let mockLocale: SupportedLocale = 'ru'
jest.mock('@/i18n/LocaleProvider', () => ({
  useLocale: () => ({ locale: mockLocale }),
  useTranslation: () => ({ t: jest.requireActual('@/i18n').getFixedTranslator(mockLocale) }),
}))
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }))
jest.mock('@/utils/toast', () => ({ showToast: jest.fn() }))

const originalOS = Platform.OS
const originalVersion = Platform.Version
const versionInfo = {
  appVersion: '1.0.8', buildVersion: '27', displayVersion: 'private-looking display ignored',
  packageName: 'not-exported.example', platformLabel: 'Android' as const,
}
const setPlatform = (os: typeof Platform.OS, version: typeof Platform.Version) => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: os })
  Object.defineProperty(Platform, 'Version', { configurable: true, value: version })
}
const view = () => render(<AppVersionSection styles={{} as never} colors={{ primaryDark: '#000' } as never} versionInfo={versionInfo} />)
const buttonLabel = () => getFixedTranslator(mockLocale)('common:supportDiagnostics.copy')

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(Clipboard.setStringAsync).mockResolvedValue(true)
  mockLocale = 'ru'
})
afterEach(() => setPlatform(originalOS, originalVersion))

it.each([
  ['android', 35, 'ru', 'API 35'],
  ['ios', '18.5', 'be', '18.5'],
  ['ios', '18.5', 'uk', '18.5'],
  ['android', 34, 'pl', 'API 34'],
  ['ios', '18.5', 'en', '18.5'],
] as const)('copies only the safe allowlist on %s and locale %s/%s', async (os, version, locale, expectedOsVersion) => {
  setPlatform(os, version)
  mockLocale = locale
  const fetchSpy = jest.spyOn(global, 'fetch')
  try {
    const screen = await view()
    expect(Clipboard.setStringAsync).not.toHaveBeenCalled()
    expect(fetchSpy).not.toHaveBeenCalled()
    const button = screen.getByRole('button', { name: buttonLabel() })
    expect(button.props.accessibilityHint).toBe(getFixedTranslator(locale)('common:supportDiagnostics.hint'))
    await fireEvent.press(button)
    const expected = [
      'app_version=1.0.8', 'build_version=27', `platform=${os}`,
      `os_version=${expectedOsVersion}`, `locale=${locale}`,
    ].join('\n')
    await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalledWith(expected))
    await waitFor(() => expect(showToast).toHaveBeenCalledWith(expect.objectContaining({
      type: 'success', text1: getFixedTranslator(locale)('common:supportDiagnostics.copied'),
    })))
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(Clipboard.setStringAsync).toHaveBeenCalledTimes(1)
  } finally { fetchSpy.mockRestore() }
})

it('reports a refused clipboard write instead of claiming success', async () => {
  setPlatform('android', 35)
  jest.mocked(Clipboard.setStringAsync).mockResolvedValueOnce(false)
  const screen = await view()
  await fireEvent.press(screen.getByRole('button', { name: buttonLabel() }))
  await waitFor(() => expect(showToast).toHaveBeenCalledWith(expect.objectContaining({
    type: 'error', text1: getFixedTranslator('ru')('common:supportDiagnostics.failed'),
  })))
})

it('does not expose the native copy action on web', async () => {
  setPlatform('web', 'unknown')
  const screen = await view()
  expect(screen.queryByRole('button')).toBeNull()
  expect(Clipboard.setStringAsync).not.toHaveBeenCalled()
})
