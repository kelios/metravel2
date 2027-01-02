/** @jest-environment jsdom */
import type { Root } from 'react-dom/client'

let act: typeof import('react').act
let createElement: typeof import('react').createElement
let createRoot: typeof import('react-dom/client').createRoot
let within: typeof import('@testing-library/dom').within
let fireEvent: typeof import('@testing-library/dom').fireEvent
let SetPasswordForm: typeof import('@/components/auth/SetPasswordForm').default
let mockToken: string | null = 'synthetic-reset-token'
const mockSetNewPassword = jest.fn()
let authReady = true
const login = jest.fn()
let LoginForm: typeof import('@/components/auth/LoginForm').default

const sendPassword = jest.fn()
const push = jest.fn()
const replace = jest.fn()
const back = jest.fn()
let canGoBack = false
const params: Record<string, string | string[]> = {}

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  // The jest-expo preset resolves `.native` files; the browser gets these variants.
  jest.doMock('@/components/ui/KeyboardAvoidingContainer', () => jest.requireActual('@/components/ui/KeyboardAvoidingContainer.tsx'))
  jest.doMock('@/components/ui/KeyboardFormScrollView', () => jest.requireActual('@/components/ui/KeyboardFormScrollView.tsx'))
  jest.doMock('@/hooks/nativeKeyboardFrame', () => jest.requireActual('@/hooks/nativeKeyboardFrame.ts'))
  jest.doMock('@expo/vector-icons/Feather', () => {
    const React = require('react')
    const { Text } = require('react-native')
    return ({ name }: { name: string }) => React.createElement(Text, null, name)
  })
  jest.doMock('@/components/auth/GoogleSignInButton', () => () => null)
  jest.doMock('@/components/auth/AppleSignInButton', () => () => null)
  jest.doMock('@/components/auth/FacebookAuthFlow', () => () => null)
  jest.doMock('@/context/AuthContext', () => ({
    useAuth: () => ({
      login,
      authReady,
      setNewPassword: mockSetNewPassword,
      loginWithGoogle: jest.fn(),
      loginWithApple: jest.fn(),
      sendPassword,
      isAuthenticated: false,
    }),
  }))
  jest.doMock('@/hooks/useSecretLinkParam', () => ({ useSecretLinkParam: () => mockToken }))
  jest.doMock('expo-router', () => {
    const React = require('react')
    const { Text } = require('react-native')
    return {
      Link: ({ children }: { children: unknown }) => React.createElement(Text, null, children),
      useRouter: () => ({ push, replace, back, canGoBack: () => canGoBack }),
      useNavigation: () => ({ navigate: jest.fn() }),
      useLocalSearchParams: () => params,
      usePathname: () => '/login',
      useIsFocused: () => true,
    }
  })
  ;({ act, createElement } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  ;({ within, fireEvent } = require('@testing-library/dom'))
  LoginForm = require('@/components/auth/LoginForm').default
  SetPasswordForm = require('@/components/auth/SetPasswordForm').default
})

describe('login password recovery route', () => {
  let container: HTMLDivElement
  let root: Root

  const renderForm = async () => {
    await act(async () => {
      root.render(createElement(LoginForm))
    })
  }

  beforeEach(() => {
    jest.clearAllMocks()
    authReady = true
    canGoBack = false
    for (const key of Object.keys(params)) delete params[key]
    window.history.replaceState(null, '', '/login')
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
  })

  it('waits for the initial session check before submitting by click or Enter (#4304)', async () => {
    authReady = false
    await renderForm()
    const view = within(container)
    const email = container.querySelector<HTMLInputElement>('input[autocomplete="email"]')!
    const password = container.querySelector<HTMLInputElement>('input[autocomplete="current-password"]')!
    const submit = () => view.getByRole('button', { name: 'Войти', exact: true })
    await act(async () => {
      fireEvent.change(email, { target: { value: 'synthetic@example.test' } })
      fireEvent.change(password, { target: { value: 'SyntheticPassword1!' } })
    })
    expect(submit().getAttribute('aria-disabled')).toBe('true')
    await act(async () => {
      submit().click()
      fireEvent.keyDown(password, { key: 'Enter', keyCode: 13 })
      view.getByRole('button', { name: 'Забыли пароль?' }).click()
    })
    expect(push).toHaveBeenCalledTimes(1)
    expect(login).not.toHaveBeenCalled()
    authReady = true
    await renderForm()
    expect(login).not.toHaveBeenCalled()
    login.mockResolvedValueOnce({ ok: false, message: 'Отказ' }).mockResolvedValueOnce({ ok: true })
    await act(async () => { fireEvent.keyDown(password, { key: 'Enter', keyCode: 13 }) })
    expect(login).toHaveBeenCalledTimes(1)
    expect(replace).not.toHaveBeenCalled()
    await act(async () => { submit().click() })
    expect(login).toHaveBeenCalledTimes(2)
    expect(replace).toHaveBeenCalledTimes(1)
  })

  it('names recovery in the heading and tab title and does not request a reset', async () => {
    window.history.replaceState(null, '', '/login?redirect=%2Fmap&intent=favorite')
    await renderForm()
    const view = within(container)

    expect(view.getByRole('heading', { level: 1, name: 'С возвращением' })).toBeTruthy()
    await act(async () => {
      view.getByRole('button', { name: 'Забыли пароль?' }).click()
    })

    expect(push).toHaveBeenCalledWith('/login?redirect=%2Fmap&intent=favorite&mode=recover')
    expect(sendPassword).not.toHaveBeenCalled()

    params.mode = 'recover'
    params.redirect = '/map'
    window.history.replaceState(null, '', '/login?redirect=%2Fmap&mode=recover')
    await renderForm()

    expect(view.getByRole('heading', { level: 1, name: 'Восстановление пароля' })).toBeTruthy()
    expect(view.queryByRole('heading', { name: 'С возвращением' })).toBeNull()
    expect(document.title).toBe('Восстановление пароля | MeTravel')
    const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? ''
    expect(canonical.endsWith('/login')).toBe(true)
    expect(canonical).not.toContain('mode=')
    expect(sendPassword).not.toHaveBeenCalled()

    canGoBack = true
    await act(async () => {
      view.getByRole('button', { name: 'Вернуться ко входу' }).click()
    })
    expect(back).toHaveBeenCalledTimes(1)
    expect(replace).not.toHaveBeenCalled()
    expect(sendPassword).not.toHaveBeenCalled()
  })

  it('disables spelling and automatic capitalization when credentials are visible', async () => {
    await renderForm()

    const email = container.querySelector<HTMLInputElement>('input[autocomplete="email"]')
    const password = container.querySelector<HTMLInputElement>('input[autocomplete="current-password"]')
    expect(email?.getAttribute('autocorrect')).toBe('off')
    expect(email?.getAttribute('spellcheck')).toBe('false')
    expect(password?.type).toBe('password')

    await act(async () => {
      within(container).getByRole('button', { name: 'Показать пароль' }).click()
    })
    expect(password?.type).toBe('text')
    expect(password?.getAttribute('autocapitalize')).toBe('none')
    expect(password?.getAttribute('autocorrect')).toBe('off')
    expect(password?.getAttribute('spellcheck')).toBe('false')
  })

  it('links invalid login fields to errors and focuses first without auth POST (#4467)', async () => {
    await renderForm()
    const email = container.querySelector<HTMLInputElement>('input[autocomplete="email"]')!
    const password = container.querySelector<HTMLInputElement>('input[autocomplete="current-password"]')!
    await act(async () => { fireEvent.change(email, { target: { value: 'invalid' } }); within(container).getByRole('button', { name: 'Войти', exact: true }).click() })
    expect(email.getAttribute('aria-invalid')).toBe('true')
    expect(password.getAttribute('aria-invalid')).toBe('true')
    expect(document.getElementById(email.getAttribute('aria-describedby')!)?.textContent).toContain('Введите корректный email адрес')
    expect(document.getElementById(password.getAttribute('aria-describedby')!)?.textContent).toContain('Пароль обязателен')
    expect(document.activeElement).toBe(email)
    expect(login).not.toHaveBeenCalled()
    await act(async () => {
      fireEvent.change(email, { target: { value: 'synthetic@example.test' } })
      fireEvent.change(password, { target: { value: 'SyntheticPassword1!' } })
    })
    expect(email.getAttribute('aria-invalid')).toBe('false')
    expect(password.getAttribute('aria-invalid')).toBe('false')
    expect(login).not.toHaveBeenCalled()
  })

  it('new password DOM has correct autofill and hides invalid-token fields, then opens recovery without sending (#4459/#4460)', async () => {
    mockToken = 'synthetic-reset-token'
    await act(async () => { root.render(createElement(SetPasswordForm)) })
    const passwordInputs = Array.from(container.querySelectorAll('input[type="password"]'))
    expect(passwordInputs).toHaveLength(2)
    expect(container.querySelectorAll('h1')).toHaveLength(1)
    expect(passwordInputs.map(el => el.getAttribute('autocomplete'))).toEqual(['new-password','new-password'])
    mockToken = ''
    await act(async () => { root.render(createElement(SetPasswordForm)) })
    expect(container.querySelectorAll('input[type="password"]')).toHaveLength(0)
    expect(container.querySelectorAll('h1')).toHaveLength(1)
    await act(async () => { within(container).getByRole('button',{name:'Запросить новую ссылку'}).click() })
    expect(push).toHaveBeenCalledWith('/login?mode=recover')
    expect(mockSetNewPassword).not.toHaveBeenCalled()
    expect(sendPassword).not.toHaveBeenCalled()
  })

  it('replaces a direct recovery link with login even when the previous page exists', async () => {
    canGoBack = true
    params.mode = 'recover'
    window.history.replaceState(null, '', '/login?mode=recover&redirect=%2Fmap&choose=1')
    await renderForm()

    await act(async () => {
      within(container).getByRole('button', { name: 'Вернуться ко входу' }).click()
    })

    expect(replace).toHaveBeenCalledWith('/login?redirect=%2Fmap&choose=1')
    expect(back).not.toHaveBeenCalled()
    expect(sendPassword).not.toHaveBeenCalled()
  })
})
