// Запрос согласия на телеметрию при запуске (29.11.2026): показывается поверх
// уже отрисованной навигации, пока ответа нет; «Да»/«Нет» пишут тот же выбор,
// что выключатель в настройках; онбординг идёт после ответа, не одновременно.
import AsyncStorage from '@react-native-async-storage/async-storage'
import { act, fireEvent, render, waitFor } from '@testing-library/react-native'

const mockPush = jest.fn()
let mockPathname = '/'

jest.mock('expo-router', () => ({
  router: { push: (...args: unknown[]) => mockPush(...args) },
  usePathname: () => mockPathname,
}))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('@expo/vector-icons/Feather', () => 'Feather')
jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => new Proxy({}, { get: () => '#334455' }),
}))
jest.mock('@/utils/haptics', () => ({ hapticImpact: jest.fn() }))
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.0.6' } } }))
jest.mock('expo-device', () => ({ modelName: 'iPhone 15', isDevice: true }))
jest.mock('@/api/client', () => {
  const { ApiError } = jest.requireActual('@/api/clientErrors')
  return { apiClient: { post: jest.fn() }, ApiError }
})
jest.mock('@/hooks/usePushNotifications', () => ({ usePushNotifications: () => undefined }))
jest.mock('@/hooks/useIncomingAppLinks.native', () => ({ useIncomingAppLinks: () => undefined }))
jest.mock('@/hooks/useResumeActiveQuest.native', () => ({ useResumeActiveQuest: () => undefined }))
jest.mock('@/components/layout/BiometricGate', () => ({ __esModule: true, default: () => null }))
jest.mock('@/components/onboarding/OnboardingScreen', () => {
  const { Text } = jest.requireActual('react-native')
  return { __esModule: true, default: () => <Text testID="onboarding">onboarding</Text> }
})

import NativeAppRuntime from '@/components/layout/NativeAppRuntime.native'
import AppTelemetrySection from '@/components/settings/AppTelemetrySection'
import { translate as i18nT } from '@/i18n'
import { resetLaunchReadinessForTests, useLaunchReadinessStore } from '@/stores/launchReadinessStore'
import {
  APP_TELEMETRY_CONSENT_KEY,
  APP_TELEMETRY_ENABLED_KEY,
  __resetAppTelemetry,
} from '@/utils/appTelemetry'

const markLaunchReady = () =>
  act(() => {
    useLaunchReadinessStore.getState().expireLaunchFailsafe()
  })

const settingsProps = {
  styles: new Proxy({}, { get: () => ({}) }),
  colors: new Proxy({}, { get: () => '#334455' }),
} as never

beforeEach(async () => {
  __resetAppTelemetry()
  resetLaunchReadinessForTests()
  await AsyncStorage.clear()
  mockPush.mockReset()
  mockPathname = '/'
})

describe('app telemetry consent prompt', () => {
  it('waits for the launch splash, then asks over the rendered route without onboarding', async () => {
    const screen = await render(<NativeAppRuntime />)
    await waitFor(() => expect(screen.queryByTestId('onboarding')).toBeNull())
    expect(screen.queryByTestId('app-telemetry-consent')).toBeNull()

    await markLaunchReady()

    const prompt = await screen.findByTestId('app-telemetry-consent')
    // VoiceOver: модальность — на оверлее, соседе экрана приложения.
    expect(prompt.props.accessibilityViewIsModal).toBe(true)
    expect(screen.getByText(i18nT('common:appTelemetry.consentTitle'))).toBeTruthy()
    expect(screen.queryByTestId('onboarding')).toBeNull()
  })

  it.each([
    ['app-telemetry-consent-accept', 'granted'],
    ['app-telemetry-consent-decline', 'denied'],
  ] as const)('%s stores %s, hides the prompt and hands over to onboarding', async (button, stored) => {
    await markLaunchReady()
    const screen = await render(<NativeAppRuntime />)
    await fireEvent.press(await screen.findByTestId(button))

    await waitFor(() => expect(screen.queryByTestId('app-telemetry-consent')).toBeNull())
    expect(await AsyncStorage.getItem(APP_TELEMETRY_CONSENT_KEY)).toBe(stored)
    expect(screen.getByTestId('onboarding')).toBeTruthy()
  })

  it('does not ask a 1.0.5 user who explicitly turned the switch off', async () => {
    await AsyncStorage.setItem(APP_TELEMETRY_ENABLED_KEY, '0')
    await markLaunchReady()
    const screen = await render(<NativeAppRuntime />)

    expect(await screen.findByTestId('onboarding')).toBeTruthy()
    expect(screen.queryByTestId('app-telemetry-consent')).toBeNull()
  })

  it('asks a 1.0.5 user whose switch was only implicitly on', async () => {
    await AsyncStorage.setItem(APP_TELEMETRY_ENABLED_KEY, '1')
    await markLaunchReady()
    const screen = await render(<NativeAppRuntime />)

    expect(await screen.findByTestId('app-telemetry-consent')).toBeTruthy()
  })

  it('opens the privacy policy and steps aside while it is read', async () => {
    await markLaunchReady()
    const screen = await render(<NativeAppRuntime />)
    await fireEvent.press(await screen.findByTestId('app-telemetry-consent-privacy'))
    expect(mockPush).toHaveBeenCalledWith('/privacy')

    mockPathname = '/privacy'
    await screen.rerender(<NativeAppRuntime />)
    expect(screen.queryByTestId('app-telemetry-consent')).toBeNull()
  })

  it('the settings switch shows the same answer: off before it, on after "Yes"', async () => {
    await markLaunchReady()
    // Один экран: настройки под запросом, как при открытии с холодного старта.
    const settings = await render(
      <>
        <AppTelemetrySection {...settingsProps} />
        <NativeAppRuntime />
      </>,
    )
    // Пока запрос открыт, экран под ним скрыт от VoiceOver (accessibilityViewIsModal).
    expect(await settings.findByTestId('app-telemetry-consent')).toBeTruthy()
    expect(settings.queryByTestId('app-telemetry-toggle')).toBeNull()
    await waitFor(() =>
      expect(
        settings.getByTestId('app-telemetry-toggle', { includeHiddenElements: true }).props.accessibilityState,
      ).toEqual(expect.objectContaining({ checked: false, disabled: false })),
    )

    await fireEvent.press(await settings.findByTestId('app-telemetry-consent-accept'))

    await waitFor(() =>
      expect(settings.getByTestId('app-telemetry-toggle').props.accessibilityState).toEqual(
        expect.objectContaining({ checked: true }),
      ),
    )
    expect(settings.getByText(i18nT('common:appTelemetry.improveDescription'))).toBeTruthy()
  })
})
