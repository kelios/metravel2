// #3530 (F-01 QA 1.0.6): запрос согласия при запуске и политика обещают изменить
// ответ на «Помогать улучшать приложение?» в настройках приложения. Согласие
// принадлежит устройству, поэтому гостевой экран «Настроек» в приложении несёт
// выключатель и не несёт аккаунтных секций; на сайте гостю — прежняя просьба войти.
import AsyncStorage from '@react-native-async-storage/async-storage'
import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import { Platform, ScrollView } from 'react-native'

const mockPush = jest.fn()
const mockAuth = {
  isAuthenticated: false,
  authReady: true,
  logout: jest.fn(async () => true),
  username: '',
  userId: null as string | null,
}

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn() }),
  useIsFocused: () => true,
}))
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native')
  return {
    SafeAreaView: View,
    useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
  }
})
jest.mock('@expo/vector-icons/Feather', () => 'Feather')
jest.mock('@/context/AuthContext', () => ({ useAuth: () => mockAuth }))
jest.mock('@/context/FavoritesContext', () => ({ useFavorites: () => ({ favorites: [], viewHistory: [] }) }))
jest.mock('@/components/layout/ScreenHeaderContext', () => ({ useScreenHeader: () => ({}), useIsScreenHeaderMobile: () => false }))
jest.mock('@/hooks/useAndroidBackHandler', () => ({ useAndroidBackHandler: () => undefined }))
jest.mock('@/hooks/useUserProfile', () => ({
  useUserProfile: () => ({ profile: null, setProfile: jest.fn(), isLoading: false, loadProfile: jest.fn(), fullName: '' }),
}))
jest.mock('@/hooks/useAvatarUpload', () => ({
  useAvatarUpload: () => ({ avatarFile: null, avatarPreviewUrl: null, setAvatarPreviewUrl: jest.fn(), isUploading: false }),
}))
jest.mock('@/hooks/useBiometricAuth', () => ({ useBiometricAuth: () => ({ isAvailable: false, isEnrolled: false }) }))
let mockFormToken: symbol | null = null
let mockFormOwner: string | null | undefined
jest.mock('@/hooks/useSettingsProfileForm', () => ({
  useSettingsProfileForm: ({ userId }: { userId: string | null }) => {
    const { useState } = jest.requireActual('react')
    const [instance] = useState(() => Symbol())
    mockFormToken = instance
    mockFormOwner = userId
    return {}
  },
}))
jest.mock('@/api/user', () => ({ deleteCurrentUserAccount: jest.fn() }))
jest.mock('@/components/seo/LazyInstantSEO', () => ({ __esModule: true, default: () => null }))

// Аккаунтные и общие секции вошедшего — метки: тест проверяет состав экрана, а не их вёрстку.
// Объявление функции поднимается: фабрики jest.mock вызываются до строк модуля.
function mockSection(testID: string) {
  const { View } = jest.requireActual('react-native')
  return { __esModule: true, default: () => <View testID={testID} /> }
}
jest.mock('@/components/settings/ProfileSection', () => mockSection('section-profile'))
jest.mock('@/components/settings/AccountSection', () => mockSection('section-account'))
jest.mock('@/components/settings/DataManagementSection', () => mockSection('section-data-management'))
jest.mock('@/components/settings/DataOwnershipSection', () => mockSection('section-data-ownership'))
jest.mock('@/components/settings/NotificationSettingsSection', () => mockSection('section-notifications'))
jest.mock('@/hooks/useOfflineCatalog', () => ({ useOfflineCatalog: () => ({ summary: { packageCount: 0 } }) }))
jest.mock('@/components/settings/BiometricSection', () => mockSection('section-biometric'))
jest.mock('@/components/settings/NavCardSection', () => mockSection('section-nav-card'))
jest.mock('@/components/settings/LanguageSection', () => mockSection('section-language'))
jest.mock('@/components/settings/ThemeSection', () => mockSection('section-theme'))
jest.mock('@/components/settings/AppVersionSection', () => mockSection('section-app-version'))
jest.mock('@/components/layout/SeasonalThemeStatus', () => mockSection('seasonal-theme-status'))

import { keyboardScrollOf } from '@/__tests__/helpers/keyboardForm'
import SettingsScreen from '@/components/screens/settings/SettingsScreen'
import { translate as i18nT } from '@/i18n'
import { __resetAppTelemetry, APP_TELEMETRY_CONSENT_KEY } from '@/utils/appTelemetry'

const ACCOUNT_ONLY_SECTIONS = [
  'section-profile',
  'section-account',
  'section-data-management',
  'section-data-ownership',
  'section-notifications',
  'section-biometric',
  'section-nav-card',
]

const originalOS = Platform.OS

beforeEach(async () => {
  __resetAppTelemetry()
  await AsyncStorage.clear()
  mockPush.mockReset()
  Object.assign(mockAuth, { isAuthenticated: false, authReady: true, username: '', userId: null })
})

afterEach(() => {
  Platform.OS = originalOS
})

describe('гостевые «Настройки» приложения (#3530)', () => {
  it('гость видит выключатель согласия и не видит аккаунтных секций', async () => {
    const screen = await render(<SettingsScreen />)

    expect(screen.getByTestId('settings-guest')).toBeTruthy()
    expect(screen.getByText(i18nT('profile:app.tabs.settings.privatnost_i_dannye_1e79e641'))).toBeTruthy()
    expect(screen.getByText(i18nT('common:appTelemetry.improveTitle'))).toBeTruthy()
    expect(screen.queryByRole('button', { name: i18nT('offline:settingsTitle') })).toBeNull()
    for (const testID of ACCOUNT_ONLY_SECTIONS) expect(screen.queryByTestId(testID)).toBeNull()
    // Просьба войти остаётся под секцией согласия и ведёт обратно в «Настройки».
    await fireEvent.press(screen.getByText(i18nT('profile:app.tabs.settings.voyti_41ef2155')))
    expect(mockPush).toHaveBeenCalledWith(expect.stringContaining('/login'))
    expect(String(mockPush.mock.calls[0][0])).toContain(encodeURIComponent('/settings'))
  })

  it('гость, ответивший «Да», отзывает согласие выключателем и может включить снова', async () => {
    await AsyncStorage.setItem(APP_TELEMETRY_CONSENT_KEY, 'granted')
    const screen = await render(<SettingsScreen />)
    const toggle = () => screen.getByTestId('app-telemetry-toggle')

    await waitFor(() => expect(toggle().props.accessibilityState).toEqual(expect.objectContaining({ checked: true, disabled: false })))

    await act(async () => {
      await fireEvent.press(toggle())
    })
    await waitFor(() => expect(toggle().props.accessibilityState).toEqual(expect.objectContaining({ checked: false })))
    await waitFor(async () => expect(await AsyncStorage.getItem(APP_TELEMETRY_CONSENT_KEY)).toBe('denied'))

    await act(async () => {
      await fireEvent.press(toggle())
    })
    await waitFor(async () => expect(await AsyncStorage.getItem(APP_TELEMETRY_CONSENT_KEY)).toBe('granted'))
  })

  it('на сайте гостю — прежняя просьба войти без выключателя приложения', async () => {
    Platform.OS = 'web'
    const screen = await render(<SettingsScreen />)

    expect(screen.getByText(i18nT('profile:app.tabs.settings.voydite_v_akkaunt_d3790281'))).toBeTruthy()
    expect(screen.queryByTestId('settings-guest')).toBeNull()
    expect(screen.queryByTestId('app-telemetry-toggle')).toBeNull()
  })

  it('вошедший: полный экран, выключатель согласия — один, в «Приватность и данные»', async () => {
    Object.assign(mockAuth, { isAuthenticated: true, username: 'Юля', userId: '7' })
    const screen = await render(<SettingsScreen />)

    expect(screen.queryByTestId('settings-guest')).toBeNull()
    for (const testID of ['section-profile', 'section-account', 'section-data-management', 'section-notifications']) {
      expect(screen.getByTestId(testID)).toBeTruthy()
    }
    expect(screen.getAllByTestId('app-telemetry-toggle')).toHaveLength(1)
    // #5557: поля профиля прокручиваются над клавиатурой общим правилом.
    expect(keyboardScrollOf(screen.getByTestId('section-profile'))).toBeTruthy()
  })
  it('keys the form subtree by the authenticated owner, not ordinary renders (#4807)', async () => {
    Object.assign(mockAuth, { isAuthenticated: true, username: 'Synthetic A', userId: '7' })
    const screen = await render(<SettingsScreen />)
    const a = mockFormToken
    expect(mockFormOwner).toBe('7')
    Object.assign(mockAuth, { username: 'Updated A' })
    await screen.rerender(<SettingsScreen />)
    expect(mockFormToken).toBe(a)

    Object.assign(mockAuth, { userId: '8', username: 'Synthetic B' })
    await screen.rerender(<SettingsScreen />)
    expect(mockFormOwner).toBe('8')
    expect(mockFormToken).not.toBe(a)
    const b = mockFormToken

    Object.assign(mockAuth, { isAuthenticated: true, userId: null })
    await screen.rerender(<SettingsScreen />)
    expect(mockFormOwner).toBeNull()
    expect(screen.queryByTestId('section-profile')).toBeNull()
    expect(mockFormToken).not.toBe(b)
    Object.assign(mockAuth, { isAuthenticated: false, userId: null })
    await screen.rerender(<SettingsScreen />)
    expect(screen.queryByTestId('section-profile')).toBeNull()

    Object.assign(mockAuth, { isAuthenticated: true, userId: '7' })
    await screen.rerender(<SettingsScreen />)
    expect(mockFormOwner).toBe('7')
    expect(screen.getByTestId('section-profile')).toBeTruthy()
    expect(mockFormToken).not.toBe(a)
  })
  it.each(['ios', 'android'] as const)('signed-in %s settings open the actual offline library route', async (os) => {
    Platform.OS = os
    Object.assign(mockAuth, { isAuthenticated: true, username: 'Synthetic QA', userId: '7' })
    const screen = await render(<SettingsScreen />)
    await fireEvent.press(screen.getByRole('button', { name: i18nT('offline:settingsTitle') }))
    expect(mockPush).toHaveBeenCalledWith('/offline')
  })

})

it('signed-in settings exposes local links, scrolls to measured offsets and focuses exact web headings', async () => {
  Platform.OS = 'web'
  Object.assign(mockAuth, { isAuthenticated: true, userId: '42' })
  const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined)
  const keys = ['language', 'theme', 'privacy', 'data'] as const
  const targets = new Map<string, HTMLDivElement>(keys.map(key => {
    const node = document.createElement('div')
    jest.spyOn(node, 'focus').mockImplementation(() => undefined)
    return [`settings-section-${key}`, node] as const
  }))
  const realGetById = document.getElementById.bind(document)
  const find = jest.spyOn(document, 'getElementById').mockImplementation(id => targets.get(id) ?? realGetById(id))
  try {
    const view = await render(<SettingsScreen />)
    scrollTo.mockClear()
    await fireEvent.press(view.getByTestId('settings-jump-language'))
    expect(scrollTo).not.toHaveBeenCalled()
    expect(targets.get('settings-section-language')!.focus).not.toHaveBeenCalled()
    for (const [key, y] of [['page', 0], ['section', 40], ['language', 100], ['theme', 200], ['privacy', 300], ['data', 400]] as const) {
      await fireEvent(view.getByTestId(`settings-anchor-${key}`), 'layout', { nativeEvent: { layout: { x: 0, y, width: 300, height: 40 } } })
    }
    for (const [index, key] of keys.entries()) {
      await fireEvent.press(view.getByTestId(`settings-jump-${key}`))
      expect(scrollTo).toHaveBeenLastCalledWith({ y: 132 + index * 100, animated: false })
      expect(targets.get(`settings-section-${key}`)!.focus).toHaveBeenCalledWith({ preventScroll: true })
      expect(view.getByTestId(`settings-anchor-${key}`)).toBeTruthy()
    }
    expect(scrollTo).toHaveBeenCalledTimes(4)
    expect(mockPush).not.toHaveBeenCalled()
    expect(view.getByTestId('section-profile')).toBeTruthy()
    expect(view.getByTestId('section-data-management')).toBeTruthy()
    await view.unmount()
  } finally { find.mockRestore(); scrollTo.mockRestore() }
})
