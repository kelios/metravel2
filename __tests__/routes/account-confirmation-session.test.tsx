/**
 * @jest-environment jsdom
 */

// #1462: экран подтверждения почты обязан положить в стор id вошедшего, а не
// только флаг авторизации. Иначе `useAuth()` отдаёт `isAuthenticated: true` при
// `userId: null`, и ключ локального прогресса квеста (#1456) вырождается в общий
// `__u:pending` — на общем устройстве два свежеподтверждённых аккаунта делят
// одну запись.

import React from 'react'
import { fireEvent, render, waitFor, within } from '@testing-library/react-native'

const mockReplace = jest.fn()
const mockConfirmAccount = jest.fn()
const mockQueueAnalyticsEvent = jest.fn()
let mockRouteHash = 'confirm-hash'
let mockIsFocused = true

const mockShowToast = jest.fn()
jest.mock('@/utils/toast', () => ({
  showToast: (...args: unknown[]) => mockShowToast(...args),
}))

jest.mock('@/utils/analytics', () => ({
  queueAnalyticsEvent: (...args: unknown[]) => mockQueueAnalyticsEvent(...args),
}))

jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace }),
  useLocalSearchParams: () => ({ hash: mockRouteHash }),
  useIsFocused: () => mockIsFocused,
}))

jest.mock('@/api/auth', () => ({
  confirmAccount: (...args: unknown[]) => mockConfirmAccount(...args),
}))

jest.mock('@/components/seo/LazyInstantSEO', () => ({
  __esModule: true,
  default: () => null,
}))

jest.mock('@/utils/seo', () => ({
  buildCanonicalUrl: (p: string) => `https://metravel.by${p}`,
}))

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    background: '#fff',
    surface: '#fff',
    text: '#111',
    primary: '#f60',
    primaryDark: '#c50',
    textOnPrimary: '#fff',
    dangerDark: '#c00',
    success: '#0a0',
    shadows: { medium: {} },
  }),
}))

// Фасад `useAuth` — тонкий проброс стора; берём реальный стор, чтобы тест
// проверял именно связку «экран → состояние», а не мок сеттера.
jest.mock('@/context/AuthContext', () => ({
  useAuth: () => require('@/stores/authStore').useAuthStore.getState(),
}))

jest.mock('@/utils/storageBatch', () => ({
  getStorageBatch: jest.fn().mockResolvedValue({}),
  setStorageBatch: jest.fn().mockResolvedValue(undefined),
  removeStorageBatch: jest.fn().mockResolvedValue(undefined),
}))

jest.mock('@/utils/secureStorage', () => {
  const getSecureItem = jest.fn().mockResolvedValue(null)
  return {
    setSecureItem: jest.fn().mockResolvedValue(undefined),
    getSecureItem,
    removeSecureItems: jest.fn().mockResolvedValue(undefined),
    readSecureItem: jest.fn(async (...args: unknown[]) => {
      try {
        return { value: await getSecureItem(...args), unavailable: false }
      } catch {
        return { value: null, unavailable: true }
      }
    }),
  }
})

import AccountConfirmation from '@/app/(tabs)/accountconfirmation'
import { useAuthStore } from '@/stores/authStore'
import { INITIAL_AUTH_STATE } from '@/stores/authState'
import { resetAuthTransitionForTests } from '@/utils/authTransition'
import { buildQuestProgressStorageKey } from '@/utils/questProgressStorage'
import { translate } from '@/i18n'

const SUCCESS_TEXT = translate('auth:app.tabs.accountconfirmation.uchetnaya_zapis_uspeshno_podtverzhdena_cf1db801')

beforeEach(() => {
  jest.clearAllMocks()
  resetAuthTransitionForTests()
  mockRouteHash = 'confirm-hash'
  mockIsFocused = true
  useAuthStore.setState({ ...INITIAL_AUTH_STATE })
})

async function renderAndApproveConfirmation() {
  const screen = await render(<AccountConfirmation />)
  await fireEvent.press(await screen.findByText(translate('authStatic:accountConfirmation.confirmAndSignIn')))
}

describe('accountconfirmation → auth state', () => {
  it.each([false, true])('does not activate or replace an existing session on link navigation (signed in: %s)', async (isAuthenticated) => {
    if (isAuthenticated) {
      useAuthStore.setState({ isAuthenticated: true, authReady: true, userId: '42' })
    }
    mockConfirmAccount.mockResolvedValue({ userToken: 'tok', userId: 77 })

    const screen = await render(<AccountConfirmation />)
    expect(screen.getAllByRole('header').filter(node => node.props['aria-level'] === 1)).toHaveLength(1)
    expect(await screen.findByText(translate('authStatic:accountConfirmation.signInNotice'))).toBeTruthy()
    expect(mockConfirmAccount).not.toHaveBeenCalled()
    expect(mockReplace).not.toHaveBeenCalled()
    expect(useAuthStore.getState().isAuthenticated).toBe(isAuthenticated)
    if (isAuthenticated) expect(useAuthStore.getState().userId).toBe('42')
  })

  it.each(['', 'expired-synthetic-hash'])('invalid link offers credential-verified resend guidance without automatic requests (#4478)', async hash => {
    mockRouteHash = hash
    if (hash) mockConfirmAccount.mockResolvedValueOnce({ invalidLink: true })
    const screen = await render(<AccountConfirmation />)
    if (hash) await fireEvent.press(await screen.findByText(translate('authStatic:accountConfirmation.confirmAndSignIn')))
    expect(await screen.findByText(translate('authStatic:accountConfirmation.expiredLinkHelp'))).toBeTruthy()
    const actions = within(screen.getByTestId('activation-error-actions')).getAllByRole('button')
    expect(actions.map(action => action.props.accessibilityLabel)).toEqual([
      translate('authStatic:accountConfirmation.loginToRenew'),
      translate('auth:app.tabs.accountconfirmation.na_glavnuyu_80e75d20'),
    ])
    await fireEvent.press(screen.getByTestId('activation-help-login'))
    expect(mockReplace).toHaveBeenLastCalledWith('/login')
    expect(mockConfirmAccount).toHaveBeenCalledTimes(hash ? 1 : 0)
    expect(useAuthStore.getState().isAuthenticated).toBe(false)
  })

  it('expired-link action group still returns home without activating any account', async () => {
    mockRouteHash = ''
    const screen = await render(<AccountConfirmation />)
    const home = within(screen.getByTestId('activation-error-actions')).getByRole('button', {
      name: translate('auth:app.tabs.accountconfirmation.na_glavnuyu_80e75d20'),
    })
    await fireEvent.press(home)
    expect(mockReplace).toHaveBeenLastCalledWith('/')
    expect(mockConfirmAccount).not.toHaveBeenCalled()
  })

  it.each([{}, { non_field_errors: ['unknown'] }, { detail: 'untrusted server error' }])(
    'unknown/malformed response does not mislabel link expiry or offer renewal (#4478)', async response => {
      mockConfirmAccount.mockResolvedValueOnce(response)
      const screen=await render(<AccountConfirmation />)
      await fireEvent.press(await screen.findByText(translate('authStatic:accountConfirmation.confirmAndSignIn')))
      await screen.findByText(translate('authStatic:accountConfirmation.failed', { details: '' }).trim())
      expect(screen.queryByTestId('activation-help-login')).toBeNull()
      expect(screen.queryByTestId('activation-error-actions')).toBeNull()
      expect(mockConfirmAccount).toHaveBeenCalledTimes(1)
      expect(mockReplace).not.toHaveBeenCalled()
      expect(useAuthStore.getState().isAuthenticated).toBe(false)
    },
  )
  it('503 service failure stays neutral without claiming the hash expired', async () => {
    mockConfirmAccount.mockRejectedValueOnce(new Error('synthetic unavailable'))
    const screen=await render(<AccountConfirmation/>)
    await fireEvent.press(await screen.findByText(translate('authStatic:accountConfirmation.confirmAndSignIn')))
    await screen.findByText(translate('authStatic:accountConfirmation.error',{details:'synthetic unavailable'}))
    expect(screen.queryByTestId('activation-help-login')).toBeNull()
    expect(mockReplace).not.toHaveBeenCalled()
  })

  // #4237: подтверждение ссылки ограничено 5 попытками в минуту. Отказ по
  // лимиту — не «ссылка неверна»: виден срок повтора, а кнопка возвращается сама.
  it('429: показывает время повтора и возвращает кнопку подтверждения после Retry-After', async () => {
    mockConfirmAccount.mockRejectedValueOnce(
      Object.assign(new Error('throttled'), { status: 429, retryAfterSec: 1 }),
    )
    const buttonText = translate('authStatic:accountConfirmation.confirmAndSignIn')
    const screen = await render(<AccountConfirmation />)
    await fireEvent.press(await screen.findByText(buttonText))

    expect(await screen.findByText('Слишком много запросов. Повторите через 1 секунду.')).toBeTruthy()
    expect(screen.queryByText(buttonText)).toBeNull()
    expect(useAuthStore.getState().isAuthenticated).toBe(false)

    // Кнопка возвращается только по истечении Retry-After, без автоповтора запроса.
    expect(await screen.findByText(buttonText, {}, { timeout: 3000 })).toBeTruthy()
    expect(mockConfirmAccount).toHaveBeenCalledTimes(1)
  })

  it('кладёт id и имя подтверждённого аккаунта в стор', async () => {
    mockConfirmAccount.mockResolvedValue({
      userToken: 'tok',
      userId: 77,
      userName: 'Ирина',
    })

    await renderAndApproveConfirmation()

    await waitFor(() => expect(useAuthStore.getState().isAuthenticated).toBe(true))
    const state = useAuthStore.getState()
    expect(state.userId).toBe('77')
    expect(state.username).toBe('Ирина')
    expect(mockReplace).toHaveBeenCalledWith('/')
  })

  it('finishes the approved session without activating a new link that arrives in flight', async () => {
    let finish!: (response: { userToken: string; userId: number }) => void
    mockConfirmAccount.mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
    const screen = await render(<AccountConfirmation />)
    const buttonText = translate('authStatic:accountConfirmation.confirmAndSignIn')

    await fireEvent.press(await screen.findByText(buttonText))
    expect(mockConfirmAccount).toHaveBeenCalledWith('confirm-hash', expect.any(Function))
    mockRouteHash = 'other-hash'
    await screen.rerender(<AccountConfirmation />)
    expect(screen.queryByText(buttonText)).toBeNull()

    finish({ userToken: 'tok', userId: 77 })
    expect(await screen.findByText(buttonText)).toBeTruthy()
    expect(useAuthStore.getState().userId).toBe('77')
    expect(mockConfirmAccount).toHaveBeenCalledTimes(1)
    expect(mockReplace).not.toHaveBeenCalled()
  })

  it('does not navigate away from the current screen when confirmation finishes after blur', async () => {
    let finish!: (response: { userToken: string; userId: number }) => void
    mockConfirmAccount.mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
    const screen = await render(<AccountConfirmation />)

    await fireEvent.press(await screen.findByText(translate('authStatic:accountConfirmation.confirmAndSignIn')))
    mockIsFocused = false
    await screen.rerender(<AccountConfirmation />)
    finish({ userToken: 'tok', userId: 77 })

    await waitFor(() => expect(useAuthStore.getState().userId).toBe('77'))
    expect(mockReplace).not.toHaveBeenCalled()
  })

  it('ключ прогресса квеста сразу после подтверждения содержит id, а не pending', async () => {
    mockConfirmAccount.mockResolvedValue({ userToken: 'tok', userId: 77, userName: '' })

    await renderAndApproveConfirmation()

    await waitFor(() => expect(useAuthStore.getState().isAuthenticated).toBe(true))
    const { isAuthenticated, userId } = useAuthStore.getState()
    expect(buildQuestProgressStorageKey('minsk-cmok', { isAuthenticated, userId })).toBe(
      'minsk-cmok__u77',
    )
  })

  // #2739: письмо открылось в другом браузере, сервер перенёс гостевые ответы
  // квеста в аккаунт — игрок возвращается на маршрут, а не на главную.
  it('с перенесённым гостевым прогрессом ведёт в квест и пишет источник переноса', async () => {
    mockConfirmAccount.mockResolvedValue({
      userToken: 'tok',
      userId: 307,
      userName: '',
      quest_handoff: { quest_id: 'grodno-royal', redirect_path: '/quests/grodno/grodno-royal', answered: 2 },
    })

    await renderAndApproveConfirmation()

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/quests/grodno/grodno-royal'))
    expect(mockQueueAnalyticsEvent).toHaveBeenCalledWith('quest_guest_progress_migrated', {
      quest_id: 'grodno-royal',
      answered: 2,
      source: 'server_handoff',
    })
  })

  it('путь переноса вне /quests/<city>/<quest> не уводит со своего маршрута', async () => {
    mockConfirmAccount.mockResolvedValue({
      userToken: 'tok',
      userId: 307,
      userName: '',
      quest_handoff: { quest_id: 'x', redirect_path: '//evil.example/quests/a/b', answered: 2 },
    })

    await renderAndApproveConfirmation()

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'))
    expect(mockQueueAnalyticsEvent).not.toHaveBeenCalled()
  })

  // #4242: ссылку открыли не в том браузере, где регистрировались, — сессии
  // нет, пароль регистранта сброшен. Экран ведёт на установку пароля с токеном
  // из ответа и объясняет, почему пароль нужен заново.
  it('202 password_setup_required: ведёт на /set-password с токеном и поясняет, без сессии', async () => {
    mockConfirmAccount.mockResolvedValue({
      code: 'password_setup_required',
      detail: 'Set a password',
      password_reset_token: 'reset-token-1',
    })

    const screen = await render(<AccountConfirmation />)
    await fireEvent.press(await screen.findByText(translate('authStatic:accountConfirmation.confirmAndSignIn')))

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/set-password',
      params: { password_reset_token: 'reset-token-1' },
    }))
    expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({
      type: 'info',
      text1: translate('authStatic:accountConfirmation.passwordSetupRequired'),
    }))
    expect(mockReplace).toHaveBeenCalledTimes(1)
    // Аккаунт на 202 ещё не активирован — «успешно подтверждена» не показываем.
    expect(screen.queryByText(SUCCESS_TEXT)).toBeNull()
    expect(useAuthStore.getState().isAuthenticated).toBe(false)
    expect(useAuthStore.getState().userId).toBeNull()
  })

  it('202 без токена установки пароля — обычный отказ, без перехода', async () => {
    mockConfirmAccount.mockResolvedValue({ code: 'password_setup_required', password_reset_token: '  ' })

    const screen = await render(<AccountConfirmation />)
    await fireEvent.press(await screen.findByText(translate('authStatic:accountConfirmation.confirmAndSignIn')))

    expect(await screen.findByText(translate('authStatic:accountConfirmation.failed', { details: '' }))).toBeTruthy()
    expect(mockReplace).not.toHaveBeenCalled()
    expect(mockShowToast).not.toHaveBeenCalled()
  })

  // Ссылка активации на 202 уже израсходована: ушедший с экрана не должен
  // потерять токен — пояснение и кнопка остаются, перехода и тоста нет.
  it('202 после ухода с экрана: без автоперехода, пояснение и кнопка установки пароля', async () => {
    let finish!: (response: Record<string, string>) => void
    mockConfirmAccount.mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
    const screen = await render(<AccountConfirmation />)

    await fireEvent.press(await screen.findByText(translate('authStatic:accountConfirmation.confirmAndSignIn')))
    mockIsFocused = false
    await screen.rerender(<AccountConfirmation />)
    finish({ code: 'password_setup_required', password_reset_token: 'reset-token-1' })

    expect(await screen.findByText(translate('authStatic:accountConfirmation.passwordSetupRequired'))).toBeTruthy()
    expect(screen.queryByText(SUCCESS_TEXT)).toBeNull()
    expect(mockReplace).not.toHaveBeenCalled()
    expect(mockShowToast).not.toHaveBeenCalled()

    await fireEvent.press(screen.getByText(translate('authStatic:accountConfirmation.setPassword')))
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/set-password',
      params: { password_reset_token: 'reset-token-1' },
    })
    expect(useAuthStore.getState().isAuthenticated).toBe(false)
  })

  it('не объявляет сессию, если сервер не вернул id', async () => {
    mockConfirmAccount.mockResolvedValue({ userToken: 'tok', userName: 'Ирина' })

    await renderAndApproveConfirmation()

    await waitFor(() => expect(mockConfirmAccount).toHaveBeenCalledTimes(1))
    expect(mockConfirmAccount).toHaveBeenCalledWith('confirm-hash', expect.any(Function))
    await waitFor(() => expect(useAuthStore.getState().authReady).toBe(false))
    expect(useAuthStore.getState().isAuthenticated).toBe(false)
    expect(mockReplace).not.toHaveBeenCalled()
  })
})
