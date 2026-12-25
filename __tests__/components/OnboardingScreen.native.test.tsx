import { act, fireEvent, render, waitFor } from '@testing-library/react-native'

import AsyncStorage from '@react-native-async-storage/async-storage'
import { BackHandler, Platform } from 'react-native'
import { navigationGenerated1 as ruNavigation } from '@/i18n/locales/ru/generated/navigation_01'
import { navigationGenerated1 as beNavigation } from '@/i18n/locales/be/generated/navigation_01'
import { navigationGenerated1 as ukNavigation } from '@/i18n/locales/uk/generated/navigation_01'
import { navigationGenerated1 as plNavigation } from '@/i18n/locales/pl/generated/navigation_01'
import { navigationGenerated1 as enNavigation } from '@/i18n/locales/en/generated/navigation_01'

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
}))

jest.mock('@expo/vector-icons/Feather', () => 'Feather')

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => new Proxy({}, { get: () => '#334455' }),
}))

jest.mock('@/utils/haptics', () => ({
  hapticImpact: jest.fn(),
}))

import OnboardingScreen from '@/components/onboarding/OnboardingScreen.native'

const mockGetItem = AsyncStorage.getItem as jest.MockedFunction<typeof AsyncStorage.getItem>
const mockSetItem = AsyncStorage.setItem as jest.MockedFunction<typeof AsyncStorage.setItem>

const renderFreshOnboarding = async () => {
  const result = await render(<OnboardingScreen />)
  await waitFor(() => expect(result.getAllByRole('button')).toHaveLength(2))
  return result
}

describe('OnboardingScreen native persistence', () => {
  const originalPlatform = Object.getOwnPropertyDescriptor(Platform, 'OS')!
  let backListener: (() => boolean | null | undefined) | undefined
  const remove = jest.fn()

  beforeEach(() => {
    jest.clearAllMocks()
    backListener = undefined
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' })
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, listener) => {
      backListener = listener
      return { remove }
    })
    mockGetItem.mockResolvedValue(null)
    mockSetItem.mockResolvedValue()
  })

  afterEach(() => {
    jest.restoreAllMocks()
    Object.defineProperty(Platform, 'OS', originalPlatform)
  })

  it('keeps the overlay mounted until Skip persistence completes', async () => {
    let resolveWrite!: () => void
    mockSetItem.mockImplementation(
      () => new Promise<void>((resolve) => {
        resolveWrite = resolve
      }),
    )
    const screen = await renderFreshOnboarding()

    await fireEvent.press(screen.getAllByRole('button')[0])

    expect(mockSetItem).toHaveBeenCalledWith('metravel.onboarding.v1', '1')
    expect(screen.getAllByRole('button')).toHaveLength(2)

    await act(async () => resolveWrite())

    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  it('persists the final slide before hiding the overlay', async () => {
    let resolveWrite!: () => void
    mockSetItem.mockImplementation(
      () => new Promise<void>((resolve) => {
        resolveWrite = resolve
      }),
    )
    const screen = await renderFreshOnboarding()

    await fireEvent.press(screen.getByTestId('native-onboarding-next'))
    await fireEvent.press(screen.getByTestId('native-onboarding-next'))
    expect(screen.getAllByRole('button')).toHaveLength(2)

    await fireEvent.press(screen.getByTestId('native-onboarding-next'))

    expect(mockSetItem).toHaveBeenCalledWith('metravel.onboarding.v1', '1')
    expect(screen.getAllByRole('button')).toHaveLength(2)

    await act(async () => resolveWrite())

    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  it('still hides the overlay when persistence fails', async () => {
    mockSetItem.mockRejectedValue(new Error('storage unavailable'))
    const screen = await renderFreshOnboarding()

    await fireEvent.press(screen.getAllByRole('button')[0])

    await waitFor(() => expect(screen.queryAllByRole('button')).toHaveLength(0))
  })

  it('returns from slides two and three via accessible in-app Previous without any completion write', async () => {
    const ui = await renderFreshOnboarding()
    expect(ui.getByText('Книга путешествий')).toBeTruthy()
    expect(ui.queryByTestId('native-onboarding-previous')).toBeNull()
    await fireEvent.press(ui.getByTestId('native-onboarding-next'))
    expect(ui.getByText('Городские квесты')).toBeTruthy()
    const previous = ui.getByRole('button', { name: 'Назад' })
    expect(previous.props.accessibilityState.disabled).toBe(false)
    await fireEvent.press(previous)
    expect(ui.getByText('Книга путешествий')).toBeTruthy()
    await fireEvent.press(ui.getByTestId('native-onboarding-next'))
    await fireEvent.press(ui.getByTestId('native-onboarding-next'))
    expect(ui.getByText('Карта и места рядом')).toBeTruthy()
    await fireEvent.press(ui.getByTestId('native-onboarding-previous'))
    expect(ui.getByText('Городские квесты')).toBeTruthy()
    expect(ui.getByTestId('native-onboarding-skip')).toBeTruthy()
    expect(mockSetItem).not.toHaveBeenCalled()
  })

  it('handles Android Back only for the checked/visible overlay and consumes the first-slide boundary', async () => {
    const ui = await renderFreshOnboarding()
    expect(BackHandler.addEventListener).toHaveBeenCalledTimes(1)
    expect(BackHandler.addEventListener).toHaveBeenCalledWith('hardwareBackPress', expect.any(Function))
    const retained = backListener!
    await act(async () => { expect(retained()).toBe(true) })
    expect(ui.getByText('Книга путешествий')).toBeTruthy()
    await fireEvent.press(ui.getByTestId('native-onboarding-next'))
    await fireEvent.press(ui.getByTestId('native-onboarding-next'))
    await act(async () => { expect(retained()).toBe(true) })
    expect(ui.getByText('Городские квесты')).toBeTruthy()
    await act(async () => { expect(retained()).toBe(true) })
    expect(ui.getByText('Книга путешествий')).toBeTruthy()
    await act(async () => { expect(retained()).toBe(true) })
    expect(mockSetItem).not.toHaveBeenCalled()
    await ui.unmount()
    expect(remove).toHaveBeenCalledTimes(1)
    expect(retained()).toBe(false)
  })

  it('uses the same local previous action for iOS accessibility escape, without Android subscription', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' })
    const ui = await renderFreshOnboarding()
    expect(BackHandler.addEventListener).not.toHaveBeenCalled()
    await fireEvent.press(ui.getByTestId('native-onboarding-next'))
    const escape = ui.getByTestId('native-onboarding-overlay').props.onAccessibilityEscape
    await act(async () => { escape() })
    expect(ui.getByText('Книга путешествий')).toBeTruthy()
    await act(async () => { escape() })
    expect(ui.getByText('Книга путешествий')).toBeTruthy()
    expect(mockSetItem).not.toHaveBeenCalled()
    await ui.unmount()
    await act(async () => { escape() })
    expect(mockSetItem).not.toHaveBeenCalled()
  })

  it('does not install Back while storage is unsettled, already seen or rejected', async () => {
    let resolveRead!: (value: string | null) => void
    mockGetItem.mockImplementationOnce(() => new Promise(resolve => { resolveRead = resolve }))
    const ui = await render(<OnboardingScreen />)
    expect(ui.queryByTestId('native-onboarding-overlay')).toBeNull()
    expect(BackHandler.addEventListener).not.toHaveBeenCalled()
    await act(async () => { resolveRead('1') })
    expect(ui.queryByTestId('native-onboarding-overlay')).toBeNull()
    expect(BackHandler.addEventListener).not.toHaveBeenCalled()
    await ui.unmount()
    mockGetItem.mockRejectedValueOnce(new Error('unavailable'))
    const unavailable = await render(<OnboardingScreen />)
    expect(unavailable.queryByTestId('native-onboarding-overlay')).toBeNull()
    expect(BackHandler.addEventListener).not.toHaveBeenCalled()
    expect(mockSetItem).not.toHaveBeenCalled()
  })

  it('never applies a retired Start callback after previous/next ABA, and consumes Back during one completion write', async () => {
    let resolveWrite!: () => void
    mockSetItem.mockImplementationOnce(() => new Promise<void>(resolve => { resolveWrite = resolve }))
    const ui = await renderFreshOnboarding()
    const retainedBack = backListener!
    await fireEvent.press(ui.getByTestId('native-onboarding-next'))
    await fireEvent.press(ui.getByTestId('native-onboarding-next'))
    const oldStart = ui.getByTestId('native-onboarding-next').props.onPress
    await fireEvent.press(ui.getByTestId('native-onboarding-previous'))
    await fireEvent.press(ui.getByTestId('native-onboarding-next'))
    await act(async () => { oldStart() })
    expect(mockSetItem).not.toHaveBeenCalled()
    const currentStart = ui.getByTestId('native-onboarding-next').props.onPress
    const oldPrev = ui.getByTestId('native-onboarding-previous').props.onPress
    const escape = ui.getByTestId('native-onboarding-overlay').props.onAccessibilityEscape
    await act(async () => { currentStart(); currentStart(); oldPrev(); escape(); expect(retainedBack()).toBe(true) })
    expect(mockSetItem).toHaveBeenCalledTimes(1)
    expect(ui.getByText('Карта и места рядом')).toBeTruthy()
    expect(ui.getByTestId('native-onboarding-previous').props.accessibilityState.disabled).toBe(true)
    await act(async () => { resolveWrite() })
    expect(ui.queryByTestId('native-onboarding-overlay')).toBeNull()
    expect(remove).toHaveBeenCalledTimes(1)
    expect(retainedBack()).toBe(false)
    await act(async () => { currentStart(); oldPrev(); escape() })
    expect(mockSetItem).toHaveBeenCalledTimes(1)
  })

  it('does not replay a pending explicit Skip after unmount or apply late storage completion', async () => {
    let resolveWrite!: () => void
    mockSetItem.mockImplementationOnce(() => new Promise<void>(resolve => { resolveWrite = resolve }))
    const ui = await renderFreshOnboarding()
    const skip = ui.getByTestId('native-onboarding-skip').props.onPress
    await act(async () => { skip(); skip() })
    expect(mockSetItem).toHaveBeenCalledTimes(1)
    const retainedBack = backListener!
    await ui.unmount()
    expect(retainedBack()).toBe(false)
    await act(async () => { resolveWrite(); skip() })
    expect(mockSetItem).toHaveBeenCalledTimes(1)
  })

  it('reuses the established Back label in every supported locale', () => {
    const key = 'components.layout.HeaderContextBar.nazad_ffc60b96'
    expect([ruNavigation[key], beNavigation[key], ukNavigation[key], plNavigation[key], enNavigation[key]])
      .toEqual(['Назад', 'Назад', 'Назад', 'Powrót', 'Back'])
  })

})
